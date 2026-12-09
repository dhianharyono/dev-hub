import "server-only";
import { db } from "./db";
import { getSettings, splitList } from "./settings";
import {
  ISSUE_KEYS,
  ISSUE_MASK_BITS,
  collectIssueLocations,
  languageOf,
  readIssues,
  type IssueKey,
  type IssueLocationDetail,
} from "./code-issues";
import { expiryOf, lineHash, resolveFixState, type LineEvent } from "./issue-fixed";
import { afterFixTotals, applyAfterFix } from "./skill-after-fix";
import {
  buildHotspotDetail,
  buildLanguageDetail,
  buildRecurringDetail,
  type LanguageDetailRow,
  type RecurringKey,
} from "./card-detail";

import { computeMetrics, localDay, localHour, type CommitRow, type EventRow, type MrRow, type PipelineRow } from "./metrics";
import {
  computeScorecard,
  analyzeRework,
  type ScoreCommit,
  type ScoreEvent,
  type ScoreFile,
  type ScoreReview,
} from "./scoring";
import type { FlowMr, ReachRow } from "./talent-report";

/** Rekap jam commit untuk insight work-life balance satu periode. */
export interface WorklifeBalance {
  officeCommits: number;
  officePct: number;
  lateNightCommits: number;
  lateNightPct: number;
  weekendDays: number;
  weekendCommits: number;
  peakHour: number;
}

/** Identitas GitLab yang terhubung (glUser + identityEmails/identityNames). */
function loadGitlabIdentity() {
  const d = db();
  const s = getSettings();
  const userRow = d.prepare("SELECT value FROM settings WHERE key = 'glUser'").get() as
    | { value: string }
    | undefined;
  const user = userRow?.value
    ? (JSON.parse(userRow.value) as { id: number; username: string; name: string })
    : null;
  const emails = new Set(
    splitList(s.identityEmails)
      .map((value) => value.toLowerCase())
      .filter(Boolean),
  );
  const names = new Set(
    [...splitList(s.identityNames), user?.username ?? "", user?.name ?? ""]
      .map((value) => value.toLowerCase())
      .filter(Boolean),
  );
  return { emails, names, configured: emails.size > 0 || names.size > 0 };
}

/** Klause SQL filter identitas; "0" berarti tidak ada baris yang cocok. */
function identitySql(columnEmail: string | null, columnName: string, emails: Set<string>, names: Set<string>) {
  const clauses: string[] = [];
  const params: string[] = [];
  if (columnEmail && emails.size) {
    clauses.push(`lower(${columnEmail}) IN (${[...emails].map(() => "?").join(",")})`);
    params.push(...emails);
  }
  if (names.size) {
    clauses.push(`lower(${columnName}) IN (${[...names].map(() => "?").join(",")})`);
    params.push(...names);
  }
  return { sql: clauses.length ? `(${clauses.join(" OR ")})` : "0", params };
}

/**
 * scope 'identity' membatasi commit & MR ke user GitLab yang terhubung.
 * Default 'all' supaya /api/summary, laporan, dan halaman GitLab tetap global.
 */
