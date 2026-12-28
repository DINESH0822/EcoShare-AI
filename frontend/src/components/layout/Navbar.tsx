import { useState } from "react";
import { Leaf, LogOut, Menu, Smartphone, UserCheck, X } from "lucide-react";
import { Link, NavLink, useNavigate } from "react-router-dom";

import { useAuth } from "../../context/AuthContext";
import { getDashboardPathForRole } from "../../utils/roleRoutes";
import { RoleBadge } from "../common/StatusBadges";

export function Navbar() {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      setMobileOpen(false);
      navigate("/login");
    } finally {
      setLoggingOut(false);
    }
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
      isActive
        ? "bg-emerald-50 text-emerald-800"
        : "text-slate-600 hover:bg-emerald-50/70 hover:text-emerald-900"
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-emerald-900/10 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link
          to="/"
          className="flex items-center gap-2.5 text-[#112a1f] transition-opacity hover:opacity-90"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-xs">
            <Leaf className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="leading-tight">
            <span className="font-display block text-base font-bold tracking-tight text-[#112a1f]">
              EcoShare AI
            </span>
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Food Rescue Network
            </span>
          </div>
        </Link>

        {/* Desktop navigation */}
        <nav className="hidden items-center gap-1.5 md:flex" aria-label="Main navigation">
          <NavLink to="/" end className={navLinkClass}>
            Home
          </NavLink>
          <NavLink to="/about" className={navLinkClass}>
            About
          </NavLink>
          <NavLink to="/how-it-works" className={navLinkClass}>
            How It Works
          </NavLink>
          <NavLink to="/download" className={navLinkClass}>
            <span className="inline-flex items-center gap-1">
              <Smartphone className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              Android App
            </span>
          </NavLink>
          {isAuthenticated && user ? (
            <>
              <NavLink to={getDashboardPathForRole(user.role)} className={navLinkClass}>
                <span className="inline-flex items-center gap-1.5">
                  <UserCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  Dashboard
                </span>
              </NavLink>
              <div className="mx-2 h-5 w-px bg-slate-200" />
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-slate-700">{user.full_name}</span>
                <RoleBadge role={user.role} />
              </div>
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="ml-2 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                {loggingOut ? "Signing out..." : "Sign out"}
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="ml-2 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                className="ml-1 inline-flex items-center justify-center rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-emerald-800"
              >
                Get Started →
              </Link>
            </>
          )}
        </nav>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-label="Toggle navigation menu"
          className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50 md:hidden"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile navigation panel */}
      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-4 md:hidden">
          <nav className="flex flex-col gap-2" aria-label="Mobile navigation">
            <NavLink to="/" end className={navLinkClass} onClick={() => setMobileOpen(false)}>
              Home
            </NavLink>
            <NavLink to="/about" className={navLinkClass} onClick={() => setMobileOpen(false)}>
              About
            </NavLink>
            <NavLink
              to="/how-it-works"
              className={navLinkClass}
              onClick={() => setMobileOpen(false)}
            >
              How It Works
            </NavLink>
            <NavLink
              to="/download"
              className={navLinkClass}
              onClick={() => setMobileOpen(false)}
            >
              Download Android App
            </NavLink>
            {isAuthenticated && user ? (
              <>
                <NavLink
                  to={getDashboardPathForRole(user.role)}
                  className={navLinkClass}
                  onClick={() => setMobileOpen(false)}
                >
                  My Dashboard
                </NavLink>
                <div className="my-1 flex items-center justify-between rounded-xl border border-slate-200 bg-emerald-50/50 px-3 py-2.5">
                  <span className="text-sm font-medium text-slate-800">{user.full_name}</span>
                  <RoleBadge role={user.role} />
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  {loggingOut ? "Signing out..." : "Sign out"}
                </button>
              </>
            ) : (
              <>
                <NavLink to="/login" className={navLinkClass} onClick={() => setMobileOpen(false)}>
                  Sign in
                </NavLink>
                <Link
                  to="/register"
                  onClick={() => setMobileOpen(false)}
                  className="mt-1 inline-flex items-center justify-center rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
                >
                  Create Account
                </Link>
              </>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
