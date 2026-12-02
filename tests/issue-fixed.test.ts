import { describe, it, expect } from 'vitest';
import {
  countAfterFix,
  expiryOf,
  issueSignature,
  lineHash,
  remainingAfterDeletes,
  resolveFixState,
  type LineEvent,
} from '../src/lib/issue-fixed';

const HASH = 'a'.repeat(16);

function event(at: string, added: string[] = [], deleted: string[] = []): LineEvent {
  return { at, added, deleted };
}

describe('lineHash', () => {
  it('menormalkan spasi sehingga baris yang sama menghasilkan hash sama', () => {
    expect(lineHash("  const apiKey = 'x';  ")).toBe(lineHash("const apiKey = 'x';"));
    expect(lineHash('const   a   = 1;')).toBe(lineHash('const a = 1;'));
  });

  it('mengembalikan null untuk baris terlalu pendek', () => {
    expect(lineHash('a = 1')).toBeNull();
    expect(lineHash('   ')).toBeNull();
  });
});

describe('issueSignature', () => {
  it('tetap memberi sidik jari untuk baris pendek', () => {
    expect(issueSignature('}')).toHaveLength(16);
    expect(issueSignature('/>')).not.toBe(issueSignature('}'));
  });

  it('membedakan indentasi sehingga `}` pada level berbeda tidak tertukar', () => {
    expect(issueSignature('    }')).not.toBe(issueSignature('        }'));
  });

  it('menyamakan spasi di dalam baris', () => {
    expect(issueSignature('  const a  =  1;')).toBe(issueSignature('  const a = 1;'));
  });
});

describe('remainingAfterDeletes', () => {
  it('menghitung satu perbaikan walau baris identik muncul berkali-kali', () => {
    const occurrences = new Map([['brace', 5]]);
    const added = new Map([['brace', 5]]);
    const deleted = new Map([['brace', 1]]);
    expect(remainingAfterDeletes(occurrences, added, deleted)).toBe(4);
  });

  it('menghitung semua baris identik sudah hilang', () => {
    const occurrences = new Map([['brace', 3]]);
    const added = new Map([['brace', 3]]);
    const deleted = new Map([['brace', 3]]);
    expect(remainingAfterDeletes(occurrences, added, deleted)).toBe(0);
  });

  it('menganggap belum diperbaiki bila sidik jari tidak punya catatan penambahan', () => {
    expect(remainingAfterDeletes(new Map([['x', 2]]), new Map(), new Map())).toBe(2);
  });
});

describe('resolveFixState', () => {
  it('tetap terbuka bila baris hanya pernah ditambahkan', () => {
    expect(resolveFixState(HASH, [event('2026-11-09T02:00:00Z', [HASH])])).toEqual({
      state: 'open',
      fixedAt: null,
    });
  });

  it('menandai diperbaiki bila commit sesudahnya menghapus baris itu', () => {
    const state = resolveFixState(HASH, [
      event('2026-11-09T02:00:00Z', [HASH]),
      event('2026-11-20T03:00:00Z', [], [HASH]),
    ]);
    expect(state).toEqual({ state: 'fixed', fixedAt: '2026-11-20T03:00:00Z' });
  });

  it('tetap terbuka bila baris ditambahkan lagi setelah dihapus', () => {
    const state = resolveFixState(HASH, [
      event('2026-11-09T02:00:00Z', [HASH]),
      event('2026-11-20T03:00:00Z', [], [HASH]),
      event('2026-11-22T01:00:00Z', [HASH]),
    ]);
    expect(state.state).toBe('open');
  });

  it('menganggap baris ada bila commit yang sama menambah dan menghapus', () => {
    const state = resolveFixState(HASH, [event('2026-11-10T01:00:00Z', [HASH], [HASH])]);
    expect(state.state).toBe('open');
  });

  it('menganggap terbuka bila hash tidak terlacak atau hash kosong', () => {
    expect(resolveFixState(null, [event('2026-11-10T01:00:00Z', [], [HASH])])).toEqual({
      state: 'open',
      fixedAt: null,
    });
    expect(resolveFixState('b'.repeat(16), [event('2026-11-10T01:00:00Z', [HASH])])).toEqual({
      state: 'open',
      fixedAt: null,
    });
  });
});

describe('countAfterFix', () => {
  it('mengurangi jumlah dengan baris yang sudah dihapus bila semua terlacak', () => {
    const result = countAfterFix(
      2,
      [HASH, 'b'.repeat(16)],
      [
        event('2026-11-09T02:00:00Z', [HASH, 'b'.repeat(16)]),
        event('2026-11-20T03:00:00Z', [], [HASH]),
      ],
    );
    expect(result).toEqual({ after: 1, fixed: 1, exact: true });
  });

  it('tidak menghitung baris yang ditambahkan lagi setelah dihapus', () => {
    const result = countAfterFix(
      1,
      [HASH],
      [
        event('2026-11-09T02:00:00Z', [HASH]),
        event('2026-11-20T03:00:00Z', [], [HASH]),
        event('2026-11-22T01:00:00Z', [HASH]),
      ],
    );
    expect(result).toEqual({ after: 1, fixed: 0, exact: true });
  });

  it('memperkirakan sisa bila temuan lebih banyak dari baris terlacak', () => {
    const result = countAfterFix(
      10,
      [HASH, null, 'b'.repeat(16)],
      [
        event('2026-11-09T02:00:00Z', [HASH, 'b'.repeat(16)]),
        event('2026-11-20T03:00:00Z', [], [HASH]),
      ],
    );
    expect(result).toEqual({ after: 5, fixed: 1, exact: false });
  });

  it('mengembalikan jumlah apa adanya bila tidak ada temuan atau lokasi', () => {
    expect(countAfterFix(0, [], [])).toEqual({ after: 0, fixed: 0, exact: true });
    expect(countAfterFix(3, [], [])).toEqual({ after: 3, fixed: 0, exact: false });
  });
});

describe('expiryOf', () => {  it('menambah jumlah hari periode ke waktu commit', () => {
    expect(expiryOf('2026-11-18T02:00:00.000Z', 30)).toBe('2026-12-18T02:00:00.000Z');
  });

  it('mengembalikan null untuk periode tahunan dan tanggal rusak', () => {
    expect(expiryOf('2026-11-18T02:00:00.000Z', 0)).toBeNull();
    expect(expiryOf('bukan tanggal', 30)).toBeNull();
  });
});
