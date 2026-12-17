"use client";

import React, { createContext, useContext, useState, useEffect, useRef } from "react";
import { EventItem, PengurusMember } from "@/lib/types";
import { EVENTS_DATA } from "@/lib/constants";
import { PENGURUS_DATA } from "@/lib/pengurusData";
import {
  StudentApplicant,
  StudentAspirasi,
  GalleryItem,
  BroadcastAnnouncement,
  INITIAL_APPLICANTS,
  INITIAL_ASPIRASI,
  INITIAL_GALLERY,
  INITIAL_ANNOUNCEMENT,
} from "@/lib/adminData";
import { HomeCmsData, DEFAULT_HOME_CMS, normalizeHomeCms } from "@/lib/homeCmsData";
import {
  DivisionCmsItem,
  DEFAULT_DIVISIONS_CMS,
  normalizeDivisionsCms,
} from "@/lib/divisionCmsData";
import { pullCloudSync, pushCloudSync, ensureCleanStorageVersion } from "@/lib/cloudSync";

interface ToastNotification {
  id: number;
  message: string;
  type: "success" | "info" | "warning";
}

interface AdminContextType {
  // Events
  events: EventItem[];
  addEvent: (item: Omit<EventItem, "id" | "slug">) => void;
  updateEvent: (id: string, updated: Partial<EventItem>) => void;
  deleteEvent: (id: string) => void;
  toggleEventStatus: (id: string, status: EventItem["status"]) => void;

  // Applicants
  applicants: StudentApplicant[];
  updateApplicantStatus: (
    id: string,
    status: "pending" | "approved" | "rejected",
    notes?: string
  ) => void;
  deleteApplicant: (id: string) => void;

  // Aspirasi
  aspirasiList: StudentAspirasi[];
  replyAspirasi: (
    id: string,
    reply: string,
    status: "pending" | "in_review" | "resolved"
  ) => void;
  deleteAspirasi: (id: string) => void;

  // Gallery
  gallery: GalleryItem[];
  addGalleryItem: (item: Omit<GalleryItem, "id">) => void;
  updateGalleryItem: (id: string, updated: Partial<GalleryItem>) => void;
  deleteGalleryItem: (id: string) => void;

  // Announcement
  announcement: BroadcastAnnouncement;
  updateAnnouncement: (updated: Partial<BroadcastAnnouncement>) => void;

  // Home CMS Data
  homeCms: HomeCmsData;
  updateHomeCms: (
    updated: Partial<HomeCmsData> | ((prev: HomeCmsData) => HomeCmsData)
  ) => void;
  resetHomeCms: () => void;

  // Pengurus / Anggota
  pengurusByPeriod: Record<string, PengurusMember[]>;
  addPengurusMember: (period: string, member: Omit<PengurusMember, "id">) => void;
  updatePengurusMember: (
    period: string,
    id: string,
    updated: Partial<PengurusMember>
  ) => void;
  deletePengurusMember: (period: string, id: string) => void;
  bulkImportPengurus: (
    period: string,
    members: Omit<PengurusMember, "id">[],
    mode: "append" | "replace"
  ) => void;

  // Divisi & Program Kerja
  divisions: DivisionCmsItem[];
  addDivision: (item: Omit<DivisionCmsItem, "id">) => void;
  updateDivision: (id: string, updated: Partial<DivisionCmsItem>) => void;
  deleteDivision: (id: string) => void;
  resetDivisions: () => void;

  // Global search & Toast
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  toast: ToastNotification | null;
  showToast: (message: string, type?: "success" | "info" | "warning") => void;
}

const AdminContext = createContext<AdminContextType | undefined>(undefined);

const INITIAL_EVENTS: EventItem[] = (EVENTS_DATA as any[]).map((e, idx) => ({
  id: String(e.id || idx + 1),
  slug: (e.title || `event-${idx}`).toLowerCase().replace(/[^a-z0-9]+/g, "-"),
  title: e.title,
  category: (e.type || "Kajian") as any,
  date: e.date,
  time: e.time,
  location: e.location,
  speaker: e.speaker,
  quota: 150,
  registered: 45 + idx * 10,
  status: (e.status === "upcoming" ? "open" : (e.status || "open")) as any,
  image: e.image,
  description: e.description,
  isFeatured: idx === 0,
}));

