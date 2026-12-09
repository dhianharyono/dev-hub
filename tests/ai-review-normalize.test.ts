import { describe, expect, it } from 'vitest';
import { normalizeReview, parseDiffNewLines } from '../src/lib/ai/normalize-review';
import { buildDiffBudget } from '../src/lib/ai/diff-budget';
import { buildPreReviewPrompt } from '../src/lib/ai/pre-review-prompt';

const DIFF = [
  'diff --git a/src/a.ts b/src/a.ts',
  '--- a/src/a.ts',
  '+++ b/src/a.ts',
  '@@ -1,2 +1,3 @@',
  ' const a = 1;',
  '+const b = 2;',
  '+const c = 3;',
  'diff --git a/src/b.ts b/src/b.ts',
  '--- a/src/b.ts',
  '+++ b/src/b.ts',
  '@@ -5,1 +5,2 @@',
  ' keep();',
  '+added();',
].join('\n');

describe('normalizeReview', () => {
  it('menormalkan payload gaya Gemini camelCase dan mengisi 5 kategori berurutan', () => {
    const out = normalizeReview(
      {
        verdict: 'READY_TO_MERGE',
        score: '82',
        summary: 'Ringkas.',
        checklist: [{ category: 'Security', label: 'Security', status: 'warn', notes: '' }],
        findings: [
          {
            file: 'src/a.ts',
            line: 2,
            severity: 'major',
            category: 'security',
            title: 'Secret di kode',
            description: 'Ada nilai rahasia',
          },
        ],
      },
      { diffText: DIFF, source: 'ai', model: 'gemini-3.8-flash', provider: 'gemini', filesIncluded: ['src/a.ts'], filesTotal: 2 },
    );
    expect(out.findings[0].severity).toBe('blocking');
    expect(out.findings[0].line).toBe(2);
    expect(out.findings[0].description.endsWith('.')).toBe(true);
    expect(out.checklist.map((item) => item.category)).toEqual([
      'Functionality',
      'Security',
      'Performance',
      'Maintainability',
      'Compliance',
    ]);
    expect(out.score).toBe(82);
    expect(out.verdict).toBe('NEEDS_MINOR_FIX');
    expect(out.source).toBe('ai');
    expect(out.model).toBe('gemini-3.8-flash');
  });

  it('menormalkan payload OpenAI dan meng-clamp skor 120', () => {
    const out = normalizeReview({
      score: 120,
      checklist: [],
      findings: [
        { file: 'src/a.ts', line: 3, severity: 'non-blocking', category: 'Performance', title: 'Loop', description: 'Bisa dioptimalkan' },
      ],
    });
    expect(out.score).toBe(100);
    expect(out.verdict).toBe('READY_TO_MERGE');
    expect(out.findings[0].severity).toBe('non-blocking');
  });

  it('menormalkan payload Anthropic dan menurunkan verdict kritis', () => {
    const out = normalizeReview({
      score: 40,
      findings: [{ severity: 'critical', title: 'RCE', description: 'eval dipakai' }],
      securityIssues: [{ severity: 'critical', title: 'Secret', description: 'token bocor', recommendation: 'Pindahkan ke env' }],
    });
    expect(out.verdict).toBe('CRITICAL_SECURITY_ISSUE');
    expect(out.findings[0].category).toBe('Maintainability');
    expect(out.findings[0].description.endsWith('.')).toBe(true);
  });

  it('mengisi nilai aman saat field hilang', () => {
    const out = normalizeReview({});
    expect(out.score).toBe(80);
    expect(out.verdict).toBe('NEEDS_MINOR_FIX');
    expect(out.findings).toEqual([]);
    expect(out.summary.length).toBeGreaterThan(0);
    expect(out.checklist).toHaveLength(5);
    expect(out.checklist.every((item) => item.status === 'pass')).toBe(true);
  });

  it('memetakan sinonim severity dan membuang baris di luar hunk diff', () => {
    const out = normalizeReview(
      {
        score: 70,
        findings: [
          { file: 'src/a.ts', line: 99, severity: 'high', title: 'A', description: 'x' },
          { file: 'src/a.ts', line: 3, severity: 'low', title: 'B', description: 'x' },
          { file: 'src/a.ts', line: 3, severity: 'low', title: 'b', description: 'x' },
          { file: 'src/b.ts', line: 6, severity: 'moderate', title: 'C', description: 'x' },
          { severity: 'info', title: 'D', description: 'x' },
        ],
      },
      { diffText: DIFF },
    );
    const lineA = out.findings.find((finding) => finding.title === 'A');
    expect(lineA?.line).toBeUndefined();
    expect(lineA?.severity).toBe('blocking');
    const bFindings = out.findings.filter((finding) => finding.title.toLowerCase() === 'b');
    expect(bFindings).toHaveLength(1);
    expect(bFindings[0].severity).toBe('nit');
    expect(out.findings.find((finding) => finding.title === 'C')?.line).toBe(6);
    expect(out.findings.find((finding) => finding.title === 'D')?.severity).toBe('nit');
  });

  it('membuka payload terbungkus review.issues dan memetakan alias field', () => {
    const out = normalizeReview(
      {
        review: {
          summary: 'Ringkasan dari model lain.',
          verdict: 'comment',
          issues: [
            {
              severity: 'major',
              file: 'src/a.ts',
              line: 2,
              title: 'Duplikasi step',
              message: 'Ada dua definisi yang sama',
              suggestion: 'Gabungkan',
            },
          ],
        },
      },
      { diffText: DIFF },
    );
    expect(out.summary).toBe('Ringkasan dari model lain.');
    expect(out.findings).toHaveLength(1);
    expect(out.findings[0].severity).toBe('blocking');
    expect(out.findings[0].line).toBe(2);
    expect(out.findings[0].description).toBe('Ada dua definisi yang sama.');
    expect(out.findings[0].suggestionSnippet).toBe('Gabungkan');
  });

  it('memetakan payload berkunci Indonesia (skor, ringkasan, temuan)', () => {
    const out = normalizeReview({
      skor: 55,
      ringkasan: 'Ada isu keamanan.',
      verdict: 'komentar',
      kategori: [{ kategori: 'Security', status: 'block', catatan: 'Token bocor' }],
      temuan: [
        {
          tingkat: 'critical',
          kategori: 'Security',
          file: 'src/a.ts',
          baris: 2,
          judul: 'Token keras',
          pesan: 'Token ditulis langsung',
          saran: 'Pindahkan ke env',
        },
      ],
    }, { diffText: DIFF });
    expect(out.score).toBe(55);
    expect(out.summary).toBe('Ada isu keamanan.');
    expect(out.verdict).toBe('CRITICAL_SECURITY_ISSUE');
    expect(out.findings[0].title).toBe('Token keras');
    expect(out.findings[0].line).toBe(2);
    expect(out.findings[0].severity).toBe('blocking');
    expect(out.checklist.find((item) => item.category === 'Security')?.status).toBe('block');
  });

  it('membatasi 12 temuan dan memotong judul panjang', () => {
    const findings = Array.from({ length: 20 }, (_, i) => ({
      severity: i === 0 ? 'suggestion' : 'nit',
      title: `Temuan ${i} ${'x'.repeat(140)}`,
      description: 'd',
    }));
    const out = normalizeReview({ score: 90, findings });
    expect(out.findings).toHaveLength(12);
    expect(out.findings[0].severity).toBe('nit');
    expect(out.findings.every((finding) => finding.title.length <= 120)).toBe(true);
  });
});

