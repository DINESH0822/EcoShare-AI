import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Truck,
  Utensils,
} from "lucide-react";
import { Link } from "react-router-dom";

import { useAuth } from "../context/AuthContext";
import { authService } from "../services/authService";
import {
  ANDROID_APK_FILENAME,
  ANDROID_APK_SIZE_LABEL,
  ANDROID_APK_URL,
} from "../shared/constants/appLinks";
import {
  ECO_TRANSITIONS,
  ecoFadeRiseVariants,
  ecoStaggerContainerVariants,
  ecoStaggerItemVariants,
} from "../shared/motion/tokens";
import type { HealthResponse } from "../types/auth";
import { getDashboardPathForRole } from "../utils/roleRoutes";

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "Surplus Food Listing",
    description:
      "Restaurants, hotels, and household donors log surplus meals with quantity, packaging, and safe pickup windows.",
  },
  {
    step: "02",
    title: "Intelligent Matching",
    description:
      "Verified NGOs are matched based on food category, refrigeration compatibility, capacity, and proximity.",
  },
  {
    step: "03",
    title: "Volunteer Dispatch",
    description:
      "Registered volunteers claim pickup tasks and follow coordinated routes to deliver meals safely.",
  },
  {
    step: "04",
    title: "Verified Impact Tracking",
    description:
      "Every completed handoff is recorded for transparency, food safety accountability, and future ML forecasting.",
  },
];

const ROLES_INFO = [
  {
    icon: Utensils,
    role: "Food Donors",
    loginPath: "/donor/login",
    registerPath: "/donor/register",
    summary:
      "Restaurants, caterers, grocers, and individuals turning daily food surplus into timely community meals.",
    highlights: [
      "Fast listing of surplus batches",
      "Clear pickup deadlines & storage notes",
      "Track redistribution outcomes",
    ],
  },
  {
    icon: Building2,
    role: "Verified NGOs",
    loginPath: "/ngo/login",
    registerPath: "/ngo/register",
    summary:
      "Registered charities and community kitchens requesting and distributing food safely to local beneficiaries.",
    highlights: [
      "Organization verification readiness",
      "Capacity & storage-aware matching",
      "Beneficiary distribution accountability",
    ],
  },
  {
    icon: Truck,
    role: "Volunteers",
    loginPath: "/volunteer/login",
    registerPath: "/volunteer/register",
    summary:
      "Last-mile logistics coordinators picking up food from donors and delivering it on schedule to NGOs.",
    highlights: [
      "Vehicle & service-radius profiles",
      "Structured pickup & drop-off tasks",
      "Real-time handoff confirmation",
    ],
  },
];

const BENEFITS = [
  {
    icon: Clock,
    title: "Time-Critical Coordination",
    description:
      "Structured expiry tracking and rapid matching minimize delays before perishable food spoils.",
  },
  {
    icon: ShieldCheck,
    title: "Role-Based Trust & Verification",
    description:
      "Dedicated onboarding separates Donors, NGOs, Volunteers, and Admins with NGO verification gating.",
  },
  {
    icon: Sparkles,
    title: "AI & ML Ready Architecture",
    description:
      "Modular FastAPI services and historical demand collections prepare the platform for predictive matching.",
  },
];

