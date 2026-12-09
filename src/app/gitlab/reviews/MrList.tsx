'use client';

import { useEffect, useMemo, useState } from 'react';
import { Search, RefreshCw, GitPullRequest } from 'lucide-react';
import { Select } from '@/components/Select';
import { MrCard } from './MrCard';
import { useNotification } from '@/components/Notification';
import type {
  IncomingMRItem,
  ReviewScope,
  ReviewStatus,
  DetailTab,
} from './types';

/**
 * Prefiks awal yang dipakai bersama oleh minimal dua project (mis. "padiumkm-").
 * Dipakai hanya untuk meringkas label dropdown; nama project lain yang tidak
 * memakai prefiks itu tidak dipotong.
 */
function sharedProjectPrefix(names: string[]): string {
  const counts = new Map<string, number>();
  for (const name of names) {
    const dash = name.indexOf('-');
    if (dash > 0) {
      const prefix = name.slice(0, dash + 1);
      counts.set(prefix, (counts.get(prefix) ?? 0) + 1);
    }
  }
  let prefix = '';
  let best = 1;
  for (const [candidate, count] of counts) {
    if (count > best) {
      best = count;
      prefix = candidate;
    }
  }
  return prefix;
}

interface MrListProps {
  mrs: IncomingMRItem[];
  loading: boolean;
  error: string | null;
  selectedMr: IncomingMRItem | null;
  onSelectMr: (mr: IncomingMRItem) => void;
  onOpenModal: (mr: IncomingMRItem, tab: DetailTab) => void;
  scope: ReviewScope;
  onScopeChange: (scope: ReviewScope) => void;
  status: ReviewStatus;
  onStatusChange: (status: ReviewStatus) => void;
  search: string;
  onSearchChange: (search: string) => void;
  includeWorked: boolean;
  onIncludeWorkedChange: (include: boolean) => void;
  onRefresh: () => void;
}

