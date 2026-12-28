import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  ArrowLeft,
  Bell,
  Bot,
  Building2,
  Check,
  ClipboardCheck,
  Home,
  Package,
  PlusCircle,
  Search,
  Settings,
  Truck,
  User,
  Users,
  WifiOff,
  X,
  type LucideIcon,
} from "lucide-react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";

import ecoshareLogo from "../assets/ecoshare-logo.png";
import { EcoBot } from "../../components/EcoBot";
import { useAuth } from "../../context/AuthContext";
import { NotificationSocketClient } from "../../services/notificationSocket";
import { userService } from "../../services/stakeholderService";
import { useAndroidBackButton } from "../../shared/hooks/useAndroidBackButton";
import { ECO_TRANSITIONS, ecoFadeRiseVariants } from "../../shared/motion/tokens";
import type { UserRole } from "../../types/auth";
import type { NotificationListData } from "../../types/phase2";

interface MobileNavTab {
  label: string;
  to: string;
  icon: LucideIcon;
  end?: boolean;
}

const ANDROID_TABS: Record<UserRole, MobileNavTab[]> = {
  DONOR: [
    { label: "Home", to: "/donor/dashboard", icon: Home, end: true },
    { label: "Donations", to: "/donor/donations", icon: Package, end: true },
    { label: "Donate", to: "/donor/donations/new", icon: PlusCircle },
    { label: "Profile", to: "/donor/profile", icon: User },
  ],
  NGO: [
    { label: "Home", to: "/ngo/dashboard", icon: Home, end: true },
    { label: "Discover", to: "/ngo/browse", icon: Search },
    { label: "Requests", to: "/ngo/requests", icon: ClipboardCheck },
    { label: "Deliveries", to: "/ngo/deliveries", icon: Truck },
    { label: "Profile", to: "/ngo/profile", icon: Building2 },
  ],
  VOLUNTEER: [
    { label: "Home", to: "/volunteer/dashboard", icon: Home, end: true },
    { label: "Tasks", to: "/volunteer/tasks", icon: Truck },
    { label: "Profile", to: "/volunteer/profile", icon: User },
  ],
  ADMIN: [
    { label: "Overview", to: "/admin/dashboard", icon: Home, end: true },
    { label: "Monitor", to: "/admin/operations", icon: Activity },
    { label: "Users", to: "/admin/users", icon: Users },
    { label: "NGOs", to: "/admin/ngos", icon: Building2, end: true },
    { label: "Settings", to: "/admin/settings", icon: Settings },
  ],
};

interface MobileAppShellProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  backTo?: string;
  fab?: ReactNode;
  children: ReactNode;
}

