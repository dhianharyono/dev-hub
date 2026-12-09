/**
 * Normalisasi hasil review AI dari berbagai provider ke bentuk PreReviewOutput
 * yang konsisten. Dipakai sebelum hasil dikembalikan ke klien.
 */
import type {
  PreReviewOutput,
  ReviewFinding,
  ReviewCategoryStatus,
  SecurityIssue,
  QualityIssue,
} from './pre-review-types';
import { canonicalReview } from './review-aliases';

const CATEGORIES = [
  'Functionality',
  'Security',
  'Performance',
  'Maintainability',
  'Compliance',
] as const;
type Category = (typeof CATEGORIES)[number];

const DEFAULT_CATEGORY_NOTES: Record<ReviewCategoryStatus['status'], string> = {
  pass: 'Tidak ada catatan khusus.',
  warn: 'Perlu perhatian pada kategori ini.',
  block: 'Ada temuan yang harus diperbaiki pada kategori ini.',
};

const SEVERITY_RANK: Record<ReviewFinding['severity'], number> = {
  blocking: 0,
  'non-blocking': 1,
  important: 2,
  nit: 3,
  suggestion: 4,
};

const SEVERITY_MAP: Record<string, ReviewFinding['severity']> = {
  blocking: 'blocking', blocker: 'blocking', critical: 'blocking', major: 'blocking', high: 'blocking',
  'non-blocking': 'non-blocking', nonblocking: 'non-blocking', minor: 'non-blocking',
  medium: 'non-blocking', moderate: 'non-blocking', warning: 'non-blocking', warn: 'non-blocking',
  important: 'important',
  nit: 'nit', low: 'nit', trivial: 'nit', info: 'nit',
  suggestion: 'suggestion', suggestions: 'suggestion',
};

const MAX_FINDINGS = 12;
const MAX_TITLE = 120;

type AnyRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is AnyRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const asString = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function categoryOf(value: unknown): Category {
  const text = asString(value).toLowerCase();
  return CATEGORIES.find((category) => category.toLowerCase() === text) ?? 'Maintainability';
}

function severityOf(value: unknown): ReviewFinding['severity'] {
  const text = asString(value).toLowerCase().replace(/\s+/g, '-');
  return SEVERITY_MAP[text] ?? 'important';
}

function checklistStatusOf(value: unknown): ReviewCategoryStatus['status'] {
  const text = asString(value).toLowerCase();
  if (text === 'block' || text === 'blocking' || text === 'critical') return 'block';
  if (text === 'warn' || text === 'warning') return 'warn';
  return 'pass';
}

/** Peta file -> nomor baris baru yang benar-benar ada di hunk diff. */
export function parseDiffNewLines(diff: string): Map<string, Set<number>> {
  const map = new Map<string, Set<number>>();
  let file: string | null = null;
  let lineNo = 0;
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) {
      const path = line.slice(4).trim();
      file = path === '/dev/null' ? null : path.replace(/^b\//, '');
      if (file) map.set(file, new Set());
      continue;
    }
    const hunk = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      lineNo = Number(hunk[1]);
      continue;
    }
    if (!file) continue;
    if (line.startsWith('+')) {
      map.get(file)?.add(lineNo);
      lineNo++;
    } else if (line.startsWith(' ')) {
      lineNo++;
    }
  }
  return map;
}

