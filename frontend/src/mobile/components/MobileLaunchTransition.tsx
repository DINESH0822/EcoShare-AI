import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

import ecoshareLogo from "../assets/ecoshare-logo.png";
import { ECO_EASE, prefersReducedMotion } from "../../shared/motion/tokens";

const SESSION_LAUNCH_KEY = "ecoshare_mobile_launch_shown";

function shouldRenderInitialReveal(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  if (prefersReducedMotion()) {
    return false;
  }
  const params = new URLSearchParams(window.location.search);
  if (params.get("splash") === "0") {
    return false;
  }
  if (params.get("splash") === "1") {
    return true;
  }
  try {
    return sessionStorage.getItem(SESSION_LAUNCH_KEY) !== "1";
  } catch {
    return true;
  }
}

/**
 * Restrained, non-blocking enterprise launch curtain shown once per cold session
 * on native Capacitor Android launches. Delayed ~180ms before animating so Android
 * WebView finishes frame handoff cleanly and motion stays visibly smooth.
 */
export function MobileLaunchTransition() {
  const [visible, setVisible] = useState<boolean>(() => shouldRenderInitialReveal());

  const dismiss = useCallback(() => {
    try {
      sessionStorage.setItem(SESSION_LAUNCH_KEY, "1");
    } catch {
      // Ignore storage restrictions
    }
    setVisible(false);
  }, []);

  useEffect(() => {
    if (!visible) {
      return;
    }
    try {
      sessionStorage.setItem(SESSION_LAUNCH_KEY, "1");
    } catch {
      // Ignore storage restrictions
    }

    const timer = window.setTimeout(() => {
      setVisible(false);
    }, 1500);

    return () => {
      window.clearTimeout(timer);
    };
  }, [visible]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="ecoshare-mobile-launch"
          role="dialog"
          aria-label="EcoShare AI starting"
          onClick={dismiss}
          initial={{ opacity: 1 }}
          exit={{
            opacity: 0,
            y: -14,
            scale: 1.02,
            transition: { duration: 0.28, ease: ECO_EASE },
          }}
          className="pt-safe pb-safe fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-between overflow-hidden bg-gradient-to-br from-[#050E0A] via-[#0B2218] to-[#123D2C] px-6 py-10 text-white select-none"
        >
          {/* Subtle directional tonal sweep across top viewport */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, x: -48, y: -24 }}
            animate={{ opacity: 0.45, x: 16, y: 0 }}
            transition={{ duration: 1.25, delay: 0.14, ease: ECO_EASE }}
            className="pointer-events-none absolute -top-24 -right-20 h-88 w-88 rounded-full bg-[radial-gradient(circle,rgba(34,160,107,0.34)_0%,rgba(11,34,24,0)_70%)]"
          />
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, x: 32, y: 24 }}
            animate={{ opacity: 0.25, x: 0, y: 0 }}
            transition={{ duration: 1.25, delay: 0.2, ease: ECO_EASE }}
            className="pointer-events-none absolute -bottom-28 -left-24 h-72 w-72 rounded-full bg-[radial-gradient(circle,rgba(78,210,152,0.22)_0%,rgba(5,14,10,0)_70%)]"
          />

          <div className="h-4" />

          {/* Precision Emblem + Dual Concentric Orbital Arc */}
          <div className="relative flex flex-col items-center">
            <motion.div
              initial={{ opacity: 0, scale: 0.84, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.46, delay: 0.18, ease: ECO_EASE }}
              className="relative flex h-32 w-32 items-center justify-center"
            >
              {/* Outer calibrated tick ring with crisp rotation */}
              <motion.svg
                className="absolute inset-0 h-full w-full"
                viewBox="0 0 128 128"
                fill="none"
                aria-hidden="true"
                initial={{ rotate: -45, opacity: 0 }}
                animate={{ rotate: 0, opacity: 1 }}
                transition={{ duration: 0.9, delay: 0.2, ease: ECO_EASE }}
              >
                <circle
                  cx="64"
                  cy="64"
                  r="60"
                  stroke="rgba(155,213,185,0.18)"
                  strokeWidth="1"
                  strokeDasharray="3 6"
                />
              </motion.svg>

              {/* Inner precision arc sweep */}
              <svg
                className="absolute inset-1.5 h-[calc(100%-12px)] w-[calc(100%-12px)] -rotate-90"
                viewBox="0 0 112 112"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  cx="56"
                  cy="56"
                  r="51"
                  stroke="rgba(255,255,255,0.10)"
                  strokeWidth="1.5"
                />
                <motion.circle
                  cx="56"
                  cy="56"
                  r="51"
                  stroke="#34C285"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  initial={{ pathLength: 0, opacity: 0.35 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.85, delay: 0.24, ease: ECO_EASE }}
                />
              </svg>

              <motion.div
                initial={{ opacity: 0.7, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.42, delay: 0.22, ease: ECO_EASE }}
                className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl border border-white/20 bg-[#0A2218] shadow-2xl"
              >
                <img
                  src={ecoshareLogo}
                  alt="EcoShare AI"
                  className="h-full w-full object-cover"
                />
              </motion.div>
            </motion.div>

            {/* Brand Title + Expanding Rule Divider + Tagline */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.32, ease: ECO_EASE }}
              className="mt-6 flex flex-col items-center text-center"
            >
              <h1 className="font-display text-[28px] font-extrabold tracking-tight text-white">
                EcoShare <span className="text-[#4ED298]">AI</span>
              </h1>

              <motion.div
                initial={{ scaleX: 0, opacity: 0 }}
                animate={{ scaleX: 1, opacity: 1 }}
                transition={{ duration: 0.42, delay: 0.42, ease: ECO_EASE }}
                className="my-2.5 h-[1px] w-20 origin-center bg-gradient-to-r from-transparent via-[#4ED298]/70 to-transparent"
              />

              <motion.p
                initial={{ opacity: 0, letterSpacing: "0.24em" }}
                animate={{ opacity: 1, letterSpacing: "0.16em" }}
                transition={{ duration: 0.45, delay: 0.46, ease: ECO_EASE }}
                className="px-2 text-center text-[10px] font-semibold uppercase text-[#A4DBC0]"
              >
                Rescue • Redistribute • Nourish
              </motion.p>
            </motion.div>
          </div>

          {/* Minimal Bottom Progress Hairline */}
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.36, ease: ECO_EASE }}
            className="flex flex-col items-center gap-2.5"
          >
            <div className="h-[2px] w-32 overflow-hidden rounded-full bg-white/12">
              <motion.div
                initial={{ x: "-100%" }}
                animate={{ x: "0%" }}
                transition={{ duration: 0.92, delay: 0.28, ease: ECO_EASE }}
                className="h-full w-full rounded-full bg-gradient-to-r from-[#16865B] to-[#4ED298]"
              />
            </div>
            <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-white/55">
              Food Redistribution Logistics
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
