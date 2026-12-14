import type {
  CalloutVariant,
  MediaGroupItem,
  PlateBlock,
  PostFieldValueMap,
  TextDirection,
} from '../types/folio';
import { inferMimeTypeFromName } from './utils';

export interface ResolvedAttachment {
  originalPath: string;
  basename: string;
  url: string;
  mediaAssetId?: string;
  sha256Hash?: string;
  mimeType?: string;
}

export interface ParsedObsidianDocument {
  title: string;
  frontmatter: Record<string, string | number | string[]>;
  tags: string[];
  inlineProperties: Record<string, string>;
  blocks: PlateBlock[];
  coverImage: string | null;
  direction: TextDirection;
}

function makeBlockId(prefix = 'blk'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}-${Date.now().toString(36).slice(-4)}`;
}

/**
 * Detects if a string contains predominantly RTL characters (Arabic, Persian, Hebrew)
 */
export function detectTextDirection(text: string): TextDirection {
  const rtlRegex = /[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/g;
  const ltrRegex = /[A-Za-z]/g;
  const rtlMatches = (text.match(rtlRegex) || []).length;
  const ltrMatches = (text.match(ltrRegex) || []).length;
  if (rtlMatches > 0 && rtlMatches > ltrMatches * 0.35) {
    return 'RTL';
  }
  return 'LTR';
}

function normalizePathKey(p: string): string {
  try {
    return decodeURIComponent(p)
      .trim()
      .replace(/\\/g, '/')
      .replace(/^(\.\/|\/)+/, '')
      .split('#')[0]
      .split('?')[0]
      .toLowerCase();
  } catch {
    return p
      .trim()
      .replace(/\\/g, '/')
      .replace(/^(\.\/|\/)+/, '')
      .split('#')[0]
      .split('?')[0]
      .toLowerCase();
  }
}

function stripExtension(name: string): string {
  return name.replace(/\.[^/.]+$/, '');
}

/**
 * Finds a matching uploaded attachment from an Obsidian target path or filename
 */
export function findAttachmentMatch(
  rawTarget: string,
  attachments: ResolvedAttachment[]
): ResolvedAttachment | undefined {
  if (!rawTarget || attachments.length === 0) return undefined;
  const normTarget = normalizePathKey(rawTarget);
  const targetBase = normTarget.split('/').pop() || normTarget;
  const targetStem = stripExtension(targetBase);

  return attachments.find((a) => {
    const normOrig = normalizePathKey(a.originalPath);
    const normBase = normalizePathKey(a.basename);
    const normStem = stripExtension(normBase);
    return (
      normOrig === normTarget ||
      normOrig.endsWith(`/${normTarget}`) ||
      normBase === targetBase ||
      (targetStem.length > 1 && normStem === targetStem)
    );
  });
}

const MEDIA_EXTENSION_REGEX =
  /\.(png|jpe?g|webp|gif|svg|avif|bmp|ico|tiff?|heic|mp4|webm|mov|m4v|ogv|ogg|mkv|avi|mp3|wav|m4a|flac|aac|pdf)$/i;

/**
 * Parses a line that contains one or more standalone Obsidian media embeds
 * `![[file.jpg|Caption|400]]` or Markdown media embeds `![Caption](path/to/file.mp4)`
 */
function parseMediaItemsFromLine(
  line: string,
  attachments: ResolvedAttachment[]
): MediaGroupItem[] | null {
  const trimmed = line.trim();
  if (!trimmed || !trimmed.includes('![')) return null;

  // Test if the entire line consists ONLY of media embeds (`![[...]]` or `![...](...)`) separated by whitespace
  const embedTokenRegex = /(!\[\[[^\]]+\]\]|!\[[^\]]*\]\((?:<[^>]+>|[^)]+)\))/g;
  const remainder = trimmed.replace(embedTokenRegex, '').trim();
  if (remainder.length > 0) {
    return null;
  }

  const matches = trimmed.match(embedTokenRegex);
  if (!matches || matches.length === 0) return null;

  const items: MediaGroupItem[] = [];

  for (const token of matches) {
    // 1. Obsidian WikiEmbed: ![[target|optional_caption_or_size|optional_size]]
    if (token.startsWith('![[') && token.endsWith(']]')) {
      const inner = token.slice(3, -2);
      const parts = inner.split('|').map((s) => s.trim());
      const rawTarget = parts[0];
      // Filter out pure pixel dimensions like "400" or "400x300" when extracting caption
      const captionParts = parts.slice(1).filter((p) => !/^\d+(x\d+)?$/.test(p));
      const rawCaption = captionParts.join(' • ');

      const found = findAttachmentMatch(rawTarget, attachments);
      const isKnownMediaExt = MEDIA_EXTENSION_REGEX.test(rawTarget.split('#')[0]);
      const basename =
        (rawTarget.split('/').pop() || rawTarget).split('#')[0] || rawTarget;

      // Accept if matched in uploaded folder attachments OR has media extension OR any attachment embeds in Obsidian
      if (found || isKnownMediaExt || attachments.length > 0) {
        items.push({
          id: makeBlockId('med'),
          mediaAssetId: found?.mediaAssetId,
          url: found ? found.url : rawTarget,
          caption:
            rawCaption ||
            stripExtension(found?.basename || basename).replace(/[-_]/g, ' '),
          alt: rawCaption || found?.basename || basename,
          originalName: found?.basename || basename,
          sha256Hash: found?.sha256Hash,
          mimeType:
            found?.mimeType || inferMimeTypeFromName(found?.basename || basename, 'image/jpeg'),
        });
      }
      continue;
    }

    // 2. Standard Markdown Image/Video: ![Alt](path/to/file.mp4 "Optional Title")
    const mdMatch = token.match(
      /^!\[([^\]]*)\]\((?:<([^>]+)>|([^)\s]+))(?:\s+"([^"]+)")?\)$/
    );
    if (mdMatch) {
      const alt = mdMatch[1].trim();
      const rawTarget = (mdMatch[2] || mdMatch[3] || '').trim();
      const title = mdMatch[4]?.trim();
      const found = findAttachmentMatch(rawTarget, attachments);
      const basename = rawTarget.split('/').pop() || rawTarget;

      items.push({
        id: makeBlockId('med'),
        mediaAssetId: found?.mediaAssetId,
        url: found ? found.url : rawTarget,
        caption:
          title ||
          alt ||
          stripExtension(found?.basename || basename).replace(/[-_]/g, ' '),
        alt: alt || found?.basename || basename,
        originalName: found?.basename || basename,
        sha256Hash: found?.sha256Hash,
        mimeType:
          found?.mimeType || inferMimeTypeFromName(found?.basename || basename, 'image/jpeg'),
      });
    }
  }

  return items.length > 0 ? items : null;
}

/**
 * Rewrites any inline `![[attachment]]` or `![alt](relative_path)` inside a text line
 * so that if an embed shares a line with text, its URL is resolved to the uploaded MinIO URL!
 */
function rewriteInlineMediaPaths(text: string, attachments: ResolvedAttachment[]): string {
  if (!text || attachments.length === 0) return text;

  // Rewrite ![[target|caption]] -> ![caption](resolved_url)
  let updated = text.replace(/!\[\[([^\]]+)\]\]/g, (full, inner: string) => {
    const parts = inner.split('|').map((s) => s.trim());
    const rawTarget = parts[0];
    const caption = parts.slice(1).filter((p) => !/^\d+(x\d+)?$/.test(p)).join(' ') || rawTarget;
    const found = findAttachmentMatch(rawTarget, attachments);
    if (found) {
      return `![${caption}](${found.url})`;
    }
    return full;
  });

  // Rewrite ![alt](relative_path) -> ![alt](resolved_url)
  updated = updated.replace(
    /!\[([^\]]*)\]\(([^)]+)\)/g,
    (full, alt: string, rawUrl: string) => {
      const cleanUrl = rawUrl.trim().replace(/^<|>$/g, '');
      const found = findAttachmentMatch(cleanUrl, attachments);
      if (found) {
        return `![${alt || found.basename}](${found.url})`;
      }
      return full;
    }
  );

  return updated;
}

/**
 * Parses an Obsidian Markdown file (with YAML frontmatter, Callouts, Tables,
 * Math, Mermaid, WikiLinks, inline #tags, [key:: value], and consecutive media items)
 * into Folio's Plate.js AST blocks. Automatically groups consecutive media items
 * into a `media-group` block!
 */
export function parseObsidianMarkdown(
  rawMarkdown: string,
  fallbackTitle = 'Untitled Note',
  attachments: ResolvedAttachment[] = []
): ParsedObsidianDocument {
  const normalized = rawMarkdown.replace(/\r\n/g, '\n');
  let body = normalized;
  const frontmatter: Record<string, string | number | string[]> = {};
  const tagsSet = new Set<string>();
  const inlineProperties: Record<string, string> = {};

  // 1. Parse YAML Frontmatter if present
  if (normalized.startsWith('---\n')) {
    const endIdx = normalized.indexOf('\n---\n', 4);
    if (endIdx !== -1) {
      const yamlRaw = normalized.slice(4, endIdx);
      body = normalized.slice(endIdx + 5);
      const yamlLines = yamlRaw.split('\n');
      let currentArrayKey: string | null = null;
      for (const yLine of yamlLines) {
        const listMatch = yLine.match(/^\s*-\s+(.+)$/);
        if (listMatch && currentArrayKey) {
          const prev = frontmatter[currentArrayKey];
          const val = listMatch[1].trim().replace(/^["']|["']$/g, '');
          if (Array.isArray(prev)) {
            prev.push(val);
          } else {
            frontmatter[currentArrayKey] = [val];
          }
          if (currentArrayKey === 'tags') tagsSet.add(val.replace(/^#/, ''));
          continue;
        }
        const kvMatch = yLine.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
        if (kvMatch) {
          const key = kvMatch[1].trim();
          const rawVal = kvMatch[2].trim();
          if (!rawVal) {
            currentArrayKey = key;
            frontmatter[key] = [];
          } else if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
            currentArrayKey = null;
            const items = rawVal
              .slice(1, -1)
              .split(',')
              .map((s) => s.trim().replace(/^["']|["']$/g, ''))
              .filter(Boolean);
            frontmatter[key] = items;
            if (key === 'tags') items.forEach((t) => tagsSet.add(t.replace(/^#/, '')));
          } else {
            currentArrayKey = null;
            const cleanVal = rawVal.replace(/^["']|["']$/g, '');
            const numVal = Number(cleanVal);
            frontmatter[key] =
              !Number.isNaN(numVal) && cleanVal !== '' && /^-?\d+(\.\d+)?$/.test(cleanVal)
                ? numVal
                : cleanVal;
          }
        }
      }
    }
  }

  // 2. Extract inline Obsidian properties [key:: value] and #hashtags from body
  const inlinePropRegex = /\[([A-Za-z0-9_\u0600-\u06FF\u200C-]+)::\s*([^\]]+)\]/g;
  let propMatch: RegExpExecArray | null;
  while ((propMatch = inlinePropRegex.exec(body)) !== null) {
    inlineProperties[propMatch[1].trim()] = propMatch[2].trim();
  }

  const hashtagRegex = /(?:^|\s)#([A-Za-z0-9_\u0600-\u06FF\u200C/-]+)/g;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = hashtagRegex.exec(body)) !== null) {
    const cleaned = tagMatch[1].replace(/[.,;:!?،؛]+$/, '').trim();
    if (cleaned) tagsSet.add(cleaned);
  }

  // 3. Parse body lines into intermediate blocks
  const lines = body.split('\n');
  const rawBlocks: PlateBlock[] = [];
  let extractedTitle = typeof frontmatter.title === 'string' ? frontmatter.title : '';
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Check for standalone media line(s) — auto-grouped into a 4-cell Media Group if 2+ items!
    const mediaItemsOnLine = parseMediaItemsFromLine(trimmed, attachments);
    if (mediaItemsOnLine) {
      const consecutiveMedia: MediaGroupItem[] = [...mediaItemsOnLine];
      let j = i + 1;
      while (j < lines.length) {
        const nextTrimmed = lines[j].trim();
        if (!nextTrimmed) {
          if (j + 1 < lines.length) {
            const afterBlank = parseMediaItemsFromLine(lines[j + 1].trim(), attachments);
            if (afterBlank) {
              consecutiveMedia.push(...afterBlank);
              j += 2;
              continue;
            }
          }
          break;
        }
        const nextMedia = parseMediaItemsFromLine(nextTrimmed, attachments);
        if (nextMedia) {
          consecutiveMedia.push(...nextMedia);
          j++;
        } else {
          break;
        }
      }

      if (consecutiveMedia.length >= 2) {
        rawBlocks.push({
          id: makeBlockId('mgrp'),
          type: 'media-group',
          content: `${consecutiveMedia.length} media attachments`,
          mediaItems: consecutiveMedia,
        });
      } else {
        const single = consecutiveMedia[0];
        rawBlocks.push({
          id: makeBlockId('med'),
          type: 'media',
          content: single.caption,
          mediaUrl: single.url,
          mediaCaption: single.caption,
          mediaAlt: single.alt,
          mediaAssetId: single.mediaAssetId,
          mediaWidth: 100,
          mediaAlign: 'center',
        });
      }
      i = j;
      continue;
    }

    // Fenced code or Mermaid block ```lang or ~~~lang
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      const fence = trimmed.slice(0, 3);
      const lang = trimmed.slice(3).trim().toLowerCase();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence)) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing fence
      if (lang === 'mermaid') {
        rawBlocks.push({
          id: makeBlockId('mmd'),
          type: 'mermaid',
          content: codeLines.join('\n'),
        });
      } else {
        rawBlocks.push({
          id: makeBlockId('code'),
          type: 'code',
          language: lang || 'typescript',
          content: codeLines.join('\n'),
        });
      }
      continue;
    }

    // KaTeX Math block $$ ... $$
    if (trimmed.startsWith('$$')) {
      if (trimmed.endsWith('$$') && trimmed.length > 4) {
        rawBlocks.push({
          id: makeBlockId('math'),
          type: 'math',
          content: trimmed.slice(2, -2).trim(),
        });
        i++;
        continue;
      }
      const mathLines: string[] = [];
      if (trimmed.length > 2) mathLines.push(trimmed.slice(2));
      i++;
      while (i < lines.length && !lines[i].trim().endsWith('$$')) {
        mathLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) {
        const last = lines[i].trim().slice(0, -2).trim();
        if (last) mathLines.push(last);
        i++;
      }
      rawBlocks.push({
        id: makeBlockId('math'),
        type: 'math',
        content: mathLines.join('\n').trim(),
      });
      continue;
    }

    // Horizontal Divider
    if (/^(---|\*\*\*|___)$/.test(trimmed)) {
      rawBlocks.push({
        id: makeBlockId('div'),
        type: 'divider',
        content: '',
      });
      i++;
      continue;
    }

    // Headings H1..H6
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4 | 5 | 6;
      const text = rewriteInlineMediaPaths(headingMatch[2].trim(), attachments);
      if (level === 1 && !extractedTitle && rawBlocks.length === 0) {
        extractedTitle = text;
        i++;
        continue;
      }
      rawBlocks.push({
        id: makeBlockId(`h${level}`),
        type: `h${level}`,
        content: text,
        direction: detectTextDirection(text),
      });
      i++;
      continue;
    }

    // Obsidian Callout `> [!NOTE] Optional Title` or Standard Blockquote `> ...`
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      const firstLine = quoteLines[0] || '';
      const calloutMatch = firstLine.match(/^\[!([A-Za-z]+)\][+-]?\s*(.*)$/);
      if (calloutMatch) {
        const rawType = calloutMatch[1].toLowerCase();
        const variantMap: Record<string, CalloutVariant> = {
          note: 'note',
          abstract: 'info',
          summary: 'info',
          tldr: 'info',
          info: 'info',
          todo: 'info',
          tip: 'tip',
          hint: 'tip',
          important: 'tip',
          success: 'success',
          check: 'success',
          done: 'success',
          question: 'info',
          help: 'info',
          faq: 'info',
          warning: 'warning',
          caution: 'warning',
          attention: 'warning',
          failure: 'danger',
          fail: 'danger',
          missing: 'danger',
          danger: 'danger',
          error: 'danger',
          bug: 'bug',
          example: 'example',
          quote: 'quote',
          cite: 'quote',
        };
        const variant: CalloutVariant = variantMap[rawType] || 'note';
        const calloutTitle =
          calloutMatch[2].trim() || rawType.charAt(0).toUpperCase() + rawType.slice(1);
        const calloutBody = rewriteInlineMediaPaths(
          quoteLines.slice(1).join('\n').trim() || calloutTitle,
          attachments
        );
        rawBlocks.push({
          id: makeBlockId('cal'),
          type: 'callout',
          calloutVariant: variant,
          calloutTitle,
          content: calloutBody,
          direction: detectTextDirection(calloutBody),
        });
      } else {
        const quoteText = rewriteInlineMediaPaths(quoteLines.join('\n').trim(), attachments);
        rawBlocks.push({
          id: makeBlockId('bq'),
          type: 'blockquote',
          content: quoteText,
          direction: detectTextDirection(quoteText),
        });
      }
      continue;
    }

    // Markdown Table `| Col 1 | Col 2 |`
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const tableRows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const rowStr = lines[i].trim();
        if (/^\|[\s:-]+\|$/.test(rowStr.replace(/\|/g, '|'))) {
          const cells = rowStr
            .slice(1, -1)
            .split('|')
            .map((c) => c.trim());
          if (cells.every((c) => /^:?-+:?$/.test(c))) {
            i++;
            continue;
          }
        }
        const cells = rowStr
          .slice(1, -1)
          .split('|')
          .map((c) => c.trim());
        tableRows.push(cells);
        i++;
      }
      if (tableRows.length > 0) {
        rawBlocks.push({
          id: makeBlockId('tbl'),
          type: 'table',
          content: '',
          tableRows,
        });
      }
      continue;
    }

    // Unordered List `- item` or `* item` (supports task list `- [x] item`)
    if (/^[-*+]\s+/.test(trimmed)) {
      const listItems: { text: string; checked?: boolean }[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        const itemRaw = rewriteInlineMediaPaths(
          lines[i].trim().replace(/^[-*+]\s+/, ''),
          attachments
        );
        const taskMatch = itemRaw.match(/^\[([ xX])\]\s+(.+)$/);
        if (taskMatch) {
          listItems.push({
            checked: taskMatch[1].toLowerCase() === 'x',
            text: taskMatch[2],
          });
        } else {
          listItems.push({ text: itemRaw });
        }
        i++;
      }
      rawBlocks.push({
        id: makeBlockId('ul'),
        type: 'ul',
        content: listItems.map((li) => li.text).join('\n'),
        listItems,
      });
      continue;
    }

    // Ordered List `1. item`
    if (/^\d+\.\s+/.test(trimmed)) {
      const listItems: { text: string }[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        listItems.push({
          text: rewriteInlineMediaPaths(
            lines[i].trim().replace(/^\d+\.\s+/, ''),
            attachments
          ),
        });
        i++;
      }
      rawBlocks.push({
        id: makeBlockId('ol'),
        type: 'ol',
        content: listItems.map((li) => li.text).join('\n'),
        listItems,
      });
      continue;
    }

    // Standard Paragraph (collect consecutive non-special lines)
    const paraLines: string[] = [rewriteInlineMediaPaths(trimmed, attachments)];
    i++;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (
        !next ||
        next.startsWith('#') ||
        next.startsWith('>') ||
        next.startsWith('```') ||
        next.startsWith('~~~') ||
        next.startsWith('$$') ||
        next.startsWith('|') ||
        /^[-*+]\s+/.test(next) ||
        /^\d+\.\s+/.test(next) ||
        /^(---|\*\*\*|___)$/.test(next) ||
        parseMediaItemsFromLine(next, attachments) !== null
      ) {
        break;
      }
      paraLines.push(rewriteInlineMediaPaths(next, attachments));
      i++;
    }
    const paraContent = paraLines.join(' ');
    rawBlocks.push({
      id: makeBlockId('p'),
      type: 'paragraph',
      content: paraContent,
      direction: detectTextDirection(paraContent),
    });
  }

  const finalTitle =
    extractedTitle ||
    fallbackTitle.replace(/\.md$/i, '').replace(/[-_]/g, ' ');

  // Determine cover image from frontmatter or first image attachment
  let coverImage: string | null = null;
  if (typeof frontmatter.cover === 'string') {
    const matchedCover = findAttachmentMatch(String(frontmatter.cover), attachments);
    coverImage = matchedCover ? matchedCover.url : String(frontmatter.cover);
  }
  if (!coverImage) {
    for (const blk of rawBlocks) {
      if (blk.type === 'media' && blk.mediaUrl) {
        coverImage = blk.mediaUrl;
        break;
      }
      if (blk.type === 'media-group' && blk.mediaItems && blk.mediaItems.length > 0) {
        coverImage = blk.mediaItems[0].url;
        break;
      }
    }
  }

  const docDirection = detectTextDirection(body);

  return {
    title: finalTitle,
    frontmatter,
    tags: Array.from(tagsSet),
    inlineProperties,
    blocks:
      rawBlocks.length > 0
        ? rawBlocks
        : [
            {
              id: makeBlockId('p'),
              type: 'paragraph',
              content: '',
              direction: 'LTR',
            },
          ],
    coverImage,
    direction: docDirection,
  };
}

