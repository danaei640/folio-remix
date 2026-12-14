import fs from 'fs';
import path from 'path';
import { Router, type Request, type Response } from 'express';
import { db } from './db';
import type { FieldDefinitionRow, TagRow } from './types';
import type { PostRecord, VisitorProfile } from '../src/types/folio';

export interface TauriRoutesDeps {
  getHydratedPosts: (includeDrafts: boolean) => PostRecord[];
  resolveAndEnsureVisitorCookieHash: (req: Request, res: Response) => string;
  buildVisitorProfileResponse: (cookieHash: string) => VisitorProfile;
}

export function createTauriRoutes(deps: TauriRoutesDeps): Router {
  const router = Router();

  router.get('/api/tauri/blueprint', (_req: Request, res: Response) => {
    const readSafe = (relPath: string) => {
      try {
        return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');
      } catch {
        return '';
      }
    };

    res.json({
      tauriVersion: '2.12.4',
      identifier: 'ir.folio.editorial.studio',
      productName: 'Folio',
      platforms: [
        {
          id: 'windows',
          name: 'Windows (10 / 11)',
          architectures: ['x86_64-pc-windows-msvc', 'aarch64-pc-windows-msvc'],
          bundles: ['.msi (Windows Installer)', '.exe (NSIS Setup)'],
          command: 'npm run tauri:build:windows',
          outputDir: 'src-tauri/target/release/bundle/msi/ & nsis/',
        },
        {
          id: 'linux',
          name: 'Linux (Ubuntu / Debian / Fedora / Arch)',
          architectures: ['x86_64-unknown-linux-gnu', 'aarch64-unknown-linux-gnu'],
          bundles: ['.deb (Debian/Ubuntu)', '.AppImage (Portable Linux)', '.rpm (Fedora/RHEL)'],
          command: 'npm run tauri:build:linux',
          outputDir: 'src-tauri/target/release/bundle/deb/ & appimage/',
        },
        {
          id: 'macos',
          name: 'macOS (Apple Silicon & Intel)',
          architectures: [
            'aarch64-apple-darwin',
            'x86_64-apple-darwin',
            'universal-apple-darwin',
          ],
          bundles: ['.dmg (macOS Disk Image)', '.app (Application Bundle)'],
          command: 'npm run tauri:build:macos',
          outputDir: 'src-tauri/target/release/bundle/dmg/ & macos/',
        },
        {
          id: 'android',
          name: 'Android (Mobile & Tablet — API 24+)',
          architectures: [
            'aarch64-linux-android',
            'armv7-linux-androideabi',
            'x86_64-linux-android',
          ],
          bundles: ['.apk (Universal Android Package)', '.aab (Play Store Bundle)'],
          command: 'npm run tauri:android:init && npm run tauri:build:android',
          outputDir: 'src-tauri/gen/android/app/build/outputs/apk/universal/release/',
        },
      ],
      files: {
        'src-tauri/tauri.conf.json': readSafe('src-tauri/tauri.conf.json'),
        'src-tauri/Cargo.toml': readSafe('src-tauri/Cargo.toml'),
        'src-tauri/src/lib.rs': readSafe('src-tauri/src/lib.rs'),
        'src-tauri/src/main.rs': readSafe('src-tauri/src/main.rs'),
        'src-tauri/capabilities/default.json': readSafe('src-tauri/capabilities/default.json'),
        '.github/workflows/tauri-release.yml': readSafe('.github/workflows/tauri-release.yml'),
      },
    });
  });

  router.get('/api/tauri/export-offline-vault', (req: Request, res: Response) => {
    const cookieHash = deps.resolveAndEnsureVisitorCookieHash(req, res);
    const posts = deps.getHydratedPosts(true);
    const fieldsRows = db
      .prepare('SELECT * FROM field_definitions ORDER BY is_default DESC, created_at ASC')
      .all() as FieldDefinitionRow[];
    const tagsRows = db
      .prepare(
        `SELECT t.*, COUNT(pt.post_id) as post_count
         FROM tags t
         LEFT JOIN post_tags pt ON t.id = pt.tag_id
         GROUP BY t.id
         ORDER BY t.name ASC`
      )
      .all() as TagRow[];

    const snapshot = {
      version: 2,
      exportedAt: new Date().toISOString(),
      posts,
      fieldDefinitions: fieldsRows.map((f) => ({
        id: f.id,
        name: f.name,
        label: f.label,
        type: f.type,
        isDefault: Boolean(f.is_default),
        isRequired: Boolean(f.is_required),
        options: f.options ? (JSON.parse(f.options) as string[]) : [],
        createdAt: f.created_at,
      })),
      tags: tagsRows.map((t) => ({
        id: t.id,
        name: t.name,
        slug: t.slug,
        color: t.color,
        description: t.description || '',
        postCount: Number(t.post_count || 0),
      })),
      visitorProfile: deps.buildVisitorProfileResponse(cookieHash),
      lastSyncedAt: new Date().toISOString(),
    };

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="folio-offline-vault-${new Date().toISOString().slice(0, 10)}.json"`
    );
    res.send(JSON.stringify(snapshot, null, 2));
  });

  router.get('/api/tauri/export-standalone-html', (req: Request, res: Response) => {
    const cookieHash = deps.resolveAndEnsureVisitorCookieHash(req, res);
    const posts = deps.getHydratedPosts(false);
    const tagsRows = db
      .prepare(
        `SELECT t.*, COUNT(pt.post_id) as post_count
         FROM tags t
         LEFT JOIN post_tags pt ON t.id = pt.tag_id
         GROUP BY t.id
         ORDER BY t.name ASC`
      )
      .all() as TagRow[];
    const profile = deps.buildVisitorProfileResponse(cookieHash);

    const safeJson = JSON.stringify({
      exportedAt: new Date().toISOString(),
      posts,
      tags: tagsRows,
      profile,
    }).replace(/<\/script/gi, '<\\/script');

    const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>فولیو — نسخه پرتابل آفلاین محلی (Tauri & Local Archive)</title>
  <style>
    :root {
      --bg: #FBF9F5;
      --surface: #F5F2EB;
      --border: #E7E2D8;
      --ink: #1C1917;
      --muted: #57534E;
      --accent: #9A3412;
    }
    body.dark {
      --bg: #141210;
      --surface: #1C1917;
      --border: #2E2A27;
      --ink: #F5F2EB;
      --muted: #A8A29E;
      --accent: #FB923C;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: 'Vazirmatn', 'Tahoma', system-ui, -apple-system, sans-serif;
      background: var(--bg);
      color: var(--ink);
      line-height: 1.85;
      transition: background 0.2s, color 0.2s;
    }
    header {
      position: sticky;
      top: 0;
      z-index: 20;
      background: var(--bg);
      border-bottom: 1px solid var(--border);
      padding: 14px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .brand { display: flex; align-items: baseline; gap: 10px; cursor: pointer; }
    .brand h1 { margin: 0; font-size: 24px; font-weight: 900; }
    .brand span { font-size: 12px; color: var(--accent); font-weight: 700; }
    .toolbar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .btn {
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--ink);
      padding: 6px 12px;
      border-radius: 8px;
      font-size: 12px;
      cursor: pointer;
      font-family: inherit;
    }
    .btn.primary { background: var(--accent); color: #fff; border-color: var(--accent); }
    .container { max-width: 960px; margin: 0 auto; padding: 32px 20px 80px; }
    .search-box {
      width: 100%;
      padding: 12px 16px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--ink);
      font-family: inherit;
      font-size: 14px;
      margin-bottom: 24px;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 22px;
      margin-bottom: 18px;
      cursor: pointer;
      transition: border-color 0.2s;
    }
    .card:hover { border-color: var(--accent); }
    .meta { font-size: 11px; color: var(--accent); font-weight: 700; margin-bottom: 6px; }
    .title { font-size: 20px; font-weight: 800; margin: 0 0 8px; }
    .subtitle { font-size: 14px; color: var(--muted); margin: 0 0 12px; }
    .tag {
      display: inline-block;
      font-size: 11px;
      padding: 2px 8px;
      border-radius: 6px;
      border: 1px solid var(--border);
      margin-left: 6px;
      margin-top: 4px;
      color: var(--muted);
    }
    .article-body p { font-size: 16px; text-align: justify; margin: 0 0 18px; }
    .article-body h2, .article-body h3 { margin-top: 28px; color: var(--ink); }
    .article-body blockquote {
      border-right: 3px solid var(--accent);
      margin: 20px 0;
      padding: 10px 18px;
      background: var(--surface);
      font-style: italic;
    }
    .note-box {
      background: rgba(245, 158, 11, 0.14);
      border: 1px solid rgba(245, 158, 11, 0.45);
      border-radius: 8px;
      padding: 12px;
      margin: 12px 0;
      font-size: 13px;
    }
  </style>
</head>
<body>
  <header>
    <div class="brand" onclick="renderIndex()">
      <h1>فولیو</h1>
      <span>نسخه آفلاین محلی (Tauri Portable Archive)</span>
    </div>
    <div class="toolbar">
      <button class="btn" onclick="renderIndex()">فهرست رساله‌ها</button>
      <button class="btn" onclick="renderNotes()">یادداشت‌ها و هایلایت‌های من (<span id="notes-count">0</span>)</button>
      <button class="btn" onclick="toggleTheme()">تغییر حالت روشن/تیره</button>
    </div>
  </header>
  <div class="container" id="app"></div>
  <script id="folio-vault" type="application/json">${safeJson}</script>
  <script>
    const vault = JSON.parse(document.getElementById('folio-vault').textContent);
    const localNotesKey = 'folio_portable_notes_v1';
    let notes = JSON.parse(localStorage.getItem(localNotesKey) || 'null') || (vault.profile && vault.profile.notes) || [];
    let searchQuery = '';

    function esc(str) {
      return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function saveNotes() {
      localStorage.setItem(localNotesKey, JSON.stringify(notes));
      document.getElementById('notes-count').textContent = notes.length;
    }

    function toggleTheme() {
      document.body.classList.toggle('dark');
    }

    function renderIndex() {
      saveNotes();
      const q = searchQuery.trim().toLowerCase();
      const filtered = vault.posts.filter(p =>
        !q ||
        p.title.toLowerCase().includes(q) ||
        String(p.fields?.abstract || '').toLowerCase().includes(q) ||
        (p.tags || []).some(t => t.toLowerCase().includes(q))
      );

      let html = '<input class="search-box" placeholder="جستجوی آفلاین در عنوان، چکیده و برچسب‌های رساله‌ها..." value="' + esc(searchQuery) + '" oninput="searchQuery=this.value;renderIndex()" />';
      filtered.forEach(p => {
        html += '<div class="card" onclick="renderPost(\\'' + esc(p.id) + '\\')">' +
          '<div class="meta">' + esc(p.fields?.type || 'رساله پژوهشی') + ' • زمان مطالعه: ' + esc(p.fields?.readingTime || 5) + ' دقیقه</div>' +
          '<h2 class="title">' + esc(p.title) + '</h2>' +
          '<p class="subtitle">' + esc(p.fields?.subtitle || p.fields?.abstract || '') + '</p>' +
          '<div>' + (p.tags || []).map(t => '<span class="tag">#' + esc(t) + '</span>').join('') + '</div>' +
        '</div>';
      });
      document.getElementById('app').innerHTML = html;
    }

    function renderPost(postId) {
      const p = vault.posts.find(x => x.id === postId);
      if (!p) return renderIndex();
      const postNotes = notes.filter(n => n.postId === p.id);
      let blocksHtml = (p.contentBlocks || []).map(b => {
        if (b.type === 'h1' || b.type === 'h2' || b.type === 'heading1' || b.type === 'heading2') return '<h2>' + esc(b.content) + '</h2>';
        if (b.type === 'h3' || b.type === 'heading3') return '<h3>' + esc(b.content) + '</h3>';
        if (b.type === 'blockquote' || b.type === 'quote' || b.type === 'callout') return '<blockquote>' + esc(b.content) + '</blockquote>';
        if (b.type === 'paragraph') return '<p>' + esc(b.content) + '</p>';
        return '';
      }).join('');

      let notesHtml = postNotes.map(n =>
        '<div class="note-box"><strong>عبارت انتخابی:</strong> «' + esc(n.selectedText) + '»<br/>' +
        (n.noteText ? '<strong>یادداشت شما:</strong> ' + esc(n.noteText) : '<em>هایلایت بدون یادداشت</em>') + '</div>'
      ).join('');

      document.getElementById('app').innerHTML =
        '<button class="btn" onclick="renderIndex()" style="margin-bottom:18px">→ بازگشت به فهرست رساله‌ها</button>' +
        '<div class="meta">' + esc(p.fields?.type || 'رساله پژوهشی') + ' • ' + esc(p.authorName || 'تحریریه فولیو') + '</div>' +
        '<h1 style="font-size:28px;margin:6px 0 10px">' + esc(p.title) + '</h1>' +
        '<p class="subtitle">' + esc(p.fields?.subtitle || '') + '</p>' +
        '<hr style="border:0;border-top:1px solid var(--border);margin:20px 0" />' +
        '<div class="article-body" onmouseup="handleSelection(\\'' + esc(p.id) + '\\')">' + blocksHtml + '</div>' +
        '<hr style="border:0;border-top:1px solid var(--border);margin:28px 0" />' +
        '<h3>هایلایت‌ها و یادداشت‌های آفلاین این رساله (' + postNotes.length + ')</h3>' +
        '<p style="font-size:12px;color:var(--muted)">هر بخشی از متن بالا را انتخاب (Select) کنید تا مستقیماً به یادداشت‌های آفلاین شما افزوده شود.</p>' +
        (notesHtml || '<p style="font-size:12px;color:var(--muted)">هنوز یادداشتی برای این رساله ثبت نشده است.</p>');
    }

    function handleSelection(postId) {
      const sel = window.getSelection();
      const text = sel ? sel.toString().trim() : '';
      if (text.length < 3) return;
      const noteText = prompt('یادداشت شما برای عبارت انتخابی:\\n«' + text.slice(0, 120) + '»\\n(برای هایلایت ساده خالی بگذارید):', '');
      if (noteText === null) return;
      notes.unshift({
        id: 'note-' + Date.now(),
        postId,
        selectedText: text,
        noteText: noteText.trim(),
        createdAt: new Date().toISOString()
      });
      sel.removeAllRanges();
      saveNotes();
      renderPost(postId);
    }

    function renderNotes() {
      saveNotes();
      let html = '<h2>یادداشت‌ها و هایلایت‌های ذخیره‌شده آفلاین (' + notes.length + ')</h2>';
      if (notes.length === 0) {
        html += '<p style="color:var(--muted)">هنوز هیچ عبارت یا یادداشتی ثبت نشده است. وارد یکی از رساله‌ها شوید و بخشی از متن را انتخاب کنید.</p>';
      } else {
        notes.forEach(n => {
          const p = vault.posts.find(x => x.id === n.postId);
          html += '<div class="note-box" onclick="renderPost(\\'' + esc(n.postId) + '\\')" style="cursor:pointer">' +
            '<div class="meta">' + esc(p ? p.title : n.postId) + '</div>' +
            '<div><strong>«' + esc(n.selectedText) + '»</strong></div>' +
            (n.noteText ? '<div style="margin-top:6px">' + esc(n.noteText) + '</div>' : '') +
          '</div>';
        });
      }
      document.getElementById('app').innerHTML = html;
    }

    renderIndex();
  </script>
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="folio-offline-portable-${new Date().toISOString().slice(0, 10)}.html"`
    );
    res.send(html);
  });

  return router;
}
