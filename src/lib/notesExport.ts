import { ReaderNoteRecord } from '../types/folio';
import { formatDateTime } from './utils';
import { toPersianDigits, t } from './i18n';

export interface NotesExportOptions {
  postTitle: string;
  notes: ReaderNoteRecord[];
  postSubtitle?: string;
  authorName?: string;
  issueDate?: string;
}

function sanitizeFilename(name: string): string {
  return name
    .trim()
    .replace(/[\\/:*?"<>|]/g, '-')
    .replace(/\s+/g, '_')
    .slice(0, 60);
}

/**
 * Exports user notes on a post as a clean Markdown (.md) document and triggers download.
 */
export function exportNotesToMarkdown({
  postTitle,
  notes,
  postSubtitle,
  authorName,
  issueDate,
}: NotesExportOptions): void {
  if (!notes || notes.length === 0) {
    alert(t('reader.notes.export_empty'));
    return;
  }

  const exportDateStr = formatDateTime(new Date().toISOString());
  const lines: string[] = [
    `# یادداشت‌های مطالعه: ${postTitle}`,
    '',
    `> **نشریه هنر، تاریخ و فرهنگ فولیو (Folio)**`,
    postSubtitle ? `> *${postSubtitle}*` : '',
    authorName ? `> پدیدآور: ${authorName}` : '',
    issueDate ? `> تاریخ انتشار: ${toPersianDigits(issueDate)}` : '',
    `> تاریخ خروجی: ${exportDateStr}`,
    `> تعداد یادداشت‌ها: ${toPersianDigits(notes.length)}`,
    '',
    '---',
    '',
    '## فهرست یادداشت‌ها و حاشیه‌نویسی‌ها',
    '',
  ].filter(Boolean);

  notes.forEach((note, index) => {
    lines.push(`### یادداشت ${toPersianDigits(index + 1)}`);
    lines.push('');
    lines.push(`> «${note.selectedText.trim()}»`);
    lines.push('');
    if (note.noteText && note.noteText.trim().length > 0) {
      lines.push('**یادداشت شخصی شما:**');
      lines.push('');
      lines.push(note.noteText.trim());
      lines.push('');
    }
    lines.push(`- **تاریخ و زمان ثبت:** ${formatDateTime(note.createdAt)}`);
    if (note.postTitle && note.postTitle !== postTitle) {
      lines.push(`- **رساله:** ${note.postTitle}`);
    }
    lines.push('');
    lines.push('---');
    lines.push('');
  });

  lines.push('');
  lines.push(`*خروجی خودکار یادداشت‌های شخصی از نشریه فولیو — ${exportDateStr}*`);

  const markdownContent = lines.join('\n');
  const blob = new Blob([markdownContent], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `یادداشت‌های_${sanitizeFilename(postTitle)}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Exports user notes on a post to PDF using native high-fidelity printing.
 * Visual design matches the exact layout, colors, typography, blockquote styling,
 * handwritten note box, and exact date & time seen in the side sheet UI, but wider.
 */
export function exportNotesToPdf({
  postTitle,
  notes,
  postSubtitle,
  authorName,
  issueDate,
}: NotesExportOptions): void {
  if (!notes || notes.length === 0) {
    alert(t('reader.notes.export_empty'));
    return;
  }

  const exportDateStr = formatDateTime(new Date().toISOString());
  const origin = window.location.origin;

  // Build Note Cards HTML mirroring the side sheet UI with wide layout
  const notesCardsHtml = notes
    .map((note, index) => {
      const noteNum = toPersianDigits(index + 1);
      const totalNotes = toPersianDigits(notes.length);
      const noteTitle = note.postTitle || postTitle;
      const createdAtStr = formatDateTime(note.createdAt);
      const escapedQuote = note.selectedText
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      const hasNoteText = Boolean(note.noteText && note.noteText.trim().length > 0);
      const escapedNoteText = hasNoteText
        ? (note.noteText || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
        : '';

      return `
      <div class="note-card">
        <div class="note-card-header">
          <div class="note-post-title">${toPersianDigits(noteTitle)}</div>
          <span class="note-badge">یادداشت ${noteNum} از ${totalNotes}</span>
        </div>

        <blockquote class="note-quote">
          «${toPersianDigits(escapedQuote)}»
        </blockquote>

        ${
          hasNoteText
            ? `
        <div class="note-comment-box">
          <div class="note-comment-header">
            <svg class="note-comment-icon" viewBox="0 0 24 24" fill="none" stroke="#1E40AF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>
              <path d="M8 12h8"/>
              <path d="M8 8h8"/>
            </svg>
            <span>یادداشت شخصی شما:</span>
          </div>
          <div class="note-comment-text">${toPersianDigits(escapedNoteText)}</div>
        </div>
        `
            : ''
        }

        <div class="note-card-footer">
          <div class="note-date-time">
            <svg class="note-footer-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect width="18" height="18" x="3" y="4" rx="2" ry="2"/>
              <line x1="16" x2="16" y1="2" y2="6"/>
              <line x1="8" x2="8" y1="2" y2="6"/>
              <line x1="3" x2="21" y1="10" y2="10"/>
            </svg>
            <span>تاریخ و زمان ثبت: <strong>${createdAtStr}</strong></span>
          </div>
          <div class="note-source-ref">فولیو • یادداشت‌های مطالعه</div>
        </div>
      </div>
    `;
    })
    .join('\n');

  const htmlDocument = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>یادداشت‌های مطالعه — ${postTitle}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet">
  <style>
    @font-face {
      font-family: 'Farhang';
      src: url('${origin}/Farhang2-Medium.woff2') format('woff2');
      font-weight: 500;
      font-style: normal;
    }
    @font-face {
      font-family: 'Farhang';
      src: url('${origin}/Farhang2-Bold.woff2') format('woff2');
      font-weight: 700;
      font-style: normal;
    }
    @font-face {
      font-family: 'Farhang';
      src: url('${origin}/Farhang2-ExtraBold.woff2') format('woff2');
      font-weight: 800;
      font-style: normal;
    }
    @font-face {
      font-family: 'Farhang';
      src: url('${origin}/Farhang2-Black.woff2') format('woff2');
      font-weight: 900;
      font-style: normal;
    }

    @page {
      size: A4 portrait;
      margin: 16mm 14mm 16mm 14mm;
    }

    *, *::before, *::after {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    html, body {
      margin: 0;
      padding: 0;
      background-color: #FFFFFF;
      color: #0F172A;
      font-family: 'Vazirmatn', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      direction: rtl;
      text-align: right;
      line-height: 1.6;
    }

    .document-wrapper {
      max-width: 100%;
      margin: 0 auto;
      padding: 4px 8px;
    }

    /* Masthead and Header */
    .masthead {
      border-bottom: 2px solid #1E40AF;
      padding-bottom: 14px;
      margin-bottom: 24px;
    }

    .masthead-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 10px;
    }

    .brand-tag {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background-color: #1E40AF;
      color: #FFFFFF;
      font-size: 11px;
      font-weight: 700;
      padding: 4px 10px;
      border-radius: 4px;
      letter-spacing: -0.2px;
    }

    .brand-folio-text {
      font-family: 'Farhang', 'Vazirmatn', Georgia, serif;
      font-weight: 800;
    }

    .export-date-badge {
      font-size: 11px;
      color: #64748B;
      font-weight: 500;
    }

    .monograph-title {
      font-family: 'Farhang', 'Vazirmatn', Georgia, serif;
      font-size: 22px;
      font-weight: 900;
      color: #0F172A;
      line-height: 1.35;
      margin: 0 0 8px 0;
    }

    .monograph-subtitle {
      font-family: 'Farhang', 'Vazirmatn', Georgia, serif;
      font-size: 14px;
      font-weight: 600;
      color: #475569;
      margin: 0 0 10px 0;
      line-height: 1.5;
    }

    .meta-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 14px;
      font-size: 11px;
      color: #64748B;
      padding-top: 6px;
    }

    .meta-item {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .meta-count-pill {
      background-color: #E0F2FE;
      color: #0369A1;
      font-weight: 700;
      padding: 2px 8px;
      border-radius: 9999px;
      font-size: 10.5px;
    }

    /* Note Card: Matches side sheet UI exactly, but wider */
    .note-card {
      background-color: #F8FAFC;
      border: 1px solid #E2E8F0;
      border-radius: 12px;
      padding: 18px 22px;
      margin-bottom: 20px;
      page-break-inside: avoid;
      break-inside: avoid;
      position: relative;
    }

    .note-card-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      margin-bottom: 12px;
    }

    .note-post-title {
      font-family: 'Farhang', 'Vazirmatn', Georgia, serif;
      font-size: 13.5px;
      font-weight: 700;
      color: #1E40AF;
      line-height: 1.4;
    }

    .note-badge {
      font-size: 10.5px;
      font-weight: 600;
      color: #64748B;
      background-color: #E2E8F0;
      padding: 2.5px 8px;
      border-radius: 9999px;
      white-space: nowrap;
      flex-shrink: 0;
    }

    /* Exact side sheet blockquote styling */
    .note-quote {
      border-right: 3px solid #CA8A04;
      background-color: rgba(234, 179, 8, 0.12);
      border-radius: 6px;
      padding: 12px 16px;
      font-family: 'Farhang', 'Vazirmatn', Georgia, serif;
      font-size: 13.5px;
      line-height: 1.85;
      color: #0F172A;
      margin: 10px 0 12px 0;
      font-style: normal;
    }

    /* Exact side sheet handwritten comment box */
    .note-comment-box {
      background-color: #FFFFFF;
      border: 1px solid #E2E8F0;
      border-radius: 8px;
      padding: 12px 16px;
      margin-top: 10px;
      font-size: 13px;
      color: #334155;
      line-height: 1.75;
    }

    .note-comment-header {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      font-weight: 700;
      color: #1E40AF;
      margin-bottom: 6px;
    }

    .note-comment-icon {
      width: 14px;
      height: 14px;
      flex-shrink: 0;
    }

    .note-comment-text {
      white-space: pre-wrap;
      word-break: break-word;
      font-family: 'Vazirmatn', sans-serif;
    }

    /* Exact side sheet footer with date & time */
    .note-card-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 10.5px;
      color: #64748B;
      margin-top: 14px;
      padding-top: 10px;
      border-top: 1px dashed #E2E8F0;
    }

    .note-date-time {
      display: flex;
      align-items: center;
      gap: 5px;
    }

    .note-footer-icon {
      width: 12px;
      height: 12px;
      color: #94A3B8;
    }

    .note-source-ref {
      font-weight: 500;
      color: #94A3B8;
    }

    /* Document Footer */
    .doc-footer {
      margin-top: 32px;
      padding-top: 14px;
      border-top: 1px solid #E2E8F0;
      font-size: 10px;
      color: #94A3B8;
      text-align: center;
      page-break-inside: avoid;
    }
  </style>
</head>
<body>
  <div class="document-wrapper">
    <!-- Header / Masthead -->
    <header class="masthead">
      <div class="masthead-top">
        <div class="brand-tag">
          <span class="brand-folio-text">فـولـیـو</span>
          <span>|</span>
          <span>یادداشت‌های پژوهشی</span>
        </div>
        <div class="export-date-badge">
          تاریخ خروجی: ${exportDateStr}
        </div>
      </div>

      <h1 class="monograph-title">${toPersianDigits(postTitle)}</h1>

      ${postSubtitle ? `<div class="monograph-subtitle">${toPersianDigits(postSubtitle)}</div>` : ''}

      <div class="meta-bar">
        <div class="meta-item">
          <span class="meta-count-pill">${toPersianDigits(notes.length)} یادداشت و حاشیه‌نویسی</span>
        </div>
        ${authorName ? `<div class="meta-item"><span>پدیدآور:</span> <strong>${toPersianDigits(authorName)}</strong></div>` : ''}
        ${issueDate ? `<div class="meta-item"><span>تاریخ انتشار:</span> <strong>${toPersianDigits(issueDate)}</strong></div>` : ''}
      </div>
    </header>

    <!-- Notes Cards List -->
    <main class="notes-container">
      ${notesCardsHtml}
    </main>

    <!-- Document Footer -->
    <footer class="doc-footer">
      خروجی اسناد پژوهشی و حاشیه‌نویسی‌های مطالعه نشریه فولیو (Folio Monograph Reader) • تمامی یادداشت‌ها به صورت اختصاصی برای این حساب ثبت شده‌اند.
    </footer>
  </div>
</body>
</html>`;

  // Create isolated hidden iframe to print
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.top = '-10000px';
  iframe.style.left = '-10000px';
  iframe.style.width = '1024px';
  iframe.style.height = '1000px';
  iframe.style.border = 'none';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document || iframe.contentDocument;
  if (!doc) {
    alert('امکان باز کردن پنجره چاپ پی‌دی‌اف وجود ندارد.');
    return;
  }

  doc.open();
  doc.write(htmlDocument);
  doc.close();

  const printDocument = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch (err) {
      console.error('Print failed:', err);
    } finally {
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 4000);
    }
  };

  const targetWin = iframe.contentWindow;
  if (targetWin && targetWin.document.fonts) {
    targetWin.document.fonts.ready
      .then(() => setTimeout(printDocument, 350))
      .catch(() => setTimeout(printDocument, 500));
  } else {
    setTimeout(printDocument, 500);
  }
}
