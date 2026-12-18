"use client";

import AdminHorizontalScroll from "./AdminHorizontalScroll";
import styles from "./AdminFilterStrip.module.css";

type Props<T extends string> = {
  items: { value: T; label: string; count?: number }[];
  active: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
};

export default function AdminFilterStrip<T extends string>({ items, active, onChange, label, className = "" }: Props<T>) {
  return (
    <AdminHorizontalScroll label={label} className={`${styles.shell} ${className}`} contentClassName={styles.items} variant="tabs">
      {items.map(({ value, label: text, count }) => (
        <button key={value} type="button" className={styles.chip} aria-pressed={active === value} onClick={() => onChange(value)}>
          {text}{count !== undefined && <span className={styles.count}>({count})</span>}
        </button>
      ))}
    </AdminHorizontalScroll>
  );
}
