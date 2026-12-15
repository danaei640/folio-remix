import { t, toPersianDigits } from '../../lib/i18n';

/**
 * LAYER 2 (LOGIC / DOMAIN) — PURE FORMATTERS & MEDIA CLASSIFIERS
 */

export function inferMimeTypeFromName(filename: string, fallbackType?: string): string {
  if (fallbackType && fallbackType.trim()) return fallbackType;
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'svg') return 'image/svg+xml';
  if (ext === 'mp4') return 'video/mp4';
  if (ext === 'webm') return 'video/webm';
  if (ext === 'mp3') return 'audio/mpeg';
  return 'image/jpeg';
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes === 0) return `${toPersianDigits(0)} ${t('units.bytes')}`;
  const k = 1024;
  const unitKeys = ['units.bytes', 'units.kb', 'units.mb', 'units.gb'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  const val = parseFloat((bytes / Math.pow(k, i)).toFixed(1));
  return `${toPersianDigits(val)} ${t(unitKeys[i] || 'units.bytes')}`;
}

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    const formatted = d.toLocaleDateString('fa-IR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    return toPersianDigits(formatted);
  } catch {
    return toPersianDigits(iso);
  }
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    const dateFormatted = d.toLocaleDateString('fa-IR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    const timeFormatted = d.toLocaleTimeString('fa-IR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return `${toPersianDigits(dateFormatted)}، ساعت ${toPersianDigits(timeFormatted)}`;
  } catch {
    return toPersianDigits(iso);
  }
}

export function isVideoMedia(mimeType?: string, url?: string): boolean {
  if (mimeType && mimeType.startsWith('video/')) return true;
  if (url && /\.(mp4|webm|mov)$/i.test(url)) return true;
  return false;
}

export function isAudioMedia(mimeType?: string, url?: string): boolean {
  if (mimeType && mimeType.startsWith('audio/')) return true;
  if (url && /\.(mp3|wav|ogg)$/i.test(url)) return true;
  return false;
}
