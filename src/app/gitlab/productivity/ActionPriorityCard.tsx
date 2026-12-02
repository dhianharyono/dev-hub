import { Check } from 'lucide-react';
import type { IssueKey } from '@/lib/code-issues';
import type { ScoreAction, Scorecard, StaticIssueRow } from '@/lib/scoring';

interface ActionPriorityCardProps {
  card: Scorecard;
}

const PRIORITY_STYLE: Record<ScoreAction['priority'], string> = {
  P1: 'badge-rose',
  P2: 'badge-amber',
  P3: 'badge',
};

/** Temuan yang temuannya sudah berkurang karena barisnya dihapus commit sesudahnya. */
function stepFixOf(card: Scorecard, key: IssueKey | null | undefined): StaticIssueRow | null {
  if (!key) return null;
  const issue = card.skill.issues.find((item) => item.key === key);
  return issue && issue.countAfter < issue.count ? issue : null;
}

function stepFixLabel(issue: StaticIssueRow): string {
  const before = issue.count.toLocaleString('id-ID');
  const after = issue.countAfter.toLocaleString('id-ID');
  const value = issue.countAfterExact ? after : `≈ ${after}`;
  return issue.countAfter === 0
    ? `Sudah diperbaiki · tidak ada sisa dari ${before}`
    : `Sudah diperbaiki sebagian · sisa ${value} dari ${before}`;
}

function stepFixHint(issue: StaticIssueRow): string {
  return `${issue.countAfter.toLocaleString('id-ID')} dari ${issue.count.toLocaleString('id-ID')} temuan sudah dihapus di commit sesudahnya. Angkanya tetap ikut dihitung di skor selama commit asalnya masih di dalam periode.`;
}

export function ActionPriorityCard({ card }: ActionPriorityCardProps) {
  const hasFixedStep = card.actions.some((action) =>
    action.steps.some((_, index) => stepFixOf(card, action.stepIssues?.[index]) !== null),
  );

  return (
    <section className='card animate-fade-up' aria-labelledby='action-priority-title'>
      <div className='card-title' id='action-priority-title'>
        <span>Prioritas Aksi</span>
        <span className='badge badge-green'>Target {card.potential.target}</span>
      </div>

      {card.actions.length === 0 ? (
        <p className='text-[12.5px] text-slate-muted leading-relaxed'>
          Semua komponen sudah di skor maksimal. Pertahankan ritme kerja saat ini.
        </p>
      ) : (
        <div className='flex flex-col gap-2.5'>
          {card.actions.map((action) => (
            <div
              key={action.component}
              className='flex items-start gap-3 rounded-xl border border-border bg-surface-subtle p-3'
            >
              <div className='flex flex-col items-center gap-1 shrink-0 pt-0.5'>
                <span className={`badge ${PRIORITY_STYLE[action.priority]} px-2 py-0.5`}>
                  {action.priority}
                </span>
              </div>
              <div className='min-w-0 flex-1'>
                <div className='text-[12.5px] font-bold text-slate-text leading-snug'>
                  {action.title}
                </div>
                <p className='text-[11.5px] text-slate-muted mt-1 leading-relaxed'>
                  {action.detail}
                </p>
                {action.steps.length > 0 && (
                  <ul className='mt-2 space-y-1'>
                    {action.steps.map((step, index) => {
                      const fixedIssue = stepFixOf(card, action.stepIssues?.[index]);
                      return (
                        <li
                          key={index}
                          className={`flex gap-1.5 text-[11px] leading-relaxed ${
                            fixedIssue
                              ? 'rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-emerald-800'
                              : 'text-slate-text-2'
                          }`}
                        >
                          <span
                            className={`shrink-0 ${fixedIssue ? 'text-emerald-600' : 'text-cyan-600'}`}
                          >
                            →
                          </span>
                          <span className='min-w-0'>
                            {step}
                            {fixedIssue && (
                              <span
                                className='mt-1 flex w-fit items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800'
                                title={stepFixHint(fixedIssue)}
                              >
                                <Check size={10} />
                                <span>{stepFixLabel(fixedIssue)}</span>
                              </span>
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {action.note && (
                  <p className='text-[10.5px] text-amber-700 mt-1.5 leading-relaxed'>
                    Catatan: {action.note}
                  </p>
                )}
              </div>
              <span className='text-[13px] font-extrabold text-emerald-600 shrink-0'>
                +{action.points.toLocaleString('id-ID')}
              </span>
            </div>
          ))}
        </div>
      )}

      <p className='text-[10.5px] text-slate-400 mt-3 leading-relaxed'>
        Poin dihitung dari bobot talenta × selisih skor komponen ke 100, bukan
        angka tetap. P1 = dampak terbesar.
        {hasFixedStep
          ? ' Baris hijau menandai temuan yang barisnya sudah dihapus commit berikutnya; angkanya tetap dihitung sampai commit asal keluar dari periode.'
          : ''}
      </p>
    </section>
  );
}