export function loadMetrics(
  days: number,
  endDate = new Date(),
  options: { scope?: "all" | "identity" } = {},
) {
  const end = endDate;
  // days = 0 berarti YTD: 1 Januari tahun berjalan (Asia/Jakarta) sampai hari ini.
  const start =
    days > 0
      ? new Date(end.getTime() - days * 864e5)
      : new Date(`${localDay(end).slice(0, 4)}-01-01T00:00:00+07:00`);
  const s = start.toISOString();
  const d = db();
  const identity = options.scope === "identity" ? loadGitlabIdentity() : null;
  const commitScope = identity ? identitySql("author_email", "author_name", identity.emails, identity.names) : null;
  const mrScope = identity ? identitySql(null, "author", identity.emails, identity.names) : null;
  const commits = d
    .prepare(
      `SELECT authored_at, adj_additions, adj_deletions, additions, deletions, is_merge, is_fix, project_id
       FROM gl_commits WHERE authored_at >= ?${commitScope ? ` AND ${commitScope.sql}` : ""}`,
    )
    .all(s, ...(commitScope?.params ?? [])) as unknown as CommitRow[];
  const mrs = d
    .prepare(
      `SELECT role, created_at, merged_at, state, project_id FROM gl_mrs
       WHERE (created_at >= ? OR merged_at >= ?)${mrScope ? ` AND role = 'author' AND ${mrScope.sql}` : ""}`,
    )
    .all(s, s, ...(mrScope?.params ?? [])) as unknown as MrRow[];
  const events = d.prepare("SELECT created_at, action, noteable_type FROM gl_events WHERE created_at >= ?").all(s) as unknown as EventRow[];
  const pipelines = d.prepare("SELECT status, created_at FROM gl_pipelines WHERE created_at >= ?").all(s) as unknown as PipelineRow[];
  const projectNames = Object.fromEntries(
    (d.prepare("SELECT id, path FROM gl_projects").all() as { id: number; path: string }[]).map((p) => [p.id, p.path]),
  );
  const metrics = computeMetrics({ start, end, commits, mrs, events, pipelines, projectNames });

  // 52 weeks (365 days) rolling daily commit map for GitLab-style horizontal full-calendar heatmap
  const heatmapStart = new Date(end.getTime() - 365 * 864e5);
  const heatmapCommits = d
    .prepare(
      `SELECT authored_at FROM gl_commits WHERE authored_at >= ?${commitScope ? ` AND ${commitScope.sql}` : ""}`,
    )
    .all(heatmapStart.toISOString(), ...(commitScope?.params ?? [])) as { authored_at: string }[];
  const heatmapDaily: Record<string, number> = {};
  for (const c of heatmapCommits) {
    const day = localDay(c.authored_at);
    heatmapDaily[day] = (heatmapDaily[day] ?? 0) + 1;
  }

  const recentCommits = (
    d
      .prepare(
        `SELECT c.sha, c.title, c.authored_at, c.adj_additions, c.adj_deletions, c.web_url, p.path AS project
         FROM gl_commits c LEFT JOIN gl_projects p ON p.id = c.project_id
         WHERE c.is_merge = 0 AND c.authored_at >= ?${commitScope ? ` AND ${commitScope.sql}` : ""} ORDER BY c.authored_at DESC LIMIT 15`,
      )
      .all(s, ...(commitScope?.params ?? [])) as {
        sha: string;
        title: string;
        authored_at: string;
        adj_additions: number;
        adj_deletions: number;
        web_url: string | null;
        project: string | null;
      }[]
  );

  const todayKey = localDay(end);
  const todayCommits = (
    d
      .prepare(
        `SELECT c.sha, c.title, c.authored_at, c.adj_additions, c.adj_deletions, c.additions, c.deletions, c.web_url, c.is_merge, p.path AS project
         FROM gl_commits c LEFT JOIN gl_projects p ON p.id = c.project_id
         ${commitScope ? `WHERE ${commitScope.sql}` : ""}
         ORDER BY c.authored_at DESC LIMIT 100`,
      )
      .all(...(commitScope?.params ?? [])) as {
        sha: string;
        title: string;
        authored_at: string;
        adj_additions: number;
        adj_deletions: number;
        additions: number;
        deletions: number;
        web_url: string | null;
        is_merge: number;
        project: string | null;
      }[]
  ).filter((c) => localDay(c.authored_at) === todayKey);
  const recentMrs = d
    .prepare(
      `SELECT m.title, m.state, m.role, m.created_at, m.merged_at, m.web_url, m.author, p.path AS project
       FROM gl_mrs m LEFT JOIN gl_projects p ON p.id = m.project_id
       WHERE (m.created_at >= ? OR m.merged_at >= ?)${mrScope ? ` AND m.role = 'author' AND ${mrScope.sql}` : ""} ORDER BY COALESCE(m.merged_at, m.created_at) DESC LIMIT 15`,
    )
    .all(s, s, ...(mrScope?.params ?? []));
  const meta = Object.fromEntries(
    (d.prepare("SELECT key, value FROM settings WHERE key IN ('glLastSync','glUser')").all() as { key: string; value: string }[]).map((r) => [
      r.key,
      r.value,
    ]),
  );
  return {
    ...metrics,
    heatmapDaily,
    heatmapStart: heatmapStart.toISOString(),
    heatmapEnd: end.toISOString(),
    recentCommits,
    todayCommits,
    recentMrs,
    lastSync: meta.glLastSync ?? null,
    identity: identity ? { configured: identity.configured } : null,
    user: meta.glUser ? (JSON.parse(meta.glUser) as { id: number; username: string; name: string }) : null,
  };
}

export type LoadedMetrics = ReturnType<typeof loadMetrics>;

