/** Filter daftar bukti berdasarkan status perbaikan temuan. */
export type FixedFilter = 'all' | 'open' | 'fixed';

export interface FixedCounts {
  all: number;
  open: number;
  fixed: number;
}

type LocationState = 'open' | 'fixed' | undefined | null;

/** Hitung jumlah bukti per status, dipakai untuk label filter. */
export function countFixedStates(states: LocationState[]): FixedCounts {
  let fixed = 0;
  for (const state of states) {
    if (state === 'fixed') fixed += 1;
  }
  return { all: states.length, open: states.length - fixed, fixed };
}

/**
 * Tentukan apakah satu bukti ditampilkan pada filter aktif. Bukti tanpa info
 * status dianggap belum diperbaiki.
 */
export function keepByFixedFilter(state: LocationState, filter: FixedFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'fixed') return state === 'fixed';
  return state !== 'fixed';
}
