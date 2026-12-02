import { describe, it, expect } from 'vitest';
import {
  EMPTY_COUNTS,
  ISSUE_MASK_BITS,
  serializeIssues,
  type IssueBundle,
} from '../src/lib/code-issues';
import { issueSignature } from '../src/lib/issue-fixed';
import { afterFixTotals } from '../src/lib/skill-after-fix';
import type { ScoreFile } from '../src/lib/scoring';

const SIGNATURE = issueSignature('console.log("x");');

function bundleJson(key: keyof typeof EMPTY_COUNTS, count: number): string {
  const bundle: IssueBundle = {
    lines: 1,
    counts: { ...EMPTY_COUNTS, [key]: count },
  };
  return serializeIssues(bundle);
}

function row(partial: Partial<ScoreFile>): ScoreFile {
  return {
    sha: 'sha',
    project_id: 1,
    path: 'src/a.ts',
    added: 1,
    deleted: 0,
    added_hashes: null,
    deleted_hashes: null,
    issues_json: null,
    issue_masks: null,
    issue_added: null,
    issue_deleted: null,
    ...partial,
  } as ScoreFile;
}

describe('afterFixTotals', () => {
  it('menghitung sisa sekali per file walau file muncul di beberapa commit', () => {
    const added = row({
      sha: 'a',
      issues_json: bundleJson('debugPrint', 1),
      issue_added: JSON.stringify([SIGNATURE]),
      issue_masks: JSON.stringify([ISSUE_MASK_BITS.debugPrint]),
    });
    const deleted = row({
      sha: 'b',
      added: 0,
      deleted: 1,
      issues_json: serializeIssues({ lines: 0, counts: { ...EMPTY_COUNTS } }),
      issue_added: JSON.stringify([]),
      issue_masks: JSON.stringify([]),
      issue_deleted: JSON.stringify([SIGNATURE]),
    });

    const totals = afterFixTotals([added, deleted]);
    expect(totals.get('debugPrint')).toEqual({ count: 1, after: 0 });
  });

  it('menghitung baris identik berulang sebagai satu per satu perbaikan', () => {
    const sig = issueSignature('}');
    const first = row({
      sha: 'a',
      issues_json: bundleJson('deepNesting', 2),
      issue_added: JSON.stringify([sig, sig]),
      issue_masks: JSON.stringify([
        ISSUE_MASK_BITS.deepNesting,
        ISSUE_MASK_BITS.deepNesting,
      ]),
    });
    const second = row({
      sha: 'b',
      added: 0,
      deleted: 1,
      issues_json: serializeIssues({ lines: 0, counts: { ...EMPTY_COUNTS } }),
      issue_added: JSON.stringify([]),
      issue_masks: JSON.stringify([]),
      issue_deleted: JSON.stringify([sig]),
    });

    const totals = afterFixTotals([second, first]);
    expect(totals.get('deepNesting')).toEqual({ count: 2, after: 1 });
  });

  it('memakai cuplikan lokasi bila sidik jari baris belum tersedia', () => {
    const legacy = row({
      issues_json: JSON.stringify({
        lines: 1,
        counts: { ...EMPTY_COUNTS, secret: 1 },
        loc: { secret: [{ line: 1, snippet: 'const API_KEY = "abc12345";' }] },
      }),
    });
    const totals = afterFixTotals([legacy]);
    expect(totals.get('secret')).toEqual({ count: 1, after: 1 });
  });
});
