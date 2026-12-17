"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  Sparkles,
  BookOpen,
  GraduationCap,
  Calendar,
  ImageIcon,
  Save,
  RotateCcw,
  ExternalLink,
  Eye,
  Plus,
  Trash2,
  Layers,
} from "lucide-react";
import { useAdmin } from "@/context/AdminContext";
import { HomeCmsData, DEFAULT_HOME_CMS, normalizeHomeCms } from "@/lib/homeCmsData";
import { pushCloudSync } from "@/lib/cloudSync";
import { usePublicSiteUrl } from "@/hooks/usePublicSiteUrl";
import ImageCropField from "@/components/admin/ImageCropField";

type SubnavTab =
  | "hero"
  | "about"
  | "sambutan"
  | "agenda"
  | "gallery"
  | "directory";

export default function HomeCmsEditorPage() {
  const { homeCms, updateHomeCms, resetHomeCms } = useAdmin();
  const publicSiteUrl = usePublicSiteUrl();

  // Local draft state for editing before saving - always normalized with defaults
  const [draft, setDraft] = useState<HomeCmsData>(() => normalizeHomeCms(homeCms));
  const [activeTab, setActiveTab] = useState<SubnavTab>("hero");
  const [isSaving, setIsSaving] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [activePembinaTab, setActivePembinaTab] = useState<"all" | 1 | 2>("all");

  // Sync draft whenever context updates, ensuring full normalization
  useEffect(() => {
    if (homeCms) {
      setDraft(normalizeHomeCms(homeCms));
    }
  }, [homeCms]);

  // Clean stale/legacy localStorage data on client mount if missing agenda or gallery
  useEffect(() => {
    try {
      const saved = localStorage.getItem("rohis_home_cms");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (!parsed.agenda || !parsed.gallery) {
          const healed = normalizeHomeCms(parsed);
          setDraft(healed);
          updateHomeCms(healed);
          localStorage.setItem("rohis_home_cms", JSON.stringify(healed));
        }
      }
    } catch {}
  }, []);

  const markChanged = () => {
    if (!hasChanges) setHasChanges(true);
  };

  const handleSave = () => {
    setIsSaving(true);
    const safeData = normalizeHomeCms(draft);
    try {
      // 1. Immediately persist to localStorage
      if (typeof window !== "undefined") {
        localStorage.setItem("rohis_home_cms", JSON.stringify(safeData));

        // 2. Dispatch custom event for same-window / same-tab instant updates
        window.dispatchEvent(
          new CustomEvent("rohis_cms_updated", { detail: safeData })
        );

        // 3. Post to BroadcastChannel for real-time multi-tab syncing
        if ("BroadcastChannel" in window) {
          const bc = new BroadcastChannel("rohis_cms_channel");
          bc.postMessage(safeData);
          bc.close();
        }
      }

      // 4. Update AdminContext state
      updateHomeCms(safeData);

      // 5. Explicitly push to persistent cloud sync
      pushCloudSync({ rohis_home_cms: safeData });
    } catch (err) {
      console.error("Gagal menyimpan CMS:", err);
    }

    setTimeout(() => {
      setIsSaving(false);
      setHasChanges(false);
    }, 450);
  };

  const handleReset = () => {
    if (
      confirm(
        "Apakah Anda yakin ingin mengembalikan seluruh konten Beranda ke pengaturan default awal Rohis SMAPA?"
      )
    ) {
      resetHomeCms();
      setDraft(DEFAULT_HOME_CMS);
      setHasChanges(false);
    }
  };

  // Helper updater functions with safe spread
  const updateHero = (field: keyof HomeCmsData["hero"], val: string) => {
    setDraft((prev) => ({
      ...prev,
      hero: { ...prev.hero, [field]: val },
    }));
    markChanged();
  };

  const updateAbout = (field: keyof HomeCmsData["about"], val: string) => {
    setDraft((raw) => {
      const prev = normalizeHomeCms(raw);
      return {
        ...prev,
        about: { ...prev.about, [field]: val },
      };
    });
    markChanged();
  };

  const updateAgenda = (field: keyof HomeCmsData["agenda"], val: string) => {
    setDraft((raw) => {
      const prev = normalizeHomeCms(raw);
      return {
        ...prev,
        agenda: { ...prev.agenda, [field]: val },
      };
    });
    markChanged();
  };

  const updateGallery = (field: "tag" | "title" | "lead", val: string) => {
    setDraft((raw) => {
      const prev = normalizeHomeCms(raw);
      return {
        ...prev,
        gallery: { ...prev.gallery, [field]: val },
      };
    });
    markChanged();
  };

  const subnavItems: Array<{ id: SubnavTab; label: string; icon: any }> = [
    { id: "hero", label: "Hero", icon: Sparkles },
    { id: "about", label: "Tentang Kami", icon: BookOpen },
    { id: "sambutan", label: "Sambutan Pembina", icon: GraduationCap },
    { id: "agenda", label: "Agenda", icon: Calendar },
    { id: "gallery", label: "Galeri", icon: ImageIcon },
    { id: "directory", label: "Direktori Layanan", icon: Layers },
  ];

  const agenda = draft?.agenda || DEFAULT_HOME_CMS.agenda;
  const gallery = draft?.gallery || DEFAULT_HOME_CMS.gallery;
  const hero = draft?.hero || DEFAULT_HOME_CMS.hero;
  const about = draft?.about || DEFAULT_HOME_CMS.about;
  const sambutan = draft?.sambutan || DEFAULT_HOME_CMS.sambutan;
  const directory = draft?.directory || DEFAULT_HOME_CMS.directory!;

  return (
    <div className="space-y-5 sm:space-y-6 pb-40 lg:pb-28">
      {/* Top Header Row (Matches Editorial Clay Mockup) */}
      <div className="admin-editor-heading flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h1 className="font-bold text-slate-900 tracking-tight">
              Editor Beranda
            </h1>
            {hasChanges && (
              <span className="hidden sm:inline-flex text-[10.5px] font-semibold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200 animate-pulse">
                &bull; Belum disimpan
              </span>
            )}
          </div>
          <p className="hidden lg:block text-xs text-slate-500 mt-1 max-w-2xl leading-relaxed">
            Sesuaikan konten halaman beranda website publik ROHIS SMAPA. Perubahan tersinkron otomatis saat disimpan.
          </p>
        </div>

        {/* Top Actions: Tactile Clay Icon Buttons */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleReset}
            className="admin-editor-action-btn flex w-11 h-11 lg:w-auto lg:px-4 justify-center items-center gap-2 text-xs font-semibold cursor-pointer"
            title="Reset ke konfigurasi awal"
            aria-label="Reset Default"
          >
            <RotateCcw size={16} />
            <span className="hidden lg:inline">Reset Default</span>
          </button>

          <a
            href={publicSiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="admin-editor-action-btn flex w-11 h-11 lg:w-auto lg:px-4 justify-center items-center gap-2 text-xs font-semibold"
            title="Pratinjau Beranda"
            aria-label="Pratinjau Beranda"
          >
            <Eye size={17} />
            <span className="hidden lg:inline">Pratinjau</span>
            <ExternalLink size={12} className="hidden lg:block opacity-60" />
          </a>

          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="hidden lg:flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#007a4d] hover:bg-[#006841] text-white font-semibold text-xs transition-all cursor-pointer disabled:opacity-50"
          >
            <Save size={14} />
            <span>{isSaving ? "Menyimpan..." : "Simpan Perubahan"}</span>
          </button>
        </div>
      </div>

      {/* Subnav 2x3 (Mobile) / 3x2 (Desktop) Clay Tile Grid */}
      <div
        role="group"
        aria-label="Bagian Editor Beranda"
        className="admin-tabs admin-editor-tabs"
      >
        <div>
          {subnavItems.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveTab(tab.id)}
                className="admin-editor-tab flex items-center cursor-pointer"
              >
                <span className="admin-editor-tab-icon" aria-hidden="true">
                  <Icon size={19} />
                </span>
                <span className="leading-snug">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── 1. HERO & HEADLINE ── */}
      {activeTab === "hero" && (
        <div className="admin-surface admin-editor-hero bg-white rounded-3xl p-5 sm:p-8 border border-emerald-950/10 shadow-sm space-y-6 animate-in fade-in duration-150">
          <div className="flex items-center justify-between pb-4 border-b border-gray-100">
            <div>
              <h2 className="text-lg font-black text-emerald-950">Hero Beranda</h2>
              <p className="text-xs text-gray-500">
                Konten utama yang pertama kali dilihat siswa dan pengunjung saat membuka website.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
            <div>
              <label htmlFor="hero-title-1" className="block font-bold text-gray-700 mb-1">
                Judul Baris 1
              </label>
              <input
                id="hero-title-1"
                type="text"
                value={hero.titleLine1}
                onChange={(e) => updateHero("titleLine1", e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>
            <div>
              <label htmlFor="hero-title-2" className="block font-bold text-gray-700 mb-1">
                Judul Baris 2
              </label>
              <input
                id="hero-title-2"
                type="text"
                value={hero.titleLine2}
                onChange={(e) => updateHero("titleLine2", e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="hero-description" className="block font-bold text-gray-700 mb-1">
                Deskripsi Beranda
              </label>
              <textarea
                id="hero-description"
                rows={3}
                value={hero.narrative}
                onChange={(e) => updateHero("narrative", e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-emerald-700"
              />
            </div>

            <div className="md:col-span-2">
              <label htmlFor="hero-profile-link" className="block font-bold text-gray-700 mb-1">
                Tujuan tombol Kenali Rohis
              </label>
              <input
                id="hero-profile-link"
                type="text"
                value={hero.btnPrimaryLink}
                placeholder="/tentang"
                onChange={(e) => updateHero("btnPrimaryLink", e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-gray-200 font-mono text-[11px]"
              />
            </div>

            <div className="md:col-span-2 rounded-2xl bg-emerald-50/60 p-4 sm:p-5 border border-emerald-900/10 space-y-4">
              <h3 className="font-black text-emerald-950 text-sm">Foto Utama Beranda</h3>
              <ImageCropField
                label="Sumber Foto Utama"
                value={hero.showcaseImageUrl ?? ""}
                onChange={(val) => updateHero("showcaseImageUrl", val)}
                aspectRatio="16:10"
                heroPreview
                previewTitle={hero.showcaseTitle || DEFAULT_HOME_CMS.hero.showcaseTitle}
              />

              <div>
                <label htmlFor="hero-photo-title" className="block font-bold text-gray-700 mb-1">
                  Judul di bawah foto
                </label>
                <input
                  id="hero-photo-title"
                  type="text"
                  value={hero.showcaseTitle ?? ""}
                  onChange={(e) => updateHero("showcaseTitle", e.target.value)}
                  placeholder={DEFAULT_HOME_CMS.hero.showcaseTitle}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── 2. TENTANG KAMI (ABOUT EDITORIAL) ── */}
      {activeTab === "about" && (
        <div className="admin-surface admin-editor-hero bg-white rounded-3xl p-5 sm:p-8 border border-emerald-950/10 shadow-sm space-y-6 animate-in fade-in duration-150">
          <div className="flex items-center justify-between pb-4 border-b border-gray-100">
            <div>
              <h2 className="text-lg font-black text-emerald-950">
                Tentang Kami
              </h2>
              <p className="text-xs text-gray-500 mt-1">
                Atur foto dokumentasi, judul, narasi pengantar, dan 2 kartu nilai utama yang tampil di beranda publik.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="md:col-span-2">
              <label className="block font-bold text-gray-700 mb-1">
                Judul Besar Headline
              </label>
              <input
                type="text"
                value={about?.title || ""}
                onChange={(e) => updateAbout("title", e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 font-black text-emerald-950"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block font-bold text-gray-700 mb-1">
                Lead Text Pengantar
              </label>
              <textarea
                rows={2}
                value={about?.lead || ""}
                onChange={(e) => updateAbout("lead", e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 font-medium"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block font-bold text-gray-700 mb-1">
                Paragraf Penjelasan
              </label>
              <textarea
                rows={3}
                value={about?.paragraph1 || ""}
                onChange={(e) => updateAbout("paragraph1", e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200"
              />
            </div>

            {/* Poin Nilai 1 & 2 */}
            <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-100 space-y-2">
              <span className="text-[10px] font-black uppercase text-emerald-800">
                Kartu Nilai 1 (Belajar &amp; Berakhlak)
              </span>
              <input
                type="text"
                value={about?.point1Title || ""}
                onChange={(e) => updateAbout("point1Title", e.target.value)}
                placeholder="Judul Poin 1"
                className="w-full px-3 py-1.5 rounded-lg border border-gray-200 bg-white font-bold"
              />
              <textarea
                rows={2}
                value={about?.point1Desc || ""}
                onChange={(e) => updateAbout("point1Desc", e.target.value)}
                placeholder="Deskripsi Poin 1"
                className="w-full px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-[11px]"
              />
            </div>

            <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-100 space-y-2">
              <span className="text-[10px] font-black uppercase text-emerald-800">
                Kartu Nilai 2 (Ukhuwah &amp; Kepedulian)
              </span>
              <input
                type="text"
                value={about?.point2Title || ""}
                onChange={(e) => updateAbout("point2Title", e.target.value)}
                placeholder="Judul Poin 2"
                className="w-full px-3 py-1.5 rounded-lg border border-gray-200 bg-white font-bold"
              />
              <textarea
                rows={2}
                value={about?.point2Desc || ""}
                onChange={(e) => updateAbout("point2Desc", e.target.value)}
                placeholder="Deskripsi Poin 2"
                className="w-full px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-[11px]"
              />
            </div>

            {/* Foto Dokumentasi Seksi Tentang Kami */}
            <div className="md:col-span-2">
              <div className="p-4 rounded-2xl bg-gray-50 border border-gray-200 space-y-3">
                <span className="text-[10px] font-black uppercase text-gray-700 block">
                  Foto Dokumentasi Seksi Tentang Kami
                </span>
                <ImageCropField
                  label="URL Foto Dokumentasi / Upload Perangkat"
                  value={about?.photoUrl || "/images/dokumentasi-smapa.jpg"}
                  onChange={(val) => updateAbout("photoUrl", val)}
                  aspectRatio="4:3"
                  compact
                  showGoogleDriveHint={false}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── 3. SAMBUTAN PEMBINA 1 & 2 ── */}
      {activeTab === "sambutan" && (
        <div className="admin-surface admin-editor-hero bg-white rounded-3xl p-5 sm:p-8 border border-emerald-950/10 shadow-sm space-y-6 animate-in fade-in duration-150">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-gray-100 gap-3">
            <div>
              <h2 className="text-lg font-black text-emerald-950">
                Sambutan Pembina 1 &amp; 2
              </h2>
              <p className="text-xs text-gray-500 mt-1">
                Edit naskah sambutan, nama/gelar, foto, dan salam untuk <strong>Pembina 1</strong> maupun <strong>Pembina 2</strong> sekaligus di bawah ini.
              </p>
            </div>

            {/* Pembina switcher */}
            <div className="flex items-center gap-1.5 bg-gray-100 p-1.5 rounded-2xl shrink-0">
              <button
                type="button"
                onClick={() => setActivePembinaTab("all")}
                className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                  activePembinaTab === "all"
                    ? "bg-[#007a4d] text-white shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                Semua (2)
              </button>
              <button
                type="button"
                onClick={() => setActivePembinaTab(1)}
                className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                  activePembinaTab === 1
                    ? "bg-[#007a4d] text-white shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                Pembina 1
              </button>
              <button
                type="button"
                onClick={() => setActivePembinaTab(2)}
                className={`px-3 py-1.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                  activePembinaTab === 2
                    ? "bg-[#007a4d] text-white shadow-sm"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                Pembina 2
              </button>
            </div>
          </div>

          {/* Active Pembina Form */}
          {(activePembinaTab === "all" || activePembinaTab === 1) && (
            <div className="space-y-4 text-xs p-4 sm:p-5 rounded-2xl border border-emerald-200/80 bg-emerald-50/20">
              <div className="flex items-center gap-2 p-3 rounded-2xl bg-emerald-50/80 border border-emerald-200/80 text-emerald-950 font-bold">
                <GraduationCap size={16} className="text-emerald-700" />
                <span>Pengaturan Data: Pembina 1 ({sambutan?.pembina1?.name || ""})</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">
                    Nama Lengkap &amp; Gelar
                  </label>
                  <input
                    type="text"
                    value={sambutan?.pembina1?.name || ""}
                    onChange={(e) => {
                      setDraft((raw) => {
                        const prev = normalizeHomeCms(raw);
                        return {
                          ...prev,
                          sambutan: {
                            ...prev.sambutan,
                            pembina1: {
                              ...prev.sambutan.pembina1,
                              name: e.target.value,
                            },
                          },
                        };
                      });
                      markChanged();
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">
                    Label Keterangan (Harus &apos;Pembina 1&apos;)
                  </label>
                  <input
                    type="text"
                    value={sambutan?.pembina1?.role || ""}
                    onChange={(e) => {
                      setDraft((raw) => {
                        const prev = normalizeHomeCms(raw);
                        return {
                          ...prev,
                          sambutan: {
                            ...prev.sambutan,
                            pembina1: {
                              ...prev.sambutan.pembina1,
                              role: e.target.value,
                            },
                          },
                        };
                      });
                      markChanged();
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 font-bold"
                  />
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
                <ImageCropField
                  label="URL Foto Studio Pembina 1 / Upload Perangkat"
                  value={
                    sambutan?.pembina1?.image ||
                    DEFAULT_HOME_CMS.sambutan.pembina1.image
                  }
                  onChange={(val) => {
                    setDraft((raw) => {
                      const prev = normalizeHomeCms(raw);
                      return {
                        ...prev,
                        sambutan: {
                          ...prev.sambutan,
                          pembina1: {
                            ...prev.sambutan.pembina1,
                            image: val,
                          },
                        },
                      };
                    });
                    markChanged();
                  }}
                  aspectRatio="circle"
                  previewTitle={sambutan?.pembina1?.name || "Pembina 1"}
                />
              </div>

              <div>
                <label className="block font-bold text-gray-700 mb-1">
                  Salam Pembuka
                </label>
                <input
                  type="text"
                  value={sambutan?.pembina1?.salamPembuka || ""}
                  onChange={(e) => {
                    setDraft((raw) => {
                      const prev = normalizeHomeCms(raw);
                      return {
                        ...prev,
                        sambutan: {
                          ...prev.sambutan,
                          pembina1: {
                            ...prev.sambutan.pembina1,
                            salamPembuka: e.target.value,
                          },
                        },
                      };
                    });
                    markChanged();
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 italic font-semibold"
                />
              </div>

              {/* Dynamic Paragraphs */}
              <div className="space-y-3 pt-2 border-t border-gray-100">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-gray-700">
                    Paragraf Naskah Sambutan ({sambutan?.pembina1?.paragraphs?.length || 0} Paragraf)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const current = sambutan?.pembina1?.paragraphs || [];
                      const newArr = [...current, "Paragraf baru sambutan..."];
                      setDraft((raw) => {
                        const prev = normalizeHomeCms(raw);
                        return {
                          ...prev,
                          sambutan: {
                            ...prev.sambutan,
                            pembina1: {
                              ...prev.sambutan.pembina1,
                              paragraphs: newArr,
                            },
                          },
                        };
                      });
                      markChanged();
                    }}
                    className="text-[11px] font-bold text-emerald-800 hover:text-emerald-950 flex items-center gap-1"
                  >
                    <Plus size={12} />
                    <span>Tambah Paragraf</span>
                  </button>
                </div>

                {(sambutan?.pembina1?.paragraphs || []).map((p, idx) => (
                  <div key={idx} className="flex gap-2 items-start">
                    <span className="text-[11px] font-bold text-gray-400 mt-2">
                      #{idx + 1}
                    </span>
                    <textarea
                      rows={3}
                      value={p}
                      onChange={(e) => {
                        const current = [...(sambutan?.pembina1?.paragraphs || [])];
                        current[idx] = e.target.value;
                        setDraft((raw) => {
                          const prev = normalizeHomeCms(raw);
                          return {
                            ...prev,
                            sambutan: {
                              ...prev.sambutan,
                              pembina1: {
                                ...prev.sambutan.pembina1,
                                paragraphs: current,
                              },
                            },
                          };
                        });
                        markChanged();
                      }}
                      className="flex-1 px-3 py-2 rounded-xl border border-gray-200"
                    />
                    {(sambutan?.pembina1?.paragraphs?.length || 0) > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const current = (sambutan?.pembina1?.paragraphs || []).filter(
                            (_, i) => i !== idx
                          );
                          setDraft((raw) => {
                            const prev = normalizeHomeCms(raw);
                            return {
                              ...prev,
                              sambutan: {
                                ...prev.sambutan,
                                pembina1: {
                                  ...prev.sambutan.pembina1,
                                  paragraphs: current,
                                },
                              },
                            };
                          });
                          markChanged();
                        }}
                        className="p-1 text-gray-400 hover:text-rose-600 mt-2"
                        title="Hapus paragraf ini"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div>
                <label className="block font-bold text-gray-700 mb-1">
                  Salam Penutup
                </label>
                <input
                  type="text"
                  value={sambutan?.pembina1?.salamPenutup || ""}
                  onChange={(e) => {
                    setDraft((raw) => {
                      const prev = normalizeHomeCms(raw);
                      return {
                        ...prev,
                        sambutan: {
                          ...prev.sambutan,
                          pembina1: {
                            ...prev.sambutan.pembina1,
                            salamPenutup: e.target.value,
                          },
                        },
                      };
                    });
                    markChanged();
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 italic font-semibold"
                />
              </div>
            </div>
          )}

          {(activePembinaTab === "all" || activePembinaTab === 2) && (
            <div className="space-y-4 text-xs p-4 sm:p-5 rounded-2xl border border-emerald-200/80 bg-emerald-50/20">
              <div className="flex items-center gap-2 p-3 rounded-2xl bg-emerald-50/80 border border-emerald-200/80 text-emerald-950 font-bold">
                <GraduationCap size={16} className="text-emerald-700" />
                <span>Pengaturan Data: Pembina 2 ({sambutan?.pembina2?.name || ""})</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">
                    Nama Lengkap &amp; Gelar
                  </label>
                  <input
                    type="text"
                    value={sambutan?.pembina2?.name || ""}
                    onChange={(e) => {
                      setDraft((raw) => {
                        const prev = normalizeHomeCms(raw);
                        return {
                          ...prev,
                          sambutan: {
                            ...prev.sambutan,
                            pembina2: {
                              ...prev.sambutan.pembina2,
                              name: e.target.value,
                            },
                          },
                        };
                      });
                      markChanged();
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">
                    Label Keterangan (Harus &apos;Pembina 2&apos;)
                  </label>
                  <input
                    type="text"
                    value={sambutan?.pembina2?.role || ""}
                    onChange={(e) => {
                      setDraft((raw) => {
                        const prev = normalizeHomeCms(raw);
                        return {
                          ...prev,
                          sambutan: {
                            ...prev.sambutan,
                            pembina2: {
                              ...prev.sambutan.pembina2,
                              role: e.target.value,
                            },
                          },
                        };
                      });
                      markChanged();
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 font-bold"
                  />
                </div>
              </div>

              <div>
                <ImageCropField
                  label="Foto Studio Pembina 2 (Upload / URL & Atur Posisi Crop)"
                  value={sambutan?.pembina2?.image || DEFAULT_HOME_CMS.sambutan.pembina2.image}
                  onChange={(newVal) => {
                    setDraft((raw) => {
                      const prev = normalizeHomeCms(raw);
                      return {
                        ...prev,
                        sambutan: {
                          ...prev.sambutan,
                          pembina2: {
                            ...prev.sambutan.pembina2,
                            image: newVal,
                          },
                        },
                      };
                    });
                    markChanged();
                  }}
                  aspectRatio="circle"
                  previewTitle={sambutan?.pembina2?.name || "Pembina 2 Rohis SMAPA"}
                />
              </div>

              <div>
                <label className="block font-bold text-gray-700 mb-1">
                  Salam Pembuka
                </label>
                <input
                  type="text"
                  value={sambutan?.pembina2?.salamPembuka || ""}
                  onChange={(e) => {
                    setDraft((raw) => {
                      const prev = normalizeHomeCms(raw);
                      return {
                        ...prev,
                        sambutan: {
                          ...prev.sambutan,
                          pembina2: {
                            ...prev.sambutan.pembina2,
                            salamPembuka: e.target.value,
                          },
                        },
                      };
                    });
                    markChanged();
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 italic font-semibold"
                />
              </div>

              {/* Dynamic Paragraphs */}
              <div className="space-y-3 pt-2 border-t border-gray-100">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-gray-700">
                    Paragraf Naskah Sambutan ({sambutan?.pembina2?.paragraphs?.length || 0} Paragraf)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const current = sambutan?.pembina2?.paragraphs || [];
                      const newArr = [...current, "Paragraf baru sambutan..."];
                      setDraft((raw) => {
                        const prev = normalizeHomeCms(raw);
                        return {
                          ...prev,
                          sambutan: {
                            ...prev.sambutan,
                            pembina2: {
                              ...prev.sambutan.pembina2,
                              paragraphs: newArr,
                            },
                          },
                        };
                      });
                      markChanged();
                    }}
                    className="text-[11px] font-bold text-emerald-800 hover:text-emerald-950 flex items-center gap-1"
                  >
                    <Plus size={12} />
                    <span>Tambah Paragraf</span>
                  </button>
                </div>

                {(sambutan?.pembina2?.paragraphs || []).map((p, idx) => (
                  <div key={idx} className="flex gap-2 items-start">
                    <span className="text-[11px] font-bold text-gray-400 mt-2">
                      #{idx + 1}
                    </span>
                    <textarea
                      rows={3}
                      value={p}
                      onChange={(e) => {
                        const current = [...(sambutan?.pembina2?.paragraphs || [])];
                        current[idx] = e.target.value;
                        setDraft((raw) => {
                          const prev = normalizeHomeCms(raw);
                          return {
                            ...prev,
                            sambutan: {
                              ...prev.sambutan,
                              pembina2: {
                                ...prev.sambutan.pembina2,
                                paragraphs: current,
                              },
                            },
                          };
                        });
                        markChanged();
                      }}
                      className="flex-1 px-3 py-2 rounded-xl border border-gray-200"
                    />
                    {(sambutan?.pembina2?.paragraphs?.length || 0) > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          const current = (sambutan?.pembina2?.paragraphs || []).filter(
                            (_, i) => i !== idx
                          );
                          setDraft((raw) => {
                            const prev = normalizeHomeCms(raw);
                            return {
                              ...prev,
                              sambutan: {
                                ...prev.sambutan,
                                pembina2: {
                                  ...prev.sambutan.pembina2,
                                  paragraphs: current,
                                },
                              },
                            };
                          });
                          markChanged();
                        }}
                        className="p-1 text-gray-400 hover:text-rose-600 mt-2"
                        title="Hapus paragraf ini"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div>
                <label className="block font-bold text-gray-700 mb-1">
                  Salam Penutup
                </label>
                <input
                  type="text"
                  value={sambutan?.pembina2?.salamPenutup || ""}
                  onChange={(e) => {
                    setDraft((raw) => {
                      const prev = normalizeHomeCms(raw);
                      return {
                        ...prev,
                        sambutan: {
                          ...prev.sambutan,
                          pembina2: {
                            ...prev.sambutan.pembina2,
                            salamPenutup: e.target.value,
                          },
                        },
                      };
                    });
                    markChanged();
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 italic font-semibold"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── 4. AGENDA & 3D COVERFLOW ── */}
      {activeTab === "agenda" && (
        <div className="admin-surface admin-editor-hero bg-white rounded-3xl p-5 sm:p-8 border border-emerald-950/10 shadow-sm space-y-6 animate-in fade-in duration-150">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-gray-100 gap-3">
            <div>
              <h2 className="text-lg font-black text-emerald-950">
                Agenda &amp; Kegiatan
              </h2>
              <p className="text-xs text-gray-500 mt-1">
                Atur judul dan narasi pengantar seksi Agenda &amp; Kegiatan di halaman beranda publik.
              </p>
            </div>
            <Link
              href="/admin/agenda"
              className="text-xs font-bold text-emerald-800 hover:text-emerald-950 flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 transition-colors"
            >
              <span>Kelola Daftar Jadwal Agenda</span>
              <ExternalLink size={12} />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-bold text-gray-700 mb-1">
                Kicker Tagline
              </label>
              <input
                type="text"
                value={agenda?.tag || ""}
                onChange={(e) => updateAgenda("tag", e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-gray-700 mb-1">
                Judul Utama Seksi Agenda
              </label>
              <input
                type="text"
                value={agenda?.title || ""}
                onChange={(e) => updateAgenda("title", e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 font-black text-emerald-950"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block font-bold text-gray-700 mb-1">
                Narasi Pengantar Agenda
              </label>
              <textarea
                rows={2}
                value={agenda?.lead || ""}
                onChange={(e) => updateAgenda("lead", e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 font-medium"
              />
            </div>
          </div>
        </div>
      )}

      {/* ── 5. GALERI DOKUMENTASI KEGIATAN SMAPA ── */}
      {activeTab === "gallery" && (
        <div className="admin-surface admin-editor-hero bg-white rounded-3xl p-5 sm:p-8 border border-emerald-950/10 shadow-sm space-y-6 animate-in fade-in duration-150">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-gray-100 gap-3">
            <div>
              <h2 className="text-lg font-black text-emerald-950">
                Galeri Syiar &amp; Ukhuwah
              </h2>
              <p className="text-xs text-gray-500 mt-1">
                Sesuaikan label, judul, dan teks pengantar seksi galeri di beranda publik.
              </p>
            </div>
            <Link
              href="/admin/galeri"
              className="text-xs font-bold text-emerald-800 hover:text-emerald-950 flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 transition-colors"
            >
              <span>Kelola Foto Galeri</span>
              <ExternalLink size={12} />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-bold text-gray-700 mb-1">
                Kicker Tag Dokumentasi
              </label>
              <input
                type="text"
                value={gallery?.tag || ""}
                onChange={(e) => updateGallery("tag", e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-gray-700 mb-1">
                Judul Utama Galeri
              </label>
              <input
                type="text"
                value={gallery?.title || ""}
                onChange={(e) => updateGallery("title", e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 font-black text-emerald-950"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block font-bold text-gray-700 mb-1">
                Lead Deskripsi Pengantar
              </label>
              <textarea
                rows={2}
                value={gallery?.lead || ""}
                onChange={(e) => updateGallery("lead", e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200"
              />
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div>
              <p className="font-bold text-emerald-950">
                Daftar Foto Galeri Beranda Disinkronkan Otomatis
              </p>
              <p className="text-emerald-900/75 mt-0.5">
                Seluruh foto yang tampil pada slider Galeri Syiar &amp; Ukhuwah di beranda publik diambil langsung dari menu <strong>Dokumentasi &amp; Galeri</strong>.
              </p>
            </div>
            <Link
              href="/admin/galeri"
              className="px-4 py-2 rounded-xl bg-[#007a4d] hover:bg-[#006841] text-white font-semibold inline-flex items-center gap-1.5 shrink-0 self-start sm:self-center transition-colors"
            >
              <span>Buka Dokumentasi &amp; Galeri</span>
              <ExternalLink size={12} />
            </Link>
          </div>
        </div>
      )}

      {/* ── 6. DIREKTORI LAYANAN & INFORMASI ── */}
      {activeTab === "directory" && (
        <div className="admin-surface admin-editor-hero bg-white rounded-3xl p-5 sm:p-8 border border-emerald-950/10 shadow-sm space-y-6 animate-in fade-in duration-150">
          <div className="flex items-center justify-between pb-4 border-b border-gray-100">
            <div>
              <h2 className="text-lg font-black text-emerald-950">
                Direktori Layanan &amp; Informasi
              </h2>
              <p className="text-xs text-gray-500 mt-1">
                Kelola judul, deskripsi, dan 5 kartu direktori yang tampil di bagian bawah beranda publik.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="font-bold text-gray-700 block mb-1.5">
                Judul Seksi Direktori
              </label>
              <input
                type="text"
                value={directory.title}
                onChange={(e) => {
                  setDraft((prev) => ({
                    ...prev,
                    directory: {
                      ...(prev.directory || DEFAULT_HOME_CMS.directory!),
                      title: e.target.value,
                    },
                  }));
                  setHasChanges(true);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-gray-50 border border-gray-200 focus:border-emerald-600 focus:bg-white outline-none font-bold text-gray-900"
              />
            </div>

            <div>
              <label className="font-bold text-gray-700 block mb-1.5">
                Sub-judul / Keterangan
              </label>
              <input
                type="text"
                value={directory.lead}
                onChange={(e) => {
                  setDraft((prev) => ({
                    ...prev,
                    directory: {
                      ...(prev.directory || DEFAULT_HOME_CMS.directory!),
                      lead: e.target.value,
                    },
                  }));
                  setHasChanges(true);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-gray-50 border border-gray-200 focus:border-emerald-600 focus:bg-white outline-none text-gray-800"
              />
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-900">
              Daftar Kartu Direktori ({directory.items.length} Kartu)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {directory.items.map((item, idx) => (
                <div
                  key={item.id}
                  className="p-4 rounded-2xl bg-gray-50 border border-gray-200 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 bg-emerald-100/70 px-2 py-0.5 rounded-full">
                      Kartu #{idx + 1}
                    </span>
                    <input
                      type="text"
                      value={item.tag}
                      onChange={(e) => {
                        const updated = [...directory.items];
                        updated[idx] = { ...item, tag: e.target.value };
                        setDraft((prev) => ({
                          ...prev,
                          directory: {
                            ...(prev.directory || DEFAULT_HOME_CMS.directory!),
                            items: updated,
                          },
                        }));
                        setHasChanges(true);
                      }}
                      placeholder="TAG KATEGORI"
                      className="px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-[10px] font-bold uppercase text-emerald-800 outline-none focus:border-emerald-600"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-gray-700 block mb-1">
                      Judul Kartu
                    </label>
                    <input
                      type="text"
                      value={item.title}
                      onChange={(e) => {
                        const updated = [...directory.items];
                        updated[idx] = { ...item, title: e.target.value };
                        setDraft((prev) => ({
                          ...prev,
                          directory: {
                            ...(prev.directory || DEFAULT_HOME_CMS.directory!),
                            items: updated,
                          },
                        }));
                        setHasChanges(true);
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 focus:border-emerald-600 outline-none font-bold text-gray-900"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-gray-700 block mb-1">
                      Deskripsi Singkat
                    </label>
                    <textarea
                      rows={2}
                      value={item.description}
                      onChange={(e) => {
                        const updated = [...directory.items];
                        updated[idx] = { ...item, description: e.target.value };
                        setDraft((prev) => ({
                          ...prev,
                          directory: {
                            ...(prev.directory || DEFAULT_HOME_CMS.directory!),
                            items: updated,
                          },
                        }));
                        setHasChanges(true);
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 focus:border-emerald-600 outline-none text-gray-700 resize-none"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-gray-700 block mb-1">
                      Link Tujuan
                    </label>
                    <input
                      type="text"
                      value={item.link}
                      onChange={(e) => {
                        const updated = [...directory.items];
                        updated[idx] = { ...item, link: e.target.value };
                        setDraft((prev) => ({
                          ...prev,
                          directory: {
                            ...(prev.directory || DEFAULT_HOME_CMS.directory!),
                            items: updated,
                          },
                        }));
                        setHasChanges(true);
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-gray-200 focus:border-emerald-600 outline-none font-mono text-[11px] text-emerald-700"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Floating Sticky Save Footer Bar */}
      <div className="admin-savebar fixed bottom-6 left-3 sm:left-auto right-3 sm:right-8 z-40 sm:max-w-xl sm:ml-auto">
        <div className="p-4 sm:px-5 sm:py-3.5 rounded-[24px] bg-white/95 backdrop-blur-md text-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-2.5">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                hasChanges ? "bg-amber-500 animate-pulse" : "bg-[#007a4d]"
              }`}
            />
            <span className="text-xs font-semibold text-slate-600">
              {hasChanges
                ? "Ada perubahan belum disimpan"
                : "Semua perubahan telah tersimpan & sinkron"}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2">
            {hasChanges && (
              <button
                type="button"
                onClick={() => {
                  setDraft(normalizeHomeCms(homeCms));
                  setHasChanges(false);
                }}
                className="px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 font-semibold text-xs transition-colors cursor-pointer"
              >
                Batal
              </button>
            )}

            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#007a4d] hover:bg-[#006841] text-white font-semibold text-xs transition-all cursor-pointer disabled:opacity-50"
            >
              <Save size={15} />
              <span>{isSaving ? "Menyimpan..." : "Simpan Perubahan"}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
