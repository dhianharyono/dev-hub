import {
  RAPOR_2026_12_08,
  buildPerformanceInsights,
  type LeverSpeed,
} from '@/lib/performance-insights';
import type { Scorecard } from '@/lib/scoring';

const SPEED_STYLE: Record<LeverSpeed, { label: string; badge: string }> = {
  cepat: { label: 'Cepat', badge: 'badge-green' },
  sedang: { label: 'Sedang', badge: 'badge-cyan' },
  lambat: { label: 'Lambat', badge: 'badge-amber' },
  tertahan: { label: 'Tertahan', badge: 'badge-rose' },
};

const fmt = (value: number) =>
  value.toLocaleString('id-ID', { maximumFractionDigits: 2 });

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

/** Semua komponen <100, urut kenaikan skor berbobot; bukan pilihan temuan mentah. */
export function ScoreLeversCard({ card }: { card: Scorecard }) {
  const levers = buildPerformanceInsights(card);
  const official = RAPOR_2026_12_08.components;

  return (
    <section className='card animate-fade-up' aria-labelledby='score-levers-title'>
      <div className='card-title' id='score-levers-title'>
        <span>Peluang Naik Skor</span>
        <span className='badge badge-violet xs'>urut kenaikan skor</span>
      </div>

      {levers.length === 0 ? (
        <p className='text-[12.5px] text-slate-muted leading-relaxed'>
          Semua komponen sudah di skor maksimal. Tidak ada pengungkit skor pada
          periode ini.
        </p>
      ) : (
        <div className='overflow-x-auto'>
          <table className='w-full min-w-[720px] text-left border-collapse'>
            <thead>
              <tr className='text-[10.5px] uppercase tracking-wide text-slate-400'>
                <th className='pb-1.5 pr-3 font-semibold'>Komponen</th>
                <th className='pb-1.5 pr-3 font-semibold'>Skor</th>
                <th className='pb-1.5 pr-3 font-semibold'>Maks naik</th>
                <th className='pb-1.5 pr-3 font-semibold'>Sifat</th>
                <th className='pb-1.5 pr-3 font-semibold'>Syarat bergerak</th>
                <th className='pb-1.5 font-semibold'>Satuan</th>
              </tr>
            </thead>
            <tbody>
              {levers.map((lever) => (
                <tr key={lever.key} className='border-t border-border align-top'>
                  <td className='py-2 pr-3 text-[12px] font-bold text-slate-text whitespace-nowrap'>
                    {lever.label}
                  </td>
                  <td className='py-2 pr-3 text-[12px] font-extrabold text-slate-text'>
                    {lever.score}
                  </td>
                  <td className='py-2 pr-3 text-[12px] font-bold text-emerald-700 whitespace-nowrap'>
                    +{fmt(lever.ceilingGain)}
                  </td>
                  <td className='py-2 pr-3'>
                    <span className={`badge ${SPEED_STYLE[lever.speed].badge}`}>
                      {SPEED_STYLE[lever.speed].label}
                    </span>
                  </td>
                  <td className='py-2 pr-3 text-[11.5px] text-slate-muted leading-relaxed'>
                    {lever.condition ?? '—'}
                    {lever.blocked
                      ? ' — tidak bergerak sebelum ambang terlewati.'
                      : ''}
                  </td>
                  <td className='py-2 text-[11.5px] text-slate-muted leading-relaxed'>
                    {lever.unit ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className='text-[10.5px] text-slate-400 mt-3 leading-relaxed'>
        Maks naik = plafon bila komponen mencapai 100, bukan hasil satu aksi.
        Skor komponen dihitung lokal per {fmtDate(card.period.end)}; angka resmi
        Rapor Talent 8 Des 2026: {RAPOR_2026_12_08.overall} ({RAPOR_2026_12_08.grade}).
        Pembanding resmi: Kolaborasi {official.collaboration} · Kualitas{' '}
        {official.quality} · Skill {official.skill} · Alur Rilis{' '}
        {official.releaseFlow} · Konsistensi {official.consistency} ·
        Produktivitas {official.productivity}.
      </p>
    </section>
  );
}
