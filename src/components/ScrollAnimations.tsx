"use client";

import React, { useRef } from "react";
import {
  motion,
  useScroll,
  useSpring,
  useTransform,
  useReducedMotion,
  Variants,
} from "framer-motion";

// Ultra-smooth exponential ease-out curve
export const EASE_ENTRANCE: [number, number, number, number] = [0.16, 1, 0.3, 1];

/**
 * 1. Top Scroll Progress Bar (Silky Spring Emerald Clay Indicator)
 */
export function ScrollProgressBar() {
  const prefersReducedMotion = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 90,
    damping: 26,
    mass: 0.4,
    restDelta: 0.0005,
  });

  if (prefersReducedMotion) return null;

  return (
    <motion.div
      style={{ scaleX }}
      className="fixed top-0 left-0 right-0 h-[3.5px] bg-gradient-to-r from-[#087A53] via-[#14B881] to-[#087A53] shadow-[0_0_10px_rgba(18,163,114,0.4)] origin-left z-[100] pointer-events-none"
    />
  );
}

/**
 * 2. Section & Block Reveal on Scroll (Appears when scrolled into view with smooth glide + scale)
 */
interface CinematicRevealProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  duration?: number;
  direction?: "up" | "down" | "left" | "right" | "none";
  distance?: number;
  scale?: number;
  once?: boolean;
}

export function CinematicReveal({
  children,
  className = "",
  delay = 0,
  duration = 0.78,
  direction = "up",
  distance = 42,
  scale = 0.95,
  once = false,
}: CinematicRevealProps) {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  const clampedDistance = Math.min(distance, 64);
  const clampedDelay = Math.min(delay, 0.4);

  const getInitialOffset = () => {
    switch (direction) {
      case "up":
        return { y: clampedDistance, x: 0 };
      case "down":
        return { y: -clampedDistance, x: 0 };
      case "left":
        return { x: -clampedDistance, y: 0 };
      case "right":
        return { x: clampedDistance, y: 0 };
      case "none":
        return { x: 0, y: 0 };
    }
  };

  const offset = getInitialOffset();

  return (
    <motion.div
      initial={{
        opacity: 0,
        x: offset.x,
        y: offset.y,
        scale: scale === 1 ? 1 : Math.max(scale, 0.92),
      }}
      whileInView={{
        opacity: 1,
        x: 0,
        y: 0,
        scale: 1,
      }}
      viewport={{ once, amount: 0.15, margin: "0px 0px -9% 0px" }}
      transition={{
        duration: Math.min(Math.max(duration, 0.5), 1.05),
        delay: clampedDelay,
        ease: EASE_ENTRANCE,
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * 3. Card Grid Stagger Container (Silky cascading card entrance on scroll)
 */
interface CinematicStaggerProps {
  children: React.ReactNode;
  className?: string;
  staggerDelay?: number;
  delayChildren?: number;
  once?: boolean;
}

export function CinematicStagger({
  children,
  className = "",
  staggerDelay = 0.08,
  delayChildren = 0.05,
  once = false,
}: CinematicStaggerProps) {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  const containerVariants: Variants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: Math.min(staggerDelay, 0.12),
        delayChildren: Math.min(delayChildren, 0.2),
      },
    },
  };

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      whileInView="visible"
      viewport={{ once, amount: 0.14, margin: "0px 0px -8% 0px" }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function CinematicStaggerItem({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  const itemVariants: Variants = {
    hidden: {
      opacity: 0,
      y: 36,
      scale: 0.94,
    },
    visible: {
      opacity: 1,
      y: 0,
      scale: 1,
      transition: {
        duration: 0.72,
        ease: EASE_ENTRANCE,
      },
    },
  };

  return (
    <motion.div
      variants={itemVariants}
      className={`will-change-[transform,opacity] ${className}`}
    >
      {children}
    </motion.div>
  );
}

/**
 * 4. Hero & Section Text Entrance on Scroll
 */
export function CinematicTextLine({
  children,
  className = "",
  delay = 0,
  once = false,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  once?: boolean;
}) {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ y: 28, opacity: 0, scale: 0.98 }}
      whileInView={{ y: 0, opacity: 1, scale: 1 }}
      viewport={{ once, amount: 0.2, margin: "0px 0px -6% 0px" }}
      transition={{
        duration: 0.72,
        delay: Math.min(delay, 0.35),
        ease: EASE_ENTRANCE,
      }}
      className={`will-change-[transform,opacity] ${className}`}
    >
      {children}
    </motion.div>
  );
}

/**
 * 5. Subtle Spring-Smoothed Parallax Image Container (Disabled on Reduced Motion)
 */
export function ParallaxImageContainer({
  children,
  className = "",
  offset = 18,
}: {
  children: React.ReactNode;
  className?: string;
  offset?: number;
}) {
  const prefersReducedMotion = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
  });

  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 85,
    damping: 24,
    mass: 0.5,
  });

  const safeOffset = prefersReducedMotion ? 0 : Math.min(offset, 24);
  const y = useTransform(smoothProgress, [0, 1], [-safeOffset, safeOffset]);

  return (
    <div ref={ref} className={`relative overflow-hidden ${className}`}>
      <motion.div
        style={{ y, scale: prefersReducedMotion ? 1 : 1.04 }}
        className="w-full h-full will-change-transform"
      >
        {children}
      </motion.div>
    </div>
  );
}
