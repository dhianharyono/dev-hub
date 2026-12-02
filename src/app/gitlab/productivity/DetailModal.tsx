'use client';

import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Modal } from '@/components/Modal';
import type { FixedCounts, FixedFilter } from '@/lib/fixed-filter';

export interface DetailStat {
  label: string;
  value: string;
}

interface DetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  badge?: ReactNode;
  explanation: string;
  stats: DetailStat[];
  listTitle: string;
  loading?: boolean;
  error?: string | null;
  action: string;
  /** Kontrol filter status perbaikan di kanan judul daftar bukti. */
  filter?: ReactNode;
  children?: ReactNode;
}

/** Salin teks ke clipboard, dengan cadangan textarea bila API browser ditolak. */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(area);
      return copied;
    } catch {
      return false;
    }
  }
}

/** Kerangka baris bukti saat detail masih dimuat, supaya popup tidak melompat. */
export function DetailSkeleton({ rows = 6 }: { rows?: number }) {
  const widths = ['w-3/4', 'w-2/3', 'w-4/5'];
  return (
    <div className='space-y-1.5' aria-busy='true' aria-live='polite'>
      <span className='sr-only'>Memuat detail…</span>
      <div className='mb-2 h-2.5 w-28 animate-pulse rounded bg-slate-200' />
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className='rounded-md border border-border bg-surface-subtle px-2.5 py-2'
        >
          <div className='flex items-center justify-between gap-3'>
            <div
              className={`h-2.5 animate-pulse rounded bg-slate-200 ${widths[index % widths.length]}`}
            />
            <div className='h-2.5 w-12 animate-pulse rounded bg-slate-200' />
          </div>
          <div className='mt-1.5 h-2 w-1/2 animate-pulse rounded bg-slate-200/70' />
        </div>
      ))}
    </div>
  );
}

/**
 * Pola popup yang sama untuk empat kartu produktivitas: penjelasan, angka
 * ringkas, daftar bukti, lalu rekomendasi tindakan.
 */
export function DetailModal({
  isOpen,
  onClose,
  title,
  badge,
  explanation,
  stats,
  listTitle,
  loading = false,
  error = null,
  action,
  filter,
  children,
}: DetailModalProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} size='xl' title={title} badge={badge}>
      <div className='flex flex-col gap-4'>
        <p className='text-[12.5px] leading-relaxed text-slate-text-2'>{explanation}</p>

        <div className={stats.length >= 4 ? 'grid grid-cols-4 gap-2' : 'grid grid-cols-3 gap-2'}>
          {stats.map((stat) => (
            <div
              key={stat.label}
              className='rounded-lg border border-border bg-surface-subtle px-3 py-2'
            >
              <div className='text-[10px] uppercase tracking-wide text-slate-400'>
                {stat.label}
              </div>
              <div className='text-[15px] font-bold text-slate-text'>{stat.value}</div>
            </div>
          ))}
        </div>

        <div>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <h4 className='text-[11px] font-bold uppercase tracking-wide text-slate-muted'>
              {listTitle}
            </h4>
            {filter}
          </div>
          {loading ? (
            <div className='mt-2'>
              <DetailSkeleton />
            </div>
          ) : error ? (
            <p className='mt-2 text-[12px] text-rose-600'>{error}</p>
          ) : (
            <div className='mt-2'>{children}</div>
          )}
        </div>

        <div className='rounded-lg border border-cyan-200 bg-cyan-50 px-3 py-2.5'>
          <h4 className='text-[11px] font-bold uppercase tracking-wide text-cyan-800'>
            Yang perlu dilakukan
          </h4>
          <p className='mt-1 text-[12px] leading-relaxed text-cyan-900'>{action}</p>
        </div>
      </div>
    </Modal>
  );
}

