/** Teks lencana hijau untuk temuan yang sudah dihapus commit sesudahnya. */
export interface FixTiming {
  fixedAt?: string | null;
  expiresAt?: string | null;
}

function shortDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: '2-digit' });
}

function longDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
}

export function fixedLabel(timing: FixTiming): string {
  const fixedAt = timing.fixedAt ? shortDate(timing.fixedAt) : '';
  const dropAt = timing.expiresAt ? shortDate(timing.expiresAt) : '';
  if (fixedAt && dropAt) {
    return `Sudah diperbaiki ${fixedAt} · masih dihitung sampai ${dropAt}`;
  }
  if (fixedAt) return `Sudah diperbaiki ${fixedAt} · masih dihitung di periode ini`;
  if (dropAt) return `Sudah diperbaiki · masih dihitung sampai ${dropAt}`;
  return 'Sudah diperbaiki';
}

export function fixedHint(timing: FixTiming): string {
  const fixedAt = timing.fixedAt ? longDate(timing.fixedAt) : '';
  const dropAt = timing.expiresAt ? longDate(timing.expiresAt) : '';
  if (fixedAt && dropAt) {
    return `Baris ini sudah dihapus di commit ${fixedAt}, jadi tidak perlu dikerjakan lagi. Angka temuan masih ikut dihitung di skor sampai commit asalnya keluar dari rentang periode pada ${dropAt}.`;
  }
  if (fixedAt) {
    return `Baris ini sudah dihapus di commit ${fixedAt}, jadi tidak perlu dikerjakan lagi. Selama commit asalnya masih di dalam rentang periode, angkanya tetap ikut dihitung.`;
  }
  if (dropAt) {
    return `Baris ini sudah dihapus di commit sesudahnya, jadi tidak perlu dikerjakan lagi. Angka temuan masih ikut dihitung di skor sampai ${dropAt}.`;
  }
  return 'Baris ini sudah dihapus di commit sesudahnya, jadi tidak perlu dikerjakan lagi.';
}
