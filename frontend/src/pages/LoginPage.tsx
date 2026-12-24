import { useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Truck,
  Utensils,
} from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { AlertBanner } from "../components/common/AlertBanner";
import { useAuth } from "../context/AuthContext";
import { extractApiErrorMessage } from "../services/apiClient";
import {
  ECO_TRANSITIONS,
  ecoFadeRiseVariants,
  prefersReducedMotion,
} from "../shared/motion/tokens";
import type { UserRole } from "../types/auth";
import { getDashboardPathForRole } from "../utils/roleRoutes";

const PORTAL_META: Record<
  UserRole,
  {
    label: string;
    shortLabel: string;
    badge: string;
    route: string;
    description: string;
    panelGradient: string;
    accentColor: string;
    stats: Array<{ value: string; caption: string }>;
    icon: typeof Utensils;
  }
> = {
  DONOR: {
    label: "Food Donor",
    shortLabel: "Donor",
    badge: "SURPLUS SUPPLY PORTAL",
    route: "/donor/login",
    description: "Publish surplus food batches, manage pickup windows, and approve NGO requests.",
    panelGradient: "from-[#07140E] via-[#0D2A1E] to-[#123D2C]",
    accentColor: "text-[#5CE0A4]",
    stats: [
      { value: "3-Step", caption: "Listing flow" },
      { value: "Live", caption: "NGO matching" },
      { value: "RBAC", caption: "JWT isolated" },
    ],
    icon: Utensils,
  },
  NGO: {
    label: "NGO Partner",
    shortLabel: "NGO",
    badge: "VERIFIED RECIPIENT NETWORK",
    route: "/ngo/login",
    description: "Browse nearby food listings, submit allocation requests, and log distributions.",
    panelGradient: "from-[#061515] via-[#0A2B2A] to-[#0F423E]",
    accentColor: "text-[#63E2D8]",
    stats: [
      { value: "Verified", caption: "Org access" },
      { value: "7-Day", caption: "ML forecast" },
      { value: "Audit", caption: "Proof trail" },
    ],
    icon: Building2,
  },
  VOLUNTEER: {
    label: "Volunteer",
    shortLabel: "Volunteer",
    badge: "LAST-MILE DISPATCH",
    route: "/volunteer/login",
    description: "Accept rescue dispatches, update handoff milestones, and stream live pickup GPS.",
    panelGradient: "from-[#091318] via-[#102530] to-[#163947]",
    accentColor: "text-[#74C8EB]",
    stats: [
      { value: "Live GPS", caption: "Route tracking" },
      { value: "Real-Time", caption: "Handoff status" },
      { value: "Scoped", caption: "Task access" },
    ],
    icon: Truck,
  },
  ADMIN: {
    label: "Platform Admin",
    shortLabel: "Admin",
    badge: "OPERATIONS COMMAND",
    route: "/admin/login",
    description: "Verify partner NGOs, inspect demand forecasts, and monitor live operations.",
    panelGradient: "from-[#0C0E0D] via-[#161E1A] to-[#1F2C26]",
    accentColor: "text-[#E5B85C]",
    stats: [
      { value: "4 Roles", caption: "Oversight" },
      { value: "100%", caption: "Audit logs" },
      { value: "Strict", caption: "JWT guarded" },
    ],
    icon: ShieldCheck,
  },
};

