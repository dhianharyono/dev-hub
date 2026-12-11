'use client';

import { Loader2, RefreshCw } from 'lucide-react';

interface ReleaseNoteHeaderProps {
  title: string;
  summary: string;
  loading: boolean;
  onRefresh: () => void;
}

/** Kepala daftar release note: judul, ringkasan jumlah, dan tombol muat ulang. */
export function ReleaseNoteHeader({
  title,
  summary,
  loading,
  onRefresh,
}: ReleaseNoteHeaderProps) {
  return (
    <div className='row wrap items-start justify-between gap-3 mb-4'>
      <div>
        <h2 className='card-title mb-1'>{title}</h2>
        <p className='muted text-[13px]'>{summary}</p>
      </div>
      <button
        type='button'
        className='btn btn-ghost btn-sm'
        onClick={onRefresh}
        disabled={loading}
      >
        {loading ? (
          <Loader2 size={14} className='animate-spin' />
        ) : (
          <RefreshCw size={14} />
        )}
        Muat ulang
      </button>
    </div>
  );
}
