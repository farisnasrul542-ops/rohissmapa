"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import Lenis from "lenis";

const SMOOTH_EASE = (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t));

export default function SmoothScroll({
  children,
}: {
  children: React.ReactNode;
}) {
  const lenisRef = useRef<Lenis | null>(null);
  const pathname = usePathname();
  const isAdminRoute =
    pathname === "/login" ||
    pathname === "/admin" ||
    pathname.startsWith("/admin/");

  useEffect(() => {
    if (typeof window === "undefined") return;

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    const isCoarsePointer = window.matchMedia("(pointer: coarse)").matches;

    if (prefersReducedMotion || isAdminRoute) {
      return;
    }

    // Smooth anchor click interceptor (works for both desktop Lenis & mobile native smooth scroll)
    const handleAnchorClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const anchor = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor) return;

      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref === "#") return;

      let targetHash = "";
      if (rawHref.startsWith("#")) {
        targetHash = rawHref;
      } else {
        try {
          const url = new URL(rawHref, window.location.origin);
          if (
            url.origin === window.location.origin &&
            url.pathname.replace(/\/$/, "") === window.location.pathname.replace(/\/$/, "") &&
            url.hash
          ) {
            targetHash = url.hash;
          }
        } catch {
          return;
        }
      }

      if (!targetHash) return;
      const targetEl = document.querySelector<HTMLElement>(targetHash);
      if (!targetEl) return;

      e.preventDefault();
      window.history.pushState(null, "", targetHash);

      if (lenisRef.current) {
        lenisRef.current.scrollTo(targetEl, {
          offset: -96,
          duration: 1.25,
          easing: SMOOTH_EASE,
        });
      } else {
        const top =
          targetEl.getBoundingClientRect().top + window.scrollY - 96;
        window.scrollTo({ top, behavior: "smooth" });
      }
    };

    document.addEventListener("click", handleAnchorClick);

    // On mobile/touch, keep native momentum scroll untouched while keeping smooth anchor scrolling
    if (isCoarsePointer) {
      return () => {
        document.removeEventListener("click", handleAnchorClick);
      };
    }

    const lenis = new Lenis({
      lerp: 0.085,
      duration: 1.18,
      easing: SMOOTH_EASE,
      orientation: "vertical",
      gestureOrientation: "vertical",
      smoothWheel: true,
      wheelMultiplier: 0.92,
      touchMultiplier: 1.0,
      infinite: false,
      autoRaf: false,
    });

    lenisRef.current = lenis;

    let rafId: number;
    function raf(time: number) {
      lenis.raf(time);
      rafId = requestAnimationFrame(raf);
    }

    rafId = requestAnimationFrame(raf);

    return () => {
      document.removeEventListener("click", handleAnchorClick);
      cancelAnimationFrame(rafId);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [isAdminRoute]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash) {
      const targetEl = document.querySelector<HTMLElement>(window.location.hash);
      if (targetEl) {
        setTimeout(() => {
          if (lenisRef.current) {
            lenisRef.current.scrollTo(targetEl, {
              offset: -96,
              duration: 1.15,
              easing: SMOOTH_EASE,
            });
          } else {
            const top =
              targetEl.getBoundingClientRect().top + window.scrollY - 96;
            window.scrollTo({ top, behavior: "smooth" });
          }
        }, 60);
      }
      return;
    }
    if (lenisRef.current) {
      lenisRef.current.scrollTo(0, { immediate: true });
    } else {
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    }
  }, [pathname]);

  return <>{children}</>;
}
