import { PengurusMember } from "./types";

export const DEFAULT_AVATAR_IKHWAN = "/images/pengurus/avatar-ikhwan.png";
export const DEFAULT_AVATAR_AKHWAT = "/images/pengurus/avatar-akhwat.jpg";

export interface ExtractedMemberDraft {
  tempId: string;
  selected: boolean;
  name: string;
  nickname: string;
  role: string;
  division: string;
  classGrade: string;
  instagram: string;
  quote: string;
  gender: "ikhwan" | "akhwat";
  image: string;
}

const KNOWN_DIVISIONS: Array<{ pattern: RegExp; canonical: string }> = [
  { pattern: /\b(bph|badan pengurus harian|inti|ketua umum|sekretaris|bendahara)\b/i, canonical: "BPH" },
  { pattern: /\b(pendidikan|keilmuan|evaluasi|tahsin)\b/i, canonical: "Pendidikan" },
  { pattern: /\b(dakwah|syiar|keputrian|phbi)\b/i, canonical: "Dakwah" },
  { pattern: /\b(kaderisasi|sdm|mentoring|ldkr)\b/i, canonical: "Kaderisasi" },
  { pattern: /\b(humas|hubungan masyarakat|sosial|eksternal)\b/i, canonical: "Humas" },
  { pattern: /\b(perpusmed|perpustakaan|media|publikasi|kominfo|jurnalistik)\b/i, canonical: "Perpusmed" },
  { pattern: /\b(sarpras|sarana|prasarana|logistik|kemasjidan|musholla)\b/i, canonical: "Sarpras" },
];

export function normalizeDivisionName(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return "BPH";
  for (const item of KNOWN_DIVISIONS) {
    if (item.pattern.test(cleaned)) {
      return item.canonical;
    }
  }
  return cleaned;
}

function detectGender(rawGender: string, name: string, role: string): "ikhwan" | "akhwat" {
  const g = rawGender.trim().toLowerCase();
  if (
    g === "p" ||
    g === "pr" ||
    g.includes("perempuan") ||
    g.includes("wanita") ||
    g.includes("akhwat") ||
    g.includes("putri") ||
    g === "f" ||
    g === "female"
  ) {
    return "akhwat";
  }
  if (
    g === "l" ||
    g === "lk" ||
    g.includes("laki") ||
    g.includes("pria") ||
    g.includes("ikhwan") ||
    g.includes("putra") ||
    g === "m" ||
    g === "male"
  ) {
    return "ikhwan";
  }
  const combined = `${role} ${name}`.toLowerCase();
  if (
    combined.includes("akhwat") ||
    combined.includes("keputrian") ||
    /\b(putri|aisyah|fatimah|siti|zahra|nabila|salma|nadia|amalia|amelia|syifa|fanny|aqila|sahela|fauziyyah|imtiyaz|naila|saluna|kayla|cantik|diah|nasifah|salva|denisa|shafia|kirana|shezan|kartika|abel)\b/i.test(
      combined
    )
  ) {
    return "akhwat";
  }
  return "ikhwan";
}

function cleanInstagram(raw: string): string {
  const s = raw.trim();
  if (!s) return "";
  const urlMatch = s.match(/instagram\.com\/([A-Za-z0-9._]+)/i);
  if (urlMatch) return urlMatch[1];
  return s.replace(/^@+/, "").replace(/\s+/g, "");
}

