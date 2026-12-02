import { describe, it, expect } from 'vitest';
import {
  countFixedStates,
  keepByFixedFilter,
} from '../src/lib/fixed-filter';

describe('keepByFixedFilter', () => {
  it('menampilkan semua bukti pada filter semua', () => {
    expect(keepByFixedFilter('open', 'all')).toBe(true);
    expect(keepByFixedFilter('fixed', 'all')).toBe(true);
    expect(keepByFixedFilter(undefined, 'all')).toBe(true);
  });

  it('hanya menampilkan bukti yang sudah diperbaiki pada filter terkait', () => {
    expect(keepByFixedFilter('fixed', 'fixed')).toBe(true);
    expect(keepByFixedFilter('open', 'fixed')).toBe(false);
    expect(keepByFixedFilter(undefined, 'fixed')).toBe(false);
  });

  it('menganggap bukti tanpa status sebagai belum diperbaiki', () => {
    expect(keepByFixedFilter('open', 'open')).toBe(true);
    expect(keepByFixedFilter(undefined, 'open')).toBe(true);
    expect(keepByFixedFilter(null, 'open')).toBe(true);
    expect(keepByFixedFilter('fixed', 'open')).toBe(false);
  });
});

describe('countFixedStates', () => {
  it('menghitung total, belum, dan sudah diperbaiki', () => {
    expect(countFixedStates(['open', 'fixed', undefined, 'fixed', null])).toEqual({
      all: 5,
      open: 3,
      fixed: 2,
    });
  });

  it('mengembalikan nol untuk daftar kosong', () => {
    expect(countFixedStates([])).toEqual({ all: 0, open: 0, fixed: 0 });
  });
});