export function LoginPage({ initialRole = "DONOR" }: { initialRole?: UserRole }) {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;

  const [portalSelection, setPortalSelection] = useState<{
    base: UserRole;
    active: UserRole;
  } | null>(null);
  const selectedPortal =
    portalSelection && portalSelection.base === initialRole
      ? portalSelection.active
      : initialRole;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState<"email" | "password" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [authSuccess, setAuthSuccess] = useState(false);

  const activePortal = PORTAL_META[selectedPortal];
  const ActiveIcon = activePortal.icon;

  const handlePortalSwitch = (role: UserRole) => {
    setPortalSelection({ base: initialRole, active: role });
    setError(null);
    navigate(PORTAL_META[role].route, { replace: true });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError("Please enter both your email address and password.");
      return;
    }

    setIsSubmitting(true);
    try {
      const authenticatedUser = await login({
        email: email.trim(),
        password,
        expected_role: selectedPortal,
      });
      setAuthSuccess(true);
      const rolePrefix = `/${authenticatedUser.role.toLowerCase()}/`;
      const target =
        fromPath && fromPath.startsWith(rolePrefix)
          ? fromPath
          : getDashboardPathForRole(authenticatedUser.role);
      if (!prefersReducedMotion()) {
        await new Promise((resolve) => window.setTimeout(resolve, 140));
      }
      navigate(target, { replace: true });
    } catch (err) {
      setAuthSuccess(false);
      setError(extractApiErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative overflow-hidden bg-[#F4F7F5] px-4 py-12 sm:px-6 sm:py-16">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-[radial-gradient(ellipse_at_top,rgba(22,134,91,0.09)_0%,rgba(244,247,245,0)_72%)]"
      />

      <motion.div
        variants={ecoFadeRiseVariants}
        initial="hidden"
        animate="visible"
        className="relative mx-auto grid max-w-4xl overflow-hidden rounded-3xl border border-[#123D2C]/12 bg-white shadow-[0_20px_50px_-24px_rgba(12,38,27,0.22)] md:grid-cols-12"
      >
        {/* Left Synchronized 4-Portal Authority Panel */}
        <div
          className={`relative flex flex-col justify-between overflow-hidden bg-gradient-to-br ${activePortal.panelGradient} p-7 text-white transition-colors duration-300 sm:p-9 md:col-span-5`}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-[radial-gradient(circle,rgba(255,255,255,0.10)_0%,rgba(14,43,31,0)_70%)]"
          />

          <AnimatePresence mode="wait">
            <motion.div
              key={`panel-${selectedPortal}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={ECO_TRANSITIONS.standard}
              className="relative space-y-6"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/10">
                  <ActiveIcon className={`h-5 w-5 ${activePortal.accentColor}`} aria-hidden="true" />
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[10px] font-bold uppercase tracking-wider ${activePortal.accentColor}`}
                >
                  {activePortal.badge}
                </span>
              </div>

              <div className="space-y-2.5">
                <h1 className="font-display text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-3xl">
                  EcoShare AI{" "}
                  <span className={`block ${activePortal.accentColor}`}>
                    {activePortal.label}
                  </span>
                </h1>
                <p className="text-sm leading-relaxed text-white/75">{activePortal.description}</p>
              </div>
            </motion.div>
          </AnimatePresence>

          <AnimatePresence mode="wait">
            <motion.div
              key={`stats-${selectedPortal}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={ECO_TRANSITIONS.fast}
              className="relative mt-8 grid grid-cols-3 gap-2.5"
            >
              {activePortal.stats.map((stat) => (
                <div
                  key={stat.value}
                  className="rounded-xl border border-white/10 bg-white/[0.06] p-3"
                >
                  <p className="font-display text-sm font-bold text-white">{stat.value}</p>
                  <p className="text-[11px] text-white/65">{stat.caption}</p>
                </div>
              ))}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Right Sign-In Form */}
        <div className="p-7 sm:p-9 md:col-span-7">
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#66756B]">
              Role-Locked Account Access
            </p>
            <AnimatePresence mode="wait">
              <motion.div
                key={selectedPortal}
                initial={{ opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -8 }}
                transition={ECO_TRANSITIONS.fast}
              >
                <h2 className="font-display text-2xl font-extrabold tracking-tight text-[#17251D]">
                  Sign in as {activePortal.label}
                </h2>
                <p className="mt-0.5 text-xs text-[#66756B]">
                  Select your portal role or use its dedicated sign-in URL.
                </p>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Portal Role Switcher */}
          <div
            className="mt-5 grid grid-cols-2 gap-1.5 rounded-2xl border border-[#123D2C]/10 bg-[#F0F5F1] p-1.5 sm:grid-cols-4"
            role="tablist"
            aria-label="Select portal role"
          >
            {(["DONOR", "NGO", "VOLUNTEER", "ADMIN"] as UserRole[]).map((roleKey) => {
              const meta = PORTAL_META[roleKey];
              const Icon = meta.icon;
              const active = selectedPortal === roleKey;
              return (
                <button
                  key={roleKey}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handlePortalSwitch(roleKey)}
                  className={`relative flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors duration-150 ${
                    active ? "text-[#0F3828]" : "text-[#66756B] hover:text-[#17251D]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="desktop-login-role-pill"
                      transition={ECO_TRANSITIONS.standard}
                      className="absolute inset-0 rounded-xl bg-white shadow-xs ring-1 ring-[#123D2C]/10"
                    />
                  )}
                  <Icon
                    className={`relative z-10 h-3.5 w-3.5 shrink-0 transition-colors duration-150 ${
                      active ? "text-[#16865B]" : "text-[#66756B]"
                    }`}
                    aria-hidden="true"
                  />
                  <span className="relative z-10">{meta.shortLabel}</span>
                </button>
              );
            })}
          </div>

          <AnimatePresence initial={false}>
            {error && (
              <motion.div
                key="desktop-login-error"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={ECO_TRANSITIONS.fast}
                className="mt-4"
              >
                <AlertBanner variant="error" message={error} />
              </motion.div>
            )}
          </AnimatePresence>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            <div className="space-y-1.5">
              <label
                htmlFor="login-email"
                className={`block text-xs font-semibold uppercase tracking-wide transition-colors duration-150 ${
                  focusedField === "email" ? "text-[#123D2C]" : "text-[#66756B]"
                }`}
              >
                Email Address
              </label>
              <div className="relative">
                <Mail
                  className={`pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 transition-colors duration-150 ${
                    focusedField === "email" ? "text-[#16865B]" : "text-[#94A198]"
                  }`}
                  aria-hidden="true"
                />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onFocus={() => setFocusedField("email")}
                  onBlur={() => setFocusedField(null)}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full rounded-xl border border-[#123D2C]/15 bg-[#F9FBFA] py-2.5 pr-3.5 pl-10 text-sm text-[#17251D] transition-all duration-150 placeholder:text-[#94A198] focus:border-[#16865B] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#16865B]/15"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="login-password"
                  className={`block text-xs font-semibold uppercase tracking-wide transition-colors duration-150 ${
                    focusedField === "password" ? "text-[#123D2C]" : "text-[#66756B]"
                  }`}
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#16865B] transition-colors duration-150 hover:text-[#0F3828]"
                >
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.span
                      key={showPassword ? "hide" : "show"}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={ECO_TRANSITIONS.fast}
                      className="inline-flex items-center gap-1"
                    >
                      {showPassword ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                          Hide
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          Show
                        </>
                      )}
                    </motion.span>
                  </AnimatePresence>
                </button>
              </div>
              <div className="relative">
                <Lock
                  className={`pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 transition-colors duration-150 ${
                    focusedField === "password" ? "text-[#16865B]" : "text-[#94A198]"
                  }`}
                  aria-hidden="true"
                />
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onFocus={() => setFocusedField("password")}
                  onBlur={() => setFocusedField(null)}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full rounded-xl border border-[#123D2C]/15 bg-[#F9FBFA] py-2.5 pr-3.5 pl-10 text-sm text-[#17251D] transition-all duration-150 placeholder:text-[#94A198] focus:border-[#16865B] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#16865B]/15"
                />
              </div>
            </div>

            <motion.button
              type="submit"
              disabled={isSubmitting || authSuccess}
              whileTap={{ scale: 0.985 }}
              transition={ECO_TRANSITIONS.fast}
              className={`mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors duration-150 disabled:cursor-not-allowed ${
                authSuccess
                  ? "bg-[#16865B]"
                  : "bg-[#123D2C] hover:bg-[#0B2A1E] disabled:opacity-70"
              }`}
            >
              {authSuccess ? (
                <>
                  <CheckCircle2 className="h-4 w-4 text-[#7AE0B2]" aria-hidden="true" />
                  <span>Session verified</span>
                </>
              ) : isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Verifying credentials...</span>
                </>
              ) : (
                <>
                  <span>Sign In as {activePortal.shortLabel}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </motion.button>
          </form>

          {selectedPortal !== "ADMIN" && (
            <p className="mt-6 text-center text-sm text-[#66756B]">
              New to EcoShare AI?{" "}
              <Link
                to={
                  selectedPortal === "NGO"
                    ? "/ngo/register"
                    : selectedPortal === "VOLUNTEER"
                      ? "/volunteer/register"
                      : "/donor/register"
                }
                className="font-semibold text-[#16865B] transition-colors duration-150 hover:text-[#0F3828]"
              >
                Create a {activePortal.shortLabel} account
              </Link>
            </p>
          )}
        </div>
      </motion.div>
    </div>
  );
}
