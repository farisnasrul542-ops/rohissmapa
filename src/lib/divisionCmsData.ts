import { DIVISIONS } from "./constants";

export interface DivisionMemberItem {
  id: string;
  name: string;
  role: string;
  classGrade: string;
  instagram?: string;
}

export interface DivisionCmsItem {
  id: string;
  name: string;
  shortName: string;
  shortSubtitle: string;
  color: string;
  icon: string;
  coverImage: string;
  coordinator: string;
  description: string;
  programs: string[];
  members: DivisionMemberItem[];
}

export const DIVISION_ICON_OPTIONS = [
  { value: "ShieldCheck", label: "Perisai (BPH / Kepemimpinan)" },
  { value: "BookOpen", label: "Buku (Pendidikan & Keilmuan)" },
  { value: "Megaphone", label: "Megafon (Dakwah & Syiar)" },
  { value: "Users", label: "Tim (Kaderisasi & SDM)" },
  { value: "HeartHandshake", label: "Jabat Tangan (Humas & Sosial)" },
  { value: "Newspaper", label: "Media (Perpusmed & Publikasi)" },
  { value: "Building", label: "Masjid/Gedung (Sarpras)" },
  { value: "Layers", label: "Umum (Divisi Lainnya)" },
] as const;

const DEFAULT_DIVISION_META: Record<
  string,
  { shortSubtitle: string; coverImage: string }
> = {
  bph: {
    shortSubtitle: "Badan Pengurus Harian",
    coverImage: "/images/dokumentasi-muskerta.jpg",
  },
  pendidikan: {
    shortSubtitle: "Pendidikan & Evaluasi",
    coverImage: "/images/dokumentasi-smapa.jpg",
  },
  dakwah: {
    shortSubtitle: "Dakwah & Syiar Islam",
    coverImage: "/images/dokumentasi-smapa.jpg",
  },
  kaderisasi: {
    shortSubtitle: "Kaderisasi & SDM",
    coverImage: "/images/rohis-akhdir-38.jpg",
  },
  humas: {
    shortSubtitle: "Hubungan Masyarakat",
    coverImage: "/images/galeri-sman4-menolong.jpg",
  },
  perpusmed: {
    shortSubtitle: "Perpustakaan & Media",
    coverImage: "/images/galeri-item-3.jpg",
  },
  sarpras: {
    shortSubtitle: "Sarana & Prasarana",
    coverImage: "/images/event-3.jpg",
  },
};

export const DEFAULT_DIVISIONS_CMS: DivisionCmsItem[] = DIVISIONS.map((div) => {
  const meta = DEFAULT_DIVISION_META[div.id] || {
    shortSubtitle: div.shortName,
    coverImage: "/images/dokumentasi-smapa.jpg",
  };
  return {
    id: div.id,
    name: div.name,
    shortName: div.shortName,
    shortSubtitle: meta.shortSubtitle,
    color: div.color || "#087A53",
    icon: div.icon || "Layers",
    coverImage: meta.coverImage,
    coordinator: div.coordinator || "",
    description: div.description || "",
    programs: Array.isArray(div.programs) ? [...div.programs] : [],
    members: Array.isArray(div.members)
      ? div.members.map((m) => ({
          id: m.id,
          name: m.name,
          role: m.role,
          classGrade: m.classGrade,
          ...(m.instagram ? { instagram: m.instagram } : {}),
        }))
      : [],
  };
});

export function normalizeDivisionsCms(raw: unknown): DivisionCmsItem[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_DIVISIONS_CMS;
  }

  const normalized: DivisionCmsItem[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const id =
      typeof obj.id === "string" && obj.id.trim()
        ? obj.id.trim()
        : `div-${i + 1}`;
    const fallback = DEFAULT_DIVISIONS_CMS.find((d) => d.id === id);

    const shortName =
      typeof obj.shortName === "string" && obj.shortName.trim()
        ? obj.shortName.trim()
        : fallback?.shortName || `Divisi ${i + 1}`;

    const name =
      typeof obj.name === "string" && obj.name.trim()
        ? obj.name.trim()
        : fallback?.name || shortName;

    const shortSubtitle =
      typeof obj.shortSubtitle === "string" && obj.shortSubtitle.trim()
        ? obj.shortSubtitle.trim()
        : fallback?.shortSubtitle || shortName;

    const coverImage =
      typeof obj.coverImage === "string" && obj.coverImage.trim()
        ? obj.coverImage.trim()
        : fallback?.coverImage || "/images/dokumentasi-smapa.jpg";

    const programs = Array.isArray(obj.programs)
      ? obj.programs
          .filter((p): p is string => typeof p === "string" && p.trim().length > 0)
          .map((p) => p.trim())
      : fallback?.programs || [];

    const members: DivisionMemberItem[] = Array.isArray(obj.members)
      ? obj.members
          .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === "object"))
          .map((m, mIdx) => {
            const ig =
              typeof m.instagram === "string"
                ? m.instagram.trim().replace(/^@/, "")
                : "";
            return {
              id:
                typeof m.id === "string" && m.id.trim()
                  ? m.id.trim()
                  : `${id}-m-${mIdx + 1}`,
              name: typeof m.name === "string" ? m.name.trim() : "",
              role: typeof m.role === "string" ? m.role.trim() : "Anggota",
              classGrade:
                typeof m.classGrade === "string" && m.classGrade.trim()
                  ? m.classGrade.trim()
                  : "Kelas X",
              ...(ig ? { instagram: ig } : {}),
            };
          })
          .filter((m) => m.name.length > 0)
      : fallback?.members || [];

    normalized.push({
      id,
      name,
      shortName,
      shortSubtitle,
      color:
        typeof obj.color === "string" && obj.color.trim()
          ? obj.color.trim()
          : fallback?.color || "#087A53",
      icon:
        typeof obj.icon === "string" && obj.icon.trim()
          ? obj.icon.trim()
          : fallback?.icon || "Layers",
      coverImage,
      coordinator:
        typeof obj.coordinator === "string"
          ? obj.coordinator.trim()
          : fallback?.coordinator || "",
      description:
        typeof obj.description === "string"
          ? obj.description.trim()
          : fallback?.description || "",
      programs,
      members,
    });
  }

  return normalized.length > 0 ? normalized : DEFAULT_DIVISIONS_CMS;
}
