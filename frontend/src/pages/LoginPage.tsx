import { useState, type FormEvent } from "react";
import { Building2, Eye, EyeOff, Leaf, ShieldCheck, Truck, Utensils } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { AlertBanner } from "../components/common/AlertBanner";
import { useAuth } from "../context/AuthContext";
import { extractApiErrorMessage } from "../services/apiClient";
import type { UserRole } from "../types/auth";
import { getDashboardPathForRole } from "../utils/roleRoutes";

const PORTAL_META: Record<
  UserRole,
  { label: string; shortLabel: string; route: string; icon: typeof Utensils }
> = {
  DONOR: {
    label: "Food Donor",
    shortLabel: "Donor",
    route: "/donor/login",
    icon: Utensils,
  },
  NGO: {
    label: "NGO Partner",
    shortLabel: "NGO",
    route: "/ngo/login",
    icon: Building2,
  },
  VOLUNTEER: {
    label: "Volunteer",
    shortLabel: "Volunteer",
    route: "/volunteer/login",
    icon: Truck,
  },
  ADMIN: {
    label: "Platform Admin",
    shortLabel: "Admin",
    route: "/admin/login",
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
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const activePortal = PORTAL_META[selectedPortal];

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
      const rolePrefix = `/${authenticatedUser.role.toLowerCase()}/`;
      const target =
        fromPath && fromPath.startsWith(rolePrefix)
          ? fromPath
          : getDashboardPathForRole(authenticatedUser.role);
      navigate(target, { replace: true });
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-gradient-to-br from-emerald-50/90 via-[#f6fbf8] to-white px-4 py-12 sm:px-6 sm:py-16">
      <div className="mx-auto grid max-w-4xl overflow-hidden rounded-3xl border border-emerald-900/10 bg-white shadow-lg md:grid-cols-12">
        {/* Left Eco Information Panel */}
        <div className="flex flex-col justify-between bg-gradient-to-br from-emerald-50 via-[#eff9f3] to-white p-7 sm:p-9 md:col-span-5">
          <div className="space-y-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-xs">
                <Leaf className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-white px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                EcoShare Rescue Network
              </span>
            </div>

            <div className="space-y-2">
              <h1 className="font-display text-2xl font-extrabold leading-tight text-[#112a1f] sm:text-3xl">
                Welcome back to{" "}
                <span className="text-emerald-700">EcoShare AI</span>
              </h1>
              <p className="text-sm leading-relaxed text-slate-600">
                Sign in to access your role-specific dashboard for surplus food coordination, NGO
                verification, or volunteer dispatch.
              </p>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-emerald-900/10 bg-white p-3">
              <p className="font-display text-base font-bold text-[#112a1f]">4 Roles</p>
              <p className="text-[11px] text-slate-500">Isolated portals</p>
            </div>
            <div className="rounded-xl border border-emerald-900/10 bg-white p-3">
              <p className="font-display text-base font-bold text-[#112a1f]">100%</p>
              <p className="text-[11px] text-slate-500">Audit trail</p>
            </div>
            <div className="rounded-xl border border-emerald-900/10 bg-white p-3">
              <p className="font-display text-base font-bold text-[#112a1f]">RBAC</p>
              <p className="text-[11px] text-slate-500">JWT protected</p>
            </div>
          </div>
        </div>

        {/* Right Sign-In Form */}
        <div className="p-7 sm:p-9 md:col-span-7">
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Account Access
            </p>
            <h2 className="font-display text-2xl font-extrabold text-[#112a1f]">
              Sign in as {activePortal.label}
            </h2>
            <p className="text-xs text-slate-500">
              Select your portal role below or open its dedicated sign-in link.
            </p>
          </div>

          {/* Portal Role Switcher */}
          <div
            className="mt-5 grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 bg-[#f6fbf8] p-1.5 sm:grid-cols-4"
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
                  className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-all ${
                    active
                      ? "bg-white text-emerald-800 shadow-xs ring-1 ring-emerald-900/10"
                      : "text-slate-600 hover:text-[#112a1f]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
                  <span>{meta.shortLabel}</span>
                </button>
              );
            })}
          </div>

          {error && <AlertBanner variant="error" message={error} className="mt-4" />}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            <div className="space-y-1.5">
              <label
                htmlFor="login-email"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                Email Address
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#112a1f] placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                >
                  {showPassword ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      Hide
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      Show
                    </>
                  )}
                </button>
              </div>
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-[#112a1f] placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="mt-2 inline-flex w-full items-center justify-center rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? "Signing in..." : `Sign In as ${activePortal.shortLabel} →`}
            </button>
          </form>

          {selectedPortal !== "ADMIN" && (
            <p className="mt-6 text-center text-sm text-slate-500">
              New to EcoShare AI?{" "}
              <Link
                to={
                  selectedPortal === "NGO"
                    ? "/ngo/register"
                    : selectedPortal === "VOLUNTEER"
                      ? "/volunteer/register"
                      : "/donor/register"
                }
                className="font-semibold text-emerald-700 hover:text-emerald-800"
              >
                Create a {activePortal.shortLabel} account
              </Link>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
