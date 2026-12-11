import 'server-only';
import { db } from '@/lib/db';
import {
  parseMarkStatus,
  parseNoteRef,
  sanitizeFieldCount,
  type DeploymentMark,
  type DeploymentMarkStatus,
} from './deployment-mark';

interface MarkRow {
  note_ref: number;
  status: string;
  filled: number;
  total: number;
  updated_at: string;
}

function toMark(row: MarkRow): DeploymentMark {
  return {
    noteRef: row.note_ref,
    status: parseMarkStatus(row.status) ?? 'selesai',
    filled: row.filled,
    total: row.total,
    updatedAt: row.updated_at,
  };
}

/** Semua penanda form deployment, terbaru di atas. */
export function listDeploymentMarks(): DeploymentMark[] {
  const rows = db()
    .prepare(
      'SELECT note_ref, status, filled, total, updated_at FROM release_deployment_form ORDER BY updated_at DESC',
    )
    .all() as unknown as MarkRow[];
  return rows.map(toMark);
}

/** Penanda satu release note; null bila belum pernah dibuat. */
export function getDeploymentMark(noteRef: number): DeploymentMark | null {
  const ref = parseNoteRef(noteRef);
  if (ref === null) return null;
  const row = db()
    .prepare(
      'SELECT note_ref, status, filled, total, updated_at FROM release_deployment_form WHERE note_ref = ?',
    )
    .get(ref) as unknown as MarkRow | undefined;
  return row ? toMark(row) : null;
}

export interface SaveDeploymentMarkInput {
  noteRef: unknown;
  status: unknown;
  filled?: unknown;
  total?: unknown;
}

/** Simpan atau perbarui penanda satu release note. */
export function saveDeploymentMark(
  input: SaveDeploymentMarkInput,
): DeploymentMark {
  const ref = parseNoteRef(input.noteRef);
  if (ref === null) {
    throw new Error('Nomor release note tidak valid.');
  }
  const status: DeploymentMarkStatus | null = parseMarkStatus(input.status);
  if (!status) {
    throw new Error('Status form deployment tidak dikenal.');
  }

  const existing = getDeploymentMark(ref);
  const filled =
    input.filled === undefined
      ? (existing?.filled ?? 0)
      : sanitizeFieldCount(input.filled);
  const total =
    input.total === undefined
      ? (existing?.total ?? 0)
      : sanitizeFieldCount(input.total);

  const now = new Date().toISOString();
  db()
    .prepare(
      `INSERT INTO release_deployment_form (note_ref, status, filled, total, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(note_ref) DO UPDATE SET
         status = excluded.status,
         filled = excluded.filled,
         total = excluded.total,
         updated_at = excluded.updated_at`,
    )
    .run(ref, status, filled, total, now, now);

  return getDeploymentMark(ref) as DeploymentMark;
}

/** Kumpulan ref yang sah; menolak bila tidak ada satu pun. */
function validRefs(noteRefs: number[]): number[] {
  const refs = noteRefs
    .map((ref) => parseNoteRef(ref))
    .filter((ref): ref is number => ref !== null);
  if (refs.length === 0) {
    throw new Error('Pilih minimal satu release note.');
  }
  return refs;
}

/** Jalankan beberapa penulisan dalam satu transaksi. */
function inTransaction<T>(run: () => T): T {
  const connection = db();
  connection.exec('BEGIN');
  try {
    const result = run();
    connection.exec('COMMIT');
    return result;
  } catch (error) {
    connection.exec('ROLLBACK');
    throw error;
  }
}

/** Tandai banyak release note sekaligus. */
export function saveDeploymentMarks(
  noteRefs: number[],
  status: DeploymentMarkStatus,
): DeploymentMark[] {
  const refs = validRefs(noteRefs);
  inTransaction(() => {
    for (const ref of refs) {
      saveDeploymentMark({ noteRef: ref, status });
    }
  });
  return refs
    .map((ref) => getDeploymentMark(ref))
    .filter((mark): mark is DeploymentMark => mark !== null);
}

/** Batalkan penanda banyak release note sekaligus. */
export function clearDeploymentMarks(noteRefs: number[]): number {
  const refs = validRefs(noteRefs);
  return inTransaction(() => {
    let cleared = 0;
    for (const ref of refs) {
      if (clearDeploymentMark(ref)) cleared += 1;
    }
    return cleared;
  });
}

/** Hapus penanda; false bila tidak ada yang dihapus. */
export function clearDeploymentMark(noteRef: number): boolean {
  const ref = parseNoteRef(noteRef);
  if (ref === null) return false;
  const result = db()
    .prepare('DELETE FROM release_deployment_form WHERE note_ref = ?')
    .run(ref);
  return Number(result.changes) > 0;
}
