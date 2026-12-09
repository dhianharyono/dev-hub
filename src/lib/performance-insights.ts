/**
 * Pengungkit skor dari data riil Scorecard. Setiap baris menyebut kenaikan
 * skor berbobot (plafon), sifat, satuan kerja, dan syarat bergerak. Review LLM
 * tidak dipakai di sini: bukan bagian dari 6 komponen skor.
 */
import { ISSUE_MAX_PENALTY, ISSUE_THRESHOLDS } from "./code-issues";
import { COMPONENT_LABELS, ROLE_TARGETS, type ComponentKey, type Scorecard } from "./scoring";

export type LeverSpeed = "cepat" | "sedang" | "lambat" | "tertahan";

export interface BlockedLever {
  reason: string;
  current: number;
  threshold: number;
}

export interface ScoreLever {
  key: ComponentKey;
  label: string;
  score: number;
  weight: number;
  /** (100 - skor) × bobot efektif / 100 — plafon, bukan hasil satu aksi. */
  ceilingGain: number;
  speed: LeverSpeed;
  unit?: string;
  gainPerUnit?: number;
  condition?: string;
  blocked?: BlockedLever;
  source: "rapor" | "lokal";
}

export interface TrainingStep {
  key: ComponentKey;
  label: string;
  score: number;
  ceilingGain: number;
  /** Kondisi apa adanya, bisa dicek di GitLab. */
  now: string;
  /** Syarat selesai yang bisa diverifikasi. */
  done: string;
  /** Kenaikan skor komponen dan batas paling tingginya. */
  impact: string;
}

export interface SecurityNote {
  label: string;
  status: string;
  text: string;
  source: string;
}

export interface TrainingPlan {
  steps: TrainingStep[];
  security: SecurityNote;
}

/** Angka resmi Rapor Talent 8 Des 2026 (konstanta acuan bertanggal, bukan impor PDF). */
export const RAPOR_2026_12_08 = {
  period: "1 Jan – 8 Des 2026",
  overall: 65,
  grade: "C",
  components: {
    productivity: 100,
    quality: 60,
    skill: 46,
    collaboration: 8,
    consistency: 89,
    releaseFlow: 87,
  } satisfies Record<ComponentKey, number>,
  secretFindings: 4,
  duplicatePer100: 2.03,
  duplicateStatus: "Perhatian",
  nestingPer100: 27.55,
} as const;

const round2 = (n: number) => Math.round(n * 100) / 100;
const fmt = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 2 });

function blockedIssueOf(card: Scorecard): BlockedLever | undefined {
  const blocked = [...card.skill.issues]
    .filter((issue) => issue.penalty > 0 && issue.penalty >= ISSUE_MAX_PENALTY[issue.key] - 0.05)
    .sort((a, b) => b.penalty - a.penalty)[0];
  if (!blocked) return undefined;
  return {
    reason: blocked.label.toLowerCase(),
    current: blocked.per100,
    threshold: ISSUE_THRESHOLDS[blocked.key].critical,
  };
}

function leverOf(card: Scorecard, key: ComponentKey): Omit<ScoreLever, "score" | "weight" | "ceilingGain" | "source"> | null {
  const evidence = card.evidence;
  const months = Math.max(1, evidence.months);
  const weight = card.components.find((component) => component.key === key)?.effectiveWeight ?? 0;
  switch (key) {
    case "collaboration":
      return {
        key,
        label: COMPONENT_LABELS[key],
        speed: "cepat",
        unit: "komentar review / MR rekan",
        gainPerUnit: round2((50 * (weight / 100)) / (ROLE_TARGETS.reviewPerMonth * months)),
        condition: `${ROLE_TARGETS.reviewPerMonth} komentar + ${ROLE_TARGETS.mrReviewedPerMonth} MR rekan/bulan`,
      };
    case "quality":
      return {
        key,
        label: COMPONENT_LABELS[key],
        speed: "lambat",
        unit: "1–2 bulan",
        condition: "self-rework <5%, fix-atas-fix 0",
      };
    case "skill": {
      const blocked = blockedIssueOf(card);
      if (blocked) {
        return {
          key,
          label: COMPONENT_LABELS[key],
          speed: "tertahan",
          unit: "per 100 baris",
          condition: `${blocked.reason} ${fmt(blocked.current)}/100 (ambang ${blocked.threshold})`,
          blocked,
        };
      }
      return {
        key,
        label: COMPONENT_LABELS[key],
        speed: "sedang",
        unit: "per 100 baris",
        condition: "temuan statis di bawah ambang kritis",
      };
    }
    case "releaseFlow":
      return {
        key,
        label: COMPONENT_LABELS[key],
        speed: "sedang",
        unit: "1% jangkauan master",
        gainPerUnit: Math.round(0.5 * (weight / 100) * 1000) / 1000,
        condition: `${fmt(evidence.releaseReachPct)}% → 100%`,
      };
    case "consistency":
      return {
        key,
        label: COMPONENT_LABELS[key],
        speed: "lambat",
        unit: "bulanan",
        condition: `stabilitas bulanan ${fmt(evidence.monthlyStability)}`,
      };
    case "productivity":
      return {
        key,
        label: COMPONENT_LABELS[key],
        speed: "lambat",
        unit: "commit/bulan",
        condition: `target role ${ROLE_TARGETS.commitPerMonth} commit/bulan`,
      };
    default:
      return null;
  }
}

