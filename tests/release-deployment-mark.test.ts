import { describe, expect, it } from 'vitest';
import {
  deploymentMarkLabel,
  isFullyFilled,
  matchesDeploymentFilter,
  parseMarkStatus,
  parseNoteRef,
  sanitizeFieldCount,
  type DeploymentMark,
} from '../src/lib/release-note/deployment-mark';
import {
  clearDeploymentMark,
  clearDeploymentMarks,
  getDeploymentMark,
  listDeploymentMarks,
  saveDeploymentMark,
  saveDeploymentMarks,
} from '../src/lib/release-note/deployment-store';

const mark: DeploymentMark = {
  noteRef: 12487,
  status: 'terisi',
  filled: 15,
  total: 15,
  updatedAt: '2026-12-11T03:00:00.000Z',
};

describe('penanda form deployment', () => {
  it('menulis label tiap status', () => {
    expect(deploymentMarkLabel(null)).toBe('Belum dibuat');
    expect(deploymentMarkLabel(mark)).toBe('Menunggu submit');
    expect(deploymentMarkLabel({ ...mark, status: 'selesai' })).toBe(
      'Sudah dibuat',
    );
  });

  it('hanya menganggap penuh bila total terisi semua', () => {
    expect(isFullyFilled(15, 15)).toBe(true);
    expect(isFullyFilled(14, 15)).toBe(false);
    expect(isFullyFilled(0, 0)).toBe(false);
    expect(isFullyFilled(0, 15)).toBe(false);
  });

  it('menyaring daftar berdasarkan status form', () => {
    expect(matchesDeploymentFilter('ALL', null)).toBe(true);
    expect(matchesDeploymentFilter('belum', null)).toBe(true);
    expect(matchesDeploymentFilter('belum', mark)).toBe(false);
    expect(matchesDeploymentFilter('terisi', mark)).toBe(true);
    expect(matchesDeploymentFilter('selesai', mark)).toBe(false);
    expect(matchesDeploymentFilter('selesai', { ...mark, status: 'selesai' })).toBe(
      true,
    );
  });

  it('menolak nilai yang tidak sah', () => {
    expect(parseNoteRef(12487)).toBe(12487);
    expect(parseNoteRef('12487')).toBe(12487);
    expect(parseNoteRef(0)).toBeNull();
    expect(parseNoteRef(-3)).toBeNull();
    expect(parseNoteRef(1.5)).toBeNull();
    expect(parseNoteRef('abc')).toBeNull();
    expect(parseMarkStatus('terisi')).toBe('terisi');
    expect(parseMarkStatus('dikirim')).toBeNull();
    expect(sanitizeFieldCount(-2)).toBe(0);
    expect(sanitizeFieldCount('7')).toBe(7);
    expect(sanitizeFieldCount(undefined)).toBe(0);
  });

  it('menyimpan, membaca, dan menghapus penanda di database', () => {
    const saved = saveDeploymentMark({
      noteRef: 99001,
      status: 'terisi',
      filled: 15,
      total: 15,
    });
    expect(saved).toMatchObject({
      noteRef: 99001,
      status: 'terisi',
      filled: 15,
      total: 15,
    });
    expect(getDeploymentMark(99001)?.status).toBe('terisi');
    expect(listDeploymentMarks().some((item) => item.noteRef === 99001)).toBe(
      true,
    );

    const upgraded = saveDeploymentMark({
      noteRef: 99001,
      status: 'selesai',
    });
    expect(upgraded).toMatchObject({ status: 'selesai', filled: 15, total: 15 });
    expect(listDeploymentMarks().filter((item) => item.noteRef === 99001)).toHaveLength(
      1,
    );

    expect(clearDeploymentMark(99001)).toBe(true);
    expect(getDeploymentMark(99001)).toBeNull();
    expect(clearDeploymentMark(99001)).toBe(false);
  });

  it('menandai dan membatalkan banyak release note sekaligus', () => {
    const saved = saveDeploymentMarks([99011, 99012, 99013], 'selesai');
    expect(saved.map((item) => item.noteRef).sort()).toEqual([
      99011, 99012, 99013,
    ]);
    expect(saved.every((item) => item.status === 'selesai')).toBe(true);
    expect(getDeploymentMark(99012)?.status).toBe('selesai');

    expect(clearDeploymentMarks([99011, 99012])).toBe(2);
    expect(getDeploymentMark(99011)).toBeNull();
    expect(getDeploymentMark(99013)?.status).toBe('selesai');

    expect(clearDeploymentMarks([99013])).toBe(1);
    expect(listDeploymentMarks().some((item) => item.noteRef >= 99011)).toBe(
      false,
    );
  });

  it('menolak aksi massal tanpa ref yang sah', () => {
    expect(() => saveDeploymentMarks([], 'selesai')).toThrow(
      'Pilih minimal satu release note.',
    );
    expect(() => clearDeploymentMarks([-1])).toThrow(
      'Pilih minimal satu release note.',
    );
  });

  it('menolak masukan tidak sah saat menyimpan', () => {
    expect(() =>
      saveDeploymentMark({ noteRef: 'abc', status: 'selesai' }),
    ).toThrow('Nomor release note tidak valid.');
    expect(() => saveDeploymentMark({ noteRef: 1, status: 'dikirim' })).toThrow(
      'Status form deployment tidak dikenal.',
    );
    expect(getDeploymentMark(-1)).toBeNull();
    expect(clearDeploymentMark(0)).toBe(false);
  });
});
