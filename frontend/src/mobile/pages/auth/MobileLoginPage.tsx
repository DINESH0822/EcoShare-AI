import { useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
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

import ecoshareLogo from "../../assets/ecoshare-logo.png";

import { AlertBanner } from "../../../components/common/AlertBanner";
import { useAuth } from "../../../context/AuthContext";
import { extractApiErrorMessage } from "../../../services/apiClient";
import { useAndroidBackButton } from "../../../shared/hooks/useAndroidBackButton";
import {
  ECO_TRANSITIONS,
  ecoFadeRiseVariants,
  prefersReducedMotion,
} from "../../../shared/motion/tokens";
import type { UserRole } from "../../../types/auth";
import { getDashboardPathForRole } from "../../../utils/roleRoutes";

const ROLES: Array<{
  id: UserRole;
  label: string;
  portalTitle: string;
  badge: string;
  subtitle: string;
  highlights: [string, string];
  headerGradient: string;
  pillGradient: string;
  accentText: string;
  buttonBg: string;
  icon: typeof Utensils;
}> = [
  {
    id: "DONOR",
    label: "Donor",
    portalTitle: "Food Donor Portal",
    badge: "SURPLUS SUPPLY",
    subtitle: "Publish surplus food listings, set safe pickup windows, and approve NGO claims.",
    highlights: ["Rapid Batch Listing", "NGO Request Control"],
    headerGradient: "from-[#07140E] via-[#0C261B] to-[#123D2C]",
    pillGradient: "from-[#123D2C] to-[#0B271C]",
    accentText: "text-[#5CE0A4]",
    buttonBg: "bg-[#123D2C] active:bg-[#0B271C]",
    icon: Utensils,
  },
  {
    id: "NGO",
    label: "NGO",
    portalTitle: "Verified NGO Portal",
    badge: "RECIPIENT NETWORK",
    subtitle: "Discover surplus food matches, submit requests, and track volunteer handoffs.",
    highlights: ["Verified Allocation", "Demand Forecasts"],
    headerGradient: "from-[#061515] via-[#0A2B2A] to-[#0F423E]",
    pillGradient: "from-[#0D423E] to-[#082A27]",
    accentText: "text-[#63E2D8]",
    buttonBg: "bg-[#0D423E] active:bg-[#082A27]",
    icon: Building2,
  },
  {
    id: "VOLUNTEER",
    label: "Volunteer",
    portalTitle: "Volunteer Dispatch Portal",
    badge: "LAST-MILE FLEET",
    subtitle: "Claim rescue pickup routes, update delivery milestones, and broadcast live GPS.",
    highlights: ["Live Route Telemetry", "Confirmed Handoffs"],
    headerGradient: "from-[#091318] via-[#102530] to-[#163947]",
    pillGradient: "from-[#143947] to-[#0C242E]",
    accentText: "text-[#74C8EB]",
    buttonBg: "bg-[#143947] active:bg-[#0C242E]",
    icon: Truck,
  },
  {
    id: "ADMIN",
    label: "Admin",
    portalTitle: "Operations Command",
    badge: "GOVERNANCE & AUDIT",
    subtitle: "Verify NGO applications, inspect live logistics maps, and audit platform activity.",
    highlights: ["NGO Verification", "Live Ops Telemetry"],
    headerGradient: "from-[#0C0E0D] via-[#161E1A] to-[#1F2C26]",
    pillGradient: "from-[#1C2722] to-[#101614]",
    accentText: "text-[#E5B85C]",
    buttonBg: "bg-[#18221D] active:bg-[#0E1512]",
    icon: ShieldCheck,
  },
];

export function MobileLoginPage({ initialRole = "DONOR" }: { initialRole?: UserRole }) {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;

  useAndroidBackButton();

  const [roleSelection, setRoleSelection] = useState<{
    base: UserRole;
    active: UserRole;
  } | null>(null);
  const selectedRole =
    roleSelection && roleSelection.base === initialRole
      ? roleSelection.active
      : initialRole;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState<"email" | "password" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [authSuccess, setAuthSuccess] = useState(false);

  const selectedMeta = ROLES.find((r) => r.id === selectedRole) ?? ROLES[0];
  const SelectedIcon = selectedMeta.icon;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Enter both your email address and password.");
      return;
    }
    setIsSubmitting(true);
    try {
      const user = await login({
        email: email.trim(),
        password,
        expected_role: selectedRole,
      });
      setAuthSuccess(true);
      const rolePrefix = `/${user.role.toLowerCase()}/`;
      const target =
        fromPath && fromPath.startsWith(rolePrefix)
          ? fromPath
          : getDashboardPathForRole(user.role);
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
    <div className="pb-safe relative flex min-h-screen flex-col overflow-x-hidden bg-[#F1F5F2] text-[#17251D]">
      {/* Architectural Deep Emerald / Charcoal Portal Header */}
      <div
        className={`pt-safe relative overflow-hidden bg-gradient-to-br ${selectedMeta.headerGradient} px-4 pt-3 pb-16 text-white transition-colors duration-300`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-16 h-56 w-56 rounded-full bg-[radial-gradient(circle,rgba(255,255,255,0.10)_0%,rgba(255,255,255,0)_72%)]"
        />

        {/* Top Bar */}
        <motion.header
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={ECO_TRANSITIONS.fast}
          className="relative flex items-center justify-between gap-2"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <motion.div whileTap={{ scale: 0.94 }} transition={ECO_TRANSITIONS.fast}>
              <Link
                to="/"
                aria-label="Back to welcome"
                className="touch-target flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white"
              >
                <ArrowLeft className="h-5 w-5" />
              </Link>
            </motion.div>
            <div className="flex min-w-0 items-center gap-2">
              <img
                src={ecoshareLogo}
                alt="EcoShare AI"
                className="h-8 w-8 shrink-0 rounded-xl border border-white/15 object-cover"
              />
              <div className="min-w-0">
                <span className="font-display block truncate text-sm font-bold leading-tight text-white">
                  EcoShare AI
                </span>
                <span className="block truncate text-[10px] text-white/65">
                  Role-Locked Access
                </span>
              </div>
            </div>
          </div>

          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/15 bg-white/[0.08] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/90">
            <Lock className="h-2.5 w-2.5" aria-hidden="true" />
            JWT
          </span>
        </motion.header>

        {/* Animated Portal Context Banner */}
        <AnimatePresence mode="wait">
          <motion.div
            key={selectedRole}
            initial={{ opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -14 }}
            transition={ECO_TRANSITIONS.standard}
            className="relative mx-auto mt-5 max-w-md space-y-2.5 px-1"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-white/10">
                <SelectedIcon className={`h-5 w-5 ${selectedMeta.accentText}`} aria-hidden="true" />
              </span>
              <div>
                <span
                  className={`block text-[10px] font-bold uppercase tracking-[0.16em] ${selectedMeta.accentText}`}
                >
                  {selectedMeta.badge}
                </span>
                <h1 className="font-display text-xl font-extrabold tracking-tight text-white">
                  {selectedMeta.portalTitle}
                </h1>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-white/75">{selectedMeta.subtitle}</p>

            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {selectedMeta.highlights.map((item) => (
                <span
                  key={item}
                  className="rounded-lg border border-white/12 bg-white/[0.07] px-2.5 py-1 text-[10px] font-semibold text-white/90"
                >
                  {item}
                </span>
              ))}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Elevated Sign-In Card Overlapping Portal Header */}
      <div className="relative z-10 mx-auto -mt-10 flex w-full max-w-md flex-1 flex-col px-4 pb-6">
        <motion.div
          variants={ecoFadeRiseVariants}
          initial="hidden"
          animate="visible"
          className="rounded-3xl border border-[#123D2C]/10 bg-white p-5 shadow-[0_18px_40px_-20px_rgba(12,38,27,0.24)] sm:p-6"
        >
          {/* Segmented 4-Portal Role Switcher */}
          <div
            className="grid grid-cols-4 gap-1 rounded-2xl border border-[#123D2C]/8 bg-[#EEF3F0] p-1"
            role="tablist"
            aria-label="Select portal role"
          >
            {ROLES.map((r) => {
              const Icon = r.icon;
              const active = selectedRole === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setRoleSelection({ base: initialRole, active: r.id });
                    setError(null);
                  }}
                  className={`relative flex flex-col items-center gap-1 rounded-xl py-2.5 text-[11px] font-semibold transition-colors duration-150 ${
                    active ? "text-white" : "text-[#66756B]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="mobile-login-role-indicator"
                      transition={ECO_TRANSITIONS.standard}
                      className={`absolute inset-0 rounded-xl bg-gradient-to-b ${r.pillGradient} shadow-xs`}
                    />
                  )}
                  <Icon className="relative z-10 h-3.5 w-3.5" aria-hidden="true" />
                  <span className="relative z-10">{r.label}</span>
                </button>
              );
            })}
          </div>

          <AnimatePresence mode="wait">
            <motion.form
              key={`form-${selectedRole}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={ECO_TRANSITIONS.fast}
              onSubmit={handleSubmit}
              className="mt-5 space-y-4"
            >
              <AnimatePresence initial={false}>
                {error && (
                  <motion.div
                    key="mobile-login-error"
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={ECO_TRANSITIONS.fast}
                  >
                    <AlertBanner variant="error" message={error} />
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="space-y-1.5">
                <label
                  htmlFor="mobile-login-email"
                  className={`block text-[11px] font-bold uppercase tracking-wider transition-colors duration-150 ${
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
                    id="mobile-login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onFocus={() => setFocusedField("email")}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                    className="min-h-[48px] w-full rounded-2xl border border-[#123D2C]/15 bg-[#F7FAF8] pr-4 pl-10 text-sm text-[#17251D] transition-all duration-150 placeholder:text-[#94A198] focus:border-[#16865B] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#16865B]/15"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="mobile-login-password"
                  className={`block text-[11px] font-bold uppercase tracking-wider transition-colors duration-150 ${
                    focusedField === "password" ? "text-[#123D2C]" : "text-[#66756B]"
                  }`}
                >
                  Password
                </label>
                <div className="relative">
                  <Lock
                    className={`pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 transition-colors duration-150 ${
                      focusedField === "password" ? "text-[#16865B]" : "text-[#94A198]"
                    }`}
                    aria-hidden="true"
                  />
                  <input
                    id="mobile-login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onFocus={() => setFocusedField("password")}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    required
                    className="min-h-[48px] w-full rounded-2xl border border-[#123D2C]/15 bg-[#F7FAF8] pr-12 pl-10 text-sm text-[#17251D] transition-all duration-150 placeholder:text-[#94A198] focus:border-[#16865B] focus:bg-white focus:outline-none focus:ring-3 focus:ring-[#16865B]/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="touch-target absolute top-1 right-1 flex h-10 w-10 items-center justify-center rounded-xl text-[#66756B] transition-colors duration-150 active:bg-[#EFF4F1]"
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span
                        key={showPassword ? "hide-pw" : "show-pw"}
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.9 }}
                        transition={ECO_TRANSITIONS.fast}
                        className="flex items-center justify-center"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4.5 w-4.5" />
                        ) : (
                          <Eye className="h-4.5 w-4.5" />
                        )}
                      </motion.span>
                    </AnimatePresence>
                  </button>
                </div>
              </div>

              <motion.button
                type="submit"
                disabled={isSubmitting || authSuccess}
                whileTap={{ scale: 0.985 }}
                transition={ECO_TRANSITIONS.fast}
                className={`touch-target flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3.5 text-sm font-bold text-white shadow-sm transition-colors duration-150 disabled:cursor-not-allowed ${
                  authSuccess ? "bg-[#16865B]" : `${selectedMeta.buttonBg} disabled:opacity-70`
                }`}
              >
                {authSuccess ? (
                  <>
                    <CheckCircle2 className="h-4.5 w-4.5 text-[#7AE0B2]" aria-hidden="true" />
                    <span>Session Verified</span>
                  </>
                ) : isSubmitting ? (
                  <>
                    <Loader2 className="h-4.5 w-4.5 animate-spin" aria-hidden="true" />
                    <span>Verifying {selectedMeta.label}...</span>
                  </>
                ) : (
                  <>
                    <span>Sign In as {selectedMeta.label}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </motion.button>
            </motion.form>
          </AnimatePresence>

          {selectedRole !== "ADMIN" && (
            <p className="mt-5 text-center text-xs text-[#66756B]">
              New to EcoShare AI?{" "}
              <Link to="/register" className="font-bold text-[#16865B]">
                Create Account
              </Link>
            </p>
          )}
        </motion.div>
      </div>
    </div>
  );
}
