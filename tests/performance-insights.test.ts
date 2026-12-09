import { describe, expect, it } from 'vitest';
import {
  RAPOR_2026_12_08,
  buildPerformanceInsights,
  buildTrainingPlan,
} from '../src/lib/performance-insights';
import { COMPONENT_LABELS, type ComponentKey, type Scorecard } from '../src/lib/scoring';

const WEIGHTS: Record<ComponentKey, number> = {
  productivity: 20,
  quality: 25,
  skill: 15,
  collaboration: 15,
  consistency: 10,
  releaseFlow: 15,
};

/** Scorecard minimal dengan field yang dipakai pengungkit + rencana latihan. */
function cardFixture(
  overrides: Partial<Scorecard> = {},
  componentScores: Record<ComponentKey, number> = RAPOR_2026_12_08.components,
): Scorecard {
  const scores = componentScores;
  const components = (Object.keys(WEIGHTS) as ComponentKey[]).map((key) => ({
    key,
    label: COMPONENT_LABELS[key],
    weight: WEIGHTS[key],
    effectiveWeight: WEIGHTS[key],
    score: scores[key],
    grade: null,
    available: true,
    potentialToTarget: 0,
    potentialToMax: 0,
  }));
  return {
    scores,
    components,
    overall: RAPOR_2026_12_08.overall,
    period: { start: '2026-01-01', end: '2026-12-09', days: 342, months: 11.2, ytd: true },
    evidence: {
      months: 11.2,
      commits: 1350,
      commitsPerMonth: 120.5,
      reviewsPerMonth: 0.6,
      reviewActions: 7,
      mrsReviewed: 4,
      mrsReviewedPerMonth: 0.4,
      selfReworkPct: 13,
      fixOnFix: 61,
      repeatedFiles: 66,
      releaseReachPct: 72.5,
      monthlyStability: 33.4,
      activeWorkdayRatio: 74.7,
      weeksWithCommit: 40,
      totalWeeks: 49,
    },
    skill: {
      score: 46,
      penalty: 55,
      testBonus: 0,
      issues: [
        { key: 'secret', label: 'Secret tertulis', count: 71, per100: 0.02, status: 'critical', statusLabel: 'Kritis', penalty: 15 },
        { key: 'duplicate', label: 'Baris duplikat', count: 29738, per100: 7.51, status: 'critical', statusLabel: 'Kritis', penalty: 10 },
        { key: 'deepNesting', label: 'Nesting terlalu dalam', count: 85101, per100: 27.55, status: 'critical', statusLabel: 'Kritis', penalty: 30 },
      ],
      languages: [],
      examples: {},
      scannedFiles: 10,
      scannedLines: 395778,
      coverage: 1,
    },
    quality: { score: 60, penalty: 40, breakdown: [] },
    review: { score: 81, count: 103, highlights: [], insights: [] },
    recurringIssues: [],
    repeatedFixFiles: [],
    hotspots: [],
    actions: [],
    ...overrides,
  } as unknown as Scorecard;
}

describe('buildPerformanceInsights', () => {
  it('mengembalikan semua komponen <100 urut kenaikan skor berbobot', () => {
    const levers = buildPerformanceInsights(cardFixture());
    expect(levers.map((lever) => lever.key)).toEqual([
      'collaboration',
      'quality',
      'skill',
      'releaseFlow',
      'consistency',
    ]);
    expect(levers.map((lever) => lever.ceilingGain)).toEqual([13.8, 10, 8.1, 1.95, 1.1]);
    expect(levers.every((lever) => lever.source === 'lokal')).toBe(true);
  });

  it('memberi satuan kerja dan kenaikan per unit untuk kolaborasi', () => {
    const collaboration = buildPerformanceInsights(cardFixture())[0];
    expect(collaboration.label).toBe('Kolaborasi');
    expect(collaboration.speed).toBe('cepat');
    expect(collaboration.gainPerUnit).toBe(0.11);
    expect(collaboration.unit).toContain('komentar');
  });

  it('menandai Skill tertahan karena penalti mentok dan tanpa gain per unit', () => {
    const skill = buildPerformanceInsights(cardFixture()).find((lever) => lever.key === 'skill');
    expect(skill?.speed).toBe('tertahan');
    expect(skill?.blocked).toMatchObject({ current: 27.55, threshold: 12 });
    expect(skill?.gainPerUnit).toBeUndefined();
  });

  it('tidak memakai angka temuan absolut duplikat sebagai status kritis', () => {
    const skill = buildPerformanceInsights(cardFixture()).find((lever) => lever.key === 'skill');
    expect(skill?.condition?.toLowerCase()).not.toContain('duplikat');
    expect(skill?.condition).toContain('27,55/100');
  });

  it('mengosongkan daftar bila semua komponen sudah 100', () => {
    const scores = {
      productivity: 100,
      quality: 100,
      skill: 100,
      collaboration: 100,
      consistency: 100,
      releaseFlow: 100,
    } as Record<ComponentKey, number>;
    expect(buildPerformanceInsights(cardFixture({}, scores))).toEqual([]);
  });
});

