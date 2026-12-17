import { taiga } from '@/lib/taiga';
import { TaigaError, type TaigaStatus } from '@/lib/taiga/types';
import { RELEASE_NOTE_PROJECT_ID } from './notes';

export interface CloseStoryResult {
  ref: number;
  /** Nama status setelah perubahan. */
  statusName: string;
  /** False bila user story memang sudah Done. */
  changed: boolean;
}

interface RawStory {
  id: number;
  ref: number;
  version: number;
  status: number;
  is_closed: boolean;
  status_extra_info?: { name: string; is_closed?: boolean };
}

/** Status Done: utamakan nama "Done", cadangan status tertutup mana pun. */
export function pickDoneStatus(statuses: TaigaStatus[]): TaigaStatus | null {
  return (
    statuses.find((status) => status.name.trim().toLowerCase() === 'done') ??
    statuses.find((status) => status.is_closed) ??
    null
  );
}

/** Ubah status user story release note menjadi Done. */
export async function closeReleaseNoteStory(
  ref: number,
): Promise<CloseStoryResult> {
  const project = await taiga<{ us_statuses: TaigaStatus[] }>(
    `/projects/${RELEASE_NOTE_PROJECT_ID}`,
  );
  const done = pickDoneStatus(project.us_statuses ?? []);
  if (!done) {
    throw new TaigaError('Status Done tidak ditemukan di project Taiga.', 404);
  }

  const story = await taiga<RawStory>(
    `/userstories/by_ref?ref=${ref}&project=${RELEASE_NOTE_PROJECT_ID}`,
  );
  const currentName = story.status_extra_info?.name ?? '';
  if (story.status === done.id || story.is_closed) {
    return {
      ref,
      statusName: currentName || done.name,
      changed: false,
    };
  }

  const updated = await taiga<RawStory>(`/userstories/${story.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ version: story.version, status: done.id }),
  });
  return {
    ref,
    statusName: updated.status_extra_info?.name ?? done.name,
    changed: true,
  };
}
