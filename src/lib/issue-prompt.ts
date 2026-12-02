export interface PromptStat {
  label: string;
  value: string;
}

export interface PromptEvidence {
  project: string;
  items: string[];
}

export interface IssuePromptInput {
  subject: string;
  periodDays: number;
  explanation: string;
  action: string;
  stats: PromptStat[];
  evidence: PromptEvidence[];
}

/** Batas baris bukti agar prompt tetap ringkas saat ditempel ke LLM. */
export const MAX_PROMPT_EVIDENCE = 40;

const MAX_PER_GROUP = 8;

function projectLabel(project: string): string {
  if (!project) return 'Proyek tidak tercatat';
  if (project === 'Proyek tidak dikenal') return project;
  const short = project.split('/').filter(Boolean).pop() ?? project;
  return short === project ? project : `${short} (${project})`;
}

function takeEvidence(evidence: PromptEvidence[]): PromptEvidence[] {
  const shown = evidence.map((group) => ({ project: group.project, items: [] as string[] }));
  let taken = 0;
  evidence.forEach((group, index) => {
    const items = group.items.slice(0, MAX_PER_GROUP);
    shown[index].items.push(...items);
    taken += items.length;
  });
  evidence.forEach((group, index) => {
    if (taken >= MAX_PROMPT_EVIDENCE) return;
    const start = shown[index].items.length;
    const items = group.items.slice(start, start + (MAX_PROMPT_EVIDENCE - taken));
    shown[index].items.push(...items);
    taken += items.length;
  });
  return shown.filter((group) => group.items.length > 0);
}

/**
 * Susun prompt siap tempel untuk LLM milik pengguna: konteks temuan, angka,
 * contoh bukti tanpa cuplikan kode, lalu permintaan perbaikan yang jelas.
 */
export function buildIssuePrompt(input: IssuePromptInput): string {
  const statsLine = input.stats.map((stat) => `${stat.label}: ${stat.value}`).join(' · ');
  const totalEvidence = input.evidence.reduce((sum, group) => sum + group.items.length, 0);
  const shown = takeEvidence(input.evidence);
  const shownCount = shown.reduce((sum, group) => sum + group.items.length, 0);
  const projects = input.evidence.map((group) => group.project).filter(Boolean);

  const lines: string[] = [
    'Tolong periksa masalah kualitas kode berikut dan bantu saya menyusun rencana perbaikannya.',
    '',
    '## Konteks',
    `- Temuan: ${input.subject}`,
    `- Periode pemindaian: ${
      input.periodDays > 0 ? `${input.periodDays} hari terakhir` : 'periode berjalan'
    }`,
  ];
  if (statsLine) lines.push(`- Angka: ${statsLine}`);
  lines.push(
    `- Proyek/service: ${
      projects.length > 0 ? projects.map(projectLabel).join(', ') : 'tidak tercatat'
    }`,
    '',
    '## Kenapa ini penting',
    input.explanation || 'Temuan ini menurunkan kualitas kode dan menambah biaya perawatan.',
    '',
    '## Contoh bukti',
  );

  if (shown.length === 0) {
    lines.push('- Belum ada lokasi rinci. Pakai angka dan kategori di atas sebagai titik awal.');
  } else {
    shown.forEach((group, index) => {
      if (group.project) lines.push(`### ${projectLabel(group.project)}`);
      for (const item of group.items) lines.push(`- ${item}`);
      if (index < shown.length - 1) lines.push('');
    });
    if (totalEvidence > shownCount) {
      lines.push(
        '',
        `Menampilkan ${shownCount} dari ${totalEvidence} bukti. Selebihnya mengikuti pola yang sama.`,
      );
    }
  }

  lines.push(
    '',
    '## Yang perlu dilakukan',
    input.action || 'Perbaiki akar masalahnya, bukan gejalanya, lalu verifikasi dengan tes.',
    '',
    '## Permintaan saya',
    '1. Periksa apakah temuan di atas benar ada pada kode proyek tersebut. Sebut file dan baris yang perlu diubah.',
    '2. Urutkan perbaikan dari yang paling berdampak dan kelompokkan per file.',
    '3. Tulis langkah perbaikan konkret beserta contoh kode sebelum dan sesudah.',
    '4. Sebutkan tes atau cara verifikasi supaya perilaku lain tidak rusak.',
    '5. Tandai bagian yang butuh keputusan saya sebelum kode diubah.',
    '',
    'Balas dalam Bahasa Indonesia. Jangan mengubah kode sebelum saya setuju.',
  );

  return lines.join('\n');
}
