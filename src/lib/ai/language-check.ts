/**
 * Deteksi ringan bahasa keluaran review AI. Dipakai untuk memicu satu retry
 * bahasa dan menandai hasil yang tetap tidak konsisten, tanpa jatuh ke aturan
 * statis hanya karena bahasa.
 */
import { canonicalReview } from './review-aliases';

export const LANGUAGE_INSTRUCTION =
  'Semua field teks wajib Bahasa Indonesia; jangan menjawab dalam bahasa Inggris. Nama file, simbol kode, dan istilah teknis boleh tetap asli.';

const ENGLISH_WORDS = [
  'the', 'this', 'that', 'and', 'should', 'because', 'could', 'when',
  'is', 'are', 'with', 'but', 'not', 'for', 'from', 'there', 'which',
  'will', 'would', 'has', 'have', 'does', 'was', 'were',
];

const INDONESIAN_WORDS = [
  'yang', 'dan', 'untuk', 'atau', 'dengan', 'tidak', 'adalah', 'bisa',
  'dari', 'pada', 'agar', 'sudah', 'belum', 'akan', 'jika', 'karena',
  'dalam', 'ini', 'itu', 'perlu', 'harus', 'masih', 'lebih', 'serta',
];

function countMatches(text: string, words: string[]): number {
  const tokens = text.toLowerCase().match(/[a-z]+/g) ?? [];
  const bag = new Map<string, number>();
  for (const token of tokens) bag.set(token, (bag.get(token) ?? 0) + 1);
  return words.reduce((sum, word) => sum + (bag.get(word) ?? 0), 0);
}

/** 'en' bila kata Inggris dominan, 'id' bila Indonesia dominan, null bila ambigu. */
export function detectLanguage(text: string): 'en' | 'id' | null {
  const english = countMatches(text, ENGLISH_WORDS);
  const indonesian = countMatches(text, INDONESIAN_WORDS);
  if (english >= 3 && english > indonesian) return 'en';
  if (indonesian >= 3 && indonesian >= english) return 'id';
  return null;
}

/** true bila summary atau deskripsi temuan didominasi kata Inggris. */
export function payloadLanguageMismatch(raw: unknown): boolean {
  const obj = canonicalReview(raw);
  const summary = typeof obj.summary === 'string' ? obj.summary : '';
  const findings = Array.isArray(obj.findings) ? obj.findings : [];
  const descriptions = findings.map((item) => {
    if (typeof item !== 'object' || item === null) return '';
    const record = item as Record<string, unknown>;
    return typeof record.description === 'string' ? record.description : '';
  });
  return [summary, ...descriptions].some((text) => detectLanguage(text) === 'en');
}
