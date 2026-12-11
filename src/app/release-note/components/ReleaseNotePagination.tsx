'use client';

interface ReleaseNotePaginationProps {
  start: number;
  pageSize: number;
  total: number;
  currentPage: number;
  totalPages: number;
  onPage: (page: number) => void;
}

/** Kaki daftar release note: rentang yang tampil dan tombol halaman. */
export function ReleaseNotePagination({
  start,
  pageSize,
  total,
  currentPage,
  totalPages,
  onPage,
}: ReleaseNotePaginationProps) {
  return (
    <div className='row-between mt-4 flex-wrap gap-3'>
      <div className='dim xs'>
        Menampilkan <strong>{start + 1}</strong> -{' '}
        <strong>{Math.min(start + pageSize, total)}</strong> dari{' '}
        <strong>{total}</strong> release note
      </div>
      {totalPages > 1 && (
        <div className='flex items-center gap-1.5'>
          <button
            type='button'
            className='btn btn-ghost xs px-2.5 py-1 text-xs'
            disabled={currentPage <= 1}
            onClick={() => onPage(Math.max(1, currentPage - 1))}
          >
            Prev
          </button>
          <span className='dim xs px-2'>
            {currentPage} / {totalPages}
          </span>
          <button
            type='button'
            className='btn btn-ghost xs px-2.5 py-1 text-xs'
            disabled={currentPage >= totalPages}
            onClick={() => onPage(Math.min(totalPages, currentPage + 1))}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
