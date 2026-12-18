/**
 * Utilitas penentuan status otomatis ("Akan Datang" vs "Selesai") berdasarkan tanggal agenda.
 * Mendukung berbagai format tanggal yang biasa diketik admin:
 * - ISO: "2026-11-08"
 * - Indonesia lengkap/singkat: "18 Oktober 2026", "Sen, 27 Jan 2025", "18 Okt 2026"
 * - Rentang tanggal: "18 - 19 Oktober 2026", "28 Okt - 2 Nov 2026" (mengambil tanggal akhir)
 * - Numerik: "18/10/2026", "18-10-2026"
 */

const MONTH_MAP: Record<string, number> = {
  // Indonesia & Inggris penuh
  januari: 0,
  january: 0,
  februari: 1,
  pebruari: 1,
  february: 1,
  maret: 2,
  march: 2,
  april: 3,
  mei: 4,
  may: 4,
  juni: 5,
  june: 5,
  juli: 6,
  july: 6,
  agustus: 7,
  august: 7,
  september: 8,
  oktober: 9,
  october: 9,
  november: 10,
  nopember: 10,
  desember: 11,
  december: 11,
  // Singkatan 3-4 huruf
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  jun: 5,
  jul: 6,
  agu: 7,
  agt: 7,
  aug: 7,
  sep: 8,
  sept: 8,
  okt: 9,
  oct: 9,
  nov: 10,
  des: 11,
  dec: 11,
};

function makeLocalDate(year: number, monthIndex: number, day: number): Date | null {
  if (year < 2000 || year > 2100 || monthIndex < 0 || monthIndex > 11 || day < 1 || day > 31) {
    return null;
  }
  const d = new Date(year, monthIndex, day);
  if (d.getFullYear() !== year || d.getMonth() !== monthIndex || d.getDate() !== day) {
    return null;
  }
  return d;
}

/**
 * Mengurai tanggal akhir agenda sebagai Date lokal (00:00:00 pada hari kegiatan).
 * Mengembalikan null bila string tanggal bukan tanggal kalender spesifik (misal "Setiap Jumat").
 */
export function parseEventDate(raw?: string | null): Date | null {
  if (!raw || typeof raw !== "string") return null;
  const cleaned = raw.trim().replace(/[–—]/g, "-");
  if (!cleaned) return null;

  // 1. Format ISO: YYYY-MM-DD (juga dukung rentang "2026-10-18 - 2026-10-19" dengan ambil yang terakhir)
  const isoMatches = [...cleaned.matchAll(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g)];
  if (isoMatches.length > 0) {
    const last = isoMatches[isoMatches.length - 1];
    return makeLocalDate(Number(last[1]), Number(last[2]) - 1, Number(last[3]));
  }

  // 2. Format numerik DD/MM/YYYY atau DD-MM-YYYY
  const dmyMatches = [...cleaned.matchAll(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/g)];
  if (dmyMatches.length > 0) {
    const last = dmyMatches[dmyMatches.length - 1];
    return makeLocalDate(Number(last[3]), Number(last[2]) - 1, Number(last[1]));
  }

  // 3. Format teks bulan Indonesia/Inggris: "18 Oktober 2026", "Sen, 27 Jan 2025", "18 - 19 Oktober 2026"
  const monthNames = Object.keys(MONTH_MAP).join("|");
  const textRegex = new RegExp(
    `(\\d{1,2})(?:\\s*-\\s*(\\d{1,2}))?\\s+(${monthNames})\\.?\\s*,?\\s*(\\d{4})\\b`,
    "gi"
  );
  const textMatches = [...cleaned.matchAll(textRegex)];
  if (textMatches.length > 0) {
    const last = textMatches[textMatches.length - 1];
    const day = Number(last[2] || last[1]);
    const monthKey = last[3].toLowerCase();
    const year = Number(last[4]);
    const monthIdx = MONTH_MAP[monthKey];
    if (monthIdx !== undefined) {
      return makeLocalDate(year, monthIdx, day);
    }
  }

  return null;
}

/**
 * Bernilai true apabila tanggal agenda sudah melewati hari ini (tanggal kalender lokal).
 * Kegiatan yang berlangsung HARI INI masih dianggap aktif ("Akan Datang").
 */
export function isEventDatePassed(rawDate?: string | null, now: Date = new Date()): boolean {
  const eventDay = parseEventDate(rawDate);
  if (!eventDay) return false;

  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return todayStart.getTime() > eventDay.getTime();
}

/**
 * Menentukan status efektif agenda:
 * - Jika tanggalnya bisa dibaca & sudah lewat hari ini -> otomatis "completed" (Selesai)
 * - Jika tanggalnya masih hari ini / mendatang, ikut status manual kecuali jika status manualnya
 *   ditandai selesai atau terbuka. (Bila `status === "completed"`, tetap "completed").
 */
export function getEffectiveEventStatus(
  event: { date?: string | null; status?: string | null },
  now: Date = new Date()
): "upcoming" | "completed" {
  if (event.status === "completed") return "completed";
  if (isEventDatePassed(event.date, now)) return "completed";
  return "upcoming";
}
