import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Building2, ShieldCheck, Truck, Utensils } from "lucide-react";
import { Link, Navigate } from "react-router-dom";

import ecoshareLogo from "../../assets/ecoshare-logo.png";
import foodSharingBanner from "../../assets/food-sharing-banner.png";

import { useAuth } from "../../../context/AuthContext";
import { authService } from "../../../services/authService";
import { useAndroidBackButton } from "../../../shared/hooks/useAndroidBackButton";
import {
  ECO_TRANSITIONS,
  ecoFadeRiseVariants,
  ecoStaggerContainerVariants,
  ecoStaggerItemVariants,
} from "../../../shared/motion/tokens";
import type { HealthResponse } from "../../../types/auth";
import { getDashboardPathForRole } from "../../../utils/roleRoutes";

const ROLE_CARDS = [
  {
    icon: Utensils,
    title: "Food Donors",
    subtitle: "3-step surplus listing",
  },
  {
    icon: Building2,
    title: "Verified NGOs",
    subtitle: "Discover & confirm meals",
  },
  {
    icon: Truck,
    title: "Volunteers",
    subtitle: "Live GPS pickups",
  },
  {
    icon: ShieldCheck,
    title: "Platform Admin",
    subtitle: "Monitor & verify NGOs",
  },
] as const;

export function MobileWelcomePage() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState(false);

  useAndroidBackButton();

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const res = await authService.checkHealth();
        if (active) {
          setHealth(res);
          setHealthError(false);
        }
      } catch {
        await new Promise((r) => setTimeout(r, 1500));
        if (!active) return;
        try {
          const retry = await authService.checkHealth();
          if (active) {
            setHealth(retry);
            setHealthError(false);
          }
        } catch {
          if (active) setHealthError(true);
        }
      }
    };
    void check();
    return () => {
      active = false;
    };
  }, []);

  if (!isLoading && isAuthenticated && user) {
    return <Navigate to={getDashboardPathForRole(user.role)} replace />;
  }

  return (
    <div className="pt-safe pb-safe relative flex min-h-screen flex-col justify-between overflow-hidden bg-gradient-to-b from-[#081510] via-[#0C261B] to-[#123D2C] px-5 py-6 text-white">
      {/* Subtle architectural top directional tonal wash */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 -right-24 h-72 w-72 rounded-full bg-[radial-gradient(circle,rgba(34,160,107,0.20)_0%,rgba(12,38,27,0)_70%)]"
      />

      {/* Top Brand Header */}
      <motion.header
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={ECO_TRANSITIONS.standard}
        className="relative flex items-center justify-between gap-2"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <img
            src={ecoshareLogo}
            alt="EcoShare AI"
            className="h-10 w-10 shrink-0 rounded-2xl border border-white/15 object-cover shadow-sm"
          />
          <div className="min-w-0">
            <p className="font-display truncate text-base font-extrabold tracking-tight text-white">
              EcoShare <span className="text-[#4ED298]">AI</span>
            </p>
            <p className="truncate text-[10px] font-medium tracking-wide text-[#9FD9BC]">
              Rescue • Redistribute • Nourish
            </p>
          </div>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-1 text-[10px] font-semibold text-white/90">
          <span
            className={`h-2 w-2 rounded-full transition-colors duration-200 ${
              health?.database === "connected"
                ? "bg-[#3CE29B]"
                : healthError
                  ? "bg-[#D99A24]"
                  : "bg-white/45"
            }`}
          />
          {health?.database === "connected"
            ? "Connected"
            : healthError
              ? "Offline"
              : "Connecting..."}
        </span>
      </motion.header>

      {/* Center Hero & Role Grid */}
      <div className="relative my-6 space-y-5">
        <motion.div
          variants={ecoFadeRiseVariants}
          initial="hidden"
          animate="visible"
          className="relative overflow-hidden rounded-3xl border border-white/12 bg-[#071811] shadow-lg"
        >
          <img
            src={foodSharingBanner}
            alt="Fresh surplus food packed for community sharing"
            className="h-36 w-full object-cover opacity-90"
          />
          <div className="absolute inset-0 flex flex-col justify-center bg-gradient-to-r from-[#06140E]/95 via-[#092117]/82 to-transparent p-5">
            <span className="inline-block w-fit rounded-full border border-[#3CE29B]/25 bg-[#16865B]/25 px-2.5 py-0.5 text-[10px] font-semibold tracking-wide text-[#B7DFCA]">
              EcoShare Mobile
            </span>
            <h2 className="font-display mt-2 text-lg font-extrabold leading-snug tracking-tight text-white">
              Share Food.
              <br />
              Reduce Waste.
              <br />
              Feed People.
            </h2>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...ECO_TRANSITIONS.standard, delay: 0.06 }}
          className="space-y-2"
        >
          <h1 className="font-display text-2xl font-extrabold leading-tight tracking-tight text-white">
            Rescue surplus food right from your phone.
          </h1>
          <p className="text-xs leading-relaxed text-[#C2DED0]">
            Publish surplus meals, claim nearby donations for verified NGOs, and broadcast live GPS
            pickup routes.
          </p>
        </motion.div>

        {/* Role Capability Cards */}
        <motion.div
          variants={ecoStaggerContainerVariants}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-2 gap-2.5"
        >
          {ROLE_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <motion.div
                key={card.title}
                variants={ecoStaggerItemVariants}
                className="rounded-2xl border border-white/10 bg-white/[0.06] p-3.5"
              >
                <Icon className="h-4.5 w-4.5 text-[#7AE0B2]" aria-hidden="true" />
                <p className="mt-2 text-xs font-bold text-white">{card.title}</p>
                <p className="mt-0.5 text-[11px] text-[#A8CBB9]">{card.subtitle}</p>
              </motion.div>
            );
          })}
        </motion.div>
      </div>

      {/* Bottom Native CTAs */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...ECO_TRANSITIONS.standard, delay: 0.12 }}
        className="relative space-y-3"
      >
        <motion.div whileTap={{ scale: 0.985 }} transition={ECO_TRANSITIONS.fast}>
          <Link
            to="/login"
            className="touch-target flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1E9261] px-5 py-3.5 text-sm font-bold text-white shadow-md transition-colors duration-150 hover:bg-[#16865B] active:bg-[#126D4A]"
          >
            Sign In to EcoShare
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </motion.div>
        <motion.div whileTap={{ scale: 0.985 }} transition={ECO_TRANSITIONS.fast}>
          <Link
            to="/register"
            className="touch-target flex w-full items-center justify-center rounded-2xl border border-white/20 bg-white/[0.07] px-5 py-3.5 text-sm font-semibold text-white transition-colors duration-150 hover:bg-white/12 active:bg-white/15"
          >
            Create New Account
          </Link>
        </motion.div>
      </motion.div>
    </div>
  );
}
