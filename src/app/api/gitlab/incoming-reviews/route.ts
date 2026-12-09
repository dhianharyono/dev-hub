import { NextResponse } from 'next/server';
import { gl, glAll, pool } from '@/lib/gitlab';
import { errorResponse } from '@/lib/http';

export const dynamic = 'force-dynamic';

export interface IncomingMRItem {
  id: number;
  iid: number;
  projectId: number;
  projectName: string;
  projectPath: string;
  title: string;
  description: string;
  state: 'opened' | 'closed' | 'merged' | 'locked';
  createdAt: string;
  updatedAt: string;
  webUrl: string;
  sourceBranch: string;
  targetBranch: string;
  author: {
    id: number;
    name: string;
    username: string;
    avatarUrl: string | null;
  };
  hasConflicts: boolean;
  draft: boolean;
  reference: string;
  userNotesCount: number;
  reviewers: { id: number; name: string; username: string }[];
  assignees: { id: number; name: string; username: string }[];
  /** 'assigned' = reviewer/assignee, 'worked' = MR aktif di repo yang pernah dikerjakan. */
  origin: 'assigned' | 'worked';
  lastCommitAt?: string | null;
  lastCommitTitle?: string | null;
}

interface GLCommitEvidence {
  created_at: string;
  title: string;
}

const WORKED_COMMIT_TTL_MS = 10 * 60 * 1000;
const workedCommitCache = new Map<
  string,
  { at: number; lastCommitAt: string | null; lastCommitTitle: string | null }
>();

async function lastCommitOf(projectId: number, username: string): Promise<{
  lastCommitAt: string | null;
  lastCommitTitle: string | null;
}> {
  const cacheKey = `${username}:${projectId}`;
  const cached = workedCommitCache.get(cacheKey);
  if (cached && Date.now() - cached.at < WORKED_COMMIT_TTL_MS) {
    return { lastCommitAt: cached.lastCommitAt, lastCommitTitle: cached.lastCommitTitle };
  }
  try {
    const commits = await gl<GLCommitEvidence[]>(
      `/projects/${projectId}/repository/commits?author=${encodeURIComponent(username)}&per_page=1`,
    );
    const first = commits[0];
    const result = {
      lastCommitAt: first?.created_at ?? null,
      lastCommitTitle: first?.title ?? null,
    };
    workedCommitCache.set(cacheKey, { at: Date.now(), ...result });
    return result;
  } catch {
    return { lastCommitAt: null, lastCommitTitle: null };
  }
}

interface GLUserRaw {
  id: number;
  username: string;
  name: string;
}

interface GLMRRaw {
  id: number;
  iid: number;
  project_id: number;
  title: string;
  description: string;
  state: 'opened' | 'closed' | 'merged' | 'locked';
  created_at: string;
  updated_at: string;
  web_url: string;
  source_branch: string;
  target_branch: string;
  author: {
    id: number;
    name: string;
    username: string;
    avatar_url: string | null;
  };
  has_conflicts: boolean;
  draft?: boolean;
  work_in_progress?: boolean;
  references?: {
    full: string;
    relative: string;
    short: string;
  };
  user_notes_count?: number;
  reviewers?: { id: number; name: string; username: string }[];
  assignees?: { id: number; name: string; username: string }[];
  last_commit_at?: string | null;
  last_commit_title?: string | null;
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const stateParam = url.searchParams.get('state') || 'opened'; // 'opened' | 'merged' | 'closed' | 'all'

    // 1. Get current authenticated GitLab user
    const me = await gl<GLUserRaw>('/user');

    const scopeParam = url.searchParams.get('scope') || 'assigned'; // 'assigned' | 'all_team' | 'authored'
    const stateQuery = stateParam === 'all' ? '' : `&state=${stateParam}`;
    const includeWorked = url.searchParams.get('include_worked') !== '0';

    const mrMap = new Map<number, { mr: GLMRRaw; origin: 'assigned' | 'worked' }>();

