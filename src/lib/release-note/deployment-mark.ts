/** Tahap pembuatan form deployment untuk satu release note. */
export type DeploymentMarkStatus = 'terisi' | 'selesai';

export interface DeploymentMark {
  noteRef: number;
  status: DeploymentMarkStatus;
  filled: number;
  total: number;
  updatedAt: string;
}

/** Saringan status form di daftar release note. */
export type DeploymentMarkFilter = 'ALL' | 'belum' | DeploymentMarkStatus;

/** Status form yang aman dipakai di antarmuka. */
export const DEPLOYMENT_MARK_STATUSES: DeploymentMarkStatus[] = [
  'terisi',
  'selesai',
];

const LABELS: Record<DeploymentMarkStatus, string> = {
  terisi: 'Menunggu submit',
  selesai: 'Sudah dibuat',
};

/** Label status form; kosongkan penanda dengan null. */
export function deploymentMarkLabel(mark: DeploymentMark | null | undefined): string {
  if (!mark) return 'Belum dibuat';
  return LABELS[mark.status];
}

/** True bila seluruh field yang dikenali di form berhasil diisi. */
export function isFullyFilled(filled: number, total: number): boolean {
  return total > 0 && filled === total;
}

/** Cocokkan penanda dengan saringan status form. */
export function matchesDeploymentFilter(
  filter: DeploymentMarkFilter,
  mark: DeploymentMark | null | undefined,
): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'belum') return !mark;
  return mark?.status === filter;
}

/** Ubah nilai masukan menjadi ref tiket yang sah, atau null. */
export function parseNoteRef(value: unknown): number | null {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(number) || number <= 0) return null;
  return number;
}

/** Ubah nilai masukan menjadi status penanda yang sah, atau null. */
export function parseMarkStatus(value: unknown): DeploymentMarkStatus | null {
  return DEPLOYMENT_MARK_STATUSES.find((status) => status === value) ?? null;
}

/** Angka field tidak boleh negatif; nilai aneh dianggap nol. */
export function sanitizeFieldCount(value: unknown): number {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number) || number < 0) return 0;
  return Math.trunc(number);
}
