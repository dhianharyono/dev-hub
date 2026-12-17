import { describe, expect, it } from 'vitest';
import { pickDoneStatus } from '../src/lib/release-note/story-status';
import type { TaigaStatus } from '../src/lib/taiga/types';

function status(
  id: number,
  name: string,
  isClosed = false,
  order = id,
): TaigaStatus {
  return { id, name, color: '#94a3b8', is_closed: isClosed, order };
}

describe('status Done pada user story Taiga', () => {
  it('memilih status bernama Done tanpa peduli huruf besar dan spasi', () => {
    const chosen = pickDoneStatus([
      status(1, 'To Do'),
      status(2, ' done ', true),
      status(3, 'Dev Testing'),
    ]);
    expect(chosen?.id).toBe(2);
  });

  it('memakai status tertutup bila tidak ada yang bernama Done', () => {
    const chosen = pickDoneStatus([
      status(1, 'To Do'),
      status(2, 'Selesai', true),
    ]);
    expect(chosen?.id).toBe(2);
  });

  it('mengembalikan null bila tidak ada status Done maupun tertutup', () => {
    expect(
      pickDoneStatus([status(1, 'To Do'), status(2, 'In Progress')]),
    ).toBeNull();
  });
});