export function AdminProvider({ children }: { children: React.ReactNode }) {
  const [events, setEvents] = useState<EventItem[]>(INITIAL_EVENTS);
  const [applicants, setApplicants] = useState<StudentApplicant[]>(INITIAL_APPLICANTS);
  const [aspirasiList, setAspirasiList] = useState<StudentAspirasi[]>(INITIAL_ASPIRASI);
  const [gallery, setGallery] = useState<GalleryItem[]>(INITIAL_GALLERY);
  const [announcement, setAnnouncement] = useState<BroadcastAnnouncement>(INITIAL_ANNOUNCEMENT);
  const [homeCms, setHomeCms] = useState<HomeCmsData>(DEFAULT_HOME_CMS);
  const [pengurusByPeriod, setPengurusByPeriod] =
    useState<Record<string, PengurusMember[]>>(PENGURUS_DATA);
  const [divisions, setDivisions] = useState<DivisionCmsItem[]>(DEFAULT_DIVISIONS_CMS);
  const [isInitialized, setIsInitialized] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [toast, setToast] = useState<ToastNotification | null>(null);

  const hasUserModifiedEventsRef = useRef(false);
  const hasUserModifiedGalleryRef = useRef(false);
  const hasUserModifiedAspirasiRef = useRef(false);
  const hasUserModifiedAnnouncementRef = useRef(false);
  const hasUserModifiedCmsRef = useRef(false);
  const hasUserModifiedPengurusRef = useRef(false);
  const hasUserModifiedDivisionsRef = useRef(false);

  // Load from localStorage only after initial client mount to guarantee 100% SSR hydration match
  useEffect(() => {
    try {
      ensureCleanStorageVersion();

      const savedEvents = localStorage.getItem("rohis_admin_events");
      if (savedEvents) {
        try {
          const parsed = JSON.parse(savedEvents);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const cleaned = parsed.map((e: any) => {
              if (e.image && typeof e.image === "string" && e.image.startsWith("data:image/")) {
                return { ...e, image: "https://iili.io/nP1Ssvp.jpg" };
              }
              return e;
            });
            setEvents(cleaned);
            localStorage.setItem("rohis_admin_events", JSON.stringify(cleaned));
          }
        } catch {}
      }

      const savedApplicants = localStorage.getItem("rohis_admin_applicants");
      if (savedApplicants) setApplicants(JSON.parse(savedApplicants));

      const savedAspirasi = localStorage.getItem("rohis_admin_aspirasi");
      if (savedAspirasi) setAspirasiList(JSON.parse(savedAspirasi));

      const savedGallery = localStorage.getItem("rohis_admin_gallery");
      if (savedGallery) setGallery(JSON.parse(savedGallery));

      const savedAnnouncement = localStorage.getItem("rohis_admin_announcement");
      if (savedAnnouncement) setAnnouncement(JSON.parse(savedAnnouncement));

      const savedCms = localStorage.getItem("rohis_home_cms");
      if (savedCms) setHomeCms(normalizeHomeCms(JSON.parse(savedCms)));

      const savedPengurus = localStorage.getItem("rohis_admin_pengurus");
      if (savedPengurus) {
        const parsedPengurus = JSON.parse(savedPengurus);
        if (parsedPengurus && typeof parsedPengurus === "object") {
          setPengurusByPeriod({ ...PENGURUS_DATA, ...parsedPengurus });
        }
      }

      const savedDivisions = localStorage.getItem("rohis_admin_divisions");
      if (savedDivisions) {
        setDivisions(normalizeDivisionsCms(JSON.parse(savedDivisions)));
      }
    } catch {}
    setIsInitialized(true);

    pullCloudSync().then((synced) => {
      if (!synced) return;
      if (!hasUserModifiedEventsRef.current && Array.isArray(synced.rohis_admin_events) && synced.rohis_admin_events.length > 0) {
        setEvents(synced.rohis_admin_events);
      }
      if (!hasUserModifiedGalleryRef.current && Array.isArray(synced.rohis_admin_gallery) && synced.rohis_admin_gallery.length > 0) {
        setGallery(synced.rohis_admin_gallery);
      }
      if (!hasUserModifiedAspirasiRef.current && Array.isArray(synced.rohis_admin_aspirasi) && synced.rohis_admin_aspirasi.length > 0) {
        setAspirasiList(synced.rohis_admin_aspirasi);
      }
      if (!hasUserModifiedAnnouncementRef.current && synced.rohis_admin_announcement) {
        setAnnouncement(synced.rohis_admin_announcement);
      }
      if (!hasUserModifiedCmsRef.current && synced.rohis_home_cms) {
        setHomeCms(normalizeHomeCms(synced.rohis_home_cms));
      }
      if (
        !hasUserModifiedPengurusRef.current &&
        synced.rohis_admin_pengurus &&
        typeof synced.rohis_admin_pengurus === "object"
      ) {
        setPengurusByPeriod({ ...PENGURUS_DATA, ...synced.rohis_admin_pengurus });
      }
      if (
        !hasUserModifiedDivisionsRef.current &&
        Array.isArray(synced.rohis_admin_divisions) &&
        synced.rohis_admin_divisions.length > 0
      ) {
        setDivisions(normalizeDivisionsCms(synced.rohis_admin_divisions));
      }
    });
  }, []);

  // Sync to local storage and Cloud Sync only after initial hydration load
  useEffect(() => {
    if (!isInitialized) return;
    try {
      localStorage.setItem("rohis_admin_events", JSON.stringify(events));
      if (hasUserModifiedEventsRef.current) {
        pushCloudSync({ rohis_admin_events: events });
      }
    } catch {}
  }, [events, isInitialized]);

  useEffect(() => {
    if (!isInitialized) return;
    try {
      localStorage.setItem("rohis_admin_applicants", JSON.stringify(applicants));
    } catch {}
  }, [applicants, isInitialized]);

  useEffect(() => {
    if (!isInitialized) return;
    try {
      localStorage.setItem("rohis_admin_aspirasi", JSON.stringify(aspirasiList));
      if (hasUserModifiedAspirasiRef.current) {
        pushCloudSync({ rohis_admin_aspirasi: aspirasiList });
      }
    } catch {}
  }, [aspirasiList, isInitialized]);

  useEffect(() => {
    if (!isInitialized) return;
    try {
      localStorage.setItem("rohis_admin_gallery", JSON.stringify(gallery));
      if (hasUserModifiedGalleryRef.current) {
        pushCloudSync({ rohis_admin_gallery: gallery });
      }
    } catch {}
  }, [gallery, isInitialized]);

  useEffect(() => {
    if (!isInitialized) return;
    try {
      localStorage.setItem("rohis_admin_announcement", JSON.stringify(announcement));
      if (hasUserModifiedAnnouncementRef.current) {
        pushCloudSync({ rohis_admin_announcement: announcement });
      }
    } catch {}
  }, [announcement, isInitialized]);

  useEffect(() => {
    if (!isInitialized) return;
    try {
      localStorage.setItem("rohis_home_cms", JSON.stringify(homeCms));
      if (hasUserModifiedCmsRef.current) {
        pushCloudSync({ rohis_home_cms: homeCms });
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("rohis_cms_updated", { detail: homeCms })
        );
        if ("BroadcastChannel" in window) {
          const bc = new BroadcastChannel("rohis_cms_channel");
          bc.postMessage(homeCms);
          bc.close();
        }
      }
    } catch {}
  }, [homeCms, isInitialized]);

  useEffect(() => {
    if (!isInitialized) return;
    try {
      localStorage.setItem("rohis_admin_pengurus", JSON.stringify(pengurusByPeriod));
      if (hasUserModifiedPengurusRef.current) {
        pushCloudSync({ rohis_admin_pengurus: pengurusByPeriod });
      }
    } catch {}
  }, [pengurusByPeriod, isInitialized]);

  const updateHomeCms = (
    updated: Partial<HomeCmsData> | ((prev: HomeCmsData) => HomeCmsData)
  ) => {
    hasUserModifiedCmsRef.current = true;
    if (typeof updated === "function") {
      setHomeCms((prev) => {
        const next = updated(prev);
        pushCloudSync({ rohis_home_cms: next });
        return next;
      });
    } else {
      setHomeCms((prev) => {
        const next = { ...prev, ...updated };
        pushCloudSync({ rohis_home_cms: next });
        return next;
      });
    }
    showToast("Konten Beranda berhasil disimpan & disinkronkan!", "success");
  };

  const resetHomeCms = () => {
    hasUserModifiedCmsRef.current = true;
    setHomeCms(DEFAULT_HOME_CMS);
    pushCloudSync({ rohis_home_cms: DEFAULT_HOME_CMS });
    try {
      localStorage.removeItem("rohis_home_cms");
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("rohis_cms_updated", { detail: DEFAULT_HOME_CMS })
        );
        if ("BroadcastChannel" in window) {
          const bc = new BroadcastChannel("rohis_cms_channel");
          bc.postMessage(DEFAULT_HOME_CMS);
          bc.close();
        }
      }
    } catch {}
    showToast("Konten Beranda di-reset ke data default awal.", "info");
  };

  const showToast = (
    message: string,
    type: "success" | "info" | "warning" = "success"
  ) => {
    const id = Date.now();
    setToast({ id, message, type });
    setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3500);
  };

  // Event actions
  const addEvent = (item: Omit<EventItem, "id" | "slug">) => {
    hasUserModifiedEventsRef.current = true;
    const id = `EVT-${Date.now().toString().slice(-4)}`;
    const slug = item.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)+/g, "");
    const newEvent: EventItem = { ...item, id, slug };
    setEvents((prev) => {
      const updated = [newEvent, ...prev];
      pushCloudSync({ rohis_admin_events: updated });
      return updated;
    });
    showToast(`Agenda "${item.title}" berhasil ditambahkan!`, "success");
  };

  const updateEvent = (id: string, updated: Partial<EventItem>) => {
    hasUserModifiedEventsRef.current = true;
    setEvents((prev) => {
      const updatedList = prev.map((e) => (e.id === id ? { ...e, ...updated } : e));
      pushCloudSync({ rohis_admin_events: updatedList });
      return updatedList;
    });
    showToast("Data agenda berhasil diperbarui.", "success");
  };

  const deleteEvent = (id: string) => {
    hasUserModifiedEventsRef.current = true;
    setEvents((prev) => {
      const updatedList = prev.filter((e) => e.id !== id);
      pushCloudSync({ rohis_admin_events: updatedList });
      return updatedList;
    });
    showToast("Agenda telah dihapus dari sistem.", "warning");
  };

  const toggleEventStatus = (id: string, status: EventItem["status"]) => {
    hasUserModifiedEventsRef.current = true;
    setEvents((prev) => {
      const updatedList = prev.map((e) => (e.id === id ? { ...e, status } : e));
      pushCloudSync({ rohis_admin_events: updatedList });
      return updatedList;
    });
    showToast(`Status agenda diubah menjadi ${status}.`, "info");
  };

  // Applicant actions
  const updateApplicantStatus = (
    id: string,
    status: "pending" | "approved" | "rejected",
    notes?: string
  ) => {
    setApplicants((prev) =>
      prev.map((a) =>
        a.id === id
          ? {
              ...a,
              status,
              adminNotes: notes ?? a.adminNotes,
            }
          : a
      )
    );
    const statusLabel =
      status === "approved"
        ? "Diterima / Disetujui"
        : status === "rejected"
        ? "Ditolak"
        : "Menunggu";
    showToast(`Status calon anggota diperbarui: ${statusLabel}`, "success");
  };

  const deleteApplicant = (id: string) => {
    setApplicants((prev) => prev.filter((a) => a.id !== id));
    showToast("Data pendaftar telah dihapus.", "warning");
  };

  // Aspirasi actions
  const replyAspirasi = (
    id: string,
    reply: string,
    status: "pending" | "in_review" | "resolved"
  ) => {
    hasUserModifiedAspirasiRef.current = true;
    const repliedAt = new Date().toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    setAspirasiList((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              adminReply: reply,
              status,
              repliedAt,
            }
          : item
      )
    );
    showToast("Tanggapan aspirasi berhasil disimpan!", "success");
  };

  const deleteAspirasi = (id: string) => {
    hasUserModifiedAspirasiRef.current = true;
    setAspirasiList((prev) => prev.filter((a) => a.id !== id));
    showToast("Aspirasi telah dihapus dari arsip.", "warning");
  };

  // Gallery actions
  const addGalleryItem = (item: Omit<GalleryItem, "id">) => {
    hasUserModifiedGalleryRef.current = true;
    const id = `GAL-${Date.now().toString().slice(-4)}`;
    const newItem = { ...item, id };
    setGallery((prev) => {
      const updated = [newItem, ...prev];
      pushCloudSync({ rohis_admin_gallery: updated });
      return updated;
    });
    showToast("Foto dokumentasi berhasil ditambahkan!", "success");
  };

  const updateGalleryItem = (id: string, updated: Partial<GalleryItem>) => {
    hasUserModifiedGalleryRef.current = true;
    setGallery((prev) => {
      const updatedList = prev.map((g) => (g.id === id ? { ...g, ...updated } : g));
      pushCloudSync({ rohis_admin_gallery: updatedList });
      return updatedList;
    });
    showToast("Foto dokumentasi berhasil diperbarui!", "success");
  };

  const deleteGalleryItem = (id: string) => {
    hasUserModifiedGalleryRef.current = true;
    setGallery((prev) => {
      const updatedList = prev.filter((g) => g.id !== id);
      pushCloudSync({ rohis_admin_gallery: updatedList });
      return updatedList;
    });
    showToast("Foto dokumentasi telah dihapus.", "warning");
  };

  // Announcement actions
  const updateAnnouncement = (updated: Partial<BroadcastAnnouncement>) => {
    hasUserModifiedAnnouncementRef.current = true;
    setAnnouncement((prev) => ({
      ...prev,
      ...updated,
      updatedAt: new Date().toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }),
    }));
    showToast("Pengumuman broadcast berhasil diperbarui!", "success");
  };

  // Pengurus / Anggota actions
  const addPengurusMember = (
    period: string,
    member: Omit<PengurusMember, "id">
  ) => {
    hasUserModifiedPengurusRef.current = true;
    const id = `MEM-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const newMember: PengurusMember = { ...member, id, period };
    setPengurusByPeriod((prev) => {
      const list = prev[period] || [];
      const updated = { ...prev, [period]: [newMember, ...list] };
      pushCloudSync({ rohis_admin_pengurus: updated });
      return updated;
    });
    showToast(`Anggota "${member.name}" berhasil ditambahkan!`, "success");
  };

  const updatePengurusMember = (
    period: string,
    id: string,
    updatedFields: Partial<PengurusMember>
  ) => {
    hasUserModifiedPengurusRef.current = true;
    setPengurusByPeriod((prev) => {
      const targetPeriod = updatedFields.period || period;
      const sourceList = prev[period] || [];
      const existing = sourceList.find((m) => m.id === id);
      if (!existing) return prev;
      const nextMember: PengurusMember = {
        ...existing,
        ...updatedFields,
        id,
        period: targetPeriod,
      };
      let nextMap: Record<string, PengurusMember[]>;
      if (targetPeriod === period) {
        nextMap = {
          ...prev,
          [period]: sourceList.map((m) => (m.id === id ? nextMember : m)),
        };
      } else {
        const targetList = prev[targetPeriod] || [];
        nextMap = {
          ...prev,
          [period]: sourceList.filter((m) => m.id !== id),
          [targetPeriod]: [nextMember, ...targetList],
        };
      }
      pushCloudSync({ rohis_admin_pengurus: nextMap });
      return nextMap;
    });
    showToast("Data anggota berhasil diperbarui!", "success");
  };

  const deletePengurusMember = (period: string, id: string) => {
    hasUserModifiedPengurusRef.current = true;
    setPengurusByPeriod((prev) => {
      const list = prev[period] || [];
      const updated = { ...prev, [period]: list.filter((m) => m.id !== id) };
      pushCloudSync({ rohis_admin_pengurus: updated });
      return updated;
    });
    showToast("Anggota telah dihapus dari daftar pengurus.", "warning");
  };

  const bulkImportPengurus = (
    period: string,
    members: Omit<PengurusMember, "id">[],
    mode: "append" | "replace"
  ) => {
    const cleanPeriod = period.trim();
    if (!cleanPeriod || members.length === 0) return;
    hasUserModifiedPengurusRef.current = true;
    const timestamp = Date.now();
    const created: PengurusMember[] = members.map((m, idx) => ({
      ...m,
      period: cleanPeriod,
      id: `imp-${timestamp}-${idx}`,
    }));

    const nextPengurusMap: Record<string, PengurusMember[]> = {
      ...pengurusByPeriod,
      [cleanPeriod]:
        mode === "replace"
          ? created
          : [...(pengurusByPeriod[cleanPeriod] || []), ...created],
    };
    setPengurusByPeriod(nextPengurusMap);

    // Jika periode yang diimpor adalah periode terbaru, otomatis sinkronkan Tim Pelaksana di Divisi & Program
    const newestPeriod = Object.keys(nextPengurusMap)
      .filter((p) => (nextPengurusMap[p] || []).length > 0)
      .sort((a, b) => b.localeCompare(a))[0];

    let syncedDivisions: DivisionCmsItem[] | null = null;
    if (newestPeriod === cleanPeriod) {
      const latestMembers = nextPengurusMap[cleanPeriod] || [];
      syncedDivisions = divisions.map((div) => {
        const key = (div.shortName || div.id).trim().toLowerCase();
        const matched = latestMembers.filter((m) => {
          const d = (m.division || "").trim().toLowerCase();
          const r = (m.role || "").trim().toLowerCase();
          return d === key || d.includes(key) || key.includes(d) || r.includes(key);
        });
        if (matched.length === 0) return div;

        const coordinators = matched
          .filter((m) => /\b(koordinator|ketua umum|ketua akhwat|ketua divisi)\b/i.test(m.role || ""))
          .slice(0, 2)
          .map((m) => (m.classGrade ? `${m.name} (${m.classGrade})` : m.name));

        return {
          ...div,
          ...(coordinators.length > 0 ? { coordinator: coordinators.join(" & ") } : {}),
          members: matched.map((m) => ({
            id: m.id,
            name: m.name,
            role: m.role || "Anggota",
            classGrade: m.classGrade || "Kelas X",
            ...(m.instagram ? { instagram: m.instagram.replace(/^@/, "") } : {}),
          })),
        };
      });
      hasUserModifiedDivisionsRef.current = true;
      setDivisions(syncedDivisions);
    }

    pushCloudSync({
      rohis_admin_pengurus: nextPengurusMap,
      ...(syncedDivisions ? { rohis_admin_divisions: syncedDivisions } : {}),
    });

    showToast(
      mode === "replace"
        ? `${created.length} anggota berhasil diimpor ke Periode ${cleanPeriod} & disinkronkan ke Divisi!`
        : `${created.length} anggota baru berhasil ditambahkan ke Periode ${cleanPeriod} & disinkronkan ke Divisi!`,
      "success"
    );
  };

  useEffect(() => {
    if (!isInitialized) return;
    try {
      localStorage.setItem("rohis_admin_divisions", JSON.stringify(divisions));
    } catch {}
  }, [divisions, isInitialized]);

  const addDivision = (item: Omit<DivisionCmsItem, "id">) => {
    hasUserModifiedDivisionsRef.current = true;
    const baseSlug = (item.shortName || item.name || "divisi")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
    const newId = `${baseSlug || "divisi"}-${Date.now().toString().slice(-4)}`;
    const newDiv: DivisionCmsItem = { ...item, id: newId };
    setDivisions((prev) => {
      const updated = [...prev, newDiv];
      pushCloudSync({ rohis_admin_divisions: updated });
      return updated;
    });
    showToast(`Divisi "${item.shortName}" berhasil ditambahkan!`, "success");
  };

  const updateDivision = (id: string, updatedFields: Partial<DivisionCmsItem>) => {
    hasUserModifiedDivisionsRef.current = true;
    setDivisions((prev) => {
      const updated = prev.map((d) => (d.id === id ? { ...d, ...updatedFields } : d));
      pushCloudSync({ rohis_admin_divisions: updated });
      return updated;
    });
    showToast("Data divisi & program kerja berhasil diperbarui!", "success");
  };

  const deleteDivision = (id: string) => {
    hasUserModifiedDivisionsRef.current = true;
    setDivisions((prev) => {
      const updated = prev.filter((d) => d.id !== id);
      pushCloudSync({ rohis_admin_divisions: updated });
      return updated;
    });
    showToast("Divisi telah dihapus.", "warning");
  };

  const resetDivisions = () => {
    hasUserModifiedDivisionsRef.current = true;
    setDivisions(DEFAULT_DIVISIONS_CMS);
    pushCloudSync({ rohis_admin_divisions: DEFAULT_DIVISIONS_CMS });
    showToast("Data divisi dikembalikan ke pengaturan awal.", "info");
  };

  return (
    <AdminContext.Provider
      value={{
        events,
        addEvent,
        updateEvent,
        deleteEvent,
        toggleEventStatus,
        applicants,
        updateApplicantStatus,
        deleteApplicant,
        aspirasiList,
        replyAspirasi,
        deleteAspirasi,
        gallery,
        addGalleryItem,
        updateGalleryItem,
        deleteGalleryItem,
        announcement,
        updateAnnouncement,
        homeCms,
        updateHomeCms,
        resetHomeCms,
        pengurusByPeriod,
        addPengurusMember,
        updatePengurusMember,
        deletePengurusMember,
        bulkImportPengurus,
        divisions,
        addDivision,
        updateDivision,
        deleteDivision,
        resetDivisions,
        searchQuery,
        setSearchQuery,
        toast,
        showToast,
      }}
    >
      {children}
    </AdminContext.Provider>
  );
}

export function useAdmin() {
  const context = useContext(AdminContext);
  if (!context) {
    throw new Error("useAdmin must be used within an AdminProvider");
  }
  return context;
}
