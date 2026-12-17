"use client";

import React, { useState, useEffect } from "react";
import Image from "next/image";
import {
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  Info,
  ShieldCheck,
} from "lucide-react";
import { AdminProvider } from "@/context/AdminContext";
import AdminSidebar from "@/components/admin/AdminSidebar";
import AdminTopbar from "@/components/admin/AdminTopbar";
import AdminToast from "@/components/admin/AdminToast";
import { usePublicSiteUrl } from "@/hooks/usePublicSiteUrl";
import {
  isAdminAuthenticated,
  loginWithServerAuth,
  fetchSessionStatus,
  logoutAdmin,
  GOOGLE_CALLBACK_MESSAGES,
} from "@/lib/adminAuth";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [googleVerificationRequired, setGoogleVerificationRequired] =
    useState(false);

  const publicSiteUrl = usePublicSiteUrl();

  // Login Gate State
  const [username, setUsername] = useState("rohissmapa");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  useEffect(() => {
    // Jika dibuka dari domain publik, alihkan ke beranda publik
    if (typeof window !== "undefined") {
      const host = window.location.hostname.toLowerCase();
      if (
        host.includes("rohis-sman4pwt.web.id") ||
        host.includes("rohis-banyumas.web.id")
      ) {
        window.location.replace(window.location.origin + "/");
        return;
      }

      // Tangkap status callback Verifikasi Email Google (?google=...) setara PERPUS
      const currentUrl = new URL(window.location.href);
      const googleStatus = currentUrl.searchParams.get("google");
      if (googleStatus) {
        if (Object.hasOwn(GOOGLE_CALLBACK_MESSAGES, googleStatus)) {
          setErrorMsg(GOOGLE_CALLBACK_MESSAGES[googleStatus]);
        }
        currentUrl.searchParams.delete("google");
        window.history.replaceState(
          window.history.state,
          "",
          currentUrl.toString()
        );
      }
    }

    queueMicrotask(() => {
      setMounted(true);
      setAuthenticated(isAdminAuthenticated());

      fetchSessionStatus().then((status) => {
        setAuthenticated(status.authenticated);
        setGoogleVerificationRequired(status.googleVerificationRequired);
      });
    });

    const syncAuth = () => {
      setAuthenticated(isAdminAuthenticated());
    };

    window.addEventListener("rohis_admin_auth_changed", syncAuth);
    window.addEventListener("storage", syncAuth);
    return () => {
      window.removeEventListener("rohis_admin_auth_changed", syncAuth);
      window.removeEventListener("storage", syncAuth);
    };
  }, []);

  // Auto-logout 30 menit tanpa aktivitas + verifikasi ulang sesi saat tab kembali aktif (setara PERPUS)
  useEffect(() => {
    if (!authenticated || typeof window === "undefined") return;
    let timer: ReturnType<typeof setTimeout>;
    const IDLE_LIMIT_MS = 30 * 60 * 1000;

    const resetIdleTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        logoutAdmin();
        setAuthenticated(false);
        setNoticeMsg(
          "Sesi Anda otomatis dikunci karena tidak ada aktivitas selama 30 menit."
        );
      }, IDLE_LIMIT_MS);
    };

    const onVisibilityVerify = async () => {
      if (document.hidden) return;
      resetIdleTimer();
      const status = await fetchSessionStatus();
      if (!status.authenticated) {
        setAuthenticated(false);
        setNoticeMsg("Sesi Anda telah berakhir. Silakan masuk kembali.");
      }
    };

    const events = ["mousedown", "keydown", "touchstart", "scroll"];
    events.forEach((ev) =>
      window.addEventListener(ev, resetIdleTimer, { passive: true })
    );
    document.addEventListener("visibilitychange", onVisibilityVerify);
    resetIdleTimer();

    return () => {
      clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetIdleTimer));
      document.removeEventListener("visibilitychange", onVisibilityVerify);
    };
  }, [authenticated]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setNoticeMsg(null);
    setIsVerifying(true);

    const res = await loginWithServerAuth(username, password, rememberMe);
    if (res.ok) {
      if (res.googleUrl) {
        setNoticeMsg("Kata sandi benar. Mengarahkan ke verifikasi email Google...");
        window.location.assign(res.googleUrl);
        return;
      }
      setAuthenticated(true);
      setPassword("");
      const status = await fetchSessionStatus();
      setGoogleVerificationRequired(status.googleVerificationRequired);
    } else {
      setErrorMsg(
        res.error || "Nama pengguna atau kata sandi tidak sesuai!"
      );
    }
    setIsVerifying(false);
  };

  if (!mounted) {
    return (
      <div className="admin-clay3d min-h-screen bg-[#edf4f0] flex items-center justify-center text-slate-500 text-xs font-semibold">
        Memeriksa sesi login admin...
      </div>
    );
  }

  // ── LOGIN PAGE (SETARA SISTEM KEAMANAN 2 LANGKAH PERPUS) ──
  if (!authenticated) {
    return (
      <div className="admin-clay3d min-h-screen bg-[#edf4f0] flex items-center justify-center p-4">
        <div className="admin-login-card w-full max-w-md admin-surface bg-white rounded-3xl p-8 sm:p-10 shadow-sm border border-slate-200/80">
          {/* Logo */}
          <div className="flex justify-center mb-6">
            <div className="admin-login-logo relative w-28 h-24">
              <Image
                src="/images/logo-transparent.png"
                alt="Logo ROHIS SMAPA"
                fill
                sizes="112px"
                className="object-contain"
                priority
              />
            </div>
          </div>

          {/* Heading */}
          <div className="flex items-center gap-3 mb-2">
            <div className="admin-icon w-9 h-9 rounded-xl bg-[#d7f0e3] text-[#006d44] flex items-center justify-center shrink-0">
              <Lock size={18} />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 leading-tight">
                Masuk Panel Admin
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Kelola konten dan kegiatan Rohis SMAPA.
              </p>
            </div>
          </div>

          {googleVerificationRequired && (
            <div className="mt-4 p-3 rounded-xl bg-[#d7f0e3]/65 border border-[#006d44]/20 text-[#123e28] text-xs font-medium flex items-start gap-2.5 leading-relaxed">
              <ShieldCheck size={16} className="text-[#006d44] shrink-0 mt-0.5" />
              <span>
                <strong>Verifikasi 2 Langkah Aktif:</strong> Setelah kata sandi portal benar, pilih akun email Google yang sudah didaftarkan untuk akun Anda.
              </span>
            </div>
          )}

          {noticeMsg && !errorMsg && (
            <div
              role="status"
              className="mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium flex items-center gap-2"
            >
              <Info size={15} className="shrink-0 text-emerald-700" />
              <span>{noticeMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-start gap-2 leading-relaxed"
            >
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Login Form */}
          <form onSubmit={handleLoginSubmit} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Nama Pengguna
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                pattern="[a-zA-Z0-9._-]{3,40}"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="rohissmapa"
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 bg-[#f8faf9] text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#007a4d] focus:bg-white transition-all font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Kata Sandi
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  className="w-full px-4 py-2.5 pr-10 rounded-xl border border-slate-200 bg-[#f8faf9] text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#007a4d] focus:bg-white transition-all font-medium"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label={
                    showPassword
                      ? "Sembunyikan kata sandi"
                      : "Tampilkan kata sandi"
                  }
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div className="flex items-center">
              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-slate-300 text-[#007a4d] focus:ring-[#007a4d]"
                />
                <span>Ingat sesi di perangkat ini (12 jam)</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={isVerifying}
              className="w-full py-3 px-4 rounded-xl bg-[#007a4d] hover:bg-[#006841] text-white font-semibold text-sm transition-all shadow-sm cursor-pointer disabled:opacity-60"
            >
              {isVerifying
                ? "Memverifikasi..."
                : googleVerificationRequired
                ? "Lanjut Verifikasi Google"
                : "Masuk ke Dashboard"}
            </button>
          </form>

          {/* Back to Public Web */}
          <div className="mt-5 text-center">
            <a
              href={publicSiteUrl}
              className="text-xs font-semibold text-[#007a4d] hover:underline"
            >
              Kembali ke Website Publik
            </a>
          </div>
        </div>
      </div>
    );
  }

  // ── AUTHENTICATED ADMIN LAYOUT ──
  return (
    <AdminProvider>
      <div className="admin-clay3d min-h-screen bg-[#edf4f0] text-slate-800">
        {/* Sidebar */}
        <AdminSidebar />

        {/* Main Content Area */}
        <div className="lg:pl-72 flex flex-col min-h-screen">
          <AdminTopbar />

          <main className="admin-main flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
            {children}
          </main>
        </div>

        <AdminToast />
      </div>
    </AdminProvider>
  );
}