/** Semua komponen bernilai <100, urut kenaikan skor berbobot terbesar. */
export function buildPerformanceInsights(card: Scorecard): ScoreLever[] {
  const levers: ScoreLever[] = [];
  for (const component of card.components) {
    if (component.score === null || component.score >= 100) continue;
    const lever = leverOf(card, component.key);
    if (!lever) continue;
    const score = component.score;
    levers.push({
      ...lever,
      score,
      weight: component.weight,
      ceilingGain: round2((100 - score) * (component.effectiveWeight / 100)),
      source: "lokal",
    });
  }
  return levers.sort((a, b) => b.ceilingGain - a.ceilingGain);
}

function stepOf(card: Scorecard, lever: ScoreLever): TrainingStep | null {
  const evidence = card.evidence;
  const months = Math.max(1, evidence.months);
  const isYtd = card.period.ytd;
  const span = isYtd
    ? "setahun ini"
    : card.period.days <= 31
      ? "bulan ini"
      : `dalam ${Math.max(1, Math.round(months))} bulan terakhir`;
  const cap = lever.ceilingGain;
  const capPerMonth = round2(cap / months);
  const base = {
    key: lever.key,
    label: lever.label,
    score: lever.score,
    ceilingGain: cap,
  };
  switch (lever.key) {
    case "collaboration": {
      const monthlyHalf = round2((50 * (lever.weight / 100)) / months);
      return {
        ...base,
        now: `${span} kamu menulis ${fmt(evidence.reviewActions)} komentar review, sekitar ${fmt(evidence.reviewsPerMonth)} per bulan.`,
        done: isYtd
          ? `Setiap bulan sampai Desember: ${ROLE_TARGETS.reviewPerMonth} MR rekan berbeda punya komentar darimu, plus ${ROLE_TARGETS.reviewPerMonth} komentar review.`
          : `${ROLE_TARGETS.reviewPerMonth} MR rekan berbeda punya komentar darimu bulan ini.`,
        impact: isYtd
          ? `Tiap komentar menambah sekitar ${fmt(lever.gainPerUnit ?? 0)} skor. Satu bulan dengan ${ROLE_TARGETS.reviewPerMonth} komentar saja menambah sekitar ${fmt(monthlyHalf)} poin; dengan ${ROLE_TARGETS.reviewPerMonth} komentar dan ${ROLE_TARGETS.mrReviewedPerMonth} MR sekitar ${fmt(round2(monthlyHalf * 2))} poin. Batas paling tinggi sepanjang tahun ${fmt(cap)} poin.`
          : `Tiap komentar di MR berbeda menambah sekitar ${fmt(lever.gainPerUnit ?? 0)} skor. Batas paling tinggi komponen ini ${fmt(cap)} poin.`,
      };
    }
    case "quality":
      return {
        ...base,
        now: `Perbaikan ulang kode sendiri ${fmt(evidence.selfReworkPct)} persen dari baris tambahan, ${fmt(evidence.fixOnFix)} perbaikan yang menimpa perbaikan sebelumnya, dan ${fmt(evidence.repeatedFiles)} file diperbaiki berulang.`,
        done: isYtd
          ? "Setiap bulan sampai Desember: perbaikan ulang kode sendiri di bawah 5 persen dan tidak ada perbaikan yang menimpa perbaikan sebelumnya."
          : "Perbaikan ulang kode sendiri di bawah 5 persen dan tidak ada perbaikan yang menimpa perbaikan sebelumnya bulan ini.",
        impact: isYtd
          ? `Satu bulan bersih menggeser rata-rata tahunan sekitar ${fmt(capPerMonth)} poin; batas paling tinggi sepanjang tahun ${fmt(cap)} poin.`
          : `Batas paling tinggi komponen ini ${fmt(cap)} poin, biasanya baru terasa setelah 1 sampai 2 bulan.`,
      };
    case "releaseFlow": {
      const nextReach = Math.min(100, Math.round(evidence.releaseReachPct + 10));
      const gain10 = round2((lever.gainPerUnit ?? 0) * 10);
      return {
        ...base,
        now: `${fmt(evidence.releaseReachPct)} persen commit sampai ke master.`,
        done: isYtd
          ? `Setiap bulan sampai Desember: minimal ${nextReach} persen commit bulan itu sampai ke master.`
          : `Minimal ${nextReach} persen commit bulan ini sampai ke master.`,
        impact: isYtd
          ? `Tiap tambahan 10 persen commit yang sampai ke master menambah sekitar ${fmt(gain10)} skor bila bertahan. Satu bulan saja menggeser rata-rata tahunan sekitar ${fmt(round2(gain10 / months))} poin; batas paling tinggi sepanjang tahun ${fmt(cap)} poin.`
          : `Tiap tambahan 10 persen commit yang sampai ke master menambah sekitar ${fmt(gain10)} skor. Batas paling tinggi komponen ini ${fmt(cap)} poin.`,
      };
    }
    case "consistency":
      return {
        ...base,
        now: `${fmt(evidence.weeksWithCommit)} dari ${fmt(evidence.totalWeeks)} minggu ada commit, dan ${fmt(evidence.activeWorkdayRatio)} persen hari kerja ada commit.`,
        done: isYtd
          ? "Setiap bulan sampai Desember: ada commit di minimal 60 persen hari kerja dan tidak ada minggu kosong."
          : "Ada commit di minimal 60 persen hari kerja dan tidak ada minggu kosong bulan ini.",
        impact: isYtd
          ? `Satu bulan belum langsung menaikkan skor; batas paling tinggi sepanjang tahun ${fmt(cap)} poin.`
          : `Batas paling tinggi komponen ini ${fmt(cap)} poin dan skornya bergerak bulanan.`,
      };
    case "skill": {
      const top = [...card.skill.issues]
        .filter((issue) => issue.count > 0)
        .sort((a, b) => b.penalty - a.penalty)[0];
      const threshold = top ? ISSUE_THRESHOLDS[top.key].critical : 0;
      return {
        ...base,
        now: `Temuan statis memotong ${fmt(card.skill.penalty)} poin${top ? `; ${top.label.toLowerCase()} ${fmt(top.per100)} per 100 baris` : ""}.`,
        done: isYtd
          ? `Setiap bulan sampai Desember: ${top ? top.label : "temuan statis"} di bawah ${threshold} per 100 baris.`
          : `${top ? top.label : "Temuan statis"} di bawah ${threshold} per 100 baris.`,
        impact: isYtd
          ? `Satu bulan bersih menggeser rata-rata tahunan sekitar ${fmt(capPerMonth)} poin; batas paling tinggi sepanjang tahun ${fmt(cap)} poin.`
          : `Batas paling tinggi komponen ini ${fmt(cap)} poin.`,
      };
    }
    case "productivity":
      return {
        ...base,
        now: `${fmt(evidence.commitsPerMonth)} commit per bulan.`,
        done: isYtd
          ? `Setiap bulan sampai Desember: minimal ${ROLE_TARGETS.commitPerMonth} commit dan ${ROLE_TARGETS.mrMergedPerMonth} MR yang digabungkan.`
          : `Minimal ${ROLE_TARGETS.commitPerMonth} commit dan ${ROLE_TARGETS.mrMergedPerMonth} MR yang digabungkan per bulan.`,
        impact: isYtd
          ? `Satu bulan sesuai target menjaga rata-rata tahunan; batas paling tinggi sepanjang tahun ${fmt(cap)} poin.`
          : `Batas paling tinggi komponen ini ${fmt(cap)} poin.`,
      };
    default:
      return null;
  }
}