describe('buildTrainingPlan', () => {
  it('mengambil maksimal tiga langkah, cepat lebih dulu, Skill tertahan tidak masuk', () => {
    const plan = buildTrainingPlan(cardFixture());
    expect(plan.steps).toHaveLength(3);
    expect(plan.steps.map((step) => step.key)).toEqual(['collaboration', 'releaseFlow', 'quality']);
    expect(plan.steps[0].now).toContain('7 komentar review');
    expect(plan.steps[0].now).toContain('0,6 per bulan');
    expect(plan.steps[0].done).toContain('Setiap bulan sampai Desember');
    expect(plan.steps[0].impact).toContain('0,11');
    expect(plan.steps[0].impact).toContain('0,67');
    expect(plan.steps[0].impact).toContain('1,34');
    expect(plan.steps[0].impact).toContain('13,8');
    expect(plan.steps[1].done).toContain('Setiap bulan sampai Desember');
    expect(plan.steps[1].impact).toContain('0,75');
    expect(plan.steps[1].impact).toContain('0,07');
    expect(plan.steps[2].now).toContain('Perbaikan ulang kode sendiri 13 persen');
    expect(plan.steps[2].impact).toContain('0,89');
    expect(plan.steps[2].impact).toContain('10 poin');
  });

  it('memakai bahasa lugas tanpa simbol atau jargon lama', () => {
    const plan = buildTrainingPlan(cardFixture());
    const text = [
      ...plan.steps.flatMap((step) => [step.now, step.done, step.impact]),
      plan.security.text,
    ].join(' ');
    for (const banned of ['≈', '/bln', 'YTD', 'self-rework', 'fix-atas-fix', 'ceiling', 'jangkauan']) {
      expect(text).not.toContain(banned);
    }
  });

  it('mengutamakan langkah cepat di jendela pendek meski plafonnya lebih kecil', () => {
    const scores30 = {
      productivity: 100,
      quality: 93,
      skill: 54,
      collaboration: 67,
      consistency: 100,
      releaseFlow: 65,
    } as Record<ComponentKey, number>;
    const plan = buildTrainingPlan(
      cardFixture(
        {
          period: { start: '2026-11-09', end: '2026-12-09', days: 30, months: 1, ytd: false },
          evidence: {
            months: 1,
            reviewsPerMonth: 0.2,
            reviewActions: 2,
            mrsReviewedPerMonth: 0.1,
            releaseReachPct: 65,
            selfReworkPct: 7,
            fixOnFix: 0,
            repeatedFiles: 2,
            monthlyStability: 0,
            activeWorkdayRatio: 80,
            weeksWithCommit: 4,
            totalWeeks: 5,
          },
        } as Partial<Scorecard>,
        scores30,
      ),
    );
    expect(plan.steps.map((step) => step.key)).toEqual(['collaboration', 'releaseFlow', 'quality']);
    expect(plan.steps.map((step) => step.ceilingGain)).toEqual([4.95, 5.25, 1.75]);
    expect(plan.steps[0].now).toContain('bulan ini kamu menulis 2 komentar review');
  });

  it('tidak mengklaim plafon +6,9 poin untuk Skill', () => {
    expect(JSON.stringify(buildTrainingPlan(cardFixture()))).not.toContain('6,9');
  });

  it('memakai angka secret resmi bertanggal, bukan 71 temuan pemindai lokal', () => {
    const security = buildTrainingPlan(cardFixture()).security;
    expect(security.text).toContain('4 temuan');
    expect(security.text).toContain('testid.ts');
    expect(security.text).not.toContain('71');
    expect(security.source).toBe('Rapor Talent 8 Des 2026');
  });
});