/**
 * Skor 6 komponen untuk periode aktif, sudah difilter ke identitas pengguna.
 * Query berat (commit files + hash) hanya dijalankan saat tab skor dibuka.
 */
export function loadScorecard(days: number, endDate = new Date()) {
  const end = endDate;
  const start =
    days > 0
      ? new Date(end.getTime() - days * 864e5)
      : new Date(`${localDay(end).slice(0, 4)}-01-01T00:00:00+07:00`);
  const startIso = start.toISOString();
  const endIso = end.toISOString();

  const d = db();
  const s = getSettings();
  const userRow = d.prepare("SELECT value FROM settings WHERE key = 'glUser'").get() as
    | { value: string }
    | undefined;
  const user = userRow?.value
    ? (JSON.parse(userRow.value) as { id: number; username: string; name: string })
    : null;

  const emails = new Set(
    splitList(s.identityEmails)
      .map((value) => value.toLowerCase())
      .filter(Boolean),
  );
  const names = new Set(
    [...splitList(s.identityNames), user?.username ?? "", user?.name ?? ""]
      .map((value) => value.toLowerCase())
      .filter(Boolean),
  );

  const identityClauses: string[] = [];
  const identityParams: string[] = [];
  if (emails.size) {
    identityClauses.push(`lower(c.author_email) IN (${[...emails].map(() => "?").join(",")})`);
    identityParams.push(...emails);
  }
  if (names.size) {
    identityClauses.push(`lower(c.author_name) IN (${[...names].map(() => "?").join(",")})`);
    identityParams.push(...names);
  }
  const identity = identityClauses.length ? `(${identityClauses.join(" OR ")})` : "0";

  const mrIdentityClauses: string[] = [];
  const mrIdentityParams: string[] = [];
  if (names.size) {
    mrIdentityClauses.push(`lower(m.author) IN (${[...names].map(() => "?").join(",")})`);
    mrIdentityParams.push(...names);
  }
  const mrIdentity = mrIdentityClauses.length ? `(${mrIdentityClauses.join(" OR ")})` : "0";

  const commits = d
    .prepare(
      `SELECT c.sha, c.project_id, c.authored_at, c.title, c.is_fix, c.adj_additions, c.adj_deletions
       FROM gl_commits c
       WHERE c.is_merge = 0 AND datetime(c.authored_at) BETWEEN datetime(?) AND datetime(?) AND ${identity}
       ORDER BY c.authored_at`,
    )
    .all(startIso, endIso, ...identityParams) as unknown as ScoreCommit[];

  const mrs = d
    .prepare(
      `SELECT m.project_id, m.role, m.created_at, m.merged_at, m.source_branch, m.target_branch
       FROM gl_mrs m
       WHERE ((m.role = 'author' AND ${mrIdentity}
         AND (datetime(m.created_at) BETWEEN datetime(?) AND datetime(?)
           OR datetime(m.merged_at) BETWEEN datetime(?) AND datetime(?)))
         OR (m.role != 'author' AND datetime(m.merged_at) BETWEEN datetime(?) AND datetime(?)))`,
    )
    .all(...mrIdentityParams, startIso, endIso, startIso, endIso, startIso, endIso) as unknown as FlowMr[];

  const events = d
    .prepare(
      `SELECT e.created_at, e.action, e.project_id, e.ref, e.noteable_type, e.target_iid, e.note_type,
         CASE WHEN EXISTS (
           SELECT 1 FROM gl_mrs m
           WHERE m.project_id = e.project_id AND m.iid = e.target_iid
             AND m.role = 'author' AND lower(m.author) IN (${[...names].map(() => "?").join(",") || "''"})
         ) THEN 1 ELSE 0 END AS mr_own
       FROM gl_events e
       WHERE datetime(e.created_at) BETWEEN datetime(?) AND datetime(?)`,
    )
    .all(...names, startIso, endIso) as unknown as ScoreEvent[];

  const files = d
    .prepare(
      `SELECT f.sha, f.project_id, f.path, f.added, f.deleted, c.authored_at AS authored_at, f.added_hashes, f.deleted_hashes, f.issues_json, f.issue_masks, f.issue_added, f.issue_deleted
       FROM gl_commit_files f JOIN gl_commits c ON c.sha = f.sha
       WHERE c.is_merge = 0 AND datetime(c.authored_at) BETWEEN datetime(?) AND datetime(?) AND ${identity}`,
    )
    .all(startIso, endIso, ...identityParams) as unknown as ScoreFile[];

  const reaches = d
    .prepare(
      `SELECT r.sha, r.stage FROM gl_commit_reach r JOIN gl_commits c ON c.sha = r.sha
       WHERE c.is_merge = 0 AND datetime(c.authored_at) BETWEEN datetime(?) AND datetime(?) AND ${identity}`,
    )
    .all(startIso, endIso, ...identityParams) as unknown as ReachRow[];

  const reviewRows = d
    .prepare(
      `SELECT r.sha, c.title, c.authored_at, r.score, r.summary, r.notes_json
       FROM gl_commit_reviews r JOIN gl_commits c ON c.sha = r.sha
       WHERE r.status = 'reviewed' AND r.score IS NOT NULL
         AND c.is_merge = 0 AND datetime(c.authored_at) BETWEEN datetime(?) AND datetime(?) AND ${identity}`,
    )
    .all(startIso, endIso, ...identityParams) as unknown as {
    sha: string;
    title: string;
    authored_at: string;
    score: number;
    summary: string | null;
    notes_json: string | null;
  }[];

  const reviews: ScoreReview[] = reviewRows.map((row) => {
    let notes: string[] = [];
    try {
      const parsed = row.notes_json ? (JSON.parse(row.notes_json) as unknown) : [];
      if (Array.isArray(parsed)) {
        notes = parsed.filter((note): note is string => typeof note === "string");
      }
    } catch {
      notes = [];
    }
    return {
      sha: row.sha,
      title: row.title,
      authored_at: row.authored_at,
      score: row.score,
      summary: row.summary ?? "",
      notes,
    };
  });

  // Work-life balance: jam normal 08-17, larut malam 22-05, akhir pekan.
  const hourly = new Array(24).fill(0) as number[];
  const dailyCommits = new Map<string, number>();
  for (const c of commits) {
    hourly[localHour(c.authored_at)]++;
    const day = localDay(c.authored_at);
    dailyCommits.set(day, (dailyCommits.get(day) ?? 0) + 1);
  }
  const officeCommits = hourly.slice(8, 18).reduce((a, b) => a + b, 0);
  const lateNightCommits =
    hourly.slice(22, 24).reduce((a, b) => a + b, 0) + hourly.slice(0, 6).reduce((a, b) => a + b, 0);
  let weekendDays = 0;
  let weekendCommits = 0;
  for (const [day, count] of dailyCommits) {
    const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
    if (dow === 0 || dow === 6) {
      weekendDays++;
      weekendCommits += count;
    }
  }
  const totalCommitsForWorklife = commits.length || 1;
  const worklife: WorklifeBalance = {
    officeCommits,
    officePct: Math.round((officeCommits / totalCommitsForWorklife) * 100),
    lateNightCommits,
    lateNightPct: Math.round((lateNightCommits / totalCommitsForWorklife) * 100),
    weekendDays,
    weekendCommits,
    peakHour: hourly.indexOf(Math.max(...hourly)),
  };

  const card = computeScorecard({ start, end, commits, mrs, events, files, reaches, reviews });

  return {
    ...card,
    skill: applyAfterFix(card.skill, files, commits),
    user,
    worklife,
  };
}