/** Bar filter status perbaikan di judul daftar bukti popup. */
export function DetailFilterBar({
  value,
  onChange,
  counts,
}: {
  value: FixedFilter;
  onChange: (filter: FixedFilter) => void;
  counts: FixedCounts;
}) {
  if (counts.fixed === 0) return null;
  const options: { key: FixedFilter; label: string; count: number }[] = [
    { key: 'all', label: 'Semua', count: counts.all },
    { key: 'open', label: 'Belum diperbaiki', count: counts.open },
    { key: 'fixed', label: 'Sudah diperbaiki', count: counts.fixed },
  ];
  return (
    <div
      role='group'
      aria-label='Filter status perbaikan'
      className='inline-flex flex-wrap items-center gap-1 rounded-full bg-slate-100 p-1'
    >
      {options.map((option) => {
        const active = option.key === value;
        return (
          <button
            key={option.key}
            type='button'
            aria-pressed={active}
            onClick={() => onChange(option.key)}
            className={`cursor-pointer rounded-full px-3.5 py-2 text-[12px] font-semibold leading-none transition-colors ${
              active
                ? 'bg-white text-cyan-700 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            {option.label}
            <span className={`ml-1 ${active ? 'text-cyan-600' : 'text-slate-400'}`}>
              {option.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Nama pendek project: segmen terakhir path GitLab, mis. `dashboard-developer`. */
export function projectShortName(project: string): string {
  const parts = project.split('/').filter(Boolean);
  return parts[parts.length - 1] ?? project;
}

export interface ProjectGroup<T> {
  project: string;
  items: T[];
}

/**
 * Kelompokkan baris bukti per project/service GitLab. Bila tidak satu pun
 * baris punya info project, hasilnya satu grup dengan nama kosong.
 */
export function groupByProject<T extends { project?: string | null }>(
  items: T[],
): ProjectGroup<T>[] {
  const hasProject = items.some((item) => item.project);
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const project = item.project ?? (hasProject ? 'Proyek tidak dikenal' : '');
    const list = groups.get(project) ?? [];
    list.push(item);
    groups.set(project, list);
  }
  return [...groups.entries()]
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .map(([project, groupItems]) => ({ project, items: groupItems }));
}

/** Judul grup project di atas daftar bukti, dengan tombol salin prompt per repo. */
export function DetailProjectHeading({
  project,
  count,
  prompt = null,
}: {
  project: string;
  count: number;
  /** Prompt khusus project ini; tombol salin tampil bila terisi. */
  prompt?: string | null;
}) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    if (copyState === 'idle') return;
    const timer = window.setTimeout(() => setCopyState('idle'), 2000);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  const handleCopy = async () => {
    if (!prompt) return;
    const copied = await copyText(prompt);
    setCopyState(copied ? 'copied' : 'failed');
  };

  if (!project && !prompt) return null;
  const label = project ? projectShortName(project) : 'Proyek tidak tercatat';
  return (
    <div className='mb-1 flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wide text-slate-400'>
      <p className='flex min-w-0 items-center gap-2' title={project || undefined}>
        <span className='truncate'>{label}</span>
        <span className='shrink-0 font-medium normal-case'>{count} item</span>
      </p>
      {prompt && (
        <button
          type='button'
          onClick={handleCopy}
          className='inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-[11px] font-semibold normal-case leading-none text-slate-500 transition-colors hover:bg-slate-100 hover:text-cyan-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500 cursor-pointer'
          title={`Salin prompt pemeriksaan untuk ${label}`}
          aria-label={`Salin prompt pemeriksaan untuk ${label}`}
        >
          {copyState === 'copied' ? <Check size={12} /> : <Copy size={12} />}
          <span>
            {copyState === 'copied'
              ? 'Tersalin'
              : copyState === 'failed'
                ? 'Gagal menyalin'
                : 'Salin prompt'}
          </span>
        </button>
      )}
    </div>
  );
}

/** Baris bukti dengan path:baris mono dan cuplikan satu baris. */
export function DetailCodeRow({
  path,
  line,
  snippet,
  meta,
  fixed = false,
  note,
  noteTitle,
}: {
  path: string;
  line: number;
  snippet: string;
  meta?: string;
  /** Temuan sudah diperbaiki; baris ditandai hijau. */
  fixed?: boolean;
  /** Keterangan tambahan di bawah cuplikan, mis. tanggal perbaikan. */
  note?: string;
  /** Penjelasan lengkap lencana, tampil saat kursor diarahkan ke lencana. */
  noteTitle?: string;
}) {
  return (
    <li
      className={`rounded-md border px-2.5 py-1.5 ${
        fixed ? 'border-emerald-200 bg-emerald-50' : 'border-border bg-surface-subtle'
      }`}
    >
      <div
        className={`flex items-center justify-between gap-2 font-mono text-[11px] ${
          fixed ? 'text-emerald-800' : 'text-slate-text-2'
        }`}
      >
        <span className='truncate'>
          {path}
          <span className={fixed ? 'text-emerald-600' : 'text-cyan-700'}>:{line}</span>
        </span>
        {meta && <span className='shrink-0 text-[10px] text-slate-400'>{meta}</span>}
      </div>
      <div
        className={`mt-0.5 break-all font-mono text-[11px] ${
          fixed ? 'text-emerald-700/80' : 'text-slate-muted'
        }`}
      >
        {snippet}
      </div>
      {fixed && (
        <div
          className='mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800'
          title={noteTitle}
        >
          <Check size={10} />
          <span>{note ?? 'Sudah diperbaiki'}</span>
        </div>
      )}
    </li>
  );
}

/** Baris bukti ringkas: judul di kiri, angka di kanan. */
export function DetailCountRow({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <li className='flex items-center justify-between gap-3 rounded-md border border-border bg-surface-subtle px-2.5 py-1.5'>
      <span className='min-w-0 truncate font-mono text-[11px] text-slate-text-2' title={label}>
        {label}
      </span>
      <span className='shrink-0 text-right'>
        <span className='text-[11.5px] font-bold text-slate-text'>{value}</span>
        {hint && <span className='ml-1 text-[10px] text-slate-400'>{hint}</span>}
      </span>
    </li>
  );
}

/** Baris bukti commit: judul di kiri, sha + tanggal di kanan. */
export function DetailCommitRow({
  title,
  sha,
  date,
  hint,
}: {
  title: string;
  sha: string;
  date?: string;
  hint?: string;
}) {
  return (
    <li className='rounded-md border border-border bg-surface-subtle px-2.5 py-1.5'>
      <div className='flex items-center justify-between gap-2'>
        <span className='min-w-0 truncate text-[11.5px] text-slate-text-2' title={title}>
          {title}
        </span>
        <span className='shrink-0 font-mono text-[10px] text-slate-400'>
          {sha.slice(0, 7)}
          {date ? ` · ${date}` : ''}
        </span>
      </div>
      {hint && <div className='mt-0.5 text-[10.5px] text-slate-400'>{hint}</div>}
    </li>
  );
}

/** Catatan kecil di bawah daftar bukti. */
export function DetailNote({ children }: { children: ReactNode }) {
  return <p className='text-[11.5px] leading-relaxed text-slate-muted'>{children}</p>;
}