    if (scopeParam === 'authored') {
      // MRs authored by current user
      const rawList = await gl<GLMRRaw[]>(
        `/merge_requests?scope=all${stateQuery}&author_id=${me.id}&per_page=50`,
      ).catch(() => [] as GLMRRaw[]);
      for (const m of rawList) mrMap.set(m.id, { mr: m, origin: 'assigned' });
    } else if (scopeParam === 'all_team') {
      // All accessible MRs in projects/squad
      const rawList = await gl<GLMRRaw[]>(
        `/merge_requests?scope=all${stateQuery}&per_page=50`,
      ).catch(() => [] as GLMRRaw[]);
      for (const m of rawList) mrMap.set(m.id, { mr: m, origin: 'assigned' });
    } else {
      // Default: assigned to me (reviewer or assignee)
      const reviewerMrs = await gl<GLMRRaw[]>(
        `/merge_requests?scope=all${stateQuery}&reviewer_id=${me.id}&per_page=50`,
      ).catch(() => [] as GLMRRaw[]);
      for (const m of reviewerMrs) mrMap.set(m.id, { mr: m, origin: 'assigned' });

      let assignedMrs: GLMRRaw[] = [];
      try {
        assignedMrs = await gl<GLMRRaw[]>(
          `/merge_requests?scope=all${stateQuery}&assignee_id=${me.id}&per_page=50`,
        );
      } catch {
        assignedMrs = [];
      }
      for (const m of assignedMrs) {
        if (m.author?.id !== me.id && !mrMap.has(m.id)) {
          mrMap.set(m.id, { mr: m, origin: 'assigned' });
        }
      }

      // MR aktif di repo yang pernah dikerjakan (khusus state opened).
      if (includeWorked && stateParam === 'opened') {
        try {
          const contributed = await glAll<{ id: number }>(
            `/users/${me.id}/contributed_projects`,
          );
          const contributedIds = new Set(contributed.map((p) => p.id));
          const openMrs = await glAll<GLMRRaw>(
            `/merge_requests?scope=all&state=opened`,
          );
          const candidates = openMrs.filter(
            (m) =>
              contributedIds.has(m.project_id) &&
              m.author?.id !== me.id &&
              !mrMap.has(m.id),
          );
          const projectIds = [...new Set(candidates.map((m) => m.project_id))];
          const evidence = new Map(
            await pool(projectIds, 4, async (projectId) => {
              const info = await lastCommitOf(projectId, me.username);
              return [projectId, info] as const;
            }),
          );
          for (const m of candidates) {
            const info = evidence.get(m.project_id);
            mrMap.set(m.id, {
              mr: {
                ...m,
                last_commit_at: info?.lastCommitAt ?? null,
                last_commit_title: info?.lastCommitTitle ?? null,
              },
              origin: 'worked',
            });
          }
        } catch {
          /* repo kontribusi tidak tersedia: kembalikan perilaku assigned saja */
        }
      }
    }

    // Urutan: ditugaskan dulu, lalu repo kontribusi; masing-masing terbaru dulu.
    const rawList = [...mrMap.values()].sort((a, b) => {
      if (a.origin !== b.origin) return a.origin === 'assigned' ? -1 : 1;
      return new Date(b.mr.updated_at).getTime() - new Date(a.mr.updated_at).getTime();
    });

    // Map to clean frontend interface
    const items: IncomingMRItem[] = rawList.map(({ mr: m, origin }) => {
      const fullRef = m.references?.full || `!${m.iid}`;
      const projectPath = fullRef.includes('!') ? fullRef.split('!')[0] : '';
      const projectName = projectPath ? projectPath.split('/').pop() || projectPath : `Project #${m.project_id}`;

      return {
        id: m.id,
        iid: m.iid,
        projectId: m.project_id,
        projectName,
        projectPath,
        title: m.title,
        description: m.description || '',
        state: m.state,
        createdAt: m.created_at,
        updatedAt: m.updated_at,
        webUrl: m.web_url,
        sourceBranch: m.source_branch,
        targetBranch: m.target_branch,
        author: {
          id: m.author?.id ?? 0,
          name: m.author?.name || 'Unknown',
          username: m.author?.username || 'unknown',
          avatarUrl: m.author?.avatar_url || null,
        },
        hasConflicts: Boolean(m.has_conflicts),
        draft: Boolean(m.draft || m.work_in_progress),
        reference: m.references?.relative || `!${m.iid}`,
        userNotesCount: m.user_notes_count || 0,
        reviewers: m.reviewers || [],
        assignees: m.assignees || [],
        origin,
        lastCommitAt: m.last_commit_at ?? null,
        lastCommitTitle: m.last_commit_title ?? null,
      };
    });

    return NextResponse.json({
      ok: true,
      currentUser: { id: me.id, username: me.username, name: me.name },
      mrs: items,
    });
  } catch (e) {
    return errorResponse(e);
  }
}
