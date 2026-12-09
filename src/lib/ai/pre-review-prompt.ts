import type { PreReviewInput } from './pre-review-types';
import type { DiffBudgetResult } from './diff-budget';
import { LANGUAGE_INSTRUCTION } from './language-check';

/**
 * Prompt pre-review yang selalu menyebut kata "json" agar provider
 * OpenAI-compatible tidak menolak response_format json_object.
 */
export function buildPreReviewPrompt(input: PreReviewInput, budget: DiffBudgetResult): string {
  const included = budget.filesIncluded.length > 0 ? budget.filesIncluded.join(', ') : 'tidak ada';
  const skipped = budget.filesSkipped.length > 0 ? budget.filesSkipped.join(', ') : 'tidak ada';
  const cutNote = budget.diffTruncated
    ? `Diff dipotong: ${budget.filesIncluded.length} dari ${budget.filesTotal} file, sisanya tidak dianalisis. File dianalisis: ${included}. File dilewati: ${skipped}.`
    : `Semua ${budget.filesTotal} file dianalisis: ${included}.`;

  return `Bahasa Pemrograman: ${input.language || 'TypeScript/JavaScript'}
Konteks Tambahan: ${input.context || 'Perubahan kode branch sebelum MR'}

Catatan cakupan diff:
${cutNote}

Kode atau Git Diff untuk di-review:
"""
${budget.text}
"""

Balas hanya dengan JSON valid (format json) sesuai skema, tanpa prosa, tanpa backtick, dan tanpa teks lain di luar objek json.

${LANGUAGE_INSTRUCTION}`;
}
