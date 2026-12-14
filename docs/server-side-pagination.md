# Server-Side Pagination Plan

Status: **All Phases (0–5) implemented** — guest archive, staff lists,
reader library drawer, SQLite FTS5 search, and server-side tag directory &
synthesized tag monograph endpoints are all paginated with full offline parity.
Zero UI routes fetch the legacy unpaged `/api/posts` corpus.

This document records the impact analysis and the agreed phased migration from
a single global `/api/posts` fetch to server-side pagination.

## 1. Why

The client currently loads the entire hydrated corpus (`contentBlocks` +
`rawMarkdown` included) at boot, on every route change, and after every
mutation. The server hydrates every child row and filters it in JavaScript.
That is acceptable for a tiny archive, but it scales linearly with the number
of posts and is paid on every navigation.

The corpus is coupled to many features, so pagination alone is not enough:

| Consumer | Needs | If only one page is returned |
| --- | --- | --- |
| `/posts` archive grid | one page | works |
| Tag / type / dynamic-field facet counts | whole released corpus | counts shrink to the page |
| Sorting (newest, oldest, title, reading time) | full sort | only sorts the page |
| Search (4 categories, snippets) | whole titles + body | misses everything off-page |
| Recommended rail | whole-corpus scoring | breaks |
| Continue-reading / read-later shelves | post summaries by profile IDs | breaks |
| `/posts/:idOrSlug` deep links | one post + related + graph | 404 for off-page posts |
| Knowledge graph (index + article) | all titles/tags | breaks |
| `/tags` directory + `/tags/:tag` prose | aggregate counts + all matching paragraphs | breaks |
| Editor dashboard / moderation | all drafts + locks + status counts | lists and counts break |
| Offline vault sync | complete corpus | page 1 overwrites the vault |
| Tauri exports | complete corpus | keep unpaginated |

## 2. Baseline measurements

- `getHydratedPosts()` (`server.ts`) performs four full-table scans and nested
  JavaScript filtering; no `LIMIT`.
- No indexes on `status`, `published_at`, `post_tags.tag_id`, or
  `post_field_values.post_id`.
- No gzip/compression on API responses.
- The offline mirror replaces `vault.posts` with every successful
  `GET /api/posts` response.
- Dev database at the time of analysis: 5 posts, 3 released, ~11 KB of content.
  This does not show the problem locally; real posts with media groups are
  tens of kilobytes each.

Estimated full-feed payload at scale:

| Posts | Avg. content / post | Full feed payload |
| --- | --- | --- |
| 1,000 | 10 KB | ~10 MB |
| 1,000 | 50 KB | ~50 MB |
| 5,000 | 50 KB | ~250 MB |

## 3. API contract

### Paginated feed

```
GET /api/posts
  ?page=1
  &pageSize=24
  &sort=newest|oldest|title|reading_time
  &status=RELEASED,DRAFT        (staff only; guests are forced to RELEASED)
  &type=<field value>
  &tag=<tag name>
  &field.<fieldName>=<value>    (dynamic archival fields)
  &q=<basic text query>         (full search is Phase 4)
  &facets=1
  &counts=1
```

Response:

```json
{
  "posts": [/* summary projection, no contentBlocks/rawMarkdown */],
  "pagination": { "page": 1, "pageSize": 24, "total": 42, "totalPages": 2 },
  "facets": {
    "tags": [{ "name": "…", "count": 4 }],
    "types": [{ "name": "…", "count": 6 }],
    "fieldValues": { "issueNumber": ["12", "13"] }
  },
  "counts": { "DRAFT": 2, "PENDING_REVIEW": 1, "REJECTED": 0, "RELEASED": 3 }
}
```

Compatibility rule: **when `page` (or any paging/filter parameter) is absent,
`GET /api/posts` keeps returning the legacy full `{ posts }` response.** This
preserves the offline vault, Tauri exports, tag pages, and older desktop
clients during the migration.

### Companion endpoints

```
GET /api/posts/summaries?ids=a,b,c        summary projection, max 100 IDs
GET /api/posts/recommended?limit=3&excludeId=…
GET /api/posts/:idOrSlug                  full post (status-checked)
GET /api/graph                            lightweight titles/tags for the graph
```

### Rules

- Guest requests are always filtered to `RELEASED`; staff may request any
  status.
