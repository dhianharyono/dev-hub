'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, LogIn } from 'lucide-react';
import type {
  ReleaseNoteList as ReleaseNoteListData,
  ReleaseNoteSummary,
} from '@/lib/release-note/model';
import {
  fetchReleaseNotes,
  matchesReleaseNote,
} from '@/lib/release-note/list-client';
import {
  matchesDeploymentFilter,
  type DeploymentMarkFilter,
} from '@/lib/release-note/deployment-mark';
import {
  collectSquads,
  matchesSquadFilter,
  NO_SQUAD,
} from '@/lib/release-note/squad';
import { ReleaseNoteDetailModal } from './ReleaseNoteDetailModal';
import { ReleaseNoteEditModal } from './ReleaseNoteEditModal';
import { ReleaseNoteBulkBar } from './ReleaseNoteBulkBar';
import { ReleaseNoteFilters } from './ReleaseNoteFilters';
import { ReleaseNoteHeader } from './ReleaseNoteHeader';
import { ReleaseNotePagination } from './ReleaseNotePagination';
import { ReleaseNoteTable } from './ReleaseNoteTable';
import { useDeploymentMarks } from './useDeploymentMarks';

const PAGE_SIZE = 15;

interface ReleaseNoteListProps {
  title?: string;
  hint?: string;
  /** Label tombol aksi di tiap baris; default 'Lihat'. */
  actionLabel?: string;
  /** Bila diisi, tombol aksi memanggil ini alih-alih membuka detail. */
  onAction?: (note: ReleaseNoteSummary) => void;
  /** Naikkan angka ini untuk memuat ulang daftar dan status form. */
  refreshKey?: number;
}

