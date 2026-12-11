'use client';

import { useCallback, useState } from 'react';
import type {
  DeploymentMark,
  DeploymentMarkStatus,
} from '@/lib/release-note/deployment-mark';
import { fetchDeploymentMarks } from '@/lib/release-note/list-client';
import {
  bulkDeploymentMarkRequest,
  clearDeploymentMarkRequest,
  saveDeploymentMarkRequest,
} from '@/lib/release-note/mark-client';

interface UseDeploymentMarksResult {
  marks: Map<number, DeploymentMark>;
  busyRef: number | null;
  bulkBusy: boolean;
  markError: string | null;
  refresh: () => Promise<void>;
  toggleMark: (noteRef: number, next: 'selesai' | null) => Promise<void>;
  bulkMark: (
    noteRefs: number[],
    status: DeploymentMarkStatus | null,
  ) => Promise<void>;
  clearMarkError: () => void;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Status form deployment untuk daftar release note, termasuk aksi massal. */
export function useDeploymentMarks(): UseDeploymentMarksResult {
  const [marks, setMarks] = useState<Map<number, DeploymentMark>>(new Map());
  const [busyRef, setBusyRef] = useState<number | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [markError, setMarkError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setMarks(await fetchDeploymentMarks());
    } catch (error) {
      setMarkError(messageOf(error));
    }
  }, []);

  const clearMarkError = useCallback(() => setMarkError(null), []);

  const toggleMark = useCallback(
    async (noteRef: number, next: 'selesai' | null) => {
      setBusyRef(noteRef);
      setMarkError(null);
      try {
        if (next === null) {
          await clearDeploymentMarkRequest(noteRef);
          setMarks((previous) => {
            const updated = new Map(previous);
            updated.delete(noteRef);
            return updated;
          });
        } else {
          const saved = await saveDeploymentMarkRequest({
            noteRef,
            status: next,
          });
          setMarks((previous) => new Map(previous).set(noteRef, saved));
        }
      } catch (error) {
        setMarkError(messageOf(error));
      } finally {
        setBusyRef(null);
      }
    },
    [],
  );

  const bulkMark = useCallback(
    async (noteRefs: number[], status: DeploymentMarkStatus | null) => {
      if (noteRefs.length === 0) return;
      setBulkBusy(true);
      setMarkError(null);
      try {
        const saved = await bulkDeploymentMarkRequest({ noteRefs, status });
        setMarks((previous) => {
          const updated = new Map(previous);
          for (const ref of noteRefs) {
            if (status === null) updated.delete(ref);
          }
          for (const mark of saved) updated.set(mark.noteRef, mark);
          return updated;
        });
      } catch (error) {
        setMarkError(messageOf(error));
      } finally {
        setBulkBusy(false);
      }
    },
    [],
  );

  return {
    marks,
    busyRef,
    bulkBusy,
    markError,
    refresh,
    toggleMark,
    bulkMark,
    clearMarkError,
  };
}