describe('buildDiffBudget', () => {
  it('memotong di batas hunk dan tidak di tengah baris', () => {
    const longFile = [
      'diff --git a/src/big.ts b/src/big.ts',
      '+++ b/src/big.ts',
      '@@ -1,2 +1,2 @@',
      '+baris pendek satu',
      `+${'x'.repeat(400)}`,
      '@@ -50,2 +50,2 @@',
      '+baris kedua',
    ].join('\n');
    const out = buildDiffBudget(longFile, 120, 60_000);
    expect(out.filesTotal).toBe(1);
    expect(out.diffTruncated).toBe(true);
    expect(out.text).not.toContain('xxxxxxxx');
    expect(out.text.endsWith('dipotong pada batas hunk] ...')).toBe(true);
    expect(out.filesIncluded).toEqual(['src/big.ts']);
  });

  it('melewati file yang tidak muat di budget total dan mencatatnya', () => {
    const out = buildDiffBudget(DIFF, 200, 120);
    expect(out.filesTotal).toBe(2);
    expect(out.filesIncluded).toEqual(['src/b.ts']);
    expect(out.filesSkipped).toEqual(['src/a.ts']);
    expect(out.diffTruncated).toBe(true);
  });
});

describe('buildPreReviewPrompt', () => {
  it('memuat kata json dan catatan pemotongan diff', () => {
    const budget = buildDiffBudget(DIFF, 200, 120);
    const prompt = buildPreReviewPrompt({ codeOrDiff: DIFF, context: 'MR !1' }, budget);
    expect(prompt.toLowerCase()).toContain('json');
    expect(prompt).toContain('Diff dipotong: 1 dari 2 file, sisanya tidak dianalisis.');
    expect(prompt).toContain('src/b.ts');
    expect(prompt).toContain('Balas hanya dengan JSON valid');
  });
});

describe('parseDiffNewLines', () => {
  it('hanya mencatat baris baru di hunk', () => {
    const map = parseDiffNewLines(DIFF);
    expect([...map.get('src/a.ts')!]).toEqual([2, 3]);
    expect([...map.get('src/b.ts')!]).toEqual([6]);
  });
});
