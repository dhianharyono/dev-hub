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
      mergedMrs: 20,
      messageQuality: 74.7,
      releasePointsPerMonth: 153.9,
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
    expect(plan.steps[0].done).toContain('sepanjang 1 Jan sampai 31 Des totalnya 68 komentar review di 68 MR rekan berbeda');
    expect(plan.steps[0].done).toContain('Sekarang 7 komentar di 4 MR, kurang 61 komentar dan 64 MR.');
    expect(plan.steps[0].impact).toContain('0,11');
    expect(plan.steps[0].impact).toContain('0,67');
    expect(plan.steps[0].impact).toContain('1,34');
    expect(plan.steps[0].impact).toContain('13,8');
    expect(plan.steps[1].done).toContain('100 persen commit sampai ke master dan minimal 12 poin alur per bulan');
    expect(plan.steps[1].done).toContain('Sekarang 72,5 persen dan');
    expect(plan.steps[1].impact).toContain('0,75');
    expect(plan.steps[1].impact).toContain('0,07');
    expect(plan.steps[2].now).toContain('Perbaikan ulang kode sendiri 13 persen');
    expect(plan.steps[2].done).toContain('potongan 0 poin, artinya skor 100.');
    expect(plan.steps[2].impact).toContain('0,89');
    expect(plan.steps[2].impact).toContain('10 poin');
    for (const step of plan.steps) {
      expect(step.done.startsWith('Selesai bila:')).toBe(false);
      expect(step.done.startsWith('Target:')).toBe(false);
    }
  });

  it('menyebut penyumbang potongan terbesar pada target Kualitas', () => {
    const plan = buildTrainingPlan(
      cardFixture({
        quality: {
          score: 60,
          penalty: 40,
          breakdown: [
            { key: 'selfRework', label: 'Self-rework (≤21 hari)', count: 100, unit: 'baris', ratio: 13, ratioLabel: '13% baris ditambah', penalty: 30, maxPenalty: 30 },
            { key: 'fixOnFix', label: 'Fix-atas-fix', count: 61, unit: 'commit', ratio: 6.1, ratioLabel: '6,1 / 100 commit', penalty: 10, maxPenalty: 20 },
          ],
        },
      }),
    );
    const quality = plan.steps.find((step) => step.key === 'quality');
    expect(quality?.done).toContain('Sekarang potongan 40 poin; penyumbang terbesar perbaikan ulang kode sendiri 30 poin (13 persen baris ditambah).');
    expect(quality?.done).not.toContain('Self-rework');
    expect(quality?.done).not.toContain('%');
  });

  it('menyebut periode jendela dan kebutuhan komentar pada langkah Kolaborasi', () => {
    const scores90 = {
      productivity: 100,
      quality: 80,
      skill: 54,
      collaboration: 56,
      consistency: 100,
      releaseFlow: 84,
    } as Record<ComponentKey, number>;
    const plan = buildTrainingPlan(
      cardFixture(
        {
          period: { start: '2026-09-10', end: '2026-12-09', days: 90, months: 3, ytd: false },
          evidence: {
            months: 2.96,
            reviewActions: 12,
            mrsReviewed: 8,
            reviewsPerMonth: 4.1,
            mrsReviewedPerMonth: 2.7,
            mergedMrs: 18,
            messageQuality: 70,
            releasePointsPerMonth: 240,
            releaseReachPct: 84,
            selfReworkPct: 9.7,
            fixOnFix: 0,
            repeatedFiles: 3,
            monthlyStability: 60,
            activeWorkdayRatio: 80,
            weeksWithCommit: 39,
            totalWeeks: 43,
            commits: 1350,
            commitsPerMonth: 456,
          },
        } as Partial<Scorecard>,
        scores90,
      ),
    );
    const collaboration = plan.steps.find((step) => step.key === 'collaboration');
    expect(collaboration?.done).toContain('dalam 3 bulan terakhir totalnya 18 komentar review di 18 MR rekan berbeda');
    expect(collaboration?.done).toContain('Sekarang 12 komentar di 8 MR, kurang 6 komentar dan 10 MR.');
    expect(collaboration?.done).not.toContain('bulan ini');
    expect(plan.steps.filter((step) => step.key !== 'collaboration').every((step) => !step.done.startsWith('Target:'))).toBe(true);
  });

  it('menutup langkah Kolaborasi dengan sudah tercapai bila target periode terpenuhi', () => {
    const scores = {
      productivity: 100,
      quality: 100,
      skill: 100,
      collaboration: 50,
      consistency: 100,
      releaseFlow: 100,
    } as Record<ComponentKey, number>;
    const plan = buildTrainingPlan(
      cardFixture(
        {
          period: { start: '2026-12-01', end: '2026-12-09', days: 9, months: 0.3, ytd: false },
          evidence: { months: 0.3, reviewActions: 6, mrsReviewed: 6, reviewsPerMonth: 6, mrsReviewedPerMonth: 6 },
        } as Partial<Scorecard>,
        scores,
      ),
    );
    const collaboration = plan.steps.find((step) => step.key === 'collaboration');
    expect(collaboration?.done).toContain('Sekarang 6 komentar di 6 MR, sudah tercapai.');
  });

  it('menulis target Skill, Konsistensi, dan Produktivitas dengan angka periode', () => {
    const base = cardFixture();
    const all = (value: number): Record<ComponentKey, number> => ({
      productivity: value,
      quality: value,
      skill: value,
      collaboration: value,
      consistency: value,
      releaseFlow: value,
    });
    const withScores = (scores: Record<ComponentKey, number>): Scorecard => ({
      ...base,
      scores,
      components: base.components.map((component) => ({ ...component, score: scores[component.key] })),
    });

    const skillCard = withScores({ ...all(100), skill: 90 });
    skillCard.skill = {
      ...base.skill,
      score: 90,
      penalty: 10,
      issues: [
        { key: 'deepNesting', label: 'Nesting terlalu dalam', count: 10, per100: 2, status: 'warn', statusLabel: 'Perhatian', penalty: 10, countAfter: 10, countAfterExact: true },
      ],
    };
    const skill = buildTrainingPlan(skillCard).steps[0];
    expect(skill.key).toBe('skill');
    expect(skill.done).toContain('Sekarang potongan 10 poin; terbesar nesting terlalu dalam 10 poin (2 per 100 baris).');

    const consistencyCard = withScores({ ...all(100), consistency: 50 });
    consistencyCard.period = { start: '2026-09-10', end: '2026-12-09', days: 90, months: 3, ytd: false };
    consistencyCard.evidence = {
      ...base.evidence,
      weeksWithCommit: 10,
      totalWeeks: 13,
      activeWorkdayRatio: 70,
      messageQuality: 80,
      monthlyStability: 50,
    };
    const consistency = buildTrainingPlan(consistencyCard).steps[0];
    expect(consistency.key).toBe('consistency');
    expect(consistency.done).toContain('commit di semua 13 minggu, minimal 60 persen hari kerja, pesan commit 100 persen, dan stabilitas bulanan 100.');
    expect(consistency.done).toContain('Sekarang 10 minggu, 70 persen, pesan commit 80 persen, stabilitas 50.');

    const productivityCard = withScores({ ...all(100), productivity: 50 });
    productivityCard.period = { start: '2026-09-10', end: '2026-12-09', days: 90, months: 3, ytd: false };
    productivityCard.evidence = {
      ...base.evidence,
      months: 3,
      commits: 60,
      commitsPerMonth: 20,
      mergedMrs: 3,
    };
    const productivity = buildTrainingPlan(productivityCard).steps[0];
    expect(productivity.key).toBe('productivity');
    expect(productivity.done).toContain('berarti 72 commit dan 6 MR dalam 3 bulan terakhir. Sekarang 60 commit dan 3 MR, kurang 12 commit dan 3 MR.');
  });

  it('memakai bahasa lugas tanpa simbol atau jargon lama', () => {
    const plan = buildTrainingPlan(cardFixture());
    const text = [
      ...plan.steps.flatMap((step) => [step.now, step.done, step.impact]),
      plan.security.text,
    ].join(' ');
    for (const banned of ['≈', '%', '/bln', 'YTD', 'self-rework', 'fix-atas-fix', 'ceiling', 'jangkauan']) {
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
            mrsReviewed: 1,
            mrsReviewedPerMonth: 0.1,
            mergedMrs: 2,
            messageQuality: 80,
            releasePointsPerMonth: 140,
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
