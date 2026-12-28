import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  Building2,
  ClipboardCheck,
  LayoutDashboard,
  Leaf,
  LogOut,
  Menu,
  Package,
  PlusCircle,
  Search,
  Settings,
  ShieldCheck,
  Truck,
  UserCog,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";

import { useAuth } from "../../context/AuthContext";
import { resolveUploadedAssetUrl } from "../../services/stakeholderService";
import { ECO_TRANSITIONS, ecoFadeRiseVariants } from "../../shared/motion/tokens";
import type { UserRole } from "../../types/auth";
import { RoleBadge, StatusBadge } from "../common/StatusBadges";
import { EcoBot } from "../EcoBot";

interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
}

const ROLE_NAV_ITEMS: Record<UserRole, NavItem[]> = {
  DONOR: [
    { label: "Dashboard", to: "/donor/dashboard", icon: LayoutDashboard, end: true },
    { label: "Create Donation", to: "/donor/donations/new", icon: PlusCircle },
    { label: "My Donations", to: "/donor/donations", icon: Package, end: true },
    { label: "Donor Profile", to: "/donor/profile", icon: UserCog },
    { label: "Settings", to: "/donor/settings", icon: Settings },
  ],
  NGO: [
    { label: "Dashboard", to: "/ngo/dashboard", icon: LayoutDashboard, end: true },
    { label: "Browse Food", to: "/ngo/browse", icon: Search },
    { label: "My Requests", to: "/ngo/requests", icon: ClipboardCheck },
    { label: "Deliveries", to: "/ngo/deliveries", icon: Truck },
    { label: "Organization Profile", to: "/ngo/profile", icon: Building2 },
    { label: "Verification", to: "/ngo/verification", icon: ShieldCheck },
    { label: "Settings", to: "/ngo/settings", icon: Settings },
  ],
  VOLUNTEER: [
    { label: "Dashboard", to: "/volunteer/dashboard", icon: LayoutDashboard, end: true },
    { label: "Tasks & Deliveries", to: "/volunteer/tasks", icon: Truck },
    { label: "Volunteer Profile", to: "/volunteer/profile", icon: UserCog },
    { label: "Settings", to: "/volunteer/settings", icon: Settings },
  ],
  ADMIN: [
    { label: "Dashboard", to: "/admin/dashboard", icon: LayoutDashboard, end: true },
    { label: "Operations Monitor", to: "/admin/operations", icon: Activity },
    { label: "Users", to: "/admin/users", icon: Users },
    { label: "Pending NGOs", to: "/admin/ngos/pending", icon: ClipboardCheck },
    { label: "All NGOs", to: "/admin/ngos", icon: Building2, end: true },
    { label: "Settings", to: "/admin/settings", icon: Settings },
  ],
};

interface WebsiteLayoutProps {
  title: string;
  subtitle?: string;
  children: ReactNode;
}

export function WebsiteLayout({ title, subtitle, children }: WebsiteLayoutProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  useEffect(() => {
    if (!sidebarOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSidebarOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sidebarOpen]);

  if (!user) return null;

  const navItems = ROLE_NAV_ITEMS[user.role] ?? [];
  const avatarUrl = resolveUploadedAssetUrl(user.profile_image?.url);

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
      isActive
        ? "text-emerald-900"
        : "text-slate-600 hover:bg-emerald-50/60 hover:text-emerald-900"
    }`;

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6">
        <Link
          to="/"
          onClick={() => setSidebarOpen(false)}
          className="flex items-center gap-2.5 px-2 text-[#112a1f]"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-xs">
            <Leaf className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <span className="font-display block text-sm font-bold">EcoShare AI</span>
            <span className="block text-[11px] font-medium text-slate-500">
              {user.role} Workspace
            </span>
          </div>
        </Link>

        <nav className="space-y-1.5" aria-label="Dashboard navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setSidebarOpen(false)}
                className={linkClass}
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.span
                        layoutId="website-nav-pill"
                        transition={ECO_TRANSITIONS.standard}
                        className="absolute inset-0 rounded-xl border border-emerald-700/15 bg-emerald-50"
                      />
                    )}
                    <Icon className="relative z-10 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="relative z-10">{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3 border-t border-slate-200 pt-4">
        <div className="flex items-center gap-3 rounded-xl border border-emerald-900/10 bg-[#f6fbf8] p-3">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={user.full_name}
              className="h-9 w-9 rounded-lg object-cover"
            />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100 text-xs font-bold text-emerald-800">
              {user.full_name.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-[#112a1f]">{user.full_name}</p>
            <p className="truncate text-[11px] text-slate-500">{user.email}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#f6fbf8] text-[#112a1f]">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-emerald-900/10 bg-white lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Responsive browser drawer */}
      <AnimatePresence>
        {sidebarOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={ECO_TRANSITIONS.fast}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
              onClick={() => setSidebarOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={ECO_TRANSITIONS.standard}
              className="relative z-10 w-64 border-r border-emerald-900/10 bg-white shadow-xl"
            >
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="Close sidebar"
                className="absolute top-4 right-3 rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
              {sidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-emerald-900/10 bg-white/90 px-4 py-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open sidebar"
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-700 transition-colors hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display truncate text-lg font-bold text-[#112a1f] sm:text-xl">
                {title}
              </h1>
              {subtitle && <p className="truncate text-xs text-slate-500">{subtitle}</p>}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <RoleBadge role={user.role} />
            <StatusBadge status={user.account_status} />
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-7 sm:px-6 lg:px-8">
          <motion.div
            key={location.pathname}
            variants={ecoFadeRiseVariants}
            initial="hidden"
            animate="visible"
          >
            {children}
          </motion.div>
        </main>
      </div>

      <EcoBot key={user.id} />
    </div>
  );
}
