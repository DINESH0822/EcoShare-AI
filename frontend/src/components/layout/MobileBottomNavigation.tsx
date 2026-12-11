import {
  Activity,
  Building2,
  ClipboardCheck,
  LayoutDashboard,
  Package,
  PlusCircle,
  Search,
  Settings,
  Truck,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";
import { NavLink } from "react-router-dom";

import type { UserRole } from "../../types/auth";

interface BottomNavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
}

const MOBILE_NAV_ITEMS: Record<UserRole, BottomNavItem[]> = {
  DONOR: [
    { label: "Home", to: "/donor/dashboard", icon: LayoutDashboard, end: true },
    { label: "Donations", to: "/donor/donations", icon: Package, end: true },
    { label: "Create", to: "/donor/donations/new", icon: PlusCircle },
    { label: "Profile", to: "/donor/profile", icon: UserCog },
    { label: "Settings", to: "/donor/settings", icon: Settings },
  ],
  NGO: [
    { label: "Home", to: "/ngo/dashboard", icon: LayoutDashboard, end: true },
    { label: "Discover", to: "/ngo/browse", icon: Search },
    { label: "Requests", to: "/ngo/requests", icon: ClipboardCheck },
    { label: "Deliveries", to: "/ngo/deliveries", icon: Truck },
    { label: "Profile", to: "/ngo/profile", icon: Building2 },
  ],
  VOLUNTEER: [
    { label: "Home", to: "/volunteer/dashboard", icon: LayoutDashboard, end: true },
    { label: "Tasks", to: "/volunteer/tasks", icon: Truck },
    { label: "Profile", to: "/volunteer/profile", icon: UserCog },
    { label: "Settings", to: "/volunteer/settings", icon: Settings },
  ],
  ADMIN: [
    { label: "Overview", to: "/admin/dashboard", icon: LayoutDashboard, end: true },
    { label: "Ops", to: "/admin/operations", icon: Activity },
    { label: "Users", to: "/admin/users", icon: Users },
    { label: "NGOs", to: "/admin/ngos", icon: Building2, end: true },
    { label: "Settings", to: "/admin/settings", icon: Settings },
  ],
};

interface MobileBottomNavigationProps {
  role: UserRole;
}

export function MobileBottomNavigation({ role }: MobileBottomNavigationProps) {
  const items = MOBILE_NAV_ITEMS[role];

  return (
    <nav
      aria-label="Mobile primary navigation"
      className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-[#123D2C]/10 bg-white/95 backdrop-blur-md lg:hidden"
    >
      <div
        className="mx-auto grid max-w-lg items-center px-1"
        style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
      >
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `touch-target flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-medium transition-colors ${
                  isActive
                    ? "text-[#16865B]"
                    : "text-[#66756B] hover:text-[#17251D]"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                      isActive ? "bg-[#E8F5EE] text-[#123D2C]" : ""
                    }`}
                  >
                    <Icon className="h-4.5 w-4.5" strokeWidth={isActive ? 2.25 : 1.9} />
                  </span>
                  <span className="truncate leading-none">{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
