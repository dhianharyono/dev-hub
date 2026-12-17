export interface CloseStoryResult {
  ref: number;
  /** Nama status setelah perubahan. */
  statusName: string;
  /** False bila user story memang sudah Done. */
  changed: boolean;
}

/** Ubah status user story release note menjadi Done lewat API dev-hub. */
export async function closeReleaseNoteStoryRequest(
  noteRef: number,
): Promise<CloseStoryResult> {
  const response = await fetch('/api/release-note/story-status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ref: noteRef }),
  });
  const payload = (await response.json()) as CloseStoryResult & {
    error?: string;
  };
  if (!response.ok) {
    throw new Error(payload.error ?? 'Gagal mengubah status user story');
  }
  return payload;
}
