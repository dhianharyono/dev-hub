/**
 * Pemetaan nama field hasil review AI dari berbagai provider ke bentuk kanonik.
 * Model berbeda memakai kunci Inggris, Indonesia, atau membungkus hasil dalam
 * objek { review: {...} }. Modul ini murni agar bisa diuji tanpa server.
 */

type AnyRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is AnyRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function first(obj: AnyRecord, keys: string[]): unknown {
  for (const key of keys) {
    const value = obj[key];
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

function records(value: unknown): AnyRecord[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function canonicalFinding(item: AnyRecord): AnyRecord {
  return {
    file: first(item, ['file', 'path']),
    line: first(item, ['line', 'lineNumber', 'baris']),
    severity: first(item, ['severity', 'tingkat', 'keparahan', 'level']),
    category: first(item, ['category', 'kategori']),
    title: first(item, ['title', 'judul', 'issue', 'name']),
    description: first(item, ['description', 'message', 'pesan', 'deskripsi', 'detail']),
    suggestionSnippet: first(item, [
      'suggestionSnippet',
      'suggestion',
      'saran',
      'fix',
      'recommendation',
    ]),
  };
}

function canonicalChecklist(item: AnyRecord): AnyRecord {
  return {
    category: first(item, ['category', 'kategori']),
    label: first(item, ['label', 'nama', 'title']),
    status: first(item, ['status', 'state']),
    notes: first(item, ['notes', 'catatan', 'description']),
  };
}

function canonicalSecurity(item: AnyRecord): AnyRecord {
  return {
    severity: first(item, ['severity', 'tingkat', 'keparahan']),
    title: first(item, ['title', 'judul']),
    description: first(item, ['description', 'pesan', 'deskripsi']),
    recommendation: first(item, ['recommendation', 'rekomendasi', 'suggestion', 'saran']),
  };
}

function canonicalQuality(item: AnyRecord): AnyRecord {
  return {
    type: first(item, ['type', 'tipe']),
    title: first(item, ['title', 'judul']),
    description: first(item, ['description', 'pesan', 'deskripsi']),
    suggestion: first(item, ['suggestion', 'saran', 'recommendation']),
  };
}

/** Buka pembungkus umum lalu petakan semua alias ke kunci kanonik. */
export function canonicalReview(raw: unknown): AnyRecord {
  if (!isRecord(raw)) return {};
  const wrapped = ['review', 'result', 'data', 'output'].map((key) => raw[key]).find(isRecord);
  const base: AnyRecord = wrapped ? { ...raw, ...wrapped } : raw;
  const tests = first(base, [
    'suggestedTestCases',
    'suggested_tests',
    'verifikasi',
    'catatanVerifikasi',
  ]);

  return {
    verdict: first(base, ['verdict', 'status', 'kesimpulan']),
    score: first(base, ['score', 'skor', 'nilai']),
    summary: first(base, ['summary', 'ringkasan']),
    checklist: records(first(base, ['checklist', 'kategori', 'categories'])).map(canonicalChecklist),
    findings: records(first(base, ['findings', 'issues', 'issues_found', 'temuan'])).map(
      canonicalFinding,
    ),
    securityIssues: records(
      first(base, ['securityIssues', 'security_issues', 'catatan_keamanan', 'catatanKeamanan']),
    ).map(canonicalSecurity),
    qualityIssues: records(first(base, ['qualityIssues', 'quality_issues', 'kualitas'])).map(
      canonicalQuality,
    ),
    suggestedTestCases: Array.isArray(tests) ? tests : [],
  };
}
