import "server-only";
import {
  EMPTY_COUNTS,
  ISSUE_KEYS,
  languageOf,
  readIssues,
  staticPenalty,
  type AfterFixTally,
  type IssueCounts,
  type IssueKey,
} from "./code-issues";
import { countAfterFix, lineHash, type LineEvent } from "./issue-fixed";
import type { ScoreCommit, ScoreFile, SkillDetail } from "./scoring";

function parseHashes(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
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

/**
 * Hitung sisa temuan setelah baris yang sudah dihapus dikeluarkan.
 *
 * Sumbernya baris temuan yang dihapus commit sesudahnya, jadi fungsi ini butuh
 * riwayat tambah/hapus tiap file. Server-only karena hashing baris memakai
 * `node:crypto`; skor tetap dihitung murni di `scoring.ts` dari hasilnya.
 */
export function computeAfterFix(files: ScoreFile[], commits: ScoreCommit[]): AfterFixTally {
  const history = buildLineHistory(
    files,
    new Map(commits.map((commit) => [commit.sha, commit.authored_at])),
  );
  const totals: IssueCounts = { ...EMPTY_COUNTS };
  const exact = Object.fromEntries(ISSUE_KEYS.map((key) => [key, true])) as Record<
    IssueKey,
    boolean
  >;
  const byLanguage: AfterFixTally["byLanguage"] = {};

  for (const file of files) {
    const bundle = readIssues(file.issues_json);
    if (!bundle) continue;
    const events = history.get(`${file.project_id}:${file.path}`) ?? [];
    const language = languageOf(file.path);
    const bucket = language
      ? (byLanguage[language] ??= { after: { ...EMPTY_COUNTS }, exact: true, lines: 0 })
      : null;
    if (bucket) bucket.lines += bundle.lines;

    for (const key of ISSUE_KEYS) {
      const count = bundle.counts[key];
      if (!count) continue;
      const tracked = (bundle.loc?.[key] ?? []).map((item) => lineHash(item.snippet));
      const fix = countAfterFix(count, tracked, events);
      totals[key] += fix.after;
      if (!fix.exact) exact[key] = false;
      if (bucket) {
        bucket.after[key] += fix.after;
        if (!fix.exact) bucket.exact = false;
      }
    }
  }

  return { totals, exact, byLanguage };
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
