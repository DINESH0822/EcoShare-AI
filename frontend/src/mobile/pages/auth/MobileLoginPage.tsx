import { useState, type FormEvent } from "react";
import { ArrowLeft, Building2, Eye, EyeOff, ShieldCheck, Truck, Utensils } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import ecoshareLogo from "../../assets/ecoshare-logo.png";

import { AlertBanner } from "../../../components/common/AlertBanner";
import { useAuth } from "../../../context/AuthContext";
import { extractApiErrorMessage } from "../../../services/apiClient";
import { useAndroidBackButton } from "../../../shared/hooks/useAndroidBackButton";
import type { UserRole } from "../../../types/auth";
import { getDashboardPathForRole } from "../../../utils/roleRoutes";

const ROLES: Array<{ id: UserRole; label: string; icon: typeof Utensils }> = [
  { id: "DONOR", label: "Donor", icon: Utensils },
  { id: "NGO", label: "NGO", icon: Building2 },
  { id: "VOLUNTEER", label: "Volunteer", icon: Truck },
  { id: "ADMIN", label: "Admin", icon: ShieldCheck },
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
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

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
      const rolePrefix = `/${user.role.toLowerCase()}/`;
      const target =
        fromPath && fromPath.startsWith(rolePrefix)
          ? fromPath
          : getDashboardPathForRole(user.role);
      navigate(target, { replace: true });
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="pt-safe pb-safe flex min-h-screen flex-col bg-[#EFF4F0] text-[#17251D]">
      {/* App Bar */}
      <div className="flex items-center gap-2 px-4 py-3">
        <Link
          to="/"
          aria-label="Back to welcome"
          className="touch-target flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#17251D] shadow-2xs"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div className="flex items-center gap-2.5">
          <img
            src={ecoshareLogo}
            alt="EcoShare AI"
            className="h-9 w-9 rounded-xl object-cover shadow-2xs"
          />
          <div>
            <span className="font-display block text-sm font-bold leading-tight text-[#0F3828]">
              EcoShare AI
            </span>
            <span className="block text-[10px] font-medium text-[#66756B]">
              Rescue • Redistribute • Nourish
            </span>
          </div>
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-4">
        <div className="rounded-3xl border border-[#123D2C]/10 bg-white p-5 shadow-sm">
          <h1 className="font-display text-2xl font-extrabold text-[#17251D]">Welcome back</h1>
          <p className="mt-1 text-xs text-[#66756B]">
            Sign in with your EcoShare account to open your mobile workspace.
          </p>

          {/* Role Pills */}
          <div className="mt-4 grid grid-cols-4 gap-1.5 rounded-2xl bg-[#F0F5F1] p-1">
            {ROLES.map((r) => {
              const Icon = r.icon;
              const active = selectedRole === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setRoleSelection({ base: initialRole, active: r.id });
                    setError(null);
                  }}
                  className={`flex flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-semibold transition-colors ${
                    active ? "bg-[#0F3828] text-white shadow-xs" : "text-[#66756B]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {r.label}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {error && <AlertBanner variant="error" message={error} />}

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-[#66756B]">
                Email Address
              </label>
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                required
                className="min-h-[48px] w-full rounded-2xl border border-[#123D2C]/15 bg-[#F7FAF8] px-4 text-sm text-[#17251D] focus:border-[#16865B] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-[#66756B]">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  required
                  className="min-h-[48px] w-full rounded-2xl border border-[#123D2C]/15 bg-[#F7FAF8] pr-12 pl-4 text-sm text-[#17251D] focus:border-[#16865B] focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="touch-target absolute top-1 right-1 flex h-10 w-10 items-center justify-center rounded-xl text-[#66756B]"
                >
                  {showPassword ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="touch-target w-full rounded-2xl bg-[#16865B] px-5 py-3.5 text-sm font-bold text-white shadow-sm active:bg-[#0F3828] disabled:opacity-60"
            >
              {isSubmitting ? "Signing In..." : `Sign In (${selectedRole})`}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-[#66756B]">
            New to EcoShare AI?{" "}
            <Link to="/register" className="font-bold text-[#16865B]">
              Create Account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
