"use client";

import React, { useState, useMemo, useRef } from "react";
import {
  Users,
  Plus,
  Search,
  GraduationCap,
  Trash2,
  Edit3,
  X,
  ExternalLink,
  AtSign,
  Info,
  FileSpreadsheet,
  Upload,
  Download,
  CheckSquare,
  Square,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { useAdmin } from "@/context/AdminContext";
import { KEPENGURUSAN_PERIODS, ACTIVE_PERIOD } from "@/lib/pengurusData";
import { PengurusMember } from "@/lib/types";
import { formatGoogleDriveUrl, handleGoogleDriveImageError } from "@/lib/driveUtils";
import { parseImageCrop, getImageCropStyle } from "@/lib/imageCropUtils";
import ImageCropField from "@/components/admin/ImageCropField";
import { useAdminOverlay } from "@/hooks/useAdminOverlay";
import { usePublicSiteUrl } from "@/hooks/usePublicSiteUrl";
import {
  ExtractedMemberDraft,
  extractMembersFromFile,
  draftsToPengurusMembers,
  downloadMemberImportTemplate,
  DEFAULT_AVATAR_IKHWAN,
  DEFAULT_AVATAR_AKHWAT,
} from "@/lib/memberImportParser";

const DIVISION_OPTIONS = [
  "BPH",
  "Pendidikan",
  "Dakwah",
  "Kaderisasi",
  "Humas",
  "Perpusmed",
  "Sarpras",
];

export default function AdminAnggotaPage() {
  const publicSiteUrl = usePublicSiteUrl();
  const {
    pengurusByPeriod,
    addPengurusMember,
    updatePengurusMember,
    deletePengurusMember,
    bulkImportPengurus,
    showToast,
  } = useAdmin();

  const [selectedPeriod, setSelectedPeriod] = useState<string>(ACTIVE_PERIOD);
  const [activeDivision, setActiveDivision] = useState<string>("Semua");
  const [searchQuery, setSearchQuery] = useState("");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<PengurusMember | null>(null);
  const [deletingMember, setDeletingMember] = useState<PengurusMember | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [importDrafts, setImportDrafts] = useState<ExtractedMemberDraft[]>([]);
  const [importFileName, setImportFileName] = useState("");
  const [importLoading, setImportLoading] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importTargetPeriod, setImportTargetPeriod] = useState<string>(ACTIVE_PERIOD);
  const [isCreatingNewPeriod, setIsCreatingNewPeriod] = useState(false);
  const [newPeriodInput, setNewPeriodInput] = useState("");
  const [importMode, setImportMode] = useState<"append" | "replace">("append");
  const importFileInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useAdminOverlay(isFormOpen || Boolean(deletingMember) || isImportOpen, dialogRef, () => {
    setIsFormOpen(false);
    setDeletingMember(null);
    setIsImportOpen(false);
  });

  const availablePeriods = useMemo(() => {
    const set = new Set<string>([...KEPENGURUSAN_PERIODS, ...Object.keys(pengurusByPeriod)]);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [pengurusByPeriod]);

  const [formData, setFormData] = useState({
    name: "",
    nickname: "",
    role: "",
    division: "BPH",
    classGrade: "",
    period: ACTIVE_PERIOD as string,
    image: DEFAULT_AVATAR_IKHWAN,
    instagram: "",
    quote: "",
  });

  const periodMembers = useMemo(() => {
    return pengurusByPeriod[selectedPeriod] || [];
  }, [pengurusByPeriod, selectedPeriod]);

  const divisionTabs = useMemo(() => {
    const list = ["Semua"];
    periodMembers.forEach((m) => {
      if (m.division && !list.includes(m.division)) {
        list.push(m.division);
      }
    });
    return list;
  }, [periodMembers]);

  const filteredMembers = useMemo(() => {
    return periodMembers.filter((m) => {
      if (activeDivision !== "Semua" && m.division !== activeDivision) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match =
          m.name.toLowerCase().includes(q) ||
          m.role.toLowerCase().includes(q) ||
          m.division.toLowerCase().includes(q) ||
          (m.classGrade && m.classGrade.toLowerCase().includes(q)) ||
          (m.instagram && m.instagram.toLowerCase().includes(q));
        if (!match) return false;
      }
      return true;
    });
  }, [periodMembers, activeDivision, searchQuery]);

  const formatClassLabel = (grade: string) => {
    if (!grade) return "Siswa SMAN 4 Purwokerto";
    return grade.toLowerCase().startsWith("kelas") ? grade : `Kelas ${grade}`;
  };

  const openAddForm = () => {
    setEditingMember(null);
    setFormData({
      name: "",
      nickname: "",
      role: "",
      division: activeDivision !== "Semua" ? activeDivision : "BPH",
      classGrade: "",
      period: selectedPeriod,
      image: DEFAULT_AVATAR_IKHWAN,
      instagram: "",
      quote: "",
    });
    setIsFormOpen(true);
  };

  const openEditForm = (member: PengurusMember) => {
    setEditingMember(member);
    setFormData({
      name: member.name || "",
      nickname: member.nickname || "",
      role: member.role || "",
      division: member.division || "BPH",
      classGrade: member.classGrade || "",
      period: member.period || selectedPeriod,
      image: member.image || DEFAULT_AVATAR_IKHWAN,
      instagram: member.instagram ? member.instagram.replace(/^@/, "") : "",
      quote: member.quote || "",
    });
    setIsFormOpen(true);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      showToast("Nama lengkap anggota wajib diisi!", "warning");
      return;
    }
    if (!formData.role.trim()) {
      showToast("Jabatan / peran anggota wajib diisi!", "warning");
      return;
    }

    const cleanIg = formData.instagram.trim().replace(/^@/, "");
    const payload: Omit<PengurusMember, "id"> = {
      name: formData.name.trim(),
      ...(formData.nickname.trim() ? { nickname: formData.nickname.trim() } : {}),
      role: formData.role.trim(),
      division: formData.division.trim() || "BPH",
      classGrade: formData.classGrade.trim() || "Kelas X",
      period: formData.period || selectedPeriod,
      image: formData.image.trim() || DEFAULT_AVATAR_IKHWAN,
      ...(cleanIg ? { instagram: cleanIg } : {}),
      ...(formData.quote.trim() ? { quote: formData.quote.trim() } : {}),
      isBph: formData.division === "BPH",
    };

    if (editingMember) {
      updatePengurusMember(editingMember.period || selectedPeriod, editingMember.id, payload);
    } else {
      addPengurusMember(payload.period, payload);
    }

    setSelectedPeriod(payload.period);
    setIsFormOpen(false);
  };

  const handleConfirmDelete = () => {
    if (!deletingMember) return;
    deletePengurusMember(deletingMember.period || selectedPeriod, deletingMember.id);
    setDeletingMember(null);
  };

  const openImportModal = () => {
    setImportDrafts([]);
    setImportFileName("");
    setImportError(null);
    setImportTargetPeriod(selectedPeriod);
    setIsCreatingNewPeriod(false);
    setNewPeriodInput("");
    setImportMode("append");
    setIsImportOpen(true);
  };

  const handleImportFileSelect = async (file: File | null | undefined) => {
    if (!file) return;
    setImportLoading(true);
    setImportError(null);
    setImportFileName(file.name);
    try {
      const extracted = await extractMembersFromFile(file);
      if (extracted.length === 0) {
        setImportError(
          "Tidak ada data anggota yang berhasil terbaca dari file ini. Pastikan file berisi teks (bukan PDF hasil scan gambar) atau gunakan Template Excel."
        );
        setImportDrafts([]);
      } else {
        setImportDrafts(extracted);
      }
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : "Gagal membaca file. Coba file lain atau gunakan Template Excel."
      );
      setImportDrafts([]);
    } finally {
      setImportLoading(false);
      if (importFileInputRef.current) {
        importFileInputRef.current.value = "";
      }
    }
  };

  const updateImportDraft = (
    tempId: string,
    field: keyof ExtractedMemberDraft,
    value: string | boolean
  ) => {
    setImportDrafts((prev) =>
      prev.map((d) => {
        if (d.tempId !== tempId) return d;
        if (field === "gender") {
          const g = value === "akhwat" ? "akhwat" : "ikhwan";
          return {
            ...d,
            gender: g,
            image: g === "akhwat" ? DEFAULT_AVATAR_AKHWAT : DEFAULT_AVATAR_IKHWAN,
          };
        }
        return { ...d, [field]: value };
      })
    );
  };

  const removeImportDraft = (tempId: string) => {
    setImportDrafts((prev) => prev.filter((d) => d.tempId !== tempId));
  };

  const selectedImportCount = useMemo(
    () => importDrafts.filter((d) => d.selected && d.name.trim()).length,
    [importDrafts]
  );

  const handleConfirmImport = () => {
    const finalPeriod = isCreatingNewPeriod
      ? newPeriodInput.trim()
      : importTargetPeriod.trim();
    if (!finalPeriod) {
      showToast("Isi nama periode terlebih dahulu (contoh: 2027/2028)!", "warning");
      return;
    }
    const membersToImport = draftsToPengurusMembers(importDrafts, finalPeriod);
    if (membersToImport.length === 0) {
      showToast("Pilih minimal 1 anggota untuk diimpor.", "warning");
      return;
    }
    bulkImportPengurus(finalPeriod, membersToImport, importMode);
    setSelectedPeriod(finalPeriod);
    setActiveDivision("Semua");
    setIsImportOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* ── HEADER ── */}
      <div className="admin-page-heading flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Anggota &amp; Pengurus
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Kelola data pengurus, jabatan, foto profil, atau ekstrak massal dari file Excel &amp; PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={openImportModal}
            className="admin-button inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            <FileSpreadsheet size={15} className="text-[#087a53]" />
            <span>Impor Excel / PDF</span>
          </button>
          <button
            type="button"
            onClick={openAddForm}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#007a4d] hover:bg-[#006841] text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
          >
            <Plus size={16} />
            <span>Tambah Anggota</span>
          </button>
        </div>
      </div>

      {/* ── PERIOD SWITCHER & SEARCH ── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1.5 p-1 bg-white rounded-2xl border border-slate-200/80 shadow-2xs self-start">
          {availablePeriods.map((period) => {
            const count = (pengurusByPeriod[period] || []).length;
            const active = selectedPeriod === period;
            return (
              <button
                key={period}
                type="button"
                onClick={() => {
                  setSelectedPeriod(period);
                  setActiveDivision("Semua");
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                  active
                    ? "bg-[#007a4d] text-white shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Periode {period} ({count})
              </button>
            );
          })}
        </div>

        {/* Search */}
        <div className="relative w-full md:w-72">
          <Search
            size={14}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama, jabatan, atau kelas"
            aria-label="Cari anggota pengurus"
            className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#007a4d] transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Hapus pencarian"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* ── DIVISION FILTER TABS ── */}
      <div className="flex items-center gap-1.5 admin-tabs p-1 bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-x-auto max-w-full">
        {divisionTabs.map((div) => {
          const count =
            div === "Semua"
              ? periodMembers.length
              : periodMembers.filter((m) => m.division === div).length;
          return (
            <button
              key={div}
              type="button"
              onClick={() => setActiveDivision(div)}
              aria-pressed={activeDivision === div}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                activeDivision === div
                  ? "bg-[#d7f0e3] text-[#006d44]"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {div} ({count})
            </button>
          );
        })}
      </div>

      {/* ── MEMBER CARDS GRID ── */}
      {filteredMembers.length === 0 ? (
        <div className="admin-surface bg-white rounded-3xl p-12 text-center text-slate-400 border border-slate-200/80">
          <Users size={28} className="mx-auto mb-2 opacity-50" />
          <p className="text-xs font-medium">
            Tidak ada anggota yang cocok dengan filter atau kata kunci.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredMembers.map((member) => {
            const { src: rawSrc } = parseImageCrop(member.image);
            const isPlaceholderAvatar = rawSrc.includes("/images/pengurus/avatar-");
            const igHandle = member.instagram
              ? member.instagram.replace(/^@/, "")
              : "";

            return (
              <div
                key={member.id}
                className="admin-surface bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden flex flex-col justify-between hover:shadow-md transition-shadow group"
              >
                <div>
                  {/* Photo Box */}
                  <div
                    className={`relative w-full h-48 bg-gradient-to-b from-[#DFF6EC] via-[#ECF9F3] to-[#FFFFFF] overflow-hidden flex items-end justify-center ${
                      isPlaceholderAvatar ? "p-3" : "p-0"
                    }`}
                  >
                    <img
                      src={formatGoogleDriveUrl(rawSrc)}
                      alt={member.name}
                      className={`w-full h-full ${
                        isPlaceholderAvatar
                          ? "object-contain object-bottom"
                          : "object-cover"
                      } group-hover:scale-103 transition-transform duration-300`}
                      style={
                        isPlaceholderAvatar
                          ? undefined
                          : getImageCropStyle(member.image)
                      }
                      onError={handleGoogleDriveImageError}
                      loading="lazy"
                    />
                    <div className="absolute top-3 left-3">
                      <span className="text-[10px] font-semibold bg-[#d7f0e3]/95 text-[#006d44] px-2.5 py-0.5 rounded-full shadow-2xs">
                        {member.division}
                      </span>
                    </div>
                  </div>

                  {/* Member Details */}
                  <div className="p-4">
                    <h3 className="font-bold text-slate-900 text-sm line-clamp-1">
                      {member.name}
                    </h3>
                    <span className="inline-block mt-1.5 text-[10.5px] font-semibold bg-[#d7f0e3]/75 text-[#006d44] px-2.5 py-0.5 rounded-full line-clamp-1">
                      {member.role}
                    </span>
                    <p className="text-[11px] text-slate-500 mt-2 flex items-center gap-1.5">
                      <GraduationCap size={13} className="text-slate-400 shrink-0" />
                      <span className="truncate">{formatClassLabel(member.classGrade)}</span>
                    </p>
                    {igHandle && (
                      <p className="text-[11px] text-slate-500 mt-1 flex items-center gap-1.5">
                        <AtSign size={12} className="text-slate-400 shrink-0" />
                        <span className="truncate">{igHandle}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Card Actions */}
                <div className="px-4 pb-4 pt-2 flex items-center justify-between border-t border-slate-100">
                  <a
                    href={`${publicSiteUrl}/tentang#kepengurusan`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#007a4d] hover:underline"
                  >
                    <span>Lihat di Web</span>
                    <ExternalLink size={11} />
                  </a>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditForm(member)}
                      className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-medium transition-colors cursor-pointer"
                      title="Edit Anggota"
                    >
                      <Edit3 size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingMember(member)}
                      className="p-1.5 rounded-lg border border-rose-200 bg-rose-50/60 hover:bg-rose-100 text-rose-600 text-xs font-medium transition-colors cursor-pointer"
                      title="Hapus Anggota"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── MODAL TAMBAH & EDIT ANGGOTA ── */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-150">
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={editingMember ? "Edit Data Anggota" : "Tambah Anggota Baru"}
            tabIndex={-1}
            className="admin-dialog admin-surface bg-white rounded-3xl w-full max-w-lg border border-slate-200/80 shadow-2xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="p-6 border-b border-slate-100 flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {editingMember ? "Edit Data Anggota" : "Tambah Anggota Baru"}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Unggah foto profil dan lengkapi data pengurus ROHIS SMAN 4 Purwokerto.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                aria-label="Tutup formulir anggota"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            {/* Form Fields */}
            <form
              onSubmit={handleFormSubmit}
              className="p-6 space-y-4 overflow-y-auto flex-1 custom-scrollbar"
              data-lenis-prevent
            >
              {/* Foto Profil dengan ImageCropField */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Foto Profil Anggota
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setFormData({ ...formData, image: DEFAULT_AVATAR_IKHWAN })
                      }
                      className="text-[10.5px] font-semibold px-2 py-0.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      Avatar Ikhwan
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setFormData({ ...formData, image: DEFAULT_AVATAR_AKHWAT })
                      }
                      className="text-[10.5px] font-semibold px-2 py-0.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      Avatar Akhwat
                    </button>
                  </div>
                </div>
                <ImageCropField
                  value={formData.image}
                  onChange={(val) => setFormData({ ...formData, image: val })}
                  aspectRatio="1:1"
                  label=""
                  placeholder="Upload foto dari perangkat atau tempel URL foto"
                />
              </div>

              {/* Nama Lengkap & Panggilan */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nama Lengkap <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="Contoh: Tifatul Reyhan Zahran"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-[#f8faf9] text-xs font-medium text-slate-800 focus:outline-none focus:border-[#007a4d] focus:bg-white transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nama Panggilan <span className="text-slate-400 font-normal">(opsional)</span>
                  </label>
                  <input
                    type="text"
                    value={formData.nickname}
                    onChange={(e) =>
                      setFormData({ ...formData, nickname: e.target.value })
                    }
                    placeholder="Contoh: Reyhan"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-[#f8faf9] text-xs font-medium text-slate-800 focus:outline-none focus:border-[#007a4d] focus:bg-white transition-all"
                  />
                </div>
              </div>

              {/* Jabatan */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Jabatan / Peran <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.role}
                  onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                  placeholder="Contoh: Ketua Umum Rohis SMAPA / Anggota Divisi Dakwah"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-[#f8faf9] text-xs font-medium text-slate-800 focus:outline-none focus:border-[#007a4d] focus:bg-white transition-all"
                />
              </div>

              {/* Divisi & Periode */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Divisi <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={formData.division}
                    onChange={(e) =>
                      setFormData({ ...formData, division: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-[#f8faf9] text-xs font-medium text-slate-800 focus:outline-none focus:border-[#007a4d] focus:bg-white transition-all"
                  >
                    {Array.from(
                      new Set([...DIVISION_OPTIONS, formData.division].filter(Boolean))
                    ).map((div) => (
                      <option key={div} value={div}>
                        {div}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Periode <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={formData.period}
                    onChange={(e) =>
                      setFormData({ ...formData, period: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-[#f8faf9] text-xs font-medium text-slate-800 focus:outline-none focus:border-[#007a4d] focus:bg-white transition-all"
                  >
                    {availablePeriods.map((p) => (
                      <option key={p} value={p}>
                        Periode {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Kelas & Instagram */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Kelas <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.classGrade}
                    onChange={(e) =>
                      setFormData({ ...formData, classGrade: e.target.value })
                    }
                    placeholder="Contoh: XI A2 atau Kelas X"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-[#f8faf9] text-xs font-medium text-slate-800 focus:outline-none focus:border-[#007a4d] focus:bg-white transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Instagram <span className="text-slate-400 font-normal">(opsional)</span>
                  </label>
                  <input
                    type="text"
                    value={formData.instagram}
                    onChange={(e) =>
                      setFormData({ ...formData, instagram: e.target.value })
                    }
                    placeholder="username tanpa @"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-[#f8faf9] text-xs font-medium text-slate-800 focus:outline-none focus:border-[#007a4d] focus:bg-white transition-all"
                  />
                </div>
              </div>

              {/* Motto / Quote */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Motto / Kutipan{" "}
                  <span className="text-slate-400 font-normal">(opsional)</span>
                </label>
                <textarea
                  rows={2}
                  value={formData.quote}
                  onChange={(e) => setFormData({ ...formData, quote: e.target.value })}
                  placeholder="Pesan singkat atau motto dakwah pengurus..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-[#f8faf9] text-xs font-medium text-slate-800 focus:outline-none focus:border-[#007a4d] focus:bg-white transition-all resize-none"
                />
              </div>

              {/* Notice */}
              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[#d7f0e3]/60 text-[#006d44] border border-[#006d44]/15 text-xs font-medium">
                <Info size={14} className="shrink-0" />
                <span>
                  Perubahan otomatis disinkronkan ke halaman Profil Pengurus di website publik.
                </span>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#007a4d] hover:bg-[#006841] text-white shadow-xs transition-colors cursor-pointer"
                >
                  {editingMember ? "Simpan Perubahan" : "Tambah Anggota"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL EKSTRAK / IMPOR EXCEL & PDF ── */}
      {isImportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/45 backdrop-blur-xs animate-in fade-in duration-150">
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Ekstrak dan Impor Anggota dari Excel atau PDF"
            tabIndex={-1}
            className="admin-dialog admin-surface bg-white rounded-3xl w-full max-w-4xl border border-slate-200/80 shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  Ekstrak &amp; Impor Anggota (Excel / PDF)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Upload daftar pengurus format <strong>.xlsx / .xls / .csv / .pdf</strong> untuk mengisi data otomatis sekaligus.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsImportOpen(false)}
                aria-label="Tutup dialog impor"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-4 overflow-y-auto flex-1 custom-scrollbar" data-lenis-prevent>
              {/* Upload Zone + Download Template */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
                <div className="md:col-span-8 rounded-2xl border-2 border-dashed border-[#b6d7c4] bg-[#f5fbf7] p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="admin-icon w-11 h-11 rounded-2xl flex items-center justify-center shrink-0">
                      {importLoading ? (
                        <Loader2 size={20} className="animate-spin text-[#087a53]" />
                      ) : (
                        <Upload size={20} className="text-[#087a53]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-800 truncate">
                        {importFileName || "Pilih file Excel (.xlsx, .csv) atau PDF (.pdf)"}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Nama, jabatan, divisi, kelas &amp; Instagram diekstrak otomatis.
                      </p>
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#007a4d] hover:bg-[#006841] text-white text-xs font-semibold cursor-pointer shrink-0">
                    <Upload size={14} />
                    <span>{importFileName ? "Ganti File" : "Pilih File"}</span>
                    <input
                      ref={importFileInputRef}
                      type="file"
                      accept=".xlsx,.xls,.csv,.ods,.pdf"
                      className="sr-only"
                      onChange={(e) => handleImportFileSelect(e.target.files?.[0])}
                    />
                  </label>
                </div>

                <div className="md:col-span-4 rounded-2xl border border-slate-200/80 bg-white p-4 flex flex-col justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-800">Butuh format patokan?</p>
                    <p className="text-[11px] text-slate-500">
                      Unduh template Excel atau contoh PDF agar terbaca 100% akurat.
                    </p>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <button
                      type="button"
                      onClick={() => downloadMemberImportTemplate()}
                      className="admin-button inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                    >
                      <Download size={14} className="text-[#087a53]" />
                      <span>Unduh Template Excel</span>
                    </button>
                    <a
                      href="/Template-Import-Anggota-ROHIS-SMAPA.pdf"
                      download="Template-Import-Anggota-ROHIS-SMAPA.pdf"
                      className="admin-button inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
                    >
                      <Download size={14} className="text-[#087a53]" />
                      <span>Unduh Contoh PDF</span>
                    </a>
                  </div>
                </div>
              </div>

              {/* Error Message */}
              {importError && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-start gap-2.5 text-xs text-rose-700">
                  <AlertCircle size={16} className="shrink-0 mt-0.5" />
                  <span>{importError}</span>
                </div>
              )}

              {/* Target Period & Mode */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-2xl bg-[#f7fbf9] border border-slate-200/80 p-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Masukkan ke Periode
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      value={isCreatingNewPeriod ? "__new__" : importTargetPeriod}
                      onChange={(e) => {
                        if (e.target.value === "__new__") {
                          setIsCreatingNewPeriod(true);
                        } else {
                          setIsCreatingNewPeriod(false);
                          setImportTargetPeriod(e.target.value);
                        }
                      }}
                      className="flex-1 px-3 py-2 text-xs"
                    >
                      {availablePeriods.map((p) => (
                        <option key={p} value={p}>
                          Periode {p} ({(pengurusByPeriod[p] || []).length} anggota)
                        </option>
                      ))}
                      <option value="__new__">+ Buat Periode Baru...</option>
                    </select>
                    {isCreatingNewPeriod && (
                      <input
                        type="text"
                        value={newPeriodInput}
                        onChange={(e) => setNewPeriodInput(e.target.value)}
                        placeholder="2027/2028"
                        className="w-32 px-3 py-2 text-xs"
                      />
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Mode Pengisian Data
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setImportMode("append")}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                        importMode === "append"
                          ? "bg-[#d7f0e3] text-[#006d44] border-[#8fd0b2]"
                          : "bg-white text-slate-600 border-slate-200"
                      }`}
                    >
                      Tambahkan ke Periode
                    </button>
                    <button
                      type="button"
                      onClick={() => setImportMode("replace")}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                        importMode === "replace"
                          ? "bg-amber-50 text-amber-800 border-amber-300"
                          : "bg-white text-slate-600 border-slate-200"
                      }`}
                    >
                      Ganti Semua di Periode
                    </button>
                  </div>
                </div>
              </div>

              {/* Extracted Preview Table */}
              {importDrafts.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-800">
                      Pratinjau Hasil Ekstraksi ({selectedImportCount} dari {importDrafts.length} baris dipilih)
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const allSelected = importDrafts.every((d) => d.selected);
                        setImportDrafts((prev) =>
                          prev.map((d) => ({ ...d, selected: !allSelected }))
                        );
                      }}
                      className="text-[11px] font-semibold text-[#006d44] hover:underline cursor-pointer"
                    >
                      {importDrafts.every((d) => d.selected)
                        ? "Batalkan Semua"
                        : "Pilih Semua"}
                    </button>
                  </div>

                  <div className="rounded-2xl border border-slate-200/80 overflow-x-auto bg-white">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="bg-[#eff7f2] text-slate-600 border-b border-slate-200/70">
                          <th className="py-2.5 px-2.5 w-9 text-center">Pilih</th>
                          <th className="py-2.5 px-2.5">Nama Lengkap</th>
                          <th className="py-2.5 px-2.5">Jabatan</th>
                          <th className="py-2.5 px-2.5 w-32">Divisi</th>
                          <th className="py-2.5 px-2.5 w-24">Kelas</th>
                          <th className="py-2.5 px-2.5 w-28">Instagram</th>
                          <th className="py-2.5 px-2.5 w-24">Avatar</th>
                          <th className="py-2.5 px-2 w-10"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {importDrafts.map((row) => (
                          <tr
                            key={row.tempId}
                            className={row.selected ? "" : "opacity-45 bg-slate-50"}
                          >
                            <td className="py-2 px-2.5 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  updateImportDraft(row.tempId, "selected", !row.selected)
                                }
                                aria-label="Pilih baris"
                                className="text-[#087a53] cursor-pointer"
                              >
                                {row.selected ? <CheckSquare size={16} /> : <Square size={16} />}
                              </button>
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={row.name}
                                onChange={(e) =>
                                  updateImportDraft(row.tempId, "name", e.target.value)
                                }
                                className="w-full min-w-[140px] px-2.5 py-1.5 text-xs !min-h-[34px] !rounded-lg"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={row.role}
                                onChange={(e) =>
                                  updateImportDraft(row.tempId, "role", e.target.value)
                                }
                                className="w-full min-w-[130px] px-2.5 py-1.5 text-xs !min-h-[34px] !rounded-lg"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <select
                                value={row.division}
                                onChange={(e) =>
                                  updateImportDraft(row.tempId, "division", e.target.value)
                                }
                                className="w-full px-2 py-1.5 text-xs !min-h-[34px] !rounded-lg"
                              >
                                {Array.from(
                                  new Set([...DIVISION_OPTIONS, row.division].filter(Boolean))
                                ).map((div) => (
                                  <option key={div} value={div}>
                                    {div}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={row.classGrade}
                                onChange={(e) =>
                                  updateImportDraft(row.tempId, "classGrade", e.target.value)
                                }
                                className="w-full px-2 py-1.5 text-xs !min-h-[34px] !rounded-lg"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <input
                                type="text"
                                value={row.instagram}
                                onChange={(e) =>
                                  updateImportDraft(row.tempId, "instagram", e.target.value)
                                }
                                placeholder="username"
                                className="w-full px-2 py-1.5 text-xs !min-h-[34px] !rounded-lg"
                              />
                            </td>
                            <td className="py-1.5 px-2">
                              <select
                                value={row.gender}
                                onChange={(e) =>
                                  updateImportDraft(row.tempId, "gender", e.target.value)
                                }
                                className="w-full px-2 py-1.5 text-xs !min-h-[34px] !rounded-lg"
                              >
                                <option value="ikhwan">Ikhwan</option>
                                <option value="akhwat">Akhwat</option>
                              </select>
                            </td>
                            <td className="py-1.5 px-2 text-center">
                              <button
                                type="button"
                                onClick={() => removeImportDraft(row.tempId)}
                                aria-label="Hapus baris"
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 size={14} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-[#f9fcfa]">
              <p className="text-[11px] text-slate-500">
                Data bisa diedit dulu di tabel sebelum disimpan ke Cloud &amp; Web Publik.
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsImportOpen(false)}
                  className="admin-button px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={selectedImportCount === 0}
                  onClick={handleConfirmImport}
                  className="px-5 py-2 rounded-xl bg-[#007a4d] hover:bg-[#006841] disabled:opacity-45 text-white text-xs font-semibold cursor-pointer"
                >
                  Impor {selectedImportCount} Anggota
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── DIALOG KONFIRMASI HAPUS ── */}
      {deletingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-150">
          <div
            ref={dialogRef}
            role="alertdialog"
            aria-modal="true"
            aria-label="Konfirmasi hapus anggota"
            tabIndex={-1}
            className="admin-dialog admin-surface bg-white rounded-3xl w-full max-w-sm border border-slate-200/80 shadow-2xl p-6"
          >
            <h3 className="text-base font-bold text-slate-900 mb-1.5">
              Hapus anggota ini?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed mb-6">
              Data pengurus &ldquo;
              <span className="font-semibold text-slate-900">
                {deletingMember.name}
              </span>
              &rdquo; ({deletingMember.role}) akan dihapus dari periode{" "}
              {deletingMember.period}.
            </p>

            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeletingMember(null)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 size={13} />
                <span>Hapus</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
