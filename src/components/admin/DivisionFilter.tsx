"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import styles from "./DivisionFilter.module.css";

type DivisionFilterProps = {
  items: { label: string; count: number }[];
  active: string;
  onChange: (division: string) => void;
};

export default function DivisionFilter({ items, active, onChange }: DivisionFilterProps) {
  const shellRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ overflow: false, left: false, right: false });

  useEffect(() => {
    const shell = shellRef.current;
    const viewport = viewportRef.current;
    const track = trackRef.current;
    if (!shell || !viewport || !track) return;

    const update = () => {
      // Compare with the full inner shell so the controls cannot create their own overflow.
      const padding = getComputedStyle(shell);
      const available = shell.clientWidth - parseFloat(padding.paddingLeft) - parseFloat(padding.paddingRight);
      const overflow = track.scrollWidth - available > 1;
      const left = overflow && viewport.scrollLeft > 2;
      const right = overflow && viewport.scrollWidth - viewport.clientWidth - viewport.scrollLeft > 2;
      setEdges((previous) =>
        previous.overflow === overflow && previous.left === left && previous.right === right
          ? previous
          : { overflow, left, right }
      );
    };

    const observer = new ResizeObserver(update);
    observer.observe(shell);
    observer.observe(viewport);
    observer.observe(track);
    viewport.addEventListener("scroll", update, { passive: true });
    update();

    return () => {
      observer.disconnect();
      viewport.removeEventListener("scroll", update);
    };
  }, []);

  function move(direction: -1 | 1) {
    const viewport = viewportRef.current;
    if (!viewport) return;
    viewport.scrollBy({
      left: direction * Math.max(100, viewport.clientWidth * 0.8),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  }

  return (
    <div ref={shellRef} className={styles.shell} data-overflow={edges.overflow} role="group" aria-label="Filter divisi pengurus">
      <button
        type="button"
        className={styles.arrow}
        aria-label="Geser divisi ke kiri"
        onClick={() => move(-1)}
        disabled={!edges.left}
      >
        <ChevronLeft size={17} strokeWidth={2.25} aria-hidden="true" />
      </button>

      <div className={styles.window} data-left={edges.left} data-right={edges.right}>
        <div ref={viewportRef} className={styles.viewport}>
          <div ref={trackRef} className={styles.track}>
            {items.map(({ label, count }) => (
              <button
                key={label}
                type="button"
                aria-pressed={active === label}
                className={styles.chip}
                onClick={() => onChange(label)}
              >
                <span>{label}</span>
                <span className={styles.count}>({count})</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <button
        type="button"
        className={styles.arrow}
        aria-label="Geser divisi ke kanan"
        onClick={() => move(1)}
        disabled={!edges.right}
      >
        <ChevronRight size={17} strokeWidth={2.25} aria-hidden="true" />
      </button>
    </div>
  );
}