- `pageSize` is capped at 100, `page` is at least 1.
- Every sort has `id` as a deterministic tiebreaker so pages cannot duplicate
  or skip rows with equal timestamps.
- The list projection never includes `contentBlocks` or `rawMarkdown`. It does
  include `mediaPlateCount` so cards keep their media badge.
- Offline mirroring only replaces `vault.posts` for a legacy full response;
  paginated or summary responses must not overwrite the vault.

## 4. Phases

| Phase | Scope | Status |
| --- | --- | --- |
| **0 — Foundations** | Indexes; scoped hydration; summary projection; `mediaPlateCount`; single-post endpoint; summaries-by-IDs; recommended endpoint; graph endpoint; facets/counts; gzip; offline-sync guard; legacy back-compat | **Implemented** |
| **1 — Guest feed** | `/posts` grid fetches pages from the server; filters/sort become query params; facets rendered from the server; shelves use summaries; recommendations use the server endpoint; search lazily fetches the full corpus; graph loads `/api/graph`; `/posts/:id` uses the single-post loader | **Implemented** |
| **2 — Staff lists** | Editor dashboard and moderation use paginated staff queries with status counts; users/fields/tags/files and analytics top-posts paginate | **Implemented** |
| **3 — Reader library** | Reader drawer tabs paginate with `useLoadMore` and `LoadMoreButton`; shelves use summaries | **Implemented** |
| **4 — Search & tags** | SQLite FTS5 search with server snippets; logical queries with negate/phrases; offline search parity; lazy full-corpus fetch replaced with `/api/search` | **Implemented** |
| **5 — Cleanup** | Server-side paginated `/api/tags/directory` and `/api/tags/:tagName/synthesis` with offline parity; removed global `posts` state and legacy full fetches from `src/App.tsx`, `/tags`, `/tags/:tag`, and `/admin` | **Implemented** |

Estimated effort: P0+P1 ≈ 4–5 dev-days; full migration ≈ 10–15 dev-days.

## 5. Phase 0 + 1 implementation notes

- `server.ts`
  - `hydratePostRows(rows, { includeContent })` hydrates fields/tags/locks only
    for the given post IDs.
  - `getPagedPosts(...)` builds the filtered/sorted page, total, facets, and
    status counts.
  - New indexes are created with `CREATE INDEX IF NOT EXISTS`.
  - `GET /api/posts/:idOrSlug` is declared after `summaries` and `recommended`
    so those literal routes win.
- `src/lib/postsApi.ts` — typed client helpers for the new endpoints.
- `src/components/GuestPublicationViews.tsx`
  - Index grid: server pages + `LoadMoreButton`; filters/sort trigger a new
    page-1 request; facets come from the server.
  - Shelves: summaries fetched by profile IDs.
  - Recommendations: server-selected posts, with client-side reason labels.
  - Search: full corpus is fetched lazily only when the hero search is first
    used (Phase 4 will replace this with a search endpoint).
  - Detail route: `GuestPostDetailLoader` fetches the post, related posts, and
    a lightweight link/graph index.
- `src/App.tsx` — guests no longer fetch the full corpus on `/posts`; full
  posts are fetched only for staff or tag routes.
- `src/lib/offlineEngine.ts` — pagination/summary/graph parity for offline
  mode; page responses never replace the complete local vault.
- `src/lib/utils.ts` — only HTML or non-JSON 404s are treated as a broken SPA
  fallback. A JSON 404 from `/api/posts/:idOrSlug` is a real "post not found"
  answer and must not force the whole app into offline local mode.
- Type facets aggregate the value expression directly (`GROUP BY 1`); grouping
  by the `name` alias collides with `field_definitions.name` and collapses all
  types into one row.

### Phase 1 trade-offs

- The first hero search still fetches the full released corpus lazily. This is
  the remaining large download on `/posts` and is removed in Phase 4.
- `/tags` and staff screens still request the legacy full archive. They are
  intentionally left for Phases 4 and 2.
- Guest-only browsing no longer refreshes the offline vault automatically.
  Vault refreshes still happen on tag/search fetches, staff loads, and manual
  exports. A dedicated idle/background sync belongs in Phase 3.
- The graph endpoint sends derived `blockCount`/`inlineTags` metadata instead
  of article bodies, so graph weights and inline hashtag edges survive.
- `sort=title` uses `Intl.Collator('fa')` over lightweight ID/title rows on the
  server, preserving the previous Persian ordering without shipping bodies.