export function ReleaseNoteList({
  title = 'Release note yang sudah dibuat',
  hint,
  actionLabel = 'Lihat',
  onAction,
  refreshKey = 0,
}: ReleaseNoteListProps = {}) {
  const [data, setData] = useState<ReleaseNoteListData | null>(null);
  const {
    marks,
    busyRef,
    bulkBusy,
    markError,
    refresh: refreshMarks,
    toggleMark,
    bulkMark,
    clearMarkError,
  } = useDeploymentMarks();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [search, setSearch] = useState('');
  const [source, setSource] = useState<'ALL' | 'Staging' | 'Production'>('ALL');
  const [status, setStatus] = useState('ALL');
  const [squad, setSquad] = useState('ALL');
  const [formStatus, setFormStatus] = useState<DeploymentMarkFilter>('ALL');
  const [page, setPage] = useState(1);
  const [selectedRef, setSelectedRef] = useState<number | null>(null);
  const [editRef, setEditRef] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchReleaseNotes());
      await refreshMarks();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [refreshMarks]);

  useEffect(() => {
    let ignore = false;
    fetchReleaseNotes()
      .then((notes) => {
        if (ignore) return;
        setData(notes);
        setError(null);
      })
      .catch((err) => {
        if (!ignore) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    void refreshMarks();
    return () => {
      ignore = true;
    };
  }, [refreshKey, refreshMarks]);

  const notes = useMemo(() => data?.notes ?? [], [data]);
  const statusOptions = useMemo(
    () =>
      Array.from(new Set(notes.map((note) => note.status.name))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [notes],
  );
  const squadOptions = useMemo(
    () => collectSquads(notes.map((note) => note.subject)),
    [notes],
  );
  const hasNoSquad = useMemo(
    () => notes.some((note) => matchesSquadFilter(note.subject, NO_SQUAD)),
    [notes],
  );
  const filtered = useMemo(
    () =>
      notes.filter(
        (note) =>
          (source === 'ALL' || note.source === source) &&
          (status === 'ALL' || note.status.name === status) &&
          matchesSquadFilter(note.subject, squad) &&
          matchesDeploymentFilter(formStatus, marks.get(note.ref)) &&
          matchesReleaseNote(note, search),
      ),
    [notes, source, status, squad, formStatus, marks, search],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const start = (currentPage - 1) * PAGE_SIZE;
  const visible = filtered.slice(start, start + PAGE_SIZE);

  const allSelected =
    visible.length > 0 && visible.every((note) => selected.has(note.ref));

  const toggleSelect = useCallback((noteRef: number) => {
    setSelected((previous) => {
      const updated = new Set(previous);
      if (updated.has(noteRef)) updated.delete(noteRef);
      else updated.add(noteRef);
      return updated;
    });
  }, []);

  const toggleSelectAll = useCallback(() => {
    setSelected((previous) => {
      const updated = new Set(previous);
      const everyVisible = visible.every((note) => updated.has(note.ref));
      for (const note of visible) {
        if (everyVisible) updated.delete(note.ref);
        else updated.add(note.ref);
      }
      return updated;
    });
  }, [visible]);

  const selectedRefs = useMemo(() => Array.from(selected), [selected]);

  const canResetFilters =
    search !== '' ||
    squad !== 'ALL' ||
    status !== 'ALL' ||
    source !== 'ALL' ||
    formStatus !== 'ALL';

  const resetFilters = () => {
    setSearch('');
    setSquad('ALL');
    setStatus('ALL');
    setSource('ALL');
    setFormStatus('ALL');
    setPage(1);
  };

  const applyBulk = useCallback(
    async (status: 'selesai' | null) => {
      await bulkMark(selectedRefs, status);
      setSelected(new Set());
    },
    [bulkMark, selectedRefs],
  );

  return (
    <section className='card animate-fade-up'>
      <ReleaseNoteHeader
        title={title}
        summary={
          hint ??
          (data?.needsLogin
            ? 'Epic Staging dan Production di Taiga.'
            : data
              ? `${notes.length} tiket untuk ${data.assignee?.name ?? 'akun Taiga aktif'} · ${data.epics
                  .map((epic) => `${epic.source} ${epic.count}`)
                  .join(' · ')}`
              : 'Diambil dari epic Staging dan Production di Taiga.')
        }
        loading={loading}
        onRefresh={() => void load()}
      />

      {data?.needsLogin ? (
        <div className='alert alert-info flex items-start gap-2'>
          <LogIn size={16} className='mt-0.5 shrink-0' />
          <span>
            Belum ada sesi Taiga. Login dulu, lalu sambungkan sesi lewat{' '}
            <Link href='/settings' className='font-medium underline'>
              Settings
            </Link>{' '}
            agar daftar release note bisa dimuat.
          </span>
        </div>
      ) : (
        <>
          <ReleaseNoteFilters
            search={search}
            onSearch={(value) => {
              setSearch(value);
              setPage(1);
            }}
            squad={squad}
            squadOptions={squadOptions}
            hasNoSquad={hasNoSquad}
            onSquad={(value) => {
              setSquad(value);
              setPage(1);
            }}
            status={status}
            statusOptions={statusOptions}
            onStatus={(value) => {
              setStatus(value);
              setPage(1);
            }}
            source={source}
            onSource={(value) => {
              setSource(value);
              setPage(1);
            }}
            formStatus={formStatus}
            onFormStatus={(value) => {
              setFormStatus(value);
              setPage(1);
            }}
            onReset={resetFilters}
            canReset={canResetFilters}
          />

          {error && (
            <div className='alert alert-error mb-4 flex items-start gap-2'>
              <AlertCircle size={16} className='mt-0.5 shrink-0' />
              <span>{error}</span>
            </div>
          )}

          {markError && (
            <div className='alert alert-error mb-4 flex items-start gap-2'>
              <AlertCircle size={16} className='mt-0.5 shrink-0' />
              <span>
                Status form deployment tidak tersimpan: {markError}
              </span>
            </div>
          )}

          <ReleaseNoteBulkBar
            selectedCount={selectedRefs.length}
            busy={bulkBusy}
            onMarkDone={() => void applyBulk('selesai')}
            onClearMark={() => void applyBulk(null)}
            onClearSelection={() => {
              setSelected(new Set());
              clearMarkError();
            }}
          />

          <ReleaseNoteTable
            notes={visible}
            marks={marks}
            loading={loading}
            hasAnyNote={notes.length > 0}
            assigneeName={data?.assignee?.name ?? 'akun Taiga aktif'}
            actionLabel={onAction ? actionLabel : 'Lihat'}
            busyRef={busyRef}
            selected={selected}
            allSelected={allSelected}
            onToggleSelect={toggleSelect}
            onToggleSelectAll={toggleSelectAll}
            onOpen={(note) => setSelectedRef(note.ref)}
            onAction={(note) =>
              onAction ? onAction(note) : setSelectedRef(note.ref)
            }
            onEdit={(note) => setEditRef(note.ref)}
            onMark={(note, next) => void toggleMark(note.ref, next)}
          />

          {filtered.length > 0 && (
            <ReleaseNotePagination
              start={start}
              pageSize={PAGE_SIZE}
              total={filtered.length}
              currentPage={currentPage}
              totalPages={totalPages}
              onPage={setPage}
            />
          )}
        </>
      )}

      {selectedRef !== null && (
        <ReleaseNoteDetailModal
          key={selectedRef}
          noteRef={selectedRef}
          onClose={() => setSelectedRef(null)}
        />
      )}

      {editRef !== null && (
        <ReleaseNoteEditModal
          key={editRef}
          noteRef={editRef}
          onClose={() => setEditRef(null)}
          onSaved={() => void load()}
        />
      )}
    </section>
  );
}