const SPEED_RANK: Record<LeverSpeed, number> = {
  cepat: 0,
  sedang: 1,
  lambat: 2,
  tertahan: 3,
};

/** Maksimal 3 langkah deterministik + blok keamanan terpisah (bukan skor). */
export function buildTrainingPlan(card: Scorecard): TrainingPlan {
  const steps = buildPerformanceInsights(card)
    .filter((lever) => lever.speed !== "tertahan" && lever.ceilingGain > 0)
    .sort(
      (a, b) =>
        SPEED_RANK[a.speed] - SPEED_RANK[b.speed] || b.ceilingGain - a.ceilingGain,
    )
    .slice(0, 3)
    .map((lever) => stepOf(card, lever))
    .filter((step): step is TrainingStep => step !== null);

  return {
    steps,
    security: {
      label: "Secret tertulis",
      status: "Kritis",
      text: `${RAPOR_2026_12_08.secretFindings} temuan di Rapor Talent 8 Des 2026. 2 di antaranya terbukti string UI/test: testid.ts berisi 'form-password', UserSuccessModal.tsx menampilkan credentials.password. Verifikasi dulu sebelum rotasi. Pemindai lokal belum disamakan dengan rapor, jadi pakai angka resmi ini.`,
      source: "Rapor Talent 8 Des 2026",
    },
  };
}
