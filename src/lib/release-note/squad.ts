import { canonicalSquad } from '@/lib/release-deployment/from-note';

/** Nilai filter untuk tiket tanpa skuad di judul. */
export const NO_SQUAD = '__none__';

export const NO_SQUAD_LABEL = 'Tanpa skuad';

/**
 * Nama skuad dari judul release note `[Skuad] ...`.
 * Singkatan dikenal (mis. CT) disamakan, nama lain dipakai apa adanya.
 */
export function squadFromSubject(subject: string): string {
  const match = /^\s*\[([^\]]+)\]/.exec(subject);
  if (!match) return '';
  const raw = match[1].trim();
  if (!raw) return '';
  return canonicalSquad(raw) || raw;
}

/** True bila tiket lolos saringan skuad. */
export function matchesSquadFilter(
  subject: string,
  selected: string,
): boolean {
  if (selected === 'ALL') return true;
  const squad = squadFromSubject(subject);
  if (selected === NO_SQUAD) return squad === '';
  return squad === selected;
}

/** Daftar skuad unik dari judul tiket, urut abjad. */
export function collectSquads(subjects: string[]): string[] {
  const names = new Set<string>();
  for (const subject of subjects) {
    const squad = squadFromSubject(subject);
    if (squad) names.add(squad);
  }
  return Array.from(names).sort((a, b) => a.localeCompare(b));
}