export type LoadedScorecard = ReturnType<typeof loadScorecard>;

/** Periode + filter identitas yang sama dengan scorecard, untuk loader detail. */
function detailContext(days: number, endDate = new Date()) {
  const end = endDate;
  const start =
    days > 0
      ? new Date(end.getTime() - days * 864e5)
      : new Date(`${localDay(end).slice(0, 4)}-01-01T00:00:00+07:00`);

  const d = db();
  const s = getSettings();
  const userRow = d.prepare("SELECT value FROM settings WHERE key = 'glUser'").get() as
    | { value: string }
    | undefined;
  const user = userRow?.value
    ? (JSON.parse(userRow.value) as { id: number; username: string; name: string })
    : null;

  const emails = new Set(
    splitList(s.identityEmails)
      .map((value) => value.toLowerCase())
      .filter(Boolean),
  );
  const names = new Set(
    [...splitList(s.identityNames), user?.username ?? "", user?.name ?? ""]
      .map((value) => value.toLowerCase())
      .filter(Boolean),
  );

  const clauses: string[] = [];
  const params: string[] = [];
  if (emails.size) {
    clauses.push(`lower(c.author_email) IN (${[...emails].map(() => "?").join(",")})`);
    params.push(...emails);
  }
  if (names.size) {
    clauses.push(`lower(c.author_name) IN (${[...names].map(() => "?").join(",")})`);
    params.push(...names);
  }

  return {
    d,
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    identity: clauses.length ? `(${clauses.join(" OR ")})` : "0",
    params,
  };
}

