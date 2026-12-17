"use client";

import React, { useState, useRef } from "react";
import {
  Layers,
  Plus,
  Edit3,
  Trash2,
  X,
  ExternalLink,
  CheckCircle2,
  Users,
  ShieldCheck,
  BookOpen,
  Megaphone,
  HeartHandshake,
  Newspaper,
  Building,
  RefreshCw,
  UserPlus,
  RotateCcw,
} from "lucide-react";
import { useAdmin } from "@/context/AdminContext";
import {
  DivisionCmsItem,
  DivisionMemberItem,
  DIVISION_ICON_OPTIONS,
} from "@/lib/divisionCmsData";
import { ACTIVE_PERIOD } from "@/lib/pengurusData";
import { formatGoogleDriveUrl, handleGoogleDriveImageError } from "@/lib/driveUtils";
import { parseImageCrop, getImageCropStyle } from "@/lib/imageCropUtils";
import ImageCropField from "@/components/admin/ImageCropField";
import { useAdminOverlay } from "@/hooks/useAdminOverlay";
import { usePublicSiteUrl } from "@/hooks/usePublicSiteUrl";

const ICON_MAP: Record<string, React.ElementType> = {
  ShieldCheck,
  BookOpen,
  Megaphone,
  Users,
  HeartHandshake,
  Newspaper,
  Building,
  Layers,
};

interface DivisionFormState {
  shortName: string;
  shortSubtitle: string;
  name: string;
  icon: string;
  color: string;
  coverImage: string;
  coordinator: string;
  description: string;
  programs: string[];
  members: DivisionMemberItem[];
}

const EMPTY_FORM: DivisionFormState = {
  shortName: "",
  shortSubtitle: "",
  name: "",
  icon: "Layers",
  color: "#087A53",
  coverImage: "/images/dokumentasi-smapa.jpg",
  coordinator: "",
  description: "",
  programs: [""],
  members: [],
};

