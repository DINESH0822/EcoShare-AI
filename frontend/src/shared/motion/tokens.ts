import type { Transition, Variants } from "framer-motion";

/**
 * Standardized enterprise motion tokens for EcoShare AI.
 * Calm, linear/fintech-grade pacing with zero bounce or decorative overshoot.
 */
export const ECO_EASE = [0.16, 1, 0.3, 1] as const;

export const ECO_DURATION = {
  fast: 0.15,
  standard: 0.24,
  page: 0.36,
  splashReveal: 0.95,
} as const;

export const ECO_TRANSITIONS: Record<"fast" | "standard" | "page", Transition> = {
  fast: { duration: ECO_DURATION.fast, ease: ECO_EASE },
  standard: { duration: ECO_DURATION.standard, ease: ECO_EASE },
  page: { duration: ECO_DURATION.page, ease: ECO_EASE },
};

export const ecoFadeRiseVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: ECO_TRANSITIONS.page,
  },
};

export const ecoStaggerContainerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.045,
      delayChildren: 0.04,
    },
  },
};

export const ecoStaggerItemVariants: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: {
    opacity: 1,
    y: 0,
    transition: ECO_TRANSITIONS.standard,
  },
};

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}