function makeDraft(
  idx: number,
  partial: {
    name: string;
    nickname?: string;
    role?: string;
    division?: string;
    classGrade?: string;
    instagram?: string;
    quote?: string;
    rawGender?: string;
  }
): ExtractedMemberDraft {
  const name = partial.name.trim().replace(/\s+/g, " ");
  const role = (partial.role || "").trim() || "Anggota";
  const division = normalizeDivisionName(partial.division || role);
  const gender = detectGender(partial.rawGender || "", name, role);
  return {
    tempId: `imp-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    selected: true,
    name,
    nickname: (partial.nickname || "").trim(),
    role,
    division,
    classGrade: (partial.classGrade || "").trim() || "Kelas X",
    instagram: cleanInstagram(partial.instagram || ""),
    quote: (partial.quote || "").trim(),
    gender,
    image: gender === "akhwat" ? DEFAULT_AVATAR_AKHWAT : DEFAULT_AVATAR_IKHWAN,
  };
}

// ── EXCEL / CSV PARSER ──
async function extractFromSpreadsheet(file: File): Promise<ExtractedMemberDraft[]> {
  const XLSX = await import("xlsx");
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];
  const sheet = workbook.Sheets[firstSheetName];
  const rows: string[][] = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: "",
    raw: false,
  }) as string[][];

  if (!rows.length) return [];

  // Find header row (scan first 10 rows)
  let headerRowIdx = -1;
  const colMap: Record<string, number> = {};

  for (let r = 0; r < Math.min(10, rows.length); r++) {
    const cells = rows[r].map((c) => String(c || "").trim().toLowerCase());
    const found: Record<string, number> = {};
    cells.forEach((cell, cIdx) => {
      if (!cell) return;
      if (!("name" in found) && /\b(nama|name|pengurus|anggota)\b/.test(cell) && !/panggilan|divisi|bidang/.test(cell)) {
        found.name = cIdx;
      } else if (!("nickname" in found) && /\b(panggilan|nickname)\b/.test(cell)) {
        found.nickname = cIdx;
      } else if (!("role" in found) && /\b(jabatan|peran|role|posisi|amanah|tugas)\b/.test(cell)) {
        found.role = cIdx;
      } else if (!("division" in found) && /\b(divisi|bidang|seksi|sekbid|division|departemen)\b/.test(cell)) {
        found.division = cIdx;
      } else if (!("classGrade" in found) && /\b(kelas|class|grade|rombel)\b/.test(cell)) {
        found.classGrade = cIdx;
      } else if (!("instagram" in found) && /\b(instagram|ig|sosmed)\b/.test(cell)) {
        found.instagram = cIdx;
      } else if (!("gender" in found) && /\b(jk|jenis kelamin|gender|kelamin|l\/p|ikhwan|akhwat)\b/.test(cell)) {
        found.gender = cIdx;
      } else if (!("quote" in found) && /\b(kutipan|motto|quote|pesan)\b/.test(cell)) {
        found.quote = cIdx;
      }
    });

    if ("name" in found) {
      headerRowIdx = r;
      Object.assign(colMap, found);
      break;
    }
  }

  // Fallback if no explicit header row found: assume [No?, Nama, Jabatan, Divisi, Kelas, Instagram]
  const startRow = headerRowIdx >= 0 ? headerRowIdx + 1 : 0;
  if (headerRowIdx < 0) {
    const sample = rows[0] || [];
    const firstIsNum = /^\d+\.?$/.test(String(sample[0] || "").trim());
    const offset = firstIsNum ? 1 : 0;
    colMap.name = offset;
    colMap.role = offset + 1;
    colMap.division = offset + 2;
    colMap.classGrade = offset + 3;
    colMap.instagram = offset + 4;
  }

  const drafts: ExtractedMemberDraft[] = [];
  let currentSectionDiv = "";

  for (let r = startRow; r < rows.length; r++) {
    const row = rows[r].map((c) => String(c || "").trim());
    const nonEmpty = row.filter(Boolean);
    if (nonEmpty.length === 0) continue;

    // Detect single-cell division section heading row
    if (nonEmpty.length === 1) {
      for (const known of KNOWN_DIVISIONS) {
        if (known.pattern.test(nonEmpty[0])) {
          currentSectionDiv = known.canonical;
          break;
        }
      }
      continue;
    }

    const rawName = (row[colMap.name] || "").trim();
    if (!rawName || /^(no\.?|nama|daftar|periode|rohis|total|jumlah)$/i.test(rawName)) {
      continue;
    }
    if (/^\d+$/.test(rawName)) continue;

    const rawDiv =
      colMap.division !== undefined ? row[colMap.division] || "" : "";
    const rawRole =
      colMap.role !== undefined ? row[colMap.role] || "" : "";

    drafts.push(
      makeDraft(drafts.length, {
        name: rawName,
        nickname: colMap.nickname !== undefined ? row[colMap.nickname] : "",
        role: rawRole || (rawDiv ? `Anggota Divisi ${normalizeDivisionName(rawDiv)}` : "Anggota"),
        division: rawDiv || currentSectionDiv || rawRole || "BPH",
        classGrade: colMap.classGrade !== undefined ? row[colMap.classGrade] : "",
        instagram: colMap.instagram !== undefined ? row[colMap.instagram] : "",
        rawGender: colMap.gender !== undefined ? row[colMap.gender] : "",
        quote: colMap.quote !== undefined ? row[colMap.quote] : "",
      })
    );
  }

  return drafts;
}

// ── PDF PARSER ──
async function extractFromPdf(file: File): Promise<ExtractedMemberDraft[]> {
  const pdfjs = await import("pdfjs-dist");
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  }

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  const lines: string[][] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();

    type Item = { str: string; x: number; y: number };
    const items: Item[] = [];
    for (const rawItem of textContent.items as Array<Record<string, unknown>>) {
      const str = typeof rawItem.str === "string" ? rawItem.str.trim() : "";
      if (!str) continue;
      const tr = Array.isArray(rawItem.transform) ? rawItem.transform : [0, 0, 0, 0, 0, 0];
      items.push({
        str,
        x: Number(tr[4]) || 0,
        y: Number(tr[5]) || 0,
      });
    }

    // Group items into visual rows by Y coordinate (within 5px tolerance)
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const rows: Item[][] = [];
    for (const item of items) {
      const lastRow = rows[rows.length - 1];
      if (lastRow && Math.abs(lastRow[0].y - item.y) <= 5.5) {
        lastRow.push(item);
      } else {
        rows.push([item]);
      }
    }

    for (const row of rows) {
      row.sort((a, b) => a.x - b.x);
      // Merge adjacent items into logical columns based on horizontal gap
      const cols: string[] = [];
      let prevX = -1;
      for (const item of row) {
        if (cols.length === 0 || (prevX >= 0 && item.x - prevX > 22)) {
          cols.push(item.str);
        } else {
          cols[cols.length - 1] = `${cols[cols.length - 1]} ${item.str}`;
        }
        prevX = item.x + item.str.length * 4.5;
      }
      if (cols.length > 0) {
        lines.push(cols);
      }
    }
  }

  const drafts: ExtractedMemberDraft[] = [];
  let currentDivision = "BPH";

  const CLASS_RE = /\b(kelas\s+(?:x|xi|xii|[1-9][0-2])(?:\s*[a-z0-9.-]+)?|(?:xii|xi|x)\s*(?:ipa|ips|mipa|a|b|c|d|e|f|g|h|\d)[a-z0-9.-]*)\b/i;
  const IG_RE = /@([a-zA-Z0-9._]{2,30})/;
  const ROLE_RE = /\b(ketua umum|ketua akhwat|ketua ikhwan|wakil ketua|sekretaris\s*\d*|bendahara\s*\d*|koordinator|ketua divisi|ketua bidang|anggota(?:\s+divisi\s+[a-z]+)?|pengurus)\b/i;

  for (const cols of lines) {
    const joined = cols.join(" ").trim();
    if (!joined || joined.length < 3) continue;

    // Skip document boilerplate headers
    if (
      /^(daftar\s+(nama|pengurus|anggota)|susunan\s+pengurus|struktur\s+organisasi|sma\s+negeri|periode\s+\d|masa\s+bakti|no\.?\s+nama|halaman\s+\d)/i.test(
        joined
      )
    ) {
      continue;
    }

    // Check if this line is a division heading
    const isShortHeading = joined.length <= 55 && !/^\d+[.)]\s+/.test(joined) && !CLASS_RE.test(joined);
    if (isShortHeading) {
      let matchedHeading = false;
      for (const known of KNOWN_DIVISIONS) {
        if (
          /^(divisi|bidang|seksi|sekbid|badan pengurus|bph|\d+\.\s*divisi|[ivx]+\.\s*)/i.test(
            joined
          ) &&
          known.pattern.test(joined)
        ) {
          currentDivision = known.canonical;
          matchedHeading = true;
          break;
        }
      }
      if (matchedHeading) continue;
    }

    // Extract fields from line
    let working = joined.replace(/^\d+\s*[.):-]?\s+/, "").trim();
    if (!working || working.length < 3) continue;

    let instagram = "";
    const igMatch = working.match(IG_RE);
    if (igMatch) {
      instagram = igMatch[1];
      working = working.replace(IG_RE, " ").trim();
    }

    let classGrade = "";
    const classMatch = working.match(CLASS_RE);
    if (classMatch) {
      classGrade = classMatch[1].trim();
      working = working.replace(CLASS_RE, " ").trim();
    }

    let role = "";
    const roleMatch = working.match(ROLE_RE);
    if (roleMatch) {
      role = roleMatch[1].trim();
      working = working.replace(ROLE_RE, " ").trim();
    }

    let division = currentDivision;
    for (const known of KNOWN_DIVISIONS) {
      if (known.pattern.test(joined)) {
        division = known.canonical;
        break;
      }
    }

    // Clean separators and leftover division labels from name
    const cleanName = working
      .replace(/\b(divisi|bidang|bph|pendidikan|dakwah|kaderisasi|humas|perpusmed|sarpras)\b/gi, " ")
      .replace(/[|•\-–—:/]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    // Must look like a real person's name (at least 3 letters, not mostly digits)
    if (cleanName.length < 3 || !/[a-zA-Z]{3,}/.test(cleanName)) continue;
    if (/^(nama|jabatan|divisi|kelas|instagram|keterangan|ttd|purwokerto)$/i.test(cleanName)) {
      continue;
    }

    drafts.push(
      makeDraft(drafts.length, {
        name: cleanName,
        role: role || `Anggota Divisi ${division}`,
        division,
        classGrade: classGrade || "Kelas X",
        instagram,
      })
    );
  }

  return drafts;
}

export async function extractMembersFromFile(
  file: File
): Promise<ExtractedMemberDraft[]> {
  const lower = file.name.toLowerCase();
  if (
    lower.endsWith(".xlsx") ||
    lower.endsWith(".xls") ||
    lower.endsWith(".csv") ||
    lower.endsWith(".ods")
  ) {
    return extractFromSpreadsheet(file);
  }
  if (lower.endsWith(".pdf")) {
    return extractFromPdf(file);
  }
  throw new Error(
    "Format file tidak didukung. Gunakan file Excel (.xlsx, .xls, .csv) atau PDF (.pdf)."
  );
}

export function draftsToPengurusMembers(
  drafts: ExtractedMemberDraft[],
  period: string
): Omit<PengurusMember, "id">[] {
  return drafts
    .filter((d) => d.selected && d.name.trim().length > 0)
    .map((d) => {
      const cleanIg = cleanInstagram(d.instagram);
      const div = normalizeDivisionName(d.division);
      return {
        name: d.name.trim(),
        ...(d.nickname.trim() ? { nickname: d.nickname.trim() } : {}),
        role: d.role.trim() || `Anggota Divisi ${div}`,
        division: div,
        classGrade: d.classGrade.trim() || "Kelas X",
        period: period.trim(),
        image: d.image || (d.gender === "akhwat" ? DEFAULT_AVATAR_AKHWAT : DEFAULT_AVATAR_IKHWAN),
        ...(cleanIg ? { instagram: cleanIg } : {}),
        ...(d.quote.trim() ? { quote: d.quote.trim() } : {}),
        isBph: div === "BPH",
      };
    });
}

export async function downloadMemberImportTemplate(): Promise<void> {
  const XLSX = await import("xlsx");
  const rows = [
    ["Nama Lengkap", "Jabatan", "Divisi", "Kelas", "Instagram", "Jenis Kelamin (L/P)", "Motto (Opsional)"],
    ["Ahmad Fauzan", "Ketua Umum Rohis SMAPA", "BPH", "XI A1", "ahmadfauzan", "L", "Istiqomah dalam kebaikan."],
    ["Nadia Putri Rahma", "Ketua Akhwat", "BPH", "XI A3", "nadiaputri", "P", "Tumbuh bersama dalam ukhuwah."],
    ["Budi Santoso", "Koordinator", "Kaderisasi", "XI B2", "budisantoso", "L", ""],
    ["Siti Aisyah", "Anggota Divisi Pendidikan", "Pendidikan", "X E1", "sitiaisyah_", "P", ""],
  ];
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!cols"] = [
    { wch: 26 },
    { wch: 26 },
    { wch: 16 },
    { wch: 12 },
    { wch: 18 },
    { wch: 20 },
    { wch: 30 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, "Anggota ROHIS");
  XLSX.writeFile(wb, "Template-Import-Anggota-ROHIS-SMAPA.xlsx");
}