export function MobileAppShell({
  title,
  subtitle,
  showBack = false,
  backTo,
  fab,
  children,
}: MobileAppShellProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [notifOpen, setNotifOpen] = useState(false);
  const [ecoBotOpen, setEcoBotOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationListData | null>(null);
  const [notifLoading, setNotifLoading] = useState(false);

  useAndroidBackButton(() => {
    if (ecoBotOpen) {
      setEcoBotOpen(false);
      return true;
    }
    if (notifOpen) {
      setNotifOpen(false);
      return true;
    }
    return false;
  });

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const fetchNotifications = async () => {
    if (!user) return;
    setNotifLoading(true);
    try {
      const res = await userService.getNotifications();
      setNotifications(res);
    } catch {
      // Silently ignore badge fetch failure when offline
    } finally {
      setNotifLoading(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    void userService
      .getNotifications()
      .then((res) => setNotifications(res))
      .catch(() => {});

    const client = new NotificationSocketClient((evt) => {
      if (evt.type === "snapshot") {
        setNotifications({ unread_count: evt.unread_count, items: evt.items });
      } else if (evt.type === "notification") {
        setNotifications((prev) => {
          const curItems = prev?.items ?? [];
          if (curItems.some((item) => item.id === evt.notification.id)) {
            return prev;
          }
          return {
            unread_count: (prev?.unread_count ?? 0) + 1,
            items: [evt.notification, ...curItems].slice(0, 20),
          };
        });
      }
    });
    client.connect();
    return () => client.disconnect();
  }, [user]);

  const handleMarkRead = async (id: string) => {
    try {
      await userService.markNotificationRead(id);
      await fetchNotifications();
    } catch {
      // Ignore transient failure
    }
  };

  if (!user) return null;

  const tabs = ANDROID_TABS[user.role];
  const unreadCount = notifications?.unread_count ?? 0;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-[#EFF4F0] text-[#17251D]">
      {/* Android Material Top App Bar */}
      <header className="pt-safe sticky top-0 z-30 border-b border-[#123D2C]/10 bg-[#0F3828] text-white shadow-sm">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between gap-2 px-3">
          <div className="flex min-w-0 items-center gap-2.5">
            {showBack ? (
              <button
                type="button"
                onClick={() => (backTo ? navigate(backTo) : navigate(-1))}
                aria-label="Go back"
                className="touch-target flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white/90 active:bg-white/15"
              >
                <ArrowLeft className="h-5 w-5" />
              </button>
            ) : (
              <img
                src={ecoshareLogo}
                alt="EcoShare AI"
                className="h-9 w-9 shrink-0 rounded-xl border border-white/20 object-cover shadow-2xs"
              />
            )}
            <div className="min-w-0">
              <h1 className="font-display truncate text-base font-bold leading-tight text-white">
                {title}
              </h1>
              {subtitle && (
                <p className="truncate text-[11px] text-[#B7DFCA]">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <span className="rounded-full bg-white/15 px-2 py-1 text-[10px] font-bold tracking-wide text-[#D4F5E3]">
              {user.role}
            </span>
            <button
              type="button"
              onClick={() => setEcoBotOpen((prev) => !prev)}
              aria-label={ecoBotOpen ? "Close EcoBot assistant" : "Open EcoBot assistant"}
              title="EcoBot AI"
              className={`touch-target flex h-10 w-10 items-center justify-center rounded-full transition active:bg-white/15 ${
                ecoBotOpen ? "bg-[#22A06B] text-white" : "text-white/90"
              }`}
            >
              <Bot className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setEcoBotOpen(false);
                setNotifOpen(true);
                void fetchNotifications();
              }}
              aria-label="Open notifications"
              className="touch-target relative flex h-10 w-10 items-center justify-center rounded-full text-white/90 active:bg-white/15"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#D99A24] px-1 text-[10px] font-bold text-[#17251D]">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Network Offline Banner */}
      {!isOnline && (
        <div className="flex items-center justify-center gap-2 bg-[#D94F4F] px-4 py-2 text-xs font-semibold text-white">
          <WifiOff className="h-3.5 w-3.5" />
          <span>No internet connection. Reconnect to sync EcoShare updates.</span>
        </div>
      )}

      {/* Main Mobile Feed Canvas */}
      <main className="mx-auto w-full min-w-0 max-w-2xl overflow-x-hidden px-3.5 pt-4 pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))]">
        <motion.div
          key={location.pathname}
          variants={ecoFadeRiseVariants}
          initial="hidden"
          animate="visible"
        >
          {children}
        </motion.div>
      </main>

      {/* Optional Mobile Floating Action Button */}
      {fab && (
        <div className="fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-30">
          {fab}
        </div>
      )}

      {/* Android Material 3 Bottom Navigation */}
      <nav
        aria-label="Android primary navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-40 w-full border-t border-[#123D2C]/10 bg-white/95 backdrop-blur-md"
      >
        <div
          className="mx-auto grid w-full max-w-2xl items-center px-1"
          style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                className={({ isActive }) =>
                  `touch-target flex min-w-0 flex-col items-center justify-center gap-1 px-0.5 py-2 text-[10px] font-semibold transition-colors ${
                    isActive ? "text-[#0F3828]" : "text-[#66756B]"
                  }`
                }
              >
                {({ isActive }) => (
                  <motion.div
                    whileTap={{ scale: 0.92 }}
                    transition={ECO_TRANSITIONS.fast}
                    className="flex w-full flex-col items-center justify-center gap-1"
                  >
                    <span className="relative flex h-7 w-10 max-w-full items-center justify-center rounded-full">
                      {isActive && (
                        <motion.span
                          layoutId="mobile-tab-pill"
                          transition={ECO_TRANSITIONS.standard}
                          className="absolute inset-0 rounded-full bg-[#E2F3EA]"
                        />
                      )}
                      <Icon
                        className="relative z-10 h-4 w-4"
                        strokeWidth={isActive ? 2.4 : 1.9}
                      />
                    </span>
                    <span className="max-w-full truncate leading-none">{tab.label}</span>
                  </motion.div>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* Android Notification Bottom Sheet */}
      <AnimatePresence>
        {notifOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={ECO_TRANSITIONS.fast}
            className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F3828]/45 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label="Notifications"
            onClick={() => setNotifOpen(false)}
          >
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={ECO_TRANSITIONS.standard}
              onClick={(e) => e.stopPropagation()}
              className="pb-safe flex max-h-[80vh] w-full max-w-2xl flex-col rounded-t-3xl bg-white shadow-2xl"
            >
              <div className="flex justify-center pt-2.5 pb-1">
                <span className="h-1 w-10 rounded-full bg-[#123D2C]/15" aria-hidden="true" />
              </div>
              <div className="flex items-center justify-between border-b border-[#123D2C]/10 px-5 pt-2 pb-3.5">
                <div className="flex items-center gap-2">
                  <Bell className="h-4.5 w-4.5 text-[#16865B]" />
                  <h2 className="font-display text-base font-bold text-[#17251D]">
                    Notifications
                  </h2>
                  {unreadCount > 0 && (
                    <span className="rounded-full bg-[#E2F3EA] px-2.5 py-0.5 text-xs font-bold text-[#0F3828]">
                      {unreadCount} new
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  aria-label="Close notifications"
                  className="touch-target flex h-9 w-9 items-center justify-center rounded-full bg-[#F0F5F1] text-[#17251D]"
                >
                  <X className="h-4.5 w-4.5" />
                </button>
              </div>

              <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
                {notifLoading ? (
                  <p className="py-6 text-center text-xs text-[#66756B]">
                    Loading notifications...
                  </p>
                ) : !notifications || notifications.items.length === 0 ? (
                  <div className="py-8 text-center">
                    <Bell className="mx-auto h-8 w-8 text-[#94A198]" />
                    <p className="mt-2 text-sm font-semibold text-[#17251D]">All caught up</p>
                    <p className="text-xs text-[#66756B]">
                      Verification and rescue alerts will appear here.
                    </p>
                  </div>
                ) : (
                  notifications.items.map((item) => (
                    <motion.div
                      key={item.id}
                      layout
                      transition={ECO_TRANSITIONS.fast}
                      className={`rounded-2xl border p-3.5 ${
                        item.is_read
                          ? "border-[#123D2C]/10 bg-[#F7FAF8] text-[#66756B]"
                          : "border-[#16865B]/25 bg-[#E8F5EE] text-[#17251D]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold">{item.title}</p>
                          <p className="mt-0.5 text-xs leading-relaxed opacity-90">
                            {item.message}
                          </p>
                          <p className="mt-1 text-[10px] text-[#94A198]">
                            {new Date(item.created_at).toLocaleString()}
                          </p>
                        </div>
                        {!item.is_read && (
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.9 }}
                            onClick={() => void handleMarkRead(item.id)}
                            aria-label="Mark as read"
                            className="touch-target flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#16865B] shadow-2xs"
                          >
                            <Check className="h-4 w-4" />
                          </motion.button>
                        )}
                      </div>
                    </motion.div>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <EcoBot
        key={user.id}
        open={ecoBotOpen}
        onOpenChange={setEcoBotOpen}
        hideFloatingTrigger
      />
    </div>
  );
}
