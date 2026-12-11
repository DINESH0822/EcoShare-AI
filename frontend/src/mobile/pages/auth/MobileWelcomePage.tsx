import { useEffect, useState } from "react";
import { ArrowRight, Building2, ShieldCheck, Truck, Utensils } from "lucide-react";
import { Link, Navigate } from "react-router-dom";

import ecoshareLogo from "../../assets/ecoshare-logo.png";
import foodSharingBanner from "../../assets/food-sharing-banner.png";

import { useAuth } from "../../../context/AuthContext";
import { authService } from "../../../services/authService";
import { useAndroidBackButton } from "../../../shared/hooks/useAndroidBackButton";
import type { HealthResponse } from "../../../types/auth";
import { getDashboardPathForRole } from "../../../utils/roleRoutes";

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
    <div className="pt-safe pb-safe flex min-h-screen flex-col justify-between bg-[#0F3828] px-5 py-6 text-white">
      {/* Top Brand Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <img
            src={ecoshareLogo}
            alt="EcoShare AI"
            className="h-10 w-10 shrink-0 rounded-2xl border border-white/20 object-cover shadow-sm"
          />
          <div className="min-w-0">
            <p className="font-display truncate text-base font-extrabold tracking-tight">EcoShare AI</p>
            <p className="truncate text-[10px] font-medium text-[#A6E8C7]">Rescue • Redistribute • Nourish</p>
          </div>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-semibold">
          <span
            className={`h-2 w-2 rounded-full ${
              health?.database === "connected"
                ? "bg-[#3CE29B]"
                : healthError
                ? "bg-[#D99A24]"
                : "bg-white/50"
            }`}
          />
          {health?.database === "connected"
            ? "Connected"
            : healthError
            ? "Offline"
            : "Connecting..."}
        </span>
      </div>

      {/* Center Hero */}
      <div className="my-6 space-y-5">
        <div className="relative overflow-hidden rounded-3xl border border-white/15 bg-[#092C1D] shadow-lg">
          <img
            src={foodSharingBanner}
            alt="Fresh surplus food packed for community sharing"
            className="h-36 w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#092C1D]/95 via-[#092C1D]/80 to-transparent p-5 flex flex-col justify-center">
            <span className="inline-block w-fit rounded-full bg-[#22A06B]/30 px-2.5 py-0.5 text-[10px] font-bold text-[#B7DFCA]">
              EcoShare Mobile
            </span>
            <h2 className="font-display mt-1.5 text-lg font-extrabold leading-snug text-white">
              Share Food.
              <br />
              Reduce Waste.
              <br />
              Feed People.
            </h2>
          </div>
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-2xl font-extrabold leading-tight">
            Rescue surplus food right from your phone.
          </h1>
          <p className="text-xs leading-relaxed text-[#CDE8DA]">
            Publish surplus meals, claim nearby donations for verified NGOs, and broadcast live GPS pickup routes.
          </p>
        </div>

        {/* Role Capability Pills */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-2xl bg-white/10 p-3.5">
            <Utensils className="h-4.5 w-4.5 text-[#A6E8C7]" />
            <p className="mt-2 text-xs font-bold">Food Donors</p>
            <p className="mt-0.5 text-[11px] text-[#B7DFCA]">3-step surplus listing</p>
          </div>
          <div className="rounded-2xl bg-white/10 p-3.5">
            <Building2 className="h-4.5 w-4.5 text-[#A6E8C7]" />
            <p className="mt-2 text-xs font-bold">Verified NGOs</p>
            <p className="mt-0.5 text-[11px] text-[#B7DFCA]">Discover &amp; confirm meals</p>
          </div>
          <div className="rounded-2xl bg-white/10 p-3.5">
            <Truck className="h-4.5 w-4.5 text-[#A6E8C7]" />
            <p className="mt-2 text-xs font-bold">Volunteers</p>
            <p className="mt-0.5 text-[11px] text-[#B7DFCA]">Live GPS pickups</p>
          </div>
          <div className="rounded-2xl bg-white/10 p-3.5">
            <ShieldCheck className="h-4.5 w-4.5 text-[#A6E8C7]" />
            <p className="mt-2 text-xs font-bold">Platform Admin</p>
            <p className="mt-0.5 text-[11px] text-[#B7DFCA]">Monitor &amp; verify NGOs</p>
          </div>
        </div>
      </div>

      {/* Bottom Native CTAs */}
      <div className="space-y-3">
        <Link
          to="/login"
          className="touch-target flex w-full items-center justify-center gap-2 rounded-2xl bg-[#22A06B] px-5 py-3.5 text-sm font-bold text-white shadow-lg active:bg-[#16865B]"
        >
          Sign In to EcoShare
          <ArrowRight className="h-4 w-4" />
        </Link>
        <Link
          to="/register"
          className="touch-target flex w-full items-center justify-center rounded-2xl border border-white/25 bg-white/10 px-5 py-3.5 text-sm font-semibold text-white active:bg-white/20"
        >
          Create New Account
        </Link>
      </div>
    </div>
  );
}
