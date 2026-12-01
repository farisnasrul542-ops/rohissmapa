"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  ChevronDown,
  Home,
  LogOut,
  Settings,
} from "lucide-react";
import { logoutAdmin, getStoredAdminUsername } from "@/lib/adminAuth";

interface AdminTopbarProps {
  onOpenAccountModal: () => void;
}

export default function AdminTopbar({
  onOpenAccountModal,
}: AdminTopbarProps) {
  const pathname = usePathname();
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [adminUsername, setAdminUsername] = useState("admin");
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const syncUsername = () => setAdminUsername(getStoredAdminUsername());
    queueMicrotask(syncUsername);
    window.addEventListener("storage", syncUsername);
    window.addEventListener("rohis_admin_auth_changed", syncUsername);

    const handleClickOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setProfileDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("storage", syncUsername);
      window.removeEventListener("rohis_admin_auth_changed", syncUsername);
    };
  }, []);

  const getBreadcrumb = () => {
    switch (pathname) {
      case "/admin":
        return { parent: null, current: "Dashboard" };
      case "/admin/content/home":
        return { parent: "Panel Admin", current: "Editor Beranda" };
      case "/admin/agenda":
        return { parent: "Panel Admin", current: "Manajemen Agenda" };
      case "/admin/galeri":
        return { parent: "Panel Admin", current: "Dokumentasi & Galeri" };
      case "/admin/pengumuman":
        return { parent: "Panel Admin", current: "Pengumuman & Pembina" };
      default:
        return { parent: "Panel Admin", current: "Admin SMAPA" };
    }
  };

  const breadcrumb = getBreadcrumb();

  return (
    <header className="admin-topbar sticky z-30 backdrop-blur-md flex items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <Link href="/admin" className="flex min-w-0 items-center gap-2.5 rounded-xl lg:hidden">
          <span className="admin-icon grid size-8 shrink-0 place-items-center rounded-[10px]">
            <Image src="/images/logo-transparent.png" alt="" width={24} height={24} className="size-6 object-contain" />
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-xs font-extrabold">ROHIS SMAPA</span>
            <span className="block truncate text-[11px] text-slate-500">Panel Admin</span>
          </span>
        </Link>

        <nav aria-label="Breadcrumb" className="hidden items-center gap-2 text-xs font-medium text-slate-500 lg:flex">
          <Link
            href="/admin"
            className="flex items-center gap-1.5 hover:text-slate-800 transition-colors"
          >
            <Home size={15} className="text-slate-500" />
            <span className="hidden sm:inline">Dashboard</span>
          </Link>

          {breadcrumb.parent && (
            <>
              <span className="text-slate-300">/</span>
              <span className="text-slate-600 hidden sm:inline">{breadcrumb.parent}</span>
            </>
          )}

          {breadcrumb.current !== "Dashboard" && (
            <>
              <span className="text-slate-300">/</span>
              <span className="font-semibold text-slate-800">
                {breadcrumb.current}
              </span>
            </>
          )}
        </nav>
      </div>

      <div className="flex items-center gap-3">
        {/* User Profile Dropdown */}
        <div className="relative" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
            aria-expanded={profileDropdownOpen}
            aria-controls="admin-profile-dropdown"
            aria-label={`Menu akun ${adminUsername}`}
            onKeyDown={(event) => {
              if (event.key === "Escape") setProfileDropdownOpen(false);
            }}
            className="flex min-h-11 min-w-11 items-center justify-center gap-2.5 rounded-xl border border-transparent p-1 transition-colors hover:border-slate-200/60 hover:bg-slate-100 lg:px-2.5 lg:py-1.5"
          >
            <div aria-hidden="true" className="admin-avatar size-8 lg:size-9 rounded-full flex items-center justify-center shrink-0 font-bold text-sm text-[#087a53]">
              {adminUsername.charAt(0).toUpperCase()}
            </div>
            <div className="text-left hidden lg:block">
              <span className="block text-xs font-semibold text-slate-800 leading-tight">
                {adminUsername}
              </span>
              <span className="block text-[10.5px] text-slate-400 font-medium">
                Administrator
              </span>
            </div>
            <ChevronDown size={14} className="text-slate-400 hidden lg:block" />
          </button>

          {profileDropdownOpen && (
            <div id="admin-profile-dropdown" onKeyDown={(event) => {
              if (event.key === "Escape") {
                setProfileDropdownOpen(false);
                dropdownRef.current?.querySelector("button")?.focus();
              }
            }} className="admin-dropdown absolute right-0 mt-3 w-52 rounded-2xl bg-white py-1.5 z-40">
              <div className="px-4 py-2 border-b border-slate-100">
                <p className="text-xs font-bold text-slate-800">
                  {adminUsername}
                </p>
                <p className="text-[11px] text-slate-400">
                  Administrator &bull; ROHIS SMAPA
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setProfileDropdownOpen(false);
                  onOpenAccountModal();
                }}
                className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer text-left"
              >
                <Settings size={14} className="text-slate-400" />
                <span>Pengaturan Akun</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setProfileDropdownOpen(false);
                  logoutAdmin();
                }}
                className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer text-left"
              >
                <LogOut size={14} className="text-rose-400" />
                <span>Keluar</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
