import { describe, it, expect } from 'vitest';
import { buildIssuePrompt, MAX_PROMPT_EVIDENCE } from '../src/lib/issue-prompt';

const base = {
  subject: 'Isu statis: Nesting terlalu dalam',
  periodDays: 30,
  explanation: 'Nesting dalam menyulitkan pembacaan.',
  action: 'Pakai early return.',
  stats: [
    { label: 'Jumlah', value: '85.784' },
    { label: 'Status', value: 'Kritis' },
  ],
};

describe('buildIssuePrompt', () => {
  it('memuat konteks, angka, dan proyek dengan path lengkap', () => {
    const prompt = buildIssuePrompt({
      ...base,
      evidence: [
        {
          project: 'grup/repo-a',
          items: ['src/lib/a.ts:12', 'src/lib/a.ts:18'],
        },
      ],
    });
    expect(prompt).toContain('Isu statis: Nesting terlalu dalam');
    expect(prompt).toContain('30 hari terakhir');
    expect(prompt).toContain('Jumlah: 85.784 · Status: Kritis');
    expect(prompt).toContain('repo-a (grup/repo-a)');
    expect(prompt).toContain('- src/lib/a.ts:12');
    expect(prompt).toContain('Pakai early return.');
    expect(prompt).toContain('Balas dalam Bahasa Indonesia.');
  });

  it('membatasi bukti dan memberi tahu jumlah yang disembunyikan', () => {
    const items = Array.from({ length: 20 }, (_, index) => `src/file-${index}.ts:1`);
    const prompt = buildIssuePrompt({
      ...base,
      evidence: [
        { project: 'grup/repo-a', items },
        { project: 'grup/repo-b', items },
        { project: 'grup/repo-c', items },
      ],
    });
    const evidenceLines = prompt.split('\n').filter((line) => line.startsWith('- src/file-'));
    expect(evidenceLines).toHaveLength(MAX_PROMPT_EVIDENCE);
    expect(prompt).toContain(`Menampilkan ${MAX_PROMPT_EVIDENCE} dari 60 bukti.`);
  });

  it('menandai proyek yang tidak tercatat', () => {
    const prompt = buildIssuePrompt({ ...base, evidence: [] });
    expect(prompt).toContain('Proyek/service: tidak tercatat');
    expect(prompt).toContain('Belum ada lokasi rinci');
    expect(prompt).not.toContain('###');
  });
});
