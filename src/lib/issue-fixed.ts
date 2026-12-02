/**
 * Status perbaikan satu temuan statis berdasarkan riwayat file.
 *
 * Temuan statis dicatat dari baris yang DITAMBAHKAN pada sebuah commit, jadi
 * memperbaiki kode tidak menghapus temuannya. Modul ini menebak apakah baris
 * sudah dihapus oleh commit sesudahnya, dan memakai hash baris yang sama
 * dengan `gl_commit_files.added_hashes`/`deleted_hashes`.
 *
 * Murni: tanpa DB, jaringan, atau waktu sekarang.
 */
import { createHash } from "node:crypto";

/** Batas minimum panjang baris, sama dengan `lineHashes` saat sinkronisasi. */
const HASH_MIN_LEN = 6;

/** Hash satu baris; null bila baris terlalu pendek untuk dilacak. */
export function lineHash(text: string): string | null {
  const normalized = text.trim().replace(/\s+/g, " ");
  if (normalized.length < HASH_MIN_LEN) return null;
  return createHash("sha1").update(normalized).digest("hex").slice(0, 16);
}

/** Riwayat satu file: satu commit yang menambah atau menghapus baris. */
export interface LineEvent {
  /** Waktu commit, ISO. */
  at: string;
  added: readonly string[];
  deleted: readonly string[];
}

export interface IssueFixState {
  state: "open" | "fixed";
  /** Waktu commit yang menghapus baris, bila sudah diperbaiki. */
  fixedAt: string | null;
}

const OPEN: IssueFixState = { state: "open", fixedAt: null };

/**
 * Status satu baris dari riwayat filenya. Baris dianggap sudah diperbaiki bila
 * kemunculan TERAKHIR di riwayat adalah penghapusan; bila commit terakhir
 * menambahkannya lagi (mis. revert lalu tulis ulang), temuan tetap terbuka.
 * Bila hash tidak terlacak, temuan dianggap terbuka supaya tidak menyesatkan.
 */
export function resolveFixState(
  hash: string | null,
  events: readonly LineEvent[],
): IssueFixState {
  if (!hash) return OPEN;
  let last: { at: string; kind: "added" | "deleted" } | null = null;
  for (const event of events) {
    // Dalam satu commit, penambahan menang: baris dipindah atau ditulis ulang
    // tetap dianggap ada.
    const kind: "added" | "deleted" | null = event.added.includes(hash)
      ? "added"
      : event.deleted.includes(hash)
        ? "deleted"
        : null;
    if (!kind) continue;
    if (!last || event.at >= last.at) last = { at: event.at, kind };
  }
  if (!last || last.kind === "added") return OPEN;
  return { state: "fixed", fixedAt: last.at };
}

export interface FixCount {
  /** Perkiraan jumlah temuan yang masih ada setelah perbaikan. */
  after: number;
  /** Jumlah temuan terlacak yang sudah dihapus commit sesudahnya. */
  fixed: number;
  /** false bila jumlah temuan lebih banyak daripada baris yang terlacak. */
  exact: boolean;
}

/**
 * Hitung sisa temuan setelah perbaikan untuk satu bundel temuan.
 *
 * Tiap file hanya menyimpan maksimal 20 lokasi per jenis temuan, sedangkan
 * jumlah temuannya bisa lebih besar (mis. nesting atau baris panjang). Bila
 * semua temuan terlacak, sisa dihitung pasti dari jumlah temuan dikurangi yang
 * terhapus. Bila tidak, sisa diperkirakan dari porsi baris terlacak yang
 * terhapus, dan `exact` bernilai false supaya UI bisa menandainya.
 */
export function countAfterFix(
  count: number,
  trackedHashes: readonly (string | null)[],
  events: readonly LineEvent[],
): FixCount {
  if (count <= 0) return { after: 0, fixed: 0, exact: true };
  const hashes = trackedHashes.filter((hash): hash is string => Boolean(hash));
  if (hashes.length === 0) return { after: count, fixed: 0, exact: false };

  const fixed = hashes.filter((hash) => resolveFixState(hash, events).state === "fixed").length;
  const exact = hashes.length >= count;
  if (exact) return { after: Math.max(0, count - fixed), fixed, exact: true };

  const ratio = fixed / hashes.length;
  return { after: Math.max(0, Math.round(count * (1 - ratio))), fixed, exact: false };
}

/**
 * Tanggal temuan keluar dari jendela periode karena commit-nya menua.
 * Selalu terisi bila periode memakai hari; null untuk periode berbasis tahun.
 */
export function expiryOf(authoredAt: string, days: number): string | null {
  if (days <= 0) return null;
  const at = Date.parse(authoredAt);
  if (Number.isNaN(at)) return null;
  return new Date(at + days * 864e5).toISOString();
}
