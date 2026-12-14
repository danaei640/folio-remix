import faDictionary from '../locales/fa.json';

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

/**
 * Converts any English/Arabic numerals in a string or number to Persian numerals (۰-۹).
 */
export function toPersianDigits(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  return str
    .replace(/[0-9]/g, (d) => PERSIAN_DIGITS[Number(d)] ?? d)
    .replace(/[٠-٩]/g, (d) => PERSIAN_DIGITS[d.charCodeAt(0) - 0x0660] ?? d);
}

/**
 * Formats a number with locale grouping and Persian digits.
 */
export function formatPersianNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return toPersianDigits(0);
  try {
    return new Intl.NumberFormat('fa-IR').format(value);
  } catch {
    return toPersianDigits(value);
  }
}

type TranslationKey = keyof typeof faDictionary | string;

/**
 * Looks up a translation string by English key from src/locales/fa.json
 * and interpolates {param} placeholders while converting numbers to Persian digits.
 */
export function t(
  key: TranslationKey,
  params?: Record<string, string | number | null | undefined>
): string {
  const dict = faDictionary as Record<string, string>;
  let template = dict[key] ?? key;

  if (params) {
    for (const [paramKey, paramVal] of Object.entries(params)) {
      const formattedVal =
        typeof paramVal === 'number'
          ? toPersianDigits(paramVal)
          : toPersianDigits(paramVal ?? '');
      template = template.replace(new RegExp(`\\{${paramKey}\\}`, 'g'), formattedVal);
    }
  }

  return toPersianDigits(template);
}