/** Temuan statis satu bahasa + lokasi file terparah untuk popup kartu bahasa. */
export function loadLanguageDetail(language: string, days: number, endDate = new Date()) {
  const { d, startIso, endIso, identity, params } = detailContext(days, endDate);
  const rows = d
    .prepare(
      `SELECT f.sha, f.project_id AS projectId, f.path, c.authored_at AS authoredAt,
              f.issues_json AS issuesJson, f.issue_masks AS issueMasks,
              f.issue_added AS issueAdded, f.issue_deleted AS issueDeleted, p.path AS project
       FROM gl_commit_files f JOIN gl_commits c ON c.sha = f.sha
       LEFT JOIN gl_projects p ON p.id = f.project_id
       WHERE c.is_merge = 0 AND datetime(c.authored_at) BETWEEN datetime(?) AND datetime(?) AND ${identity}
       ORDER BY c.authored_at DESC`,
    )
    .all(startIso, endIso, ...params) as unknown as (LanguageDetailRow & SignatureRow)[];

  const detail = buildLanguageDetail(language, rows, LANGUAGE_LOCATION_CANDIDATES);
  const languageRows = rows.filter((row) => languageOf(row.path) === language);
  const counts = { all: 0, open: 0, fixed: 0 };
  for (const item of afterFixByKey(languageRows).values()) {
    counts.all += item.count;
    counts.open += item.after;
  }
  counts.fixed = Math.max(0, counts.all - counts.open);

  const states = attachFixState(
    detail.findings.flatMap((finding) =>
      finding.locations.map((location) => ({
        sha: location.sha,
        projectId: location.projectId ?? 0,
        path: location.path,
        authoredAt: location.authoredAt,
        line: location.line,
        snippet: location.snippet,
        key: finding.key,
        project: location.project,
      })),
    ),
    languageRows,
    days,
  );
  const statesByFinding = new Map<IssueKey, IssueLocationState[]>();
  for (const state of states) {
    if (!state.key) continue;
    const list = statesByFinding.get(state.key) ?? [];
    list.push(state);
    statesByFinding.set(state.key, list);
  }
  return {
    ...detail,
    counts,
    findings: detail.findings.map((finding) => ({
      ...finding,
      locations: pickByState(statesByFinding.get(finding.key) ?? []),
    })),
  };
}

/** File + contoh commit untuk satu isu berulang. */
export function loadRecurringDetail(
  key: RecurringKey,
  days: number,
  endDate = new Date(),
) {
  const { d, startIso, endIso, identity, params } = detailContext(days, endDate);
  const commits = d
    .prepare(
      `SELECT c.sha, c.project_id, c.authored_at, c.title, c.is_fix, c.adj_additions,
              c.adj_deletions, p.path AS project
       FROM gl_commits c
       LEFT JOIN gl_projects p ON p.id = c.project_id
       WHERE c.is_merge = 0 AND datetime(c.authored_at) BETWEEN datetime(?) AND datetime(?) AND ${identity}
       ORDER BY c.authored_at`,
    )
    .all(startIso, endIso, ...params) as unknown as (ScoreCommit & {
    project: string | null;
  })[];

  const files = d
    .prepare(
      `SELECT f.sha, f.project_id, f.path, f.added, f.deleted, f.added_hashes, f.deleted_hashes, f.issues_json, f.issue_masks, f.issue_added, f.issue_deleted
       FROM gl_commit_files f JOIN gl_commits c ON c.sha = f.sha
       WHERE c.is_merge = 0 AND datetime(c.authored_at) BETWEEN datetime(?) AND datetime(?) AND ${identity}`,
    )
    .all(startIso, endIso, ...params) as unknown as ScoreFile[];

  return buildRecurringDetail(key, analyzeRework(files, commits), commits);
}