export default function AdminDivisiPage() {
  const publicSiteUrl = usePublicSiteUrl();
  const {
    divisions,
    addDivision,
    updateDivision,
    deleteDivision,
    resetDivisions,
    pengurusByPeriod,
    showToast,
  } = useAdmin();

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingDivision, setEditingDivision] = useState<DivisionCmsItem | null>(null);
  const [deletingDivision, setDeletingDivision] = useState<DivisionCmsItem | null>(null);
  const [formData, setFormData] = useState<DivisionFormState>(EMPTY_FORM);
  const [activeModalTab, setActiveModalTab] = useState<"info" | "programs" | "members">("info");
  const dialogRef = useRef<HTMLDivElement>(null);

  useAdminOverlay(isFormOpen || Boolean(deletingDivision), dialogRef, () => {
    setIsFormOpen(false);
    setDeletingDivision(null);
  });

  const openAddForm = () => {
    setEditingDivision(null);
    setFormData({
      ...EMPTY_FORM,
      programs: [""],
      members: [],
    });
    setActiveModalTab("info");
    setIsFormOpen(true);
  };

  const openEditForm = (
    div: DivisionCmsItem,
    initialTab: "info" | "programs" | "members" = "info"
  ) => {
    setEditingDivision(div);
    setFormData({
      shortName: div.shortName || "",
      shortSubtitle: div.shortSubtitle || "",
      name: div.name || "",
      icon: div.icon || "Layers",
      color: div.color || "#087A53",
      coverImage: div.coverImage || "/images/dokumentasi-smapa.jpg",
      coordinator: div.coordinator || "",
      description: div.description || "",
      programs: div.programs.length > 0 ? [...div.programs] : [""],
      members: div.members.map((m) => ({ ...m })),
    });
    setActiveModalTab(initialTab);
    setIsFormOpen(true);
  };

  const handleProgramChange = (idx: number, val: string) => {
    setFormData((prev) => {
      const next = [...prev.programs];
      next[idx] = val;
      return { ...prev, programs: next };
    });
  };

  const addProgramRow = () => {
    setFormData((prev) => ({ ...prev, programs: [...prev.programs, ""] }));
  };

  const removeProgramRow = (idx: number) => {
    setFormData((prev) => {
      const next = prev.programs.filter((_, i) => i !== idx);
      return { ...prev, programs: next.length > 0 ? next : [""] };
    });
  };

  const addMemberRow = () => {
    setFormData((prev) => ({
      ...prev,
      members: [
        ...prev.members,
        {
          id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: "",
          role: "Anggota",
          classGrade: "Kelas X",
          instagram: "",
        },
      ],
    }));
  };

  const updateMemberRow = (
    idx: number,
    field: keyof DivisionMemberItem,
    val: string
  ) => {
    setFormData((prev) => {
      const next = prev.members.map((m, i) =>
        i === idx ? { ...m, [field]: val } : m
      );
      return { ...prev, members: next };
    });
  };

  const removeMemberRow = (idx: number) => {
    setFormData((prev) => ({
      ...prev,
      members: prev.members.filter((_, i) => i !== idx),
    }));
  };

  const syncMembersFromPengurus = () => {
    const keyword = formData.shortName.trim().toLowerCase();
    if (!keyword) {
      showToast("Isi Nama Singkat divisi terlebih dahulu.", "warning");
      return;
    }
    const latestPeriod =
      Object.keys(pengurusByPeriod)
        .filter((p) => (pengurusByPeriod[p] || []).length > 0)
        .sort((a, b) => b.localeCompare(a))[0] || ACTIVE_PERIOD;
    const activeMembers = pengurusByPeriod[latestPeriod] || [];
    const matched = activeMembers.filter((m) => {
      const divLower = (m.division || "").toLowerCase();
      const roleLower = (m.role || "").toLowerCase();
      return (
        divLower === keyword ||
        divLower.includes(keyword) ||
        keyword.includes(divLower) ||
        roleLower.includes(keyword)
      );
    });

    if (matched.length === 0) {
      showToast(
        `Tidak ditemukan anggota periode ${latestPeriod} untuk divisi "${formData.shortName}".`,
        "warning"
      );
      return;
    }

    setFormData((prev) => ({
      ...prev,
      members: matched.map((m, i) => ({
        id: m.id || `sync-${i + 1}`,
        name: m.name,
        role: m.role || "Anggota",
        classGrade: m.classGrade || "Kelas X",
        ...(m.instagram ? { instagram: m.instagram.replace(/^@/, "") } : {}),
      })),
    }));
    showToast(
      `Berhasil menarik ${matched.length} anggota dari data Pengurus ${latestPeriod}!`,
      "success"
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.shortName.trim()) {
      showToast("Nama singkat divisi wajib diisi!", "warning");
      setActiveModalTab("info");
      return;
    }

    const cleanedPrograms = formData.programs
      .map((p) => p.trim())
      .filter(Boolean);

    const cleanedMembers: DivisionMemberItem[] = formData.members
      .filter((m) => m.name.trim().length > 0)
      .map((m, idx) => {
        const cleanIg = (m.instagram || "").trim().replace(/^@/, "");
        return {
          id: m.id || `mem-${Date.now()}-${idx}`,
          name: m.name.trim(),
          role: m.role.trim() || "Anggota",
          classGrade: m.classGrade.trim() || "Kelas X",
          ...(cleanIg ? { instagram: cleanIg } : {}),
        };
      });

    const payload: Omit<DivisionCmsItem, "id"> = {
      shortName: formData.shortName.trim(),
      shortSubtitle: formData.shortSubtitle.trim() || formData.shortName.trim(),
      name: formData.name.trim() || `Divisi ${formData.shortName.trim()}`,
      icon: formData.icon || "Layers",
      color: formData.color || "#087A53",
      coverImage: formData.coverImage.trim() || "/images/dokumentasi-smapa.jpg",
      coordinator: formData.coordinator.trim(),
      description: formData.description.trim(),
      programs: cleanedPrograms,
      members: cleanedMembers,
    };

    if (editingDivision) {
      updateDivision(editingDivision.id, payload);
    } else {
      addDivision(payload);
    }
    setIsFormOpen(false);
  };

  const handleConfirmDelete = () => {
    if (!deletingDivision) return;
    deleteDivision(deletingDivision.id);
    setDeletingDivision(null);
  };

  return (
    <div className="space-y-6">
      {/* ── HEADER ── */}
      <div className="admin-page-heading flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Divisi &amp; Program Kerja
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Kelola kartu divisi, foto cover, koordinator, daftar program unggulan, dan tim pelaksana pada halaman Program.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <a
            href={`${publicSiteUrl}program`}
            target="_blank"
            rel="noopener noreferrer"
            className="admin-button inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
          >
            <span>Lihat Halaman Program</span>
            <ExternalLink size={13} />
          </a>
          <button
            type="button"
            onClick={openAddForm}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#007a4d] hover:bg-[#006841] text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
          >
            <Plus size={16} />
            <span>Tambah Divisi</span>
          </button>
        </div>
      </div>

      {/* ── SUMMARY BAR ── */}
      <div className="admin-notice rounded-2xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <p className="text-[#153E32] font-medium">
          Menampilkan <strong>{divisions.length} divisi aktif</strong>. Setiap perubahan otomatis tersinkronisasi ke kartu divisi &amp; rincian program di web publik.
        </p>
        <button
          type="button"
          onClick={resetDivisions}
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#006d44] hover:underline self-start sm:self-auto cursor-pointer"
        >
          <RotateCcw size={12} />
          <span>Reset Default</span>
        </button>
      </div>

      {/* ── DIVISION CARDS GRID ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {divisions.map((div) => {
          const IconComponent = ICON_MAP[div.icon] || Layers;
          const { src: rawCover } = parseImageCrop(div.coverImage);
          return (
            <article
              key={div.id}
              className="admin-surface bg-white rounded-3xl p-4 flex flex-col justify-between gap-4"
            >
              <div>
                {/* Cover Photo */}
                <div className="relative h-40 w-full rounded-2xl overflow-hidden bg-[#E5F2EC] mb-3.5 border border-slate-100">
                  <img
                    src={formatGoogleDriveUrl(rawCover)}
                    alt={div.name}
                    style={getImageCropStyle(div.coverImage)}
                    onError={handleGoogleDriveImageError}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                  <span className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full bg-white/95 text-[#006d44] text-[10.5px] font-bold shadow-xs">
                    {div.programs.length} Program &bull; {div.members.length} Pengurus
                  </span>
                </div>

                {/* Title & Subtitle */}
                <div className="flex items-center gap-3 mb-2">
                  <div className="admin-icon w-10 h-10 rounded-xl flex items-center justify-center shrink-0">
                    <IconComponent size={18} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-slate-900 leading-tight truncate">
                      {div.shortName}
                    </h2>
                    <p className="text-[11.5px] text-slate-500 truncate">
                      {div.shortSubtitle}
                    </p>
                  </div>
                </div>

                {div.coordinator && (
                  <p className="text-[11px] text-slate-600 mb-2 truncate">
                    Koordinator: <strong className="text-slate-800">{div.coordinator}</strong>
                  </p>
                )}

                <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed mb-3">
                  {div.description}
                </p>

                {/* Preview Top 2 Programs */}
                <div className="space-y-1.5">
                  {div.programs.slice(0, 2).map((p, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-1.5 text-[11px] text-slate-700 bg-[#f4faf6] rounded-xl px-2.5 py-1.5"
                    >
                      <CheckCircle2 size={13} className="text-[#087a53] shrink-0 mt-0.5" />
                      <span className="line-clamp-1">{p}</span>
                    </div>
                  ))}
                  {div.programs.length > 2 && (
                    <p className="text-[10.5px] text-slate-400 pl-1">
                      +{div.programs.length - 2} program lainnya
                    </p>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditForm(div, "info")}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#007a4d] hover:bg-[#006841] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Edit3 size={13} />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditForm(div, "programs")}
                    className="admin-button inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    <CheckCircle2 size={13} className="text-[#087a53]" />
                    <span>Program</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditForm(div, "members")}
                    className="admin-button inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    <Users size={13} className="text-[#087a53]" />
                    <span>Tim</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setDeletingDivision(div)}
                  aria-label={`Hapus divisi ${div.shortName}`}
                  className="p-2 rounded-xl text-rose-500 hover:bg-rose-50 transition-colors cursor-pointer"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* ── EDIT / ADD MODAL ── */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label={editingDivision ? `Edit Divisi ${editingDivision.shortName}` : "Tambah Divisi Baru"}
            className="admin-dialog w-full max-w-2xl bg-white rounded-3xl overflow-hidden flex flex-col max-h-[90dvh]"
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  {editingDivision
                    ? `Edit Divisi ${editingDivision.shortName}`
                    : "Tambah Divisi Baru"}
                </h2>
                <p className="text-[11px] text-slate-500">
                  Ubah info kartu, program unggulan, dan daftar anggota tim pelaksana.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                aria-label="Tutup dialog"
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Section Tabs */}
            <div className="px-5 pt-3 pb-2 border-b border-slate-100 flex items-center gap-2 shrink-0 overflow-x-auto">
              <button
                type="button"
                onClick={() => setActiveModalTab("info")}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${
                  activeModalTab === "info"
                    ? "bg-[#d7f0e3] text-[#006d44]"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                1. Info &amp; Foto Divisi
              </button>
              <button
                type="button"
                onClick={() => setActiveModalTab("programs")}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${
                  activeModalTab === "programs"
                    ? "bg-[#d7f0e3] text-[#006d44]"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                2. Program Unggulan ({formData.programs.filter((p) => p.trim()).length})
              </button>
              <button
                type="button"
                onClick={() => setActiveModalTab("members")}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${
                  activeModalTab === "members"
                    ? "bg-[#d7f0e3] text-[#006d44]"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                3. Tim Pelaksana ({formData.members.length})
              </button>
            </div>

            {/* Modal Form Body */}
            <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
              <div className="p-5 overflow-y-auto space-y-4 flex-1 custom-scrollbar">
                {activeModalTab === "info" && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">
                          Nama Singkat Divisi <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={formData.shortName}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, shortName: e.target.value }))
                          }
                          placeholder="Contoh: BPH, Kaderisasi"
                          className="w-full px-3.5 py-2.5 text-xs"
                          required
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">
                          Subjudul Kartu
                        </label>
                        <input
                          type="text"
                          value={formData.shortSubtitle}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, shortSubtitle: e.target.value }))
                          }
                          placeholder="Contoh: Badan Pengurus Harian"
                          className="w-full px-3.5 py-2.5 text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">
                          Nama Lengkap Divisi
                        </label>
                        <input
                          type="text"
                          value={formData.name}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, name: e.target.value }))
                          }
                          placeholder="Contoh: Divisi Kaderisasi & Pengembangan SDM"
                          className="w-full px-3.5 py-2.5 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1.5">
                          Ikon Divisi
                        </label>
                        <select
                          value={formData.icon}
                          onChange={(e) =>
                            setFormData((p) => ({ ...p, icon: e.target.value }))
                          }
                          className="w-full px-3.5 py-2.5 text-xs"
                        >
                          {DIVISION_ICON_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        Koordinator Divisi
                      </label>
                      <input
                        type="text"
                        value={formData.coordinator}
                        onChange={(e) =>
                          setFormData((p) => ({ ...p, coordinator: e.target.value }))
                        }
                        placeholder="Contoh: Ziven Reyfansyah Putra (XI B3)"
                        className="w-full px-3.5 py-2.5 text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1.5">
                        Deskripsi Divisi
                      </label>
                      <textarea
                        rows={3}
                        value={formData.description}
                        onChange={(e) =>
                          setFormData((p) => ({ ...p, description: e.target.value }))
                        }
                        placeholder="Jelaskan tugas utama dan peran divisi ini..."
                        className="w-full px-3.5 py-2.5 text-xs"
                      />
                    </div>

                    <ImageCropField
                      label="Foto Cover Divisi (Kartu & Rincian Program)"
                      value={formData.coverImage}
                      onChange={(val) =>
                        setFormData((p) => ({ ...p, coverImage: val }))
                      }
                      aspectRatio="4:3"
                      showGoogleDriveHint
                      compact
                    />
                  </>
                )}

                {activeModalTab === "programs" && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-slate-600">
                        Daftar program kerja unggulan yang tampil di bagian rincian divisi.
                      </p>
                      <button
                        type="button"
                        onClick={addProgramRow}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#d7f0e3] text-[#006d44] text-xs font-bold cursor-pointer shrink-0"
                      >
                        <Plus size={14} />
                        <span>Tambah Program</span>
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {formData.programs.map((prog, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-full bg-[#e4f6eb] text-[#087a53] text-[11px] font-bold flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <input
                            type="text"
                            value={prog}
                            onChange={(e) => handleProgramChange(idx, e.target.value)}
                            placeholder={`Nama program unggulan #${idx + 1}`}
                            className="flex-1 px-3.5 py-2 text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => removeProgramRow(idx)}
                            aria-label={`Hapus program ${idx + 1}`}
                            className="p-2 rounded-xl text-rose-500 hover:bg-rose-50 cursor-pointer shrink-0"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeModalTab === "members" && (
                  <div className="space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <p className="text-xs text-slate-600">
                        Anggota tim pelaksana yang muncul pada kartu <strong>Tim Pelaksana</strong> &amp; <strong>Daftar Anggota Divisi</strong>.
                      </p>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={syncMembersFromPengurus}
                          className="admin-button inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                        >
                          <RefreshCw size={13} className="text-[#087a53]" />
                          <span>Sinkron Data Pengurus</span>
                        </button>
                        <button
                          type="button"
                          onClick={addMemberRow}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#d7f0e3] text-[#006d44] text-xs font-bold cursor-pointer"
                        >
                          <UserPlus size={13} />
                          <span>Tambah Anggota</span>
                        </button>
                      </div>
                    </div>

                    {formData.members.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                        Belum ada anggota di tim pelaksana. Klik <strong>Sinkron Data Pengurus</strong> atau <strong>Tambah Anggota</strong>.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {formData.members.map((member, idx) => (
                          <div
                            key={member.id || idx}
                            className="p-3 rounded-2xl bg-[#f5faf7] border border-slate-200/70 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-[#087a53]">
                                Pengurus #{idx + 1}
                              </span>
                              <button
                                type="button"
                                onClick={() => removeMemberRow(idx)}
                                aria-label={`Hapus anggota ${idx + 1}`}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <input
                                type="text"
                                value={member.name}
                                onChange={(e) =>
                                  updateMemberRow(idx, "name", e.target.value)
                                }
                                placeholder="Nama lengkap"
                                className="w-full px-3 py-2 text-xs"
                              />
                              <input
                                type="text"
                                value={member.role}
                                onChange={(e) =>
                                  updateMemberRow(idx, "role", e.target.value)
                                }
                                placeholder="Jabatan (mis. Koordinator / Anggota)"
                                className="w-full px-3 py-2 text-xs"
                              />
                              <input
                                type="text"
                                value={member.classGrade}
                                onChange={(e) =>
                                  updateMemberRow(idx, "classGrade", e.target.value)
                                }
                                placeholder="Kelas (mis. XI B3)"
                                className="w-full px-3 py-2 text-xs"
                              />
                              <input
                                type="text"
                                value={member.instagram || ""}
                                onChange={(e) =>
                                  updateMemberRow(idx, "instagram", e.target.value)
                                }
                                placeholder="Instagram tanpa @ (opsional)"
                                className="w-full px-3 py-2 text-xs"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-end gap-2.5 shrink-0 bg-[#f9fcfa]">
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  className="admin-button px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#007a4d] hover:bg-[#006841] text-white text-xs font-semibold cursor-pointer"
                >
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── DELETE CONFIRMATION MODAL ── */}
      {deletingDivision && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            className="admin-dialog w-full max-w-sm bg-white rounded-3xl p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">
              Hapus Divisi {deletingDivision.shortName}?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Divisi beserta daftar program kerjanya akan dihapus dari halaman Program.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingDivision(null)}
                className="admin-button px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
