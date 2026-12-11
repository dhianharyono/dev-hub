'use client';

import { Select } from '@/components/Select';
import type { DeploymentMarkFilter } from '@/lib/release-note/deployment-mark';

interface ReleaseNoteFiltersProps {
  search: string;
  onSearch: (value: string) => void;
  status: string;
  statusOptions: string[];
  onStatus: (value: string) => void;
  source: 'ALL' | 'Staging' | 'Production';
  onSource: (value: 'ALL' | 'Staging' | 'Production') => void;
  formStatus: DeploymentMarkFilter;
  onFormStatus: (value: DeploymentMarkFilter) => void;
}

/** Saringan daftar release note: teks, status tiket, sumber, status form. */
export function ReleaseNoteFilters({
  search,
  onSearch,
  status,
  statusOptions,
  onStatus,
  source,
  onSource,
  formStatus,
  onFormStatus,
}: ReleaseNoteFiltersProps) {
  return (
    <div className='flex items-center gap-3 flex-wrap mb-4'>
      <input
        type='text'
        className='input h-10 text-xs sm:text-sm rounded-xl w-[280px]'
        placeholder='Cari judul, nomor, atau sprint'
        value={search}
        onChange={(event) => onSearch(event.target.value)}
        aria-label='Cari release note'
      />
      <Select
        size='sm'
        value={status}
        onChange={(event) => onStatus(event.target.value)}
        className='w-[170px] !h-10 text-xs sm:text-sm rounded-xl'
      >
        <option value='ALL'>Semua Status</option>
        {statusOptions.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </Select>
      <Select
        size='sm'
        value={source}
        onChange={(event) =>
          onSource(event.target.value as 'ALL' | 'Staging' | 'Production')
        }
        className='w-[170px] !h-10 text-xs sm:text-sm rounded-xl'
      >
        <option value='ALL'>Semua Sumber</option>
        <option value='Staging'>Staging</option>
        <option value='Production'>Production</option>
      </Select>
      <Select
        size='sm'
        value={formStatus}
        onChange={(event) =>
          onFormStatus(event.target.value as DeploymentMarkFilter)
        }
        className='w-[190px] !h-10 text-xs sm:text-sm rounded-xl'
        aria-label='Saring status form deployment'
      >
        <option value='ALL'>Semua Status Form</option>
        <option value='belum'>Belum dibuat</option>
        <option value='terisi'>Menunggu submit</option>
        <option value='selesai'>Sudah dibuat</option>
      </Select>
    </div>
  );
}
