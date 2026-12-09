import { beforeEach, describe, expect, it, vi } from 'vitest';
import { detectLanguage, payloadLanguageMismatch } from '../src/lib/ai/language-check';

const { completionMock } = vi.hoisted(() => ({ completionMock: vi.fn() }));

vi.mock('../src/lib/ai/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/lib/ai/client')>();
  return { ...actual, runAiCompletionEx: completionMock };
});

vi.mock('../src/lib/settings', () => ({
  getSettings: () => ({
    aiProvider: 'custom',
    aiApiKey: 'test-key',
    geminiApiKey: '',
    aiBaseUrl: 'http://localhost:9',
    aiModel: 'test-model',
    aiModelProductivity: 'test-model',
  }),
}));

import { preReviewCodeSecurity } from '../src/lib/ai/pre-review';

const ENGLISH = {
  score: 70,
  summary:
    'The diff is truncated and this review should catch issues because the code could fail when state is shared.',
  findings: [
    {
      severity: 'important',
      title: 'Duplicate step',
      description:
        'This step should be removed because it is duplicated and the shared state could leak between tests.',
    },
  ],
};

const INDONESIAN = {
  score: 70,
  summary:
    'Perubahan ini sudah rapi dan tidak ada masalah besar yang perlu diperbaiki, tetapi ada catatan kecil untuk kebersihan kode.',
  findings: [
    {
      severity: 'important',
      title: 'Langkah duplikat',
      description:
        'Langkah ini sebaiknya dihapus karena isinya sama dengan berkas lain dan state yang dibagi bisa bocor.',
    },
  ],
};

function reply(payload: unknown, call = 1) {
  return {
    text: JSON.stringify(payload),
    model: `test-model-${call}`,
    provider: 'custom',
    finishReason: 'stop',
  };
}

describe('deteksi bahasa review', () => {
  it('membedakan teks Inggris dan Indonesia yang dominan', () => {
    expect(detectLanguage(ENGLISH.summary)).toBe('en');
    expect(detectLanguage(INDONESIAN.summary)).toBe('id');
    expect(detectLanguage('const a = 1;')).toBeNull();
  });

  it('menandai mismatch dari summary atau deskripsi temuan', () => {
    expect(payloadLanguageMismatch(ENGLISH)).toBe(true);
    expect(payloadLanguageMismatch(INDONESIAN)).toBe(false);
    expect(payloadLanguageMismatch({ ...INDONESIAN, findings: [ENGLISH.findings[0]] })).toBe(true);
  });
});

describe('retry bahasa pre-review', () => {
  beforeEach(() => completionMock.mockReset());

  it('mengulang sekali lalu memakai hasil Bahasa Indonesia', async () => {
    completionMock
      .mockResolvedValueOnce(reply(ENGLISH, 1))
      .mockResolvedValueOnce(reply(INDONESIAN, 2));

    const out = await preReviewCodeSecurity({ codeOrDiff: 'diff --git a/a.ts b/a.ts\n+const a = 1;' });

    expect(completionMock).toHaveBeenCalledTimes(2);
    expect(out.summary).toBe(INDONESIAN.summary);
    expect(out.model).toBe('test-model-2');
    expect(out.outputLanguageMismatch).toBe(false);
    expect(out.source).toBe('ai');
  });

  it('tidak mengulang bila keluaran sudah Bahasa Indonesia', async () => {
    completionMock.mockResolvedValueOnce(reply(INDONESIAN));

    const out = await preReviewCodeSecurity({ codeOrDiff: 'diff --git a/a.ts b/a.ts\n+const a = 1;' });

    expect(completionMock).toHaveBeenCalledTimes(1);
    expect(out.outputLanguageMismatch).toBe(false);
  });

  it('menandai mismatch bila retry tetap Inggris tanpa jatuh ke aturan statis', async () => {
    completionMock
      .mockResolvedValueOnce(reply(ENGLISH, 1))
      .mockResolvedValueOnce(reply(ENGLISH, 2));

    const out = await preReviewCodeSecurity({ codeOrDiff: 'diff --git a/a.ts b/a.ts\n+const a = 1;' });

    expect(completionMock).toHaveBeenCalledTimes(2);
    expect(out.outputLanguageMismatch).toBe(true);
    expect(out.source).toBe('ai');
  });
});