export function LandingPage() {
  const { user, isAuthenticated } = useAuth();
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState(false);

  useEffect(() => {
    let active = true;
    const verifyHealth = async () => {
      try {
        const res = await authService.checkHealth();
        if (active) {
          setHealth(res);
          setHealthError(false);
        }
      } catch {
        // Retry once after 1.5s in case Render free-tier instance is waking up
        await new Promise((r) => setTimeout(r, 1500));
        if (!active) return;
        try {
          const retryRes = await authService.checkHealth();
          if (active) {
            setHealth(retryRes);
            setHealthError(false);
          }
        } catch {
          if (active) {
            setHealthError(true);
          }
        }
      }
    };
    void verifyHealth();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="divide-y divide-emerald-900/10">
      {/* Hero Section */}
      <section className="bg-gradient-to-br from-emerald-50/90 via-[#f6fbf8] to-white">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
          <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
            <motion.div
              variants={ecoFadeRiseVariants}
              initial="hidden"
              animate="visible"
              className="space-y-7 lg:col-span-7"
            >
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-emerald-800 shadow-2xs">
                <span
                  className={`h-2 w-2 rounded-full ${
                    health?.database === "connected"
                      ? "bg-emerald-600"
                      : healthError
                        ? "bg-amber-500"
                        : "bg-slate-400"
                  }`}
                />
                {health?.database === "connected"
                  ? "AI-POWERED · PEOPLE-DRIVEN · SYSTEM ONLINE"
                  : healthError
                    ? "BACKEND OFFLINE · START API SERVER TO SIGN IN"
                    : "CHECKING PLATFORM CONNECTIVITY..."}
              </div>

              <h1 className="font-display text-4xl font-extrabold tracking-tight text-[#112a1f] sm:text-5xl lg:leading-[1.1]">
                Good food.{" "}
                <span className="block text-emerald-700">Better futures.</span>
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
                Rescue surplus meals from local kitchens and deliver them to communities that need
                them through verified NGOs and volunteer coordination.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                {isAuthenticated && user ? (
                  <>
                    <Link
                      to={getDashboardPathForRole(user.role)}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-emerald-800"
                    >
                      Open My Dashboard
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                    <a
                      href={ANDROID_APK_URL}
                      download={ANDROID_APK_FILENAME}
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-[#112a1f] shadow-2xs transition-colors hover:bg-slate-50"
                    >
                      <Download className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                      Download APK
                    </a>
                  </>
                ) : (
                  <>
                    <Link
                      to="/register"
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-emerald-800"
                    >
                      Donate Surplus Food
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                    <Link
                      to="/login"
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-[#112a1f] shadow-2xs transition-colors hover:bg-slate-50"
                    >
                      Sign In to Portal
                      <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                    </Link>
                    <Link
                      to="/download"
                      className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm font-semibold text-emerald-900 shadow-2xs transition-colors hover:bg-emerald-100/70"
                    >
                      <Smartphone className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                      Android App
                    </Link>
                  </>
                )}
              </div>

              <div className="flex flex-wrap gap-2.5 pt-1 text-xs font-medium text-slate-600">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-900/10 bg-white px-3 py-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                  Reduce food waste
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-900/10 bg-white px-3 py-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                  Support local NGOs
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-900/10 bg-white px-3 py-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                  Role-isolated portals
                </span>
              </div>
            </motion.div>

            {/* Workflow Summary Card */}
            <motion.div
              variants={ecoFadeRiseVariants}
              initial="hidden"
              animate="visible"
              transition={{ ...ECO_TRANSITIONS.page, delay: 0.08 }}
              className="lg:col-span-5"
            >
              <div className="rounded-3xl border border-emerald-900/10 bg-white p-6 shadow-md sm:p-7">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                  Redistribution Workflow
                </p>
                <h2 className="font-display mt-1.5 text-xl font-bold text-[#112a1f]">
                  A shared path from surplus to support
                </h2>

                <div className="mt-5 space-y-3">
                  <Link
                    to="/donor/login"
                    className="flex items-center justify-between rounded-2xl border border-emerald-900/10 bg-[#f6fbf8] p-4 transition-colors hover:border-emerald-300 hover:bg-emerald-50/70"
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                        <Utensils className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div>
                        <p className="text-sm font-bold text-[#112a1f]">Food Donor Portal</p>
                        <p className="text-xs text-slate-500">Restaurants, hotels &amp; kitchens</p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-emerald-700" />
                  </Link>

                  <Link
                    to="/ngo/login"
                    className="flex items-center justify-between rounded-2xl border border-emerald-900/10 bg-[#f6fbf8] p-4 transition-colors hover:border-emerald-300 hover:bg-emerald-50/70"
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-100 text-teal-700">
                        <Building2 className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div>
                        <p className="text-sm font-bold text-[#112a1f]">NGO Partner Portal</p>
                        <p className="text-xs text-slate-500">Verified receiving organizations</p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-emerald-700" />
                  </Link>

                  <Link
                    to="/volunteer/login"
                    className="flex items-center justify-between rounded-2xl border border-emerald-900/10 bg-[#f6fbf8] p-4 transition-colors hover:border-emerald-300 hover:bg-emerald-50/70"
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-lime-100 text-lime-700">
                        <Truck className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <div>
                        <p className="text-sm font-bold text-[#112a1f]">Volunteer Portal</p>
                        <p className="text-xs text-slate-500">Pickup &amp; delivery coordinators</p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 text-emerald-700" />
                  </Link>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                  <span>Platform Governance</span>
                  <Link
                    to="/admin/login"
                    className="font-semibold text-emerald-700 hover:text-emerald-800"
                  >
                    Admin Login →
                  </Link>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
            How EcoShare AI Works
          </p>
          <h2 className="font-display text-2xl font-bold text-[#112a1f] sm:text-3xl">
            End-to-End Redistribution Workflow
          </h2>
          <p className="text-sm text-slate-600 sm:text-base">
            A structured four-stage lifecycle designed to move surplus food safely before expiry.
          </p>
        </div>

        <motion.div
          variants={ecoStaggerContainerVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.15 }}
          className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4"
        >
          {WORKFLOW_STEPS.map((item) => (
            <motion.div
              key={item.step}
              variants={ecoStaggerItemVariants}
              whileHover={{ y: -2 }}
              transition={ECO_TRANSITIONS.fast}
              className="rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-2xs transition-shadow hover:shadow-sm"
            >
              <span className="font-display text-xs font-bold tracking-widest text-emerald-700">
                STEP {item.step}
              </span>
              <h3 className="font-display mt-2 text-base font-bold text-[#112a1f]">
                {item.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.description}</p>
            </motion.div>
          ))}
        </motion.div>
      </section>

      {/* Participation Roles */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
            Multi-Role Ecosystem
          </p>
          <h2 className="font-display text-2xl font-bold text-[#112a1f] sm:text-3xl">
            Dedicated Portals for Every Stakeholder
          </h2>
        </div>

        <motion.div
          variants={ecoStaggerContainerVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.15 }}
          className="mt-10 grid gap-6 md:grid-cols-3"
        >
          {ROLES_INFO.map((item) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={item.role}
                variants={ecoStaggerItemVariants}
                whileHover={{ y: -2 }}
                transition={ECO_TRANSITIONS.fast}
                className="flex flex-col justify-between rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs transition-shadow hover:shadow-sm"
              >
                <div>
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="font-display mt-4 text-lg font-bold text-[#112a1f]">
                    {item.role}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.summary}</p>
                  <ul className="mt-4 space-y-2 text-xs text-slate-700">
                    {item.highlights.map((point) => (
                      <li key={point} className="flex items-center gap-2">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                        {point}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 flex items-center gap-4 border-t border-slate-100 pt-4 text-xs font-semibold">
                  <Link
                    to={item.loginPath}
                    className="text-emerald-700 transition-colors hover:text-emerald-800"
                  >
                    Sign In →
                  </Link>
                  <Link
                    to={item.registerPath}
                    className="text-slate-600 transition-colors hover:text-[#112a1f]"
                  >
                    Register
                  </Link>
                </div>
              </motion.div>
            );
          })}
        </motion.div>
      </section>

      {/* Platform Benefits + CTA */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-6 md:grid-cols-3">
          {BENEFITS.map((benefit) => {
            const Icon = benefit.icon;
            return (
              <div
                key={benefit.title}
                className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs"
              >
                <Icon className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                <h3 className="font-display mt-3 text-base font-bold text-[#112a1f]">
                  {benefit.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {benefit.description}
                </p>
              </div>
            );
          })}
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-6 rounded-2xl border border-emerald-900/15 bg-gradient-to-br from-[#091D15] via-[#0F3828] to-[#123D2C] p-7 text-white shadow-sm lg:flex-row lg:items-center">
          <div className="max-w-xl space-y-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#A6E8C7]">
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              EcoShare AI Mobile · Android APK ({ANDROID_APK_SIZE_LABEL})
            </span>
            <h2 className="font-display text-xl font-bold sm:text-2xl">
              Download the EcoShare AI Android App
            </h2>
            <p className="text-sm leading-relaxed text-[#CDE8DA]">
              Run live volunteer GPS delivery tracking, confirm NGO pickups, and chat with EcoBot
              directly from your Android phone — synced to the exact same backend as the website.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <a
              href={ANDROID_APK_URL}
              download={ANDROID_APK_FILENAME}
              className="inline-flex items-center gap-2 rounded-xl bg-[#22A06B] px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#1aa36b]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Download APK ({ANDROID_APK_SIZE_LABEL})
            </a>
            <Link
              to="/download"
              className="inline-flex items-center rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/20"
            >
              Install Guide
            </Link>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-start justify-between gap-6 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-7 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <h2 className="font-display text-xl font-bold text-[#112a1f]">
              Ready to join the EcoShare AI network?
            </h2>
            <p className="text-sm text-slate-600">
              Create your Donor, NGO, or Volunteer account or sign in to your dedicated portal.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/register"
              className="inline-flex items-center rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800"
            >
              Register Now
            </Link>
            <Link
              to="/login"
              className="inline-flex items-center rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              Sign In
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
