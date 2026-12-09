import type { TrainingPlan } from '@/lib/performance-insights';

/** Maksimal tiga langkah latihan + blok keamanan yang tidak masuk skor. */
export function TrainingPlanSection({ plan }: { plan: TrainingPlan }) {
  return (
    <>
      <div className='flex flex-col gap-2.5'>
        {plan.steps.map((step, index) => (
          <div
            key={step.key}
            className='rounded-xl border border-border bg-surface-subtle p-3'
          >
            <div className='text-[12.5px] font-bold text-slate-text leading-snug'>
              {index + 1}. {step.label} (sekarang {step.score} dari 100)
            </div>
            <p className='text-[11.5px] text-slate-muted mt-1 leading-relaxed'>
              <span className='font-semibold text-slate-500'>Sekarang: </span>
              {step.now}
            </p>
            <p className='text-[11.5px] text-slate-text-2 mt-1 leading-relaxed'>
              <span className='font-semibold text-cyan-700'>Selesai bila: </span>
              {step.done}
            </p>
            <p className='text-[11.5px] text-slate-muted mt-1 leading-relaxed'>
              <span className='font-semibold text-emerald-700'>Dampak: </span>
              {step.impact}
            </p>
          </div>
        ))}
      </div>

      <div className='mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3'>
        <div className='flex items-center gap-2 flex-wrap'>
          <span className='badge badge-rose'>Keamanan</span>
          <span className='text-[11.5px] font-bold text-rose-800'>
            {plan.security.label} — {plan.security.status}
          </span>
        </div>
        <p className='text-[11.5px] text-rose-900/90 mt-1.5 leading-relaxed'>
          {plan.security.text}
        </p>
        <p className='text-[10px] text-rose-700/80 mt-1'>
          Sumber: {plan.security.source}. Bukan komponen skor.
        </p>
      </div>
    </>
  );
}