/** Contoh commit yang menyentuh satu file hotspot. */
export function loadHotspotDetail(path: string, days: number, endDate = new Date()) {
  const { d, startIso, endIso, identity, params } = detailContext(days, endDate);
  const rows = d
    .prepare(
      `SELECT c.sha, c.title, c.authored_at, c.is_fix, p.path AS project
       FROM gl_commit_files f JOIN gl_commits c ON c.sha = f.sha
       LEFT JOIN gl_projects p ON p.id = c.project_id
       WHERE f.path = ? AND c.is_merge = 0 AND datetime(c.authored_at) BETWEEN datetime(?) AND datetime(?) AND ${identity}
       ORDER BY c.authored_at DESC`,
    )
    .all(path, startIso, endIso, ...params) as unknown as {
    sha: string;
    title: string;
    authored_at: string;
    is_fix: number;
    project: string | null;
  }[];
  return buildHotspotDetail(path, rows);
}

export interface IssueLocationState extends IssueLocationDetail {
  /** `fixed` bila baris sudah dihapus commit sesudahnya. */
  state: "open" | "fixed";
  /** Waktu commit yang menghapus baris, ISO. */
  fixedAt: string | null;
  /** Tanggal temuan keluar dari jendela periode, ISO; null untuk periode tahunan. */
  expiresAt: string | null;
}

/** Data file yang dibutuhkan untuk menghitung status perbaikan per baris. */
interface SignatureRow {
  sha: string;
  projectId: number;
  path: string;
  authoredAt: string;
  issuesJson: string | null;
  issueAdded: string | null;
  issueDeleted: string | null;
  issueMasks: string | null;
}

interface FileSignatures {
  added: Map<string, number>;
  deleted: Map<string, number>;
  lastDeletedAt: Map<string, string>;
  occurrences: Map<IssueKey, Map<string, number>>;
  /** Sidik jari diff yang sudah dihitung, supaya commit kembar tidak dobel. */
  seenAdds: Set<string>;
  seenDeletes: Set<string>;
}