### Verification (local)

- Seeded a throwaway database copy with 33 released posts: the guest index
  rendered 24 cards, showed `نمایش ۹ مورد بیشتر`, fetched `page=2`, merged the
  remaining 9 without duplicates, and removed the load-more button.
- Type/tag filters and newest/oldest/title sorts issued the expected query
  parameters and rendered the correct subset/order; facets came from the server.
- A direct `/posts/:slug` load rendered the article, media, and recommendations
  without fetching the legacy full archive or drafts.
- Guest `/tags`, tag articles, staff editor/files/admin screens, and offline
  local mode were exercised in a headless browser with no app exceptions.

## 6. Phase 2 implementation notes

- `src/components/EditorDashboardAndFiles.tsx`
  - Replaced full-corpus `posts` prop with a self-owned page: server
    `GET /api/posts?page=1&pageSize=24&sort=newest&counts=1` plus optional
    `status` and `locked` filters; search and dynamic `field.*` filters are
    debounced (300 ms) before requesting.
  - Status tab counts come from the server `counts` block (`ALL` is the sum of
    the four status counts; `LOCKED` is reported separately). Empty state and
    server-driven `LoadMoreButton` (page size 24 for card grids).
  - Knowledge graph loads `/api/graph` independently on toggle instead of
    slicing the current page.
- `src/components/StaffPostEditorLoader.tsx` (new)
  - Loads one post via `GET /api/posts/:idOrSlug` plus the lightweight
    `/api/graph` link corpus, then renders `PlateEditorView`. Staff editors no
    longer download the full archive to open a single draft.
- `src/components/AdminAndAuthViews.tsx`
  - Moderation queue fetches `GET /api/posts?page=&pageSize=20&status=…&counts=1`
    per queue tab with numbered pages; expanded previews load the single post
    detail instead of relying on `contentBlocks` from a full fetch.
  - Tab counts come from server counts, not the local array.
- `src/App.tsx`
  - `/editor` and `/editor?id=...` no longer trigger the legacy full
    `/api/posts` fetch; the dashboard and editor loader fetch their own data.
  - `/admin` still fetches the full archive for analytics/users/fields/tags
    until Phase 5.
- `server.ts` — `getPagedPosts` accepts `locked` (posts with an active
  `document_locks` row) and `locked` counts as a paging intent.
- `src/lib/postsApi.ts` — `FetchPostsPageParams.locked`.
- `src/lib/offlineEngine.ts` — offline parity for `locked` filtering; search
  haystack now includes all field values.

## 7. Phase 5 implementation notes (Cleanup & Server-Side Tag Synthesis)

- `src/lib/tagSynthesis.ts` (new shared domain module)
  - Houses pure Persian/Arabic normalization (`normalizeForTagMatch`), tag mention counting (`countTagMentionsInText`), released-only paragraph extraction (`extractSynthesizedTagParagraphs`), paginated directory projection (`buildTagsDirectory`), and paginated synthesized monograph projection (`buildTagSynthesis`).
- `server/tagRoutes.ts` (new Express router)
  - `GET /api/tags/directory?q=&sort=PASSAGES|POSTS|ALPHA&page=1&pageSize=24`
  - `GET /api/tags/:tagName/synthesis?sort=NEWEST|OLDEST|BY_POST|DENSITY&page=1&pageSize=20`
  - Strictly scoped to `RELEASED` posts; clamps `pageSize` to `[1, 100]` and allowlists sort modes.
- `src/lib/postsApi.ts` & `src/lib/offlineEngine.ts`
  - Added typed `fetchTagsDirectory` and `fetchTagSynthesis` client helpers and removed unused `fetchAllPostsLegacy()`.
  - Added offline engine handlers for `/api/tags/directory` and `/api/tags/:tagName/synthesis` reusing `buildTagsDirectory` and `buildTagSynthesis` for identical online/offline behavior.
- `src/components/TagPagesViews.tsx` & `src/App.tsx`
  - `TagsDirectoryView` and `TagSynthesizedArticleView` fetch paginated server responses directly with debounced search, sort tabs, and `LoadMoreButton`.
  - Removed global `posts` state, `postsLoading`, and the legacy `/api/posts` loader effect from `src/App.tsx`.
  - Legacy unpaged `GET /api/posts` remains on the server exclusively for offline vault exports and backward compatibility with older desktop clients.