function normalizeDescription(value: unknown): string {
  const text = asString(value).replace(/\s+/g, ' ');
  if (!text) return 'Perlu diperiksa lebih lanjut.';
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

function normalizeTitle(value: unknown): string {
  const text = asString(value).replace(/\s+/g, ' ');
  if (!text) return 'Temuan tanpa judul';
  return text.length > MAX_TITLE ? `${text.slice(0, MAX_TITLE - 3)}...` : text;
}

function normalizeFindings(raw: unknown, diffLines: Map<string, Set<number>>): ReviewFinding[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const findings: ReviewFinding[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const title = normalizeTitle(item.title);
    const file = asString(item.file) || undefined;
    const rawLine = asNumber(item.line);
    let line: number | undefined =
      rawLine !== null && Number.isInteger(rawLine) && rawLine > 0 ? rawLine : undefined;
    if (line !== undefined && diffLines.size > 0) {
      const valid = file ? diffLines.get(file)?.has(line) : false;
      if (!valid) line = undefined;
    }
    const category = categoryOf(item.category);
    const finding: ReviewFinding = {
      file,
      line,
      severity: severityOf(item.severity),
      category: category === 'Compliance' ? 'AGENTS.md Compliance' : category,
      title,
      description: normalizeDescription(item.description),
      suggestionSnippet: asString(item.suggestionSnippet) || undefined,
    };
    const key = `${finding.file ?? ''}|${finding.line ?? ''}|${finding.title.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    findings.push(finding);
  }
  return findings
    .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity])
    .slice(0, MAX_FINDINGS);
}

function normalizeChecklist(raw: unknown, findings: ReviewFinding[]): ReviewCategoryStatus[] {
  const provided = new Map<Category, AnyRecord>();
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!isRecord(item)) continue;
      const category = categoryOf(item.category);
      if (!provided.has(category)) provided.set(category, item);
    }
  }
  return CATEGORIES.map((category) => {
    const item = provided.get(category);
    if (item) {
      return {
        category,
        label: asString(item.label) || category,
        status: checklistStatusOf(item.status),
        notes: asString(item.notes) || DEFAULT_CATEGORY_NOTES[checklistStatusOf(item.status)],
      };
    }
    const related = findings.filter((finding) => finding.category === category);
    const status: ReviewCategoryStatus['status'] = related.some(
      (finding) => finding.severity === 'blocking',
    )
      ? 'block'
      : related.length > 0
        ? 'warn'
        : 'pass';
    return { category, label: category, status, notes: DEFAULT_CATEGORY_NOTES[status] };
  });
}

function normalizeSecurityIssues(raw: unknown): SecurityIssue[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isRecord)
    .map((item) => {
      const text = asString(item.severity).toLowerCase();
      const severity: SecurityIssue['severity'] =
        text === 'critical' || text === 'blocker' || text === 'blocking'
          ? 'critical'
          : text === 'warn' || text === 'warning' || text === 'medium'
            ? 'warn'
            : 'info';
      return {
        severity,
        title: normalizeTitle(item.title),
        description: normalizeDescription(item.description),
        recommendation: normalizeDescription(item.recommendation),
      };
    })
    .slice(0, MAX_FINDINGS);
}

function normalizeQualityIssues(raw: unknown): QualityIssue[] {
  if (!Array.isArray(raw)) return [];
  const types: QualityIssue['type'][] = ['bug', 'perf', 'style', 'hygiene'];
  return raw
    .filter(isRecord)
    .map((item) => {
      const text = asString(item.type).toLowerCase();
      const type = types.find((candidate) => candidate === text) ?? 'hygiene';
      return {
        type,
        title: normalizeTitle(item.title),
        description: normalizeDescription(item.description),
        suggestion: normalizeDescription(item.suggestion),
      };
    })
    .slice(0, MAX_FINDINGS);
}

export interface NormalizeContext {
  diffText?: string;
  filesIncluded?: string[];
  filesTotal?: number;
  diffTruncated?: boolean;
  source?: 'ai' | 'static-fallback';
  model?: string | null;
  provider?: string | null;
  modelTruncated?: boolean;
  fallbackReason?: string | null;
  outputLanguageMismatch?: boolean;
}

export function normalizeReview(raw: unknown, context: NormalizeContext = {}): PreReviewOutput {
  const obj = canonicalReview(raw);
  const diffLines = context.diffText ? parseDiffNewLines(context.diffText) : new Map();
  const findings = normalizeFindings(obj.findings, diffLines);
  const checklist = normalizeChecklist(obj.checklist, findings);
  const securityIssues = normalizeSecurityIssues(obj.securityIssues);
  const qualityIssues = normalizeQualityIssues(obj.qualityIssues);

  const score = Math.min(100, Math.max(0, Math.round(asNumber(obj.score) ?? 80)));
  const hasBlocking =
    findings.some((finding) => finding.severity === 'blocking') ||
    checklist.some((item) => item.status === 'block');
  const hasCriticalSecurity = securityIssues.some((issue) => issue.severity === 'critical');
  const verdict: PreReviewOutput['verdict'] =
    hasCriticalSecurity || score < 60
      ? 'CRITICAL_SECURITY_ISSUE'
      : hasBlocking || score < 85
        ? 'NEEDS_MINOR_FIX'
        : 'READY_TO_MERGE';

  const summary =
    asString(obj.summary) ||
    (findings.length > 0
      ? `${findings.length} temuan perlu ditinjau, ${findings.filter((finding) => finding.severity === 'blocking').length} di antaranya blocking.`
      : 'Tidak ada temuan berarti pada perubahan kode ini.');

  return {
    verdict,
    score,
    summary,
    checklist,
    findings,
    securityIssues,
    qualityIssues,
    suggestedTestCases: Array.isArray(obj.suggestedTestCases)
      ? obj.suggestedTestCases
          .map((item) => asString(item))
          .filter((item) => item.length > 0)
          .slice(0, MAX_FINDINGS)
      : [],
    source: context.source ?? 'ai',
    model: context.model ?? null,
    provider: context.provider ?? null,
    filesIncluded: context.filesIncluded,
    filesTotal: context.filesTotal,
    diffTruncated: context.diffTruncated,
    modelTruncated: context.modelTruncated,
    fallbackReason: context.fallbackReason ?? null,
    outputLanguageMismatch: context.outputLanguageMismatch ?? false,
  };
}