function parseStringList(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function parseNumberList(raw: string | null | undefined): number[] {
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

/**
 * Ringkasan tiap file: berapa kali tiap sidik jari baris ditambah/dihapus, plus
 * jumlah temuan per sidik jari dibaca dari bitmask. Sumbernya sama dengan kartu,
 * jadi angka popup mengikuti hitungan yang sama.
 */
function buildFileSignatures(rows: SignatureRow[]): Map<string, FileSignatures> {
  const out = new Map<string, FileSignatures>();
  for (const row of rows) {
    const fileKey = `${row.projectId}:${row.path}`;
    const entry = out.get(fileKey) ?? {
      added: new Map<string, number>(),
      deleted: new Map<string, number>(),
      lastDeletedAt: new Map<string, string>(),
      occurrences: new Map<IssueKey, Map<string, number>>(),
      seenAdds: new Set<string>(),
      seenDeletes: new Set<string>(),
    };
    const added = parseStringList(row.issueAdded);
    // Commit kembar (rebase) punya waktu dan diff sama; hitung diffnya sekali.
    const addKey = `${row.authoredAt}|${row.issueAdded ?? ""}`;
    if (!entry.seenAdds.has(addKey)) {
      entry.seenAdds.add(addKey);
      for (const signature of added) {
        entry.added.set(signature, (entry.added.get(signature) ?? 0) + 1);
      }
    }
    const deleteKey = `${row.authoredAt}|${row.issueDeleted ?? ""}`;
    if (!entry.seenDeletes.has(deleteKey)) {
      entry.seenDeletes.add(deleteKey);
      for (const signature of parseStringList(row.issueDeleted)) {
        entry.deleted.set(signature, (entry.deleted.get(signature) ?? 0) + 1);
        const previous = entry.lastDeletedAt.get(signature);
        if (!previous || row.authoredAt > previous) {
          entry.lastDeletedAt.set(signature, row.authoredAt);
        }
      }
    }
    const bundle = readIssues(row.issuesJson);
    const masks = parseNumberList(row.issueMasks);
    if (bundle && masks.length === added.length) {
      for (const key of ISSUE_KEYS) {
        if (!bundle.counts[key]) continue;
        let bySignature = entry.occurrences.get(key);
        if (!bySignature) {
          bySignature = new Map<string, number>();
          entry.occurrences.set(key, bySignature);
        }
        masks.forEach((mask, index) => {
          if ((mask & ISSUE_MASK_BITS[key]) === 0) return;
          const signature = added[index];
          if (!signature) return;
          bySignature.set(signature, (bySignature.get(signature) ?? 0) + 1);
        });
      }
    }
    out.set(fileKey, entry);
  }
  return out;
}

/** Ubah baris popup ke bentuk yang dipakai modul hitung sisa temuan. */
function toScoreFile(row: SignatureRow): ScoreFile {
  return {
    sha: row.sha,
    project_id: row.projectId,
    path: row.path,
    added: 0,
    deleted: 0,
    authored_at: row.authoredAt,
    added_hashes: null,
    deleted_hashes: null,
    issues_json: row.issuesJson,
    issue_masks: row.issueMasks,
    issue_added: row.issueAdded,
    issue_deleted: row.issueDeleted,
  } as ScoreFile;
}

/** Jumlah dan sisa temuan per jenis isu, memakai hitungan yang sama dengan kartu. */
function afterFixByKey(
  rows: SignatureRow[],
): Map<IssueKey, { count: number; after: number }> {
  return afterFixTotals(rows.map(toScoreFile));
}

/** Riwayat tambah/hapus per file untuk beberapa pasangan project+path. */
function fileLineHistory(pairs: { projectId: number; path: string }[]): Map<string, LineEvent[]> {
  const out = new Map<string, LineEvent[]>();
  if (!pairs.length) return out;
  const clauses: string[] = [];
  const params: (string | number)[] = [];
  for (const pair of pairs) {
    clauses.push("(f.project_id = ? AND f.path = ?)");
    params.push(pair.projectId, pair.path);
  }
  const rows = db()
    .prepare(
      `SELECT f.project_id AS projectId, f.path, c.authored_at AS at,
              f.added_hashes AS addedHashes, f.deleted_hashes AS deletedHashes
       FROM gl_commit_files f JOIN gl_commits c ON c.sha = f.sha
       WHERE c.is_merge = 0 AND (${clauses.join(" OR ")})
       ORDER BY c.authored_at`,
    )
    .all(...params) as unknown as {
    projectId: number;
    path: string;
    at: string;
    addedHashes: string | null;
    deletedHashes: string | null;
  }[];
  for (const row of rows) {
    const list = out.get(`${row.projectId}:${row.path}`) ?? [];
    list.push({
      at: row.at,
      added: parseStringList(row.addedHashes),
      deleted: parseStringList(row.deletedHashes),
    });
    out.set(`${row.projectId}:${row.path}`, list);
  }
  return out;
}

/** Batas contoh lokasi yang dikirim ke popup untuk tiap status. */
const SAMPLE_PER_STATE = 50;

/** Kandidat lokasi per jenis isu sebelum dipilih 50 per status di popup bahasa. */
const LANGUAGE_LOCATION_CANDIDATES = 400;

/** Ambil maksimal `perState` lokasi untuk status terbuka dan sudah diperbaiki. */
function pickByState<T extends { state: "open" | "fixed" }>(
  locations: T[],
  perState = SAMPLE_PER_STATE,
): T[] {
  const open = locations.filter((item) => item.state === "open").slice(0, perState);
  const fixed = locations.filter((item) => item.state === "fixed").slice(0, perState);
  return [...open, ...fixed];
}

/**
 * Tandai tiap lokasi temuan: masih ada atau sudah dihapus commit sesudahnya.
 *
 * Sidik jari baris diambil dari `issue_added` pada indeks barisnya, jadi baris
 * pendek seperti `}` ikut terlacak. Jatah "sudah diperbaiki" per sidik jari
 * diambil dari selisih tambah/hapus, supaya lima baris `}` yang salah satunya
 * dihapus dihitung satu perbaikan. Data lama tanpa sidik jari memakai cara hash.
 */
function attachFixState(
  locations: IssueLocationDetail[],
  rows: SignatureRow[],
  days: number,
): IssueLocationState[] {
  const files = buildFileSignatures(rows);
  const signaturesByRow = new Map<string, string[]>();
  for (const row of rows) {
    signaturesByRow.set(`${row.sha}:${row.path}`, parseStringList(row.issueAdded));
  }
  const signatureOf = (location: IssueLocationDetail): string | undefined =>
    signaturesByRow.get(`${location.sha}:${location.path}`)?.[location.line - 1];

  const quota = new Map<string, number>();
  for (const [fileKey, entry] of files) {
    for (const [key, occurrences] of entry.occurrences) {
      for (const [signature, count] of occurrences) {
        const total = entry.added.get(signature) ?? 0;
        const removed = entry.deleted.get(signature) ?? 0;
        // Satu penghapusan menutup semua salinan historis dari commit kembar.
        const fixed = removed >= total ? count : Math.min(count, removed);
        if (fixed > 0) quota.set(`${fileKey}:${key}:${signature}`, fixed);
      }
    }
  }

  const legacy = locations.filter((location) => signatureOf(location) === undefined);
  const legacyPairs = new Map<string, { projectId: number; path: string }>();
  for (const location of legacy) {
    legacyPairs.set(`${location.projectId}:${location.path}`, {
      projectId: location.projectId,
      path: location.path,
    });
  }
  const history = legacyPairs.size
    ? fileLineHistory([...legacyPairs.values()])
    : new Map<string, LineEvent[]>();

  return locations.map((location) => {
    const expiresAt = expiryOf(location.authoredAt, days);
    const fileKey = `${location.projectId}:${location.path}`;
    const signature = signatureOf(location);
    if (signature === undefined) {
      const fix = resolveFixState(
        lineHash(location.snippet),
        history.get(fileKey) ?? [],
      );
      return { ...location, state: fix.state, fixedAt: fix.fixedAt, expiresAt };
    }
    const quotaKey = location.key ? `${fileKey}:${location.key}:${signature}` : null;
    const left = quotaKey ? (quota.get(quotaKey) ?? 0) : 0;
    if (quotaKey && left > 0) {
      quota.set(quotaKey, left - 1);
      return {
        ...location,
        state: "fixed" as const,
        fixedAt: files.get(fileKey)?.lastDeletedAt.get(signature) ?? null,
        expiresAt,
      };
    }
    return { ...location, state: "open" as const, fixedAt: null, expiresAt };
  });
}

/**
 * Lokasi temuan satu kategori isu untuk periode yang sama dengan scorecard.
 * File lama tanpa `loc` dilewati; UI menampilkan catatan "menunggu pemindaian ulang".
 */
export function loadIssueLocations(key: IssueKey, days: number, endDate = new Date()) {
  const end = endDate;
  const start =
    days > 0
      ? new Date(end.getTime() - days * 864e5)
      : new Date(`${localDay(end).slice(0, 4)}-01-01T00:00:00+07:00`);

  const d = db();
  const s = getSettings();
  const userRow = d.prepare("SELECT value FROM settings WHERE key = 'glUser'").get() as
    | { value: string }
    | undefined;
  const user = userRow?.value
    ? (JSON.parse(userRow.value) as { id: number; username: string; name: string })
    : null;

  const emails = new Set(
    splitList(s.identityEmails)
      .map((value) => value.toLowerCase())
      .filter(Boolean),
  );
  const names = new Set(
    [...splitList(s.identityNames), user?.username ?? "", user?.name ?? ""]
      .map((value) => value.toLowerCase())
      .filter(Boolean),
  );

  const identityClauses: string[] = [];
  const identityParams: string[] = [];
  if (emails.size) {
    identityClauses.push(`lower(c.author_email) IN (${[...emails].map(() => "?").join(",")})`);
    identityParams.push(...emails);
  }
  if (names.size) {
    identityClauses.push(`lower(c.author_name) IN (${[...names].map(() => "?").join(",")})`);
    identityParams.push(...names);
  }
  const identity = identityClauses.length ? `(${identityClauses.join(" OR ")})` : "0";

  const rows = d
    .prepare(
      `SELECT f.sha, f.project_id AS projectId, f.path, c.authored_at AS authoredAt,
              f.issues_json AS issuesJson, f.issue_masks AS issueMasks,
              f.issue_added AS issueAdded, f.issue_deleted AS issueDeleted, p.path AS project
       FROM gl_commit_files f JOIN gl_commits c ON c.sha = f.sha
       LEFT JOIN gl_projects p ON p.id = f.project_id
       WHERE c.is_merge = 0 AND datetime(c.authored_at) BETWEEN datetime(?) AND datetime(?) AND ${identity}
       ORDER BY c.authored_at DESC`,
    )
    .all(start.toISOString(), end.toISOString(), ...identityParams) as unknown as (SignatureRow & {
    project: string | null;
  })[];

  const totals = afterFixByKey(rows).get(key) ?? { count: 0, after: 0 };
  const all = collectIssueLocations(key, rows, Number.MAX_SAFE_INTEGER);
  return {
    key,
    counts: {
      all: totals.count,
      open: totals.after,
      fixed: Math.max(0, totals.count - totals.after),
    },
    locations: pickByState(attachFixState(all, rows, days)),
  };
}
