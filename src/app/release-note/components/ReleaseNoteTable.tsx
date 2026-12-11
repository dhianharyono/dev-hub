'use client';

import { CheckCircle2, Loader2, RotateCcw } from 'lucide-react';
import { formatTanggalJam } from '@/lib/format';
import {
  deploymentMarkLabel,
  type DeploymentMark,
} from '@/lib/release-note/deployment-mark';
import type { ReleaseNoteSummary } from '@/lib/release-note/model';

interface ReleaseNoteTableProps {
  notes: ReleaseNoteSummary[];
  marks: Map<number, DeploymentMark>;
  loading: boolean;
  hasAnyNote: boolean;
  assigneeName: string;
  actionLabel: string;
  busyRef: number | null;
  selected: Set<number>;
  allSelected: boolean;
  onToggleSelect: (noteRef: number) => void;
  onToggleSelectAll: () => void;
  onOpen: (note: ReleaseNoteSummary) => void;
  onAction: (note: ReleaseNoteSummary) => void;
  onEdit: (note: ReleaseNoteSummary) => void;
  onMark: (note: ReleaseNoteSummary, status: 'selesai' | null) => void;
}

function badgeClass(mark: DeploymentMark | undefined): string {
  if (!mark) return 'badge';
  return mark.status === 'selesai' ? 'badge badge-green' : 'badge badge-amber';
}

function markHint(mark: DeploymentMark | undefined): string | undefined {
  if (!mark) return 'Form deployment belum dibuat';
  const time = formatTanggalJam(new Date(mark.updatedAt));
  const fields = mark.total > 0 ? ` (${mark.filled}/${mark.total} field)` : '';
  return `${deploymentMarkLabel(mark)}${fields}${time ? ` · ${time}` : ''}`;
}

/** Tabel release note beserta status form deployment-nya. */
export function ReleaseNoteTable({
  notes,
  marks,
  loading,
  hasAnyNote,
  assigneeName,
  actionLabel,
  busyRef,
  selected,
  allSelected,
  onToggleSelect,
  onToggleSelectAll,
  onOpen,
  onAction,
  onEdit,
  onMark,
}: ReleaseNoteTableProps) {
  if (loading && notes.length === 0) {
    return (
      <div className='py-10 flex items-center justify-center gap-2 text-slate-500 text-sm'>
        <Loader2 size={16} className='animate-spin' />
        Memuat release note dari Taiga...
      </div>
    );
  }

  if (notes.length === 0) {
    return (
      <div className='py-10 text-center text-slate-500 text-sm'>
        {hasAnyNote
          ? 'Tidak ada release note yang cocok dengan filter.'
          : `Belum ada tiket di epic Staging maupun Production yang di-assign ke ${assigneeName}.`}
      </div>
    );
  }

  return (
    <div className='overflow-x-auto'>
      <table className='table'>
        <thead>
          <tr className='bg-surface-subtle/50'>
            <th className='w-10'>
              <input
                type='checkbox'
                className='w-4 h-4 cursor-pointer accent-brand'
                checked={allSelected}
                onChange={onToggleSelectAll}
                aria-label='Pilih semua release note di halaman ini'
              />
            </th>
            <th className='w-20'>Ref</th>
            <th>Judul</th>
            <th className='w-28'>Sumber</th>
            <th className='w-32'>Status</th>
            <th className='w-40'>Form Deploy</th>
            <th className='text-right whitespace-nowrap'>Aksi</th>
          </tr>
        </thead>
        <tbody>
          {notes.map((note) => {
            const mark = marks.get(note.ref);
            return (
              <tr
                key={note.id}
                className='cursor-pointer'
                onClick={() => onOpen(note)}
              >
                <td onClick={(event) => event.stopPropagation()}>
                  <input
                    type='checkbox'
                    className='w-4 h-4 cursor-pointer accent-brand'
                    checked={selected.has(note.ref)}
                    onChange={() => onToggleSelect(note.ref)}
                    aria-label={`Pilih release note #${note.ref}`}
                  />
                </td>
                <td className='font-mono text-[12px] text-slate-500'>
                  #{note.ref}
                </td>
                <td>
                  <span className='font-medium'>{note.subject}</span>
                </td>
                <td className='text-[13px] text-slate-600'>{note.source}</td>
                <td className='text-[13px] text-slate-600'>
                  {note.status.name}
                </td>
                <td>
                  <span className={badgeClass(mark)} title={markHint(mark)}>
                    {deploymentMarkLabel(mark)}
                  </span>
                </td>
                <td className='text-right'>
                  <div className='flex items-center justify-end gap-1 whitespace-nowrap'>
                    <button
                      type='button'
                      className='btn btn-ghost btn-sm'
                      onClick={(event) => {
                        event.stopPropagation();
                        onAction(note);
                      }}
                    >
                      {actionLabel}
                    </button>
                    <button
                      type='button'
                      className='btn btn-ghost btn-sm'
                      onClick={(event) => {
                        event.stopPropagation();
                        onEdit(note);
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type='button'
                      className='btn btn-ghost btn-sm px-1.5'
                      disabled={busyRef === note.ref}
                      title={
                        mark
                          ? 'Batalkan tanda form deployment'
                          : 'Tandai form deployment sudah dibuat'
                      }
                      aria-label={
                        mark
                          ? `Batalkan tanda form deployment #${note.ref}`
                          : `Tandai form deployment sudah dibuat #${note.ref}`
                      }
                      onClick={(event) => {
                        event.stopPropagation();
                        onMark(note, mark ? null : 'selesai');
                      }}
                    >
                      {busyRef === note.ref ? (
                        <Loader2 size={14} className='animate-spin' />
                      ) : mark ? (
                        <RotateCcw size={14} />
                      ) : (
                        <CheckCircle2 size={14} />
                      )}
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
