import "server-only";
import {
  EMPTY_COUNTS,
  ISSUE_KEYS,
  ISSUE_MASK_BITS,
  languageOf,
  readIssues,
  staticPenalty,
  type AfterFixTally,
  type IssueBundle,
  type IssueCounts,
  type IssueKey,
} from "./code-issues";
import { countAfterFix, lineHash, remainingAfterDeletes, type LineEvent } from "./issue-fixed";
import type { ScoreCommit, ScoreFile, SkillDetail } from "./scoring";

function parseHashes(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

/** Bitmask per baris tambahan; kosong bila data lama belum punya. */
function parseMasks(raw: string | null | undefined): number[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.map((item) => (typeof item === "number" && Number.isFinite(item) ? item : 0))
      : [];
  } catch {
    return [];
  }
}

/** Riwayat tambah/hapus per file, dipakai mendeteksi temuan yang sudah dihapus. */
function buildLineHistory(
  files: ScoreFile[],
  commitAt: Map<string, string>,
): Map<string, LineEvent[]> {
  const out = new Map<string, LineEvent[]>();
  for (const file of files) {
    const at = commitAt.get(file.sha);
    if (!at) continue;
    const key = `${file.project_id}:${file.path}`;
    const list = out.get(key) ?? [];
    list.push({
      at,
      added: parseHashes(file.added_hashes),
      deleted: parseHashes(file.deleted_hashes),
    });
    out.set(key, list);
  }
  return out;
}

/** Satu file pada periode: temuan, riwayat sidik jari, dan bitmask per baris. */
interface FileGroup {
  language: string | null;
  lines: number;
  counts: IssueCounts;
  added: Map<string, number>;
  deleted: Map<string, number>;
  occurrences: Map<IssueKey, Map<string, number>>;
  /** false bila ada baris temuan yang belum punya sidik jari/mask. */
  masked: boolean;
  /** Sidik jari diff yang sudah dihitung, supaya commit kembar tidak dobel. */
  seenAdds: Set<string>;
  seenDeletes: Set<string>;
  /** Setiap baris file, dipakai bila sidik jari tidak lengkap. */
  legacy: { bundle: IssueBundle; events: LineEvent[] }[];
}

const zeroCounts = (): IssueCounts => ({ ...EMPTY_COUNTS });

/**
 * Kelompokkan baris per file. Satu file bisa muncul di banyak commit, jadi
 * tambah/hapus dan jumlah temuan dijumlahkan dulu supaya sisa temuan dihitung
 * sekali per file, bukan sekali per commit.
 */
function groupFiles(
  files: ScoreFile[],
  history: Map<string, LineEvent[]>,
): Map<string, FileGroup> {
  const out = new Map<string, FileGroup>();
  for (const file of files) {
    const bundle = readIssues(file.issues_json);
    if (!bundle) continue;
    const fileKey = `${file.project_id}:${file.path}`;
    const group = out.get(fileKey) ?? {
      language: languageOf(file.path),
      lines: 0,
      counts: zeroCounts(),
      added: new Map<string, number>(),
      deleted: new Map<string, number>(),
      occurrences: new Map<IssueKey, Map<string, number>>(),
      masked: true,
      seenAdds: new Set<string>(),
      seenDeletes: new Set<string>(),
      legacy: [],
    };
    group.lines += bundle.lines;
    for (const key of ISSUE_KEYS) group.counts[key] += bundle.counts[key];
    group.legacy.push({ bundle, events: history.get(fileKey) ?? [] });

    const signatures = parseHashes(file.issue_added);
    const masks = parseMasks(file.issue_masks);
    // Baris tanpa sidik jari (data lama) atau terpotong memakai cuplikan lokasi.
    const truncated = signatures.length < bundle.lines;
    const hasMasks = !truncated && masks.length === signatures.length;
    if (!hasMasks) {
      group.masked = false;
      out.set(fileKey, group);
      continue;
    }

    // Commit kembar (rebase) punya waktu dan diff sama; hitung diffnya sekali.
    const addKey = `${file.authored_at ?? file.sha}|${file.issue_added ?? ""}`;
    if (!group.seenAdds.has(addKey)) {
      group.seenAdds.add(addKey);
      for (const signature of signatures) {
        group.added.set(signature, (group.added.get(signature) ?? 0) + 1);
      }
    }
    const deleteKey = `${file.authored_at ?? file.sha}|${file.issue_deleted ?? ""}`;
    if (!group.seenDeletes.has(deleteKey)) {
      group.seenDeletes.add(deleteKey);
      for (const signature of parseHashes(file.issue_deleted)) {
        group.deleted.set(signature, (group.deleted.get(signature) ?? 0) + 1);
      }
    }
    for (const key of ISSUE_KEYS) {
      if (!bundle.counts[key]) continue;
      let bySignature = group.occurrences.get(key);
      if (!bySignature) {
        bySignature = new Map<string, number>();
        group.occurrences.set(key, bySignature);
      }
      masks.forEach((mask, index) => {
        if ((mask & ISSUE_MASK_BITS[key]) === 0) return;
        const signature = signatures[index];
        if (!signature) return;
        bySignature.set(signature, (bySignature.get(signature) ?? 0) + 1);
      });
    }
    out.set(fileKey, group);
  }
  return out;
}

