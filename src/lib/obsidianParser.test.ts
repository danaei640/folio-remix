import { describe, it, expect } from 'vitest';
import {
  blocksToObsidianMarkdown,
  detectTextDirection,
  findAttachmentMatch,
  parseObsidianMarkdown,
  type ResolvedAttachment,
} from './obsidianParser';

describe('obsidianParser — direction, attachments, parsing & round-trip serialization', () => {
  it('detects RTL for Persian/Arabic text and LTR for English text', () => {
    expect(detectTextDirection('معماری ایرانی در دوره صفویه و قاجار')).toBe('RTL');
    expect(detectTextDirection('Architectural geometry of Persian domes')).toBe('LTR');
    expect(detectTextDirection('بررسی الگوریتم FTS5 در جستجو')).toBe('RTL');
  });

  it('resolves attachments by exact path, basename, URL-encoded path, or filename stem', () => {
    const attachments: ResolvedAttachment[] = [
      {
        originalPath: 'assets/images/Yazd Windcatcher.jpg',
        basename: 'Yazd Windcatcher.jpg',
        url: '/api/minio/folio-media-vault/sha-yazd.jpg',
        mediaAssetId: 'asset-1',
        sha256Hash: 'abc123',
        mimeType: 'image/jpeg',
      },
      {
        originalPath: 'diagram-flow.png',
        basename: 'diagram-flow.png',
        url: '/api/minio/folio-media-vault/sha-diag.png',
        mediaAssetId: 'asset-2',
      },
    ];

    expect(findAttachmentMatch('Yazd%20Windcatcher.jpg', attachments)?.mediaAssetId).toBe(
      'asset-1'
    );
    expect(findAttachmentMatch('./assets/images/Yazd Windcatcher.jpg', attachments)?.mediaAssetId).toBe(
      'asset-1'
    );
    expect(findAttachmentMatch('diagram-flow', attachments)?.mediaAssetId).toBe('asset-2');
    expect(findAttachmentMatch('missing-file.png', attachments)).toBeUndefined();
  });

  it('parses YAML frontmatter, tags, cover image, and inline Dataview properties', () => {
    const md = `---
title: هندسه گنبدهای آجری
type: رساله پژوهشی
readingTime: 8
tags:
  - معماری
  - "#هندسه"
cover: dome.jpg
---

[نویسنده:: دکتر رامین صادقی]
[دوره:: سلجوقی]

این پژوهش به بررسی #مقرنس و #نورپردازی در گنبدخانه‌های مرکزی می‌پردازد.
`;

    const parsed = parseObsidianMarkdown(md, 'fallback.md', [
      {
        originalPath: 'media/dome.jpg',
        basename: 'dome.jpg',
        url: '/api/minio/folio-media-vault/dome-sha.jpg',
        mimeType: 'image/jpeg',
      },
    ]);

    expect(parsed.title).toBe('هندسه گنبدهای آجری');
    expect(parsed.direction).toBe('RTL');
    expect(parsed.coverImage).toBe('/api/minio/folio-media-vault/dome-sha.jpg');
    expect(parsed.tags).toEqual(expect.arrayContaining(['معماری', 'هندسه', 'مقرنس', 'نورپردازی']));
    expect(parsed.inlineProperties['نویسنده']).toBe('دکتر رامین صادقی');
    expect(parsed.inlineProperties['دوره']).toBe('سلجوقی');
    expect(parsed.frontmatter.readingTime).toBe(8);
  });

  it('parses Obsidian callouts, Mermaid diagrams, KaTeX math blocks, code blocks, checklists, and tables', () => {
    const md = `# مستند فنی

> [!note] یادداشت آرشیوی
> این یک کادر نکته با متن فارسی است.

\`\`\`mermaid
graph LR
  A[مخزن] --> B[گراف]
\`\`\`

$$
E = mc^2
$$

\`\`\`ts
const x: number = 42;
\`\`\`

- [x] تکمیل فهرست منابع
- [ ] بازبینی نهایی

| ستون اول | ستون دوم |
| --- | --- |
| الف | ب |
`;

    const parsed = parseObsidianMarkdown(md, 'tech.md');
    const types = parsed.blocks.map((b) => b.type);

    expect(types).toContain('callout');
    expect(types).toContain('mermaid');
    expect(types).toContain('math');
    expect(types).toContain('code');
    expect(types).toContain('ul');
    expect(types).toContain('table');

    const callout = parsed.blocks.find((b) => b.type === 'callout');
    expect(callout?.calloutVariant).toBe('note');
    expect(callout?.calloutTitle).toBe('یادداشت آرشیوی');
    expect(callout?.content).toContain('این یک کادر نکته');

    const math = parsed.blocks.find((b) => b.type === 'math');
    expect(math?.content.trim()).toBe('E = mc^2');

    const code = parsed.blocks.find((b) => b.type === 'code');
    expect(code?.language).toBe('ts');
    expect(code?.content).toContain('const x: number = 42;');

    const ulBlock = parsed.blocks.find((b) => b.type === 'ul');
    expect(ulBlock?.listItems).toHaveLength(2);
    expect(ulBlock?.listItems?.[0].checked).toBe(true);
    expect(ulBlock?.listItems?.[1].checked).toBe(false);
  });

  it('groups consecutive Obsidian media embeds into a media-group block and resolves attachment URLs', () => {
    const attachments: ResolvedAttachment[] = [
      {
        originalPath: 'img/a.jpg',
        basename: 'a.jpg',
        url: '/api/minio/folio-media-vault/a.jpg',
        mimeType: 'image/jpeg',
      },
      {
        originalPath: 'img/b.jpg',
        basename: 'b.jpg',
        url: '/api/minio/folio-media-vault/b.jpg',
        mimeType: 'image/jpeg',
      },
    ];

    const md = `![[a.jpg|نمای بیرونی|600]]
![[b.jpg|نمای داخلی|600]]`;

    const parsed = parseObsidianMarkdown(md, 'gallery.md', attachments);
    const group = parsed.blocks.find((b) => b.type === 'media-group');
    expect(group).toBeDefined();
    expect(group?.mediaItems).toHaveLength(2);
    expect(group?.mediaItems?.[0].url).toBe('/api/minio/folio-media-vault/a.jpg');
    expect(group?.mediaItems?.[0].caption).toBe('نمای بیرونی');
    expect(group?.mediaItems?.[1].url).toBe('/api/minio/folio-media-vault/b.jpg');
  });

  it('round-trips structured blocks through blocksToObsidianMarkdown and parseObsidianMarkdown without losing semantics', () => {
    const originalMd = `---
title: بازگشت‌پذیری اسناد
tags: [پژوهش, تاریخ]
---

## بخش نخست

متن اصلی با ارجاع به [[رساله دیگر]] و برچسب #کاشی.

> [!tip] نکته کلیدی
> حفظ ساختار بلوک‌ها در تبدیل رفت‌وبرگشت الزامی است.

> نقل‌قول تاریخی از سفرنامه.

- مورد نخست
- مورد دوم

\`\`\`js
console.log('folio');
\`\`\`
`;

    const firstPass = parseObsidianMarkdown(originalMd, 'roundtrip.md');
    const serialized = blocksToObsidianMarkdown(
      firstPass.title,
      firstPass.blocks,
      { type: 'مقاله' },
      firstPass.tags
    );
    const secondPass = parseObsidianMarkdown(serialized, 'roundtrip.md');

    expect(secondPass.title).toBe(firstPass.title);
    expect(secondPass.tags).toEqual(expect.arrayContaining(['پژوهش', 'تاریخ', 'کاشی']));
    expect(secondPass.blocks.some((b) => b.type === 'h2' && b.content.includes('بخش نخست'))).toBe(
      true
    );
    expect(
      secondPass.blocks.some((b) => b.type === 'paragraph' && b.content.includes('[[رساله دیگر]]'))
    ).toBe(true);
    expect(
      secondPass.blocks.some(
        (b) => b.type === 'callout' && b.calloutVariant === 'tip' && b.calloutTitle === 'نکته کلیدی'
      )
    ).toBe(true);
    expect(
      secondPass.blocks.some((b) => b.type === 'blockquote' && b.content.includes('سفرنامه'))
    ).toBe(true);
    expect(
      secondPass.blocks.some((b) => b.type === 'code' && b.content.includes("console.log('folio')"))
    ).toBe(true);
  });
});
