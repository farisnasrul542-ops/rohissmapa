"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  X,
  ShieldCheck,
  Mail,
  User,
  Lock,
  Eye,
  EyeOff,
  Plus,
  Trash2,
  AlertCircle,
  Loader2,
  CheckCircle2,
} from "lucide-react";
import {
  fetchSessionStatus,
  getStoredAdminUsername,
  getStoredAdminGoogleEmail,
  changeAdminCredentialsWithServer,
} from "@/lib/adminAuth";
import { useAdmin } from "@/context/AdminContext";
import { useAdminOverlay } from "@/hooks/useAdminOverlay";

interface AdminAccountModalProps {
  open: boolean;
  onClose: () => void;
}

function parseEmailList(raw: string): string[] {
  return raw
    .split(/[\s,;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter((e, idx, arr) => e.length > 0 && arr.indexOf(e) === idx);
}

export default function AdminAccountModal({
  open,
  onClose,
}: AdminAccountModalProps) {
  const { showToast } = useAdmin();
  const dialogRef = useRef<HTMLDivElement>(null);

  const [loadingStatus, setLoadingStatus] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [username, setUsername] = useState("");
  const [emails, setEmails] = useState<string[]>([]);
  const [newEmailInput, setNewEmailInput] = useState("");
  const [requireGoogle, setRequireGoogle] = useState(true);
  const [googleConfigured, setGoogleConfigured] = useState(true);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);

  useAdminOverlay(open, dialogRef, onClose);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setNewEmailInput("");
    setUsername(getStoredAdminUsername());
    setEmails(parseEmailList(getStoredAdminGoogleEmail()));

    setLoadingStatus(true);
    fetchSessionStatus()
      .then((status) => {
        if (status.username) setUsername(status.username);
        if (typeof status.googleEmail === "string") {
          setEmails(parseEmailList(status.googleEmail));
        }
        setRequireGoogle(Boolean(status.requireGoogleVerification));
        setGoogleConfigured(Boolean(status.googleConfigured));
      })
      .catch(() => {})
      .finally(() => setLoadingStatus(false));
  }, [open]);

  if (!open) return null;

  const handleAddEmail = () => {
    const candidate = newEmailInput.trim().toLowerCase();
    if (!candidate) return;
    if (!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(candidate)) {
      setErrorMsg(`Format email tidak valid: ${candidate}`);
      return;
    }
    if (emails.includes(candidate)) {
      setErrorMsg("Email tersebut sudah ada di daftar.");
      return;
    }
    if (emails.length >= 5) {
      setErrorMsg("Maksimal 5 email Google yang dapat didaftarkan.");
      return;
    }
    setErrorMsg(null);
    setEmails((prev) => [...prev, candidate]);
    setNewEmailInput("");
  };

  const handleRemoveEmail = (target: string) => {
    setErrorMsg(null);
    setEmails((prev) => prev.filter((e) => e !== target));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    // Include email still typed in input box if user forgot to click "Tambah"
    let finalEmails = [...emails];
    if (newEmailInput.trim()) {
      const extra = newEmailInput.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(extra)) {
        setErrorMsg(`Format email tidak valid: ${extra}`);
        return;
      }
      if (!finalEmails.includes(extra)) {
        if (finalEmails.length >= 5) {
          setErrorMsg("Maksimal 5 email Google yang dapat didaftarkan.");
          return;
        }
        finalEmails.push(extra);
      }
    }

    const cleanUser = username.trim().toLowerCase();
    if (!/^[a-zA-Z0-9._-]{3,40}$/.test(cleanUser)) {
      setErrorMsg(
        "Username harus 3–40 karakter (huruf, angka, titik, garis bawah, atau tanda hubung)."
      );
      return;
    }

    if (requireGoogle && finalEmails.length === 0) {
      setErrorMsg(
        "Tambahkan minimal 1 Email Google atau matikan verifikasi Google 2 langkah."
      );
      return;
    }

    if (!currentPassword) {
      setErrorMsg("Masukkan kata sandi saat ini untuk konfirmasi perubahan.");
      return;
    }

    if (newPassword) {
      if (newPassword.length < 12 || newPassword.length > 128) {
        setErrorMsg("Kata sandi baru harus 12–128 karakter.");
        return;
      }
      if (newPassword !== confirmPassword) {
        setErrorMsg("Konfirmasi kata sandi baru tidak cocok.");
        return;
      }
      if (newPassword === currentPassword) {
        setErrorMsg("Kata sandi baru harus berbeda dari kata sandi saat ini.");
        return;
      }
    }

    setSaving(true);
    try {
      const res = await changeAdminCredentialsWithServer(
        currentPassword,
        newPassword,
        cleanUser,
        finalEmails.join(", "),
        requireGoogle
      );
      if (res.ok) {
        showToast(
          res.message || "Pengaturan akun, email & kata sandi berhasil disimpan!",
          "success"
        );
        onClose();
      } else {
        setErrorMsg(res.error || "Gagal menyimpan perubahan kredensial.");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/45 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Pengaturan Akun, Email & Kata Sandi Admin"
        tabIndex={-1}
        className="admin-dialog admin-surface bg-white rounded-3xl w-full max-w-lg border border-slate-200/80 shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="admin-icon size-10 rounded-xl flex items-center justify-center shrink-0">
              <ShieldCheck size={19} />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Pengaturan Akun &amp; Email Admin
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Kelola email Google terdaftar, username, dan kata sandi login.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Tutup pengaturan akun"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          className="flex flex-col flex-1 min-h-0"
        >
          <div
            className="p-5 space-y-4 overflow-y-auto flex-1 custom-scrollbar"
            data-lenis-prevent
          >
            {loadingStatus && (
              <div className="flex items-center gap-2 text-xs text-slate-500 bg-slate-50 rounded-xl px-3 py-2">
                <Loader2 size={14} className="animate-spin text-[#087a53]" />
                <span>Memuat data akun dari server...</span>
              </div>
            )}

            {errorMsg && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-700">
                <AlertCircle size={15} className="shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* 1. Username */}
            <div>
              <label
                htmlFor="admin-acc-username"
                className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5"
              >
                <User size={13} className="text-[#087a53]" />
                <span>Username Login</span>
              </label>
              <input
                id="admin-acc-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="rohissmapa"
                autoComplete="username"
                required
                className="w-full px-3.5 py-2.5 text-xs"
              />
            </div>

            {/* 2. Daftar Email Google (maks 5) */}
            <div className="rounded-2xl bg-[#f5faf7] border border-slate-200/80 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="admin-acc-new-email"
                  className="flex items-center gap-1.5 text-xs font-bold text-slate-700"
                >
                  <Mail size={13} className="text-[#087a53]" />
                  <span>Email Google Admin ({emails.length}/5)</span>
                </label>
                {googleConfigured && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={requireGoogle}
                      onChange={(e) => setRequireGoogle(e.target.checked)}
                      className="rounded accent-[#087a53]"
                    />
                    <span>Wajib Verifikasi 2 Langkah</span>
                  </label>
                )}
              </div>

              {/* Active Email Chips */}
              {emails.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {emails.map((email) => (
                    <span
                      key={email}
                      className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full bg-white border border-[#cce4d6] text-[11px] font-semibold text-[#153e29]"
                    >
                      <CheckCircle2 size={12} className="text-[#087a53] shrink-0" />
                      <span className="max-w-[210px] truncate">{email}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveEmail(email)}
                        aria-label={`Hapus email ${email}`}
                        className="p-0.5 rounded-full text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-slate-400">
                  Belum ada email Google terdaftar.
                </p>
              )}

              {/* Add New Email Input */}
              {emails.length < 5 && (
                <div className="flex items-center gap-2">
                  <input
                    id="admin-acc-new-email"
                    type="email"
                    value={newEmailInput}
                    onChange={(e) => setNewEmailInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddEmail();
                      }
                    }}
                    placeholder="Tambah email Gmail baru (mis. ketua@gmail.com)"
                    className="flex-1 px-3 py-2 text-xs !min-h-[38px]"
                  />
                  <button
                    type="button"
                    onClick={handleAddEmail}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#d7f0e3] hover:bg-[#c5ead6] text-[#006d44] text-xs font-bold cursor-pointer shrink-0"
                  >
                    <Plus size={14} />
                    <span>Tambah</span>
                  </button>
                </div>
              )}
            </div>

            {/* 3. Ubah Kata Sandi (Opsional) */}
            <div className="space-y-2.5 pt-1">
              <p className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <Lock size={13} className="text-[#087a53]" />
                <span>
                  Ubah Kata Sandi{" "}
                  <span className="font-normal text-slate-400">
                    (opsional, min. 12 karakter)
                  </span>
                </span>
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="relative">
                  <input
                    type={showNewPw ? "text" : "password"}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Kata sandi baru (opsional)"
                    autoComplete="new-password"
                    className="w-full px-3.5 py-2.5 pr-9 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPw((v) => !v)}
                    aria-label="Tampilkan kata sandi baru"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showNewPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                <input
                  type={showNewPw ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi kata sandi baru"
                  autoComplete="new-password"
                  className="w-full px-3.5 py-2.5 text-xs"
                />
              </div>
            </div>

            {/* 4. Konfirmasi Kata Sandi Saat Ini (Wajib) */}
            <div className="rounded-2xl bg-amber-50/70 border border-amber-200/80 p-3.5">
              <label
                htmlFor="admin-acc-current-pw"
                className="block text-xs font-bold text-amber-950 mb-1.5"
              >
                Kata Sandi Saat Ini <span className="text-rose-600">*</span>
              </label>
              <div className="relative">
                <input
                  id="admin-acc-current-pw"
                  type={showCurrentPw ? "text" : "password"}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Wajib diisi untuk verifikasi keamanan"
                  autoComplete="current-password"
                  required
                  className="w-full px-3.5 py-2.5 pr-9 text-xs bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPw((v) => !v)}
                  aria-label="Tampilkan kata sandi saat ini"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showCurrentPw ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <p className="text-[10.5px] text-amber-900/75 mt-1.5">
                Menyimpan perubahan akan otomatis mengakhiri sesi login di perangkat lain.
              </p>
            </div>
          </div>

          {/* Footer */}
          <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0 bg-[#f9fcfa]">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="admin-button px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#007a4d] hover:bg-[#006841] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              {saving && <Loader2 size={14} className="animate-spin" />}
              <span>{saving ? "Menyimpan..." : "Simpan Pengaturan"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
