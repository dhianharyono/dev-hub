import type {
  DeploymentMark,
  DeploymentMarkStatus,
} from './deployment-mark';

interface MarkResponse {
  mark?: DeploymentMark | null;
  error?: string;
}

export interface SaveDeploymentMarkRequest {
  noteRef: number;
  status: DeploymentMarkStatus;
  filled?: number;
  total?: number;
}

/** Simpan penanda form deployment lewat API dev-hub. */
export async function saveDeploymentMarkRequest(
  input: SaveDeploymentMarkRequest,
): Promise<DeploymentMark> {
  const response = await fetch('/api/release-note/deployment-form', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as MarkResponse;
  if (!response.ok || !payload.mark) {
    throw new Error(payload.error ?? 'Gagal menyimpan status form deployment');
  }
  return payload.mark;
}

/** Batalkan penanda form deployment satu release note. */
export async function clearDeploymentMarkRequest(
  noteRef: number,
): Promise<void> {
  const response = await fetch(
    `/api/release-note/deployment-form?ref=${noteRef}`,
    { method: 'DELETE' },
  );
  const payload = (await response.json()) as MarkResponse & {
    cleared?: boolean;
  };
  if (!response.ok) {
    throw new Error(payload.error ?? 'Gagal membatalkan status form deployment');
  }
}

export interface BulkDeploymentMarkRequest {
  noteRefs: number[];
  /** null untuk membatalkan penanda. */
  status: DeploymentMarkStatus | null;
}

/** Tandai atau batalkan penanda banyak release note sekaligus. */
export async function bulkDeploymentMarkRequest(
  input: BulkDeploymentMarkRequest,
): Promise<DeploymentMark[]> {
  const response = await fetch('/api/release-note/deployment-form', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const payload = (await response.json()) as {
    marks?: DeploymentMark[];
    error?: string;
  };
  if (!response.ok) {
    throw new Error(
      payload.error ?? 'Gagal memperbarui status form deployment',
    );
  }
  return payload.marks ?? [];
}
