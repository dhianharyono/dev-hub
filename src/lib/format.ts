/** Jam lokal dengan pemisah titik dua, mis. 17:00 atau 17:00:24. */
export function formatJam(date: Date, withSeconds = false): string {
  if (Number.isNaN(date.getTime())) return '';
  const parts = withSeconds
    ? [date.getHours(), date.getMinutes(), date.getSeconds()]
    : [date.getHours(), date.getMinutes()];
  return parts.map((value) => String(value).padStart(2, '0')).join(':');
}

/** Tanggal lokal diikuti jam, mis. 4/12/2026, 17:00:24. */
export function formatTanggalJam(date: Date, withSeconds = false): string {
  if (Number.isNaN(date.getTime())) return '';
  return `${date.toLocaleDateString('id-ID')}, ${formatJam(date, withSeconds)}`;
}
