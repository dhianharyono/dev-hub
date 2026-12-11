'use client';

import { CheckCircle2, Loader2, X } from 'lucide-react';

interface ReleaseNoteBulkBarProps {
  selectedCount: number;
  busy: boolean;
  onMarkDone: () => void;
  onClearMark: () => void;
  onClearSelection: () => void;
}

/** Aksi massal untuk status form deployment pada release note terpilih. */
export function ReleaseNoteBulkBar({
  selectedCount,
  busy,
  onMarkDone,
  onClearMark,
  onClearSelection,
}: ReleaseNoteBulkBarProps) {
  if (selectedCount === 0) return null;

  return (
    <div className='mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs'>
      <span className='font-semibold text-slate-700'>
        {selectedCount} release note dipilih
      </span>
      <div className='flex flex-wrap items-center gap-1.5'>
        <button
          type='button'
          className='btn btn-ghost btn-sm'
          disabled={busy}
          onClick={onMarkDone}
        >
          {busy ? (
            <Loader2 size={14} className='animate-spin' />
          ) : (
            <CheckCircle2 size={14} />
          )}
          Tandai sudah dibuat
        </button>
        <button
          type='button'
          className='btn btn-ghost btn-sm'
          disabled={busy}
          onClick={onClearMark}
        >
          Batalkan tanda
        </button>
        <button
          type='button'
          className='btn btn-ghost btn-sm'
          disabled={busy}
          onClick={onClearSelection}
        >
          <X size={14} />
          Batal pilih
        </button>
      </div>
    </div>
  );
}
