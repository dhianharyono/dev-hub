import type {
  DeploymentMark,
} from './deployment-mark';
import type {
  ReleaseNoteList,
  ReleaseNoteSummary,
} from './model';

/** Daftar release note dari Taiga lewat API dev-hub. */
export async function fetchReleaseNotes(): Promise<ReleaseNoteList> {
  const response = await fetch('/api/release-note/list');
  const payload = (await response.json()) as ReleaseNoteList & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(payload.error ?? 'Gagal memuat release note');
  }
  return payload;
}

/** Semua penanda form deployment, diindeks per ref tiket. */
export async function fetchDeploymentMarks(): Promise<
  Map<number, DeploymentMark>
> {
  const response = await fetch('/api/release-note/deployment-form');
  const payload = (await response.json()) as {
    marks?: DeploymentMark[];
    error?: string;
  };
  if (!response.ok) {
    throw new Error(payload.error ?? 'Gagal memuat status form deployment');
  }
  return new Map((payload.marks ?? []).map((mark) => [mark.noteRef, mark]));
}

/** Cocokkan release note dengan kata kunci pencarian. */
export function matchesReleaseNote(
  note: ReleaseNoteSummary,
  query: string,
): boolean {
  const text = query.trim().toLowerCase();
  if (!text) return true;
  return (
    note.subject.toLowerCase().includes(text) ||
    String(note.ref).includes(text) ||
    (note.milestone ?? '').toLowerCase().includes(text)
  );
}
