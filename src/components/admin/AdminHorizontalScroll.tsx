"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import styles from "./AdminHorizontalScroll.module.css";

type Props = {
  children: ReactNode;
  label: string;
  className?: string;
  contentClassName?: string;
  variant?: "tabs" | "table";
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function readMetrics(viewport: HTMLDivElement) {
  const max = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
  const position = clamp(viewport.scrollLeft, 0, max);
  return {
    max,
    position,
    thumb: clamp(viewport.clientWidth / Math.max(1, viewport.scrollWidth) * 100, 4, 100),
  };
}

export default function AdminHorizontalScroll({ children, label, className = "", contentClassName = "", variant = "table" }: Props) {
  const id = useId();
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const dragOffset = useRef<number | null>(null);
  const [metrics, setMetrics] = useState({ max: 0, position: 0, thumb: 100 });

  useEffect(() => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    if (!viewport || !content) return;

    const update = () => {
      const next = readMetrics(viewport);
      setMetrics((previous) => previous.max === next.max && previous.position === next.position && previous.thumb === next.thumb ? previous : next);
    };

    const resize = new ResizeObserver(update);
    const observeChildren = () => {
      resize.disconnect();
      resize.observe(viewport);
      resize.observe(content);
      for (const child of content.children) resize.observe(child);
      update();
    };
    const mutation = new MutationObserver(observeChildren);
    mutation.observe(content, { childList: true, subtree: true, characterData: true });
    viewport.addEventListener("scroll", update, { passive: true });
    observeChildren();

    return () => {
      resize.disconnect();
      mutation.disconnect();
      viewport.removeEventListener("scroll", update);
    };
  }, []);

  const overflow = metrics.max > 1;
  const progress = overflow ? metrics.position / metrics.max : 0;

  function scrollTo(position: number) {
    const viewport = viewportRef.current;
    if (!viewport) return;
    viewport.scrollTo({ left: clamp(position, 0, viewport.scrollWidth - viewport.clientWidth), behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }

  function move(direction: -1 | 1) {
    const viewport = viewportRef.current;
    if (viewport) scrollTo(viewport.scrollLeft + direction * Math.max(80, viewport.clientWidth * 0.72));
  }

  function dragTo(clientX: number) {
    const rail = railRef.current;
    const viewport = viewportRef.current;
    const thumb = thumbRef.current;
    if (!rail || !viewport || !thumb || dragOffset.current === null) return;
    const rect = rail.getBoundingClientRect();
    const travel = rect.width - thumb.getBoundingClientRect().width;
    if (travel <= 0) return;
    const fraction = clamp((clientX - rect.left - dragOffset.current) / travel, 0, 1);
    viewport.scrollLeft = fraction * (viewport.scrollWidth - viewport.clientWidth);
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !thumbRef.current) return;
    const thumb = thumbRef.current.getBoundingClientRect();
    dragOffset.current = event.clientX >= thumb.left && event.clientX <= thumb.right ? event.clientX - thumb.left : thumb.width / 2;
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    dragTo(event.clientX);
    event.preventDefault();
  }

  function keyboardScroll(event: KeyboardEvent<HTMLDivElement>) {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const current = viewport.scrollLeft;
    const page = viewport.clientWidth * 0.8;
    const targets: Record<string, number> = { ArrowLeft: current - 44, ArrowRight: current + 44, PageUp: current - page, PageDown: current + page, Home: 0, End: metrics.max };
    if (event.key in targets) {
      event.preventDefault();
      scrollTo(targets[event.key]);
    }
  }

  return (
    <div className={`${styles.shell} ${variant === "table" ? styles.table : ""} ${className}`}>
      <div id={id} ref={viewportRef} className={styles.viewport} role="region" aria-label={label} tabIndex={overflow ? 0 : undefined} data-lenis-prevent>
        <div ref={contentRef} className={`${styles.content} ${contentClassName}`}>
          {children}
        </div>
      </div>

      {overflow && (
        <div className={styles.controls}>
          <button type="button" className={styles.arrow} aria-label={`Geser ${label} ke kiri`} disabled={metrics.position <= 1} onClick={() => move(-1)}>
            <ChevronLeft size={17} strokeWidth={2.3} aria-hidden="true" />
          </button>
          <div
            ref={railRef}
            className={styles.rail}
            role="scrollbar"
            aria-label={`Posisi geser ${label}`}
            aria-controls={id}
            aria-orientation="horizontal"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            tabIndex={0}
            onPointerDown={startDrag}
            onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) dragTo(event.clientX); }}
            onLostPointerCapture={() => { dragOffset.current = null; }}
            onKeyDown={keyboardScroll}
          >
            <span className={styles.track} aria-hidden="true" />
            <span ref={thumbRef} className={styles.thumb} aria-hidden="true" style={{ width: `${metrics.thumb}%`, left: `${progress * (100 - metrics.thumb)}%` }} />
          </div>
          <button type="button" className={styles.arrow} aria-label={`Geser ${label} ke kanan`} disabled={metrics.max - metrics.position <= 1} onClick={() => move(1)}>
            <ChevronRight size={17} strokeWidth={2.3} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
