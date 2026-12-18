"use client";

import { motion, useMotionValue, useReducedMotion, useSpring } from "framer-motion";
import type { PointerEvent, ReactNode } from "react";

/** Only the photograph tilts: surrounding copy stays still and readable. */
export default function ClayTilt({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const reducedMotion = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const s = useMotionValue(1);

  const rotateX = useSpring(x, { stiffness: 150, damping: 22, mass: 0.6 });
  const rotateY = useSpring(y, { stiffness: 150, damping: 22, mass: 0.6 });
  const scale = useSpring(s, { stiffness: 180, damping: 24, mass: 0.5 });

  const reset = () => {
    x.set(0);
    y.set(0);
    s.set(1);
  };

  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (
      reducedMotion ||
      event.pointerType !== "mouse" ||
      !window.matchMedia("(hover: hover) and (pointer: fine)").matches
    ) {
      return;
    }
    const bounds = event.currentTarget.getBoundingClientRect();
    x.set(-((event.clientY - bounds.top) / bounds.height - 0.5) * 6.5);
    y.set(((event.clientX - bounds.left) / bounds.width - 0.5) * 7.5);
    s.set(1.012);
  };

  return (
    <div
      className={`clay-tilt-stage ${className}`}
      onPointerMove={move}
      onPointerLeave={reset}
      onPointerCancel={reset}
    >
      <motion.div
        className="clay-tilt-object will-change-transform"
        style={{
          rotateX: reducedMotion ? 0 : rotateX,
          rotateY: reducedMotion ? 0 : rotateY,
          scale: reducedMotion ? 1 : scale,
        }}
      >
        {children}
      </motion.div>
    </div>
  );
}