/** Sisa temuan satu file per jenis isu, beserta status kepastiannya. */
function evaluateGroup(group: FileGroup): { after: IssueCounts; exact: Record<IssueKey, boolean> } {
  const after = zeroCounts();
  const exact = Object.fromEntries(ISSUE_KEYS.map((key) => [key, true])) as Record<
    IssueKey,
    boolean
  >;
  for (const key of ISSUE_KEYS) {
    const count = group.counts[key];
    if (!count) continue;
    if (!group.masked) {
      let sum = 0;
      for (const row of group.legacy) {
        const rowCount = row.bundle.counts[key];
        if (!rowCount) continue;
        const tracked = (row.bundle.loc?.[key] ?? []).map((item) => lineHash(item.snippet));
        const fix = countAfterFix(rowCount, tracked, row.events);
        sum += fix.after;
        if (!fix.exact) exact[key] = false;
      }
      after[key] = sum;
      continue;
    }
    const occurrences = group.occurrences.get(key) ?? new Map<string, number>();
    const tracked = [...occurrences.values()].reduce((sum, n) => sum + n, 0);
    const remaining = remainingAfterDeletes(occurrences, group.added, group.deleted);
    const isExact = tracked >= count;
    after[key] = isExact
      ? remaining
      : tracked > 0
        ? Math.round((count * remaining) / tracked)
        : count;
    if (!isExact) exact[key] = false;
  }
  return { after, exact };
}

/**
 * Hitung sisa temuan setelah baris yang sudah dihapus dikeluarkan.
 *
 * Sumbernya bitmask isu per baris dan sidik jari baris, jadi semua baris
 * terlacak, termasuk baris pendek seperti `}` atau `/>`. Server-only karena
 * modul ini menyentuh database; skor tetap dihitung murni di `scoring.ts`.
 */
export function computeAfterFix(files: ScoreFile[], commits: ScoreCommit[]): AfterFixTally {
  const history = buildLineHistory(
    files,
    new Map(commits.map((commit) => [commit.sha, commit.authored_at])),
  );
  return summarize(groupFiles(files, history));
}

/**
 * Jumlah dan sisa temuan per jenis isu untuk satu set file.
 *
 * Dipakai popup detail supaya angkanya sama dengan kartu. Tidak butuh riwayat
 * commit karena seluruh perhitungan memakai sidik jari per baris.
 */
export function afterFixTotals(
  files: ScoreFile[],
): Map<IssueKey, { count: number; after: number }> {
  const summary = summarize(groupFiles(files, new Map()));
  const out = new Map<IssueKey, { count: number; after: number }>();
  for (const key of ISSUE_KEYS) {
    out.set(key, { count: summary.counts[key], after: summary.totals[key] });
  }
  return out;
}

function summarize(groups: Map<string, FileGroup>): AfterFixTally & { counts: IssueCounts } {
  const totals = zeroCounts();
  const counts = zeroCounts();
  const exact = Object.fromEntries(ISSUE_KEYS.map((key) => [key, true])) as Record<
    IssueKey,
    boolean
  >;
  const byLanguage: AfterFixTally["byLanguage"] = {};

  for (const group of groups.values()) {
    const result = evaluateGroup(group);
    for (const key of ISSUE_KEYS) {
      counts[key] += group.counts[key];
      totals[key] += result.after[key];
      if (!result.exact[key]) exact[key] = false;
    }
    if (!group.language) continue;
    const bucket = (byLanguage[group.language] ??= {
      after: zeroCounts(),
      exact: true,
      lines: 0,
    });
    bucket.lines += group.lines;
    for (const key of ISSUE_KEYS) {
      bucket.after[key] += result.after[key];
      if (!result.exact[key]) bucket.exact = false;
    }
  }

  return { totals, exact, byLanguage, counts };
}

const clampScore = (n: number) => Math.max(0, Math.min(100, n));

/**
 * Salin SkillDetail dengan angka "setelah perbaikan" terisi dari riwayat commit.
 *
 * Skor dan status utama sengaja tidak diubah: temuan tetap dihitung selama
 * commit asalnya masih di periode ini. Yang diisi hanya kolom pembanding.
 */
export function applyAfterFix(
  skill: SkillDetail,
  files: ScoreFile[],
  commits: ScoreCommit[],
): SkillDetail {
  const tally = computeAfterFix(files, commits);
  const issues = skill.issues.map((issue) => ({
    ...issue,
    countAfter: tally.totals[issue.key],
    countAfterExact: tally.exact[issue.key],
  }));
  const languages = skill.languages.map((language) => {
    const bucket = tally.byLanguage[language.language];
    if (!bucket) return language;
    const score = clampScore(100 - staticPenalty(bucket.after, bucket.lines));
    return {
      ...language,
      scoreAfter: bucket.lines >= 30 ? Math.round(score) : null,
      scoreAfterExact: bucket.exact,
    };
  });
  return { ...skill, issues, languages };
}
