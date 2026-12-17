'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, RotateCcw } from 'lucide-react';
import { formatTanggalJam } from '@/lib/format';
import {
  deploymentMarkLabel,
  type DeploymentMark,
} from '@/lib/release-note/deployment-mark';
import {
  clearDeploymentMarkRequest,
  saveDeploymentMarkRequest,
} from '@/lib/release-note/mark-client';
import { closeReleaseNoteStoryRequest } from '@/lib/release-note/story-client';

interface DeploymentMarkPanelProps {
  noteRef: number;
  /** Naikkan angka ini agar panel memuat ulang status dari server. */
  refreshKey: number;
  /** Dipanggil setelah status selesai tersimpan, mis. untuk kembali ke daftar. */
  onSubmitted?: () => void;
  /**
   * Ikut menutup user story di Taiga saat submit. Hanya dipakai di tab
   * pembuatan form deployment, bukan di daftar.
   */
  closeStory?: boolean;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Penanda form deployment untuk satu release note. Status terisi dicatat
 * setelah autofill mengisi semua field, lalu dinaikkan ke selesai saat Submit.
 */
export function DeploymentMarkPanel({
  noteRef,
  refreshKey,
  onSubmitted,
  closeStory = false,
}: DeploymentMarkPanelProps) {
  const [mark, setMark] = useState<DeploymentMark | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;
    fetch(`/api/release-note/deployment-form?ref=${noteRef}`)
      .then(async (response) => {
        const payload = (await response.json()) as {
          mark?: DeploymentMark | null;
          error?: string;
        };
        if (!response.ok) {
          throw new Error(payload.error ?? 'Gagal memuat status form');
        }
        return payload.mark ?? null;
      })
      .then((value) => {
        if (!ignore) {
          setMark(value);
          setError(null);
        }
      })
      .catch((err) => {
        if (!ignore) setError(`Gagal memuat status form: ${messageOf(err)}`);
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [noteRef, refreshKey]);

  const save = useCallback(
    async (next: 'selesai' | null) => {
      setBusy(true);
      setError(null);
      try {
        if (next === null) {
          await clearDeploymentMarkRequest(noteRef);
          setMark(null);
          return;
        }

        if (closeStory) {
          try {
            await closeReleaseNoteStoryRequest(noteRef);
          } catch (err) {
            setError(
              `Status user story gagal diubah menjadi Done: ${messageOf(err)}. Status form belum ditandai.`,
            );
            return;
          }
        }

        setMark(
          await saveDeploymentMarkRequest({
            noteRef,
            status: next,
            filled: mark?.filled ?? 0,
            total: mark?.total ?? 0,
          }),
        );
        onSubmitted?.();
      } catch (err) {
        setError(`Status form tidak tersimpan: ${messageOf(err)}`);
      } finally {
        setBusy(false);
      }
    },
    [noteRef, mark, onSubmitted, closeStory],
  );

  const badgeClass =
    mark?.status === 'selesai'
      ? 'badge badge-green'
      : mark?.status === 'terisi'
        ? 'badge badge-amber'
        : 'badge';

  return (
    <div className='mt-3 rounded-lg border border-slate-200 bg-surface-subtle/40 px-3.5 py-2.5 text-xs'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='flex items-center gap-2'>
          <span className='text-slate-600'>Status form deployment</span>
          {loading ? (
            <Loader2 size={13} className='animate-spin text-slate-400' />
          ) : (
            <span className={badgeClass} title={`Release note #${noteRef}`}>
              {deploymentMarkLabel(mark)}
            </span>
          )}
        </div>
        <div className='flex items-center gap-1.5'>
          {!loading && mark?.status !== 'selesai' && (
            <button
              type='button'
              className='btn btn-ghost btn-sm'
              disabled={busy}
              onClick={() => void save('selesai')}
            >
              <CheckCircle2 size={14} />
              Tandai sudah submit
            </button>
          )}
          {mark && (
            <button
              type='button'
              className='btn btn-ghost btn-sm'
              disabled={busy}
              onClick={() => void save(null)}
            >
              <RotateCcw size={14} />
              Batalkan
            </button>
          )}
        </div>
      </div>

      <p className='mt-1.5 text-slate-500'>
        {mark
          ? `Terakhir diperbarui ${formatTanggalJam(new Date(mark.updatedAt))}.`
          : closeStory
            ? 'Status terisi dicatat otomatis setelah autofill mengisi semua field. Submit sekaligus mengubah user story menjadi Done.'
            : 'Status terisi dicatat otomatis setelah autofill mengisi semua field.'}
      </p>

      {error && (
        <p className='mt-1.5 flex items-start gap-1.5 text-rose-700'>
          <AlertCircle size={13} className='mt-0.5 shrink-0' />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
