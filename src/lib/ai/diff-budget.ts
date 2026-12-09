/**
 * Penyusun diff berbudget untuk pre-review AI. Memotong hanya di batas
 * file/hunk dan tidak pernah di tengah baris. Dipisah dari pre-review.ts agar
 * bisa diuji tanpa memuat modul server-only.
 */

export interface DiffBudgetResult {
  text: string;
  filesIncluded: string[];
  filesSkipped: string[];
  filesTotal: number;
  diffTruncated: boolean;
}

export const DEFAULT_DIFF_PER_FILE = 12_000;
export const DEFAULT_DIFF_TOTAL = 60_000;

const FILE_HEADER = /^diff --git a\/(.+?) b\/(.+)$/;
const HUNK_HEADER = /^@@ /;

interface FileBlock {
  name: string;
  lines: string[];
}

function splitFiles(diff: string): FileBlock[] {
  const blocks: FileBlock[] = [];
  let current: FileBlock | null = null;
  for (const line of diff.split('\n')) {
    const header = line.match(FILE_HEADER);
    if (header) {
      current = { name: header[2] || header[1], lines: [line] };
      blocks.push(current);
      continue;
    }
    if (current) {
      current.lines.push(line);
    }
  }
  if (blocks.length === 0) {
    return [{ name: 'kode', lines: diff.split('\n') }];
  }
  return blocks;
}

/** Potong daftar baris pada batas hunk terakhir; bila tidak ada, pada baris utuh. */
function cutAtBoundary(lines: string[], limit: number): string[] {
  const kept: string[] = [];
  let size = 0;
  let lastHunkIndex = -1;
  for (let i = 0; i < lines.length; i++) {
    const lineSize = lines[i].length + 1;
    if (size + lineSize > limit) break;
    kept.push(lines[i]);
    size += lineSize;
    if (HUNK_HEADER.test(lines[i])) lastHunkIndex = kept.length - 1;
  }
  if (lastHunkIndex > 0) return kept.slice(0, lastHunkIndex);
  return kept;
}

export function buildDiffBudget(
  diff: string,
  perFile = DEFAULT_DIFF_PER_FILE,
  total = DEFAULT_DIFF_TOTAL,
): DiffBudgetResult {
  const blocks = splitFiles(diff);
  const included: string[] = [];
  const skipped: string[] = [];
  const parts: string[] = [];
  let used = 0;
  let truncated = false;

  for (const block of blocks) {
    const blockText = block.lines.join('\n');
    const blockSize = blockText.length + 1;
    if (used + Math.min(blockSize, perFile) > total) {
      skipped.push(block.name);
      truncated = true;
      continue;
    }
    if (blockSize > perFile) {
      const kept = cutAtBoundary(block.lines, perFile);
      parts.push(`${kept.join('\n')}\n... [${block.name} dipotong pada batas hunk] ...`);
      used += kept.join('\n').length + 1;
      included.push(block.name);
      truncated = true;
      continue;
    }
    parts.push(blockText);
    used += blockSize;
    included.push(block.name);
  }

  return {
    text: parts.join('\n'),
    filesIncluded: included,
    filesSkipped: skipped,
    filesTotal: blocks.length,
    diffTruncated: truncated,
  };
}