/**
 * Serializes Folio's Plate.js AST blocks + dynamic fields back to valid Obsidian Markdown
 */
export function blocksToObsidianMarkdown(
  title: string,
  blocks: PlateBlock[],
  fields: PostFieldValueMap = {},
  tags: string[] = []
): string {
  const yamlLines: string[] = ['---', `title: "${title.replace(/"/g, '\\"')}"`];
  const orderedCanonicalKeys = [
    'subtitle',
    'type',
    'subSubtitle',
    'abstract',
    'resources',
    'readingTime',
    'issueDate',
    'issueNumber',
  ];
  const emittedKeys = new Set<string>(['description']);

  for (const key of orderedCanonicalKeys) {
    const val =
      key === 'abstract'
        ? fields.abstract || fields.description
        : fields[key];
    if (val !== null && val !== undefined && val !== '') {
      emittedKeys.add(key);
      if (typeof val === 'number') {
        yamlLines.push(`${key}: ${val}`);
      } else {
        yamlLines.push(`${key}: "${String(val).replace(/"/g, '\\"')}"`);
      }
    }
  }

  for (const [k, v] of Object.entries(fields)) {
    if (emittedKeys.has(k)) continue;
    if (v !== null && v !== undefined && v !== '') {
      if (typeof v === 'number') {
        yamlLines.push(`${k}: ${v}`);
      } else {
        yamlLines.push(`${k}: "${String(v).replace(/"/g, '\\"')}"`);
      }
    }
  }
  if (tags.length > 0) {
    yamlLines.push(`tags: [${tags.map((t) => `"${t}"`).join(', ')}]`);
  }
  yamlLines.push('---\n');

  const bodyParts: string[] = [`# ${title}`];

  for (const block of blocks) {
    switch (block.type) {
      case 'h1':
        bodyParts.push(`# ${block.content}`);
        break;
      case 'h2':
        bodyParts.push(`## ${block.content}`);
        break;
      case 'h3':
        bodyParts.push(`### ${block.content}`);
        break;
      case 'h4':
        bodyParts.push(`#### ${block.content}`);
        break;
      case 'h5':
        bodyParts.push(`##### ${block.content}`);
        break;
      case 'h6':
        bodyParts.push(`###### ${block.content}`);
        break;
      case 'blockquote':
        bodyParts.push(
          block.content
            .split('\n')
            .map((l) => `> ${l}`)
            .join('\n')
        );
        break;
      case 'callout': {
        const tag = (block.calloutVariant || 'note').toUpperCase();
        const header = `> [!${tag}] ${block.calloutTitle || ''}`.trim();
        const lines = block.content
          .split('\n')
          .map((l) => `> ${l}`)
          .join('\n');
        bodyParts.push(`${header}\n${lines}`);
        break;
      }
      case 'code':
        bodyParts.push(`\`\`\`${block.language || ''}\n${block.content}\n\`\`\``);
        break;
      case 'mermaid':
        bodyParts.push(`\`\`\`mermaid\n${block.content}\n\`\`\``);
        break;
      case 'math':
        bodyParts.push(`$$\n${block.content}\n$$`);
        break;
      case 'media':
        bodyParts.push(`![${block.mediaCaption || block.content || 'Media'}](${block.mediaUrl || ''})`);
        break;
      case 'media-group':
        if (block.mediaItems && block.mediaItems.length > 0) {
          bodyParts.push(
            block.mediaItems
              .map((item) => `![${item.caption || item.alt || 'Media'}](${item.url})`)
              .join('\n')
          );
        }
        break;
      case 'table':
        if (block.tableRows && block.tableRows.length > 0) {
          const header = `| ${block.tableRows[0].join(' | ')} |`;
          const sep = `| ${block.tableRows[0].map(() => '---').join(' | ')} |`;
          const rest = block.tableRows
            .slice(1)
            .map((r) => `| ${r.join(' | ')} |`)
            .join('\n');
          bodyParts.push([header, sep, rest].filter(Boolean).join('\n'));
        }
        break;
      case 'ul':
        if (block.listItems && block.listItems.length > 0) {
          bodyParts.push(
            block.listItems
              .map((li) =>
                typeof li.checked === 'boolean'
                  ? `- [${li.checked ? 'x' : ' '}] ${li.text}`
                  : `- ${li.text}`
              )
              .join('\n')
          );
        } else {
          bodyParts.push(
            block.content
              .split('\n')
              .map((l) => `- ${l}`)
              .join('\n')
          );
        }
        break;
      case 'ol':
        if (block.listItems && block.listItems.length > 0) {
          bodyParts.push(block.listItems.map((li, idx) => `${idx + 1}. ${li.text}`).join('\n'));
        } else {
          bodyParts.push(
            block.content
              .split('\n')
              .map((l, idx) => `${idx + 1}. ${l}`)
              .join('\n')
          );
        }
        break;
      case 'divider':
        bodyParts.push('---');
        break;
      default:
        bodyParts.push(block.content);
        break;
    }
  }

  return `${yamlLines.join('\n')}\n${bodyParts.join('\n\n')}\n`;
}
