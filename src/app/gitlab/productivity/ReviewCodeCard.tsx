import { RAPOR_2026_12_08, buildTrainingPlan } from '@/lib/performance-insights';
import type { Scorecard } from '@/lib/scoring';
import type { WorklifeBalance } from '@/lib/stats';
import { TrainingPlanSection } from './TrainingPlanSection';
import { WorklifeBalanceSection } from './WorklifeBalanceSection';

interface ReviewCodeCardProps {
  card: Scorecard;
  worklife?: WorklifeBalance;
}

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

export function ReviewCodeCard({ card, worklife }: ReviewCodeCardProps) {
  const plan = buildTrainingPlan(card);

  return (
    <section
      className='card animate-fade-up h-full flex flex-col'
      aria-labelledby='training-plan-title'
    >
      <div className='card-title' id='training-plan-title'>
        <span>Rencana Latihan</span>
        {plan.steps.length > 0 && (
          <span className='badge badge-violet xs'>{plan.steps.length} langkah</span>
        )}
      </div>

      {plan.steps.length === 0 && (
        <p className='text-[12.5px] text-slate-muted leading-relaxed'>
          Semua komponen skor sudah di plafon. Pertahankan ritme; blok keamanan
          tetap perlu dicek.
        </p>
      )}

      <TrainingPlanSection plan={plan} />

      {worklife && <WorklifeBalanceSection worklife={worklife} />}

      <p className='text-[10px] text-slate-400 mt-3 leading-relaxed'>
        Bukan penilaian resmi. Rapor Talent 8 Des 2026:{' '}
        {RAPOR_2026_12_08.overall} ({RAPOR_2026_12_08.grade}). Data lokal per{' '}
        {fmtDate(card.period.end)}.
      </p>
    </section>
  );
}