export function MrList({
  mrs,
  loading,
  error,
  selectedMr,
  onSelectMr,
  onOpenModal,
  scope,
  onScopeChange,
  status,
  onStatusChange,
  search,
  onSearchChange,
  includeWorked,
  onIncludeWorkedChange,
  onRefresh,
}: MrListProps) {
  const { notify } = useNotification();
  const [projectFilter, setProjectFilter] = useState('all');

  useEffect(() => {
    if (error) {
      notify.error(error, 'Merge Request');
    }
  }, [error, notify]);

  const projects = useMemo(() => {
    const map = new Map<number, { id: number; name: string; count: number }>();
    for (const mr of mrs) {
      const entry = map.get(mr.projectId);
      if (entry) {
        entry.count += 1;
      } else {
        map.set(mr.projectId, { id: mr.projectId, name: mr.projectName, count: 1 });
      }
    }
    const sorted = [...map.values()].sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name),
    );
    const prefix = sharedProjectPrefix(sorted.map((project) => project.name));
    return sorted.map((project) => ({
      ...project,
      label:
        prefix && project.name.startsWith(prefix)
          ? project.name.slice(prefix.length)
          : project.name,
    }));
  }, [mrs]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return mrs.filter((m) => {
      if (projectFilter !== 'all' && String(m.projectId) !== projectFilter) return false;
      if (status !== 'all' && m.state !== status) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.reference.toLowerCase().includes(q) ||
        m.projectName.toLowerCase().includes(q) ||
        m.author.name.toLowerCase().includes(q) ||
        m.author.username.toLowerCase().includes(q)
      );
    });
  }, [mrs, search, projectFilter, status]);

  return (
    <div className='flex flex-col gap-4'>
      {/* Top Controls Bar */}
      <div className='flex items-start justify-between flex-wrap gap-3'>
        {/* Scope Switcher, Status, Project & Include Worked */}
        <div className='flex items-center gap-3 flex-wrap flex-1 min-w-[280px]'>
          <div className='segmented' role='group' aria-label='Cakupan MR'>
            <button
              type='button'
              aria-pressed={scope === 'authored'}
              onClick={() => {
                setProjectFilter('all');
                onScopeChange('authored');
              }}
              className='text-xs px-2.5 py-1.5'
            >
              MR Saya
            </button>
            <button
              type='button'
              aria-pressed={scope === 'assigned'}
              onClick={() => {
                setProjectFilter('all');
                onScopeChange('assigned');
              }}
              className='text-xs px-2.5 py-1.5'
            >
              Perlu Review Saya
            </button>
            <button
              type='button'
              aria-pressed={scope === 'all_team'}
              onClick={() => {
                setProjectFilter('all');
                onScopeChange('all_team');
              }}
              className='text-xs px-2.5 py-1.5'
            >
              Semua MR Tim
            </button>
          </div>
          <Select
            size='sm'
            value={status}
            onChange={(e) => onStatusChange(e.target.value as ReviewStatus)}
            className='w-[115px] h-8 text-[12.5px]'
            aria-label='Filter status merge request'
          >
            <option value='opened'>Open</option>
            <option value='merged'>Merged</option>
            <option value='closed'>Closed</option>
            <option value='all'>Semua</option>
          </Select>
          <Select
            size='sm'
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className='w-[240px] h-8 text-[12.5px]'
            aria-label='Filter project merge request'
          >
            <option value='all'>Semua project ({mrs.length})</option>
            {projects.map((project) => (
              <option key={project.id} value={String(project.id)}>
                {project.label} ({project.count})
              </option>
            ))}
          </Select>
          {scope === 'assigned' && status === 'opened' && (
            <div className='flex items-center'>
              <span className='border-l border-border h-5 mx-1' aria-hidden='true' />
              <label className='flex items-center gap-1.5 text-[11px] text-slate-text-2 cursor-pointer select-none'>
                <input
                  type='checkbox'
                  className='checkbox checkbox-xs'
                  checked={includeWorked}
                  onChange={(e) => onIncludeWorkedChange(e.target.checked)}
                />
                <span>Sertakan MR aktif di repo yang saya kerjakan</span>
              </label>
            </div>
          )}
        </div>

        {/* Status Chips & Refresh Button */}
        <div className='flex items-center gap-2 flex-wrap shrink-0'>
          <button
            type='button'
            className='btn btn-ghost xs text-[11.5px] px-2.5 py-1 gap-1.5'
            onClick={onRefresh}
            disabled={loading}
            title='Muat ulang daftar MR dari GitLab'
          >
            <RefreshCw size={12} className={loading ? 'spin' : ''} />
            <span>Sync</span>
          </button>
        </div>
      </div>

      {/* Search Bar & Result Count */}
      <div className='row-between items-center gap-3 flex-wrap'>
        <div className='relative flex-1 min-w-[260px]'>
          <Search
            size={14}
            className='absolute left-3 top-1/2 -translate-y-1/2 text-slate-text-3'
          />
          <input
            type='text'
            className='input w-full pl-9 h-[38px] text-[12.5px]'
            placeholder='Cari nomor !123, judul fitur, author, atau repositori...'
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </div>

        <div className='xs dim font-semibold'>
          {projectFilter === 'all'
            ? `${filtered.length} Merge Request ditemukan`
            : `${filtered.length} dari ${mrs.length} Merge Request`}
        </div>
      </div>

      {/* Loading state */}
      {loading ? (
        <div className='flex flex-col items-center justify-center py-12 px-5 gap-2.5'>
          <span className='spinner w-6 h-6' />
          <span className='dim xs'>
            Memuat daftar Merge Request dari GitLab...
          </span>
        </div>
      ) : filtered.length === 0 ? (
        <div className='text-center py-12 px-5 border border-dashed border-border rounded-xl bg-surface-subtle'>
          <GitPullRequest
            size={32}
            className='text-slate-text-3 mx-auto mb-2.5 block'
          />
          <strong className='text-sm text-slate-text'>
            Tidak Ada MR Ditemukan
          </strong>
          <p className='text-xs text-slate-text-3 mt-1.5 mb-0 leading-normal'>
            {scope === 'assigned'
              ? includeWorked
                ? 'Tidak ada MR yang menugaskan Anda dan tidak ada MR aktif di repo kontribusi Anda.'
                : 'Saat ini belum ada MR yang menugaskan Anda sebagai reviewer.'
              : 'Tidak ada MR yang cocok dengan filter pencarian saat ini.'}
          </p>
        </div>
      ) : (
        /* Spacious Responsive Grid for MR Cards */
        <div className='grid grid-cols-[repeat(auto-fill,minmax(380px,1fr))] gap-3.5'>
          {filtered.map((mr) => (
            <MrCard
              key={mr.id}
              mr={mr}
              showOrigin={scope === 'assigned'}
              isSelected={selectedMr?.id === mr.id}
              onSelect={() => onSelectMr(mr)}
              onOpenModal={(tab) => onOpenModal(mr, tab)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
