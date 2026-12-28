import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Building2,
  CheckCircle2,
  ClipboardCheck,
  ShieldAlert,
  Truck,
  Users,
  Utensils,
  XCircle,
} from "lucide-react";
import { Link } from "react-router-dom";

import { AlertBanner } from "../../components/common/AlertBanner";
import { DashboardSkeleton } from "../../components/common/DashboardSkeleton";
import { EmptyState } from "../../components/common/EmptyState";
import { StatCard } from "../../components/common/StatCard";
import { RoleBadge, StatusBadge } from "../../components/common/StatusBadges";
import { RescueHeroBanner } from "../../components/dashboard/RescueHeroBanner";
import { DashboardMap, type MapMarkerItem } from "../../components/DashboardMap";
import { AdminForecastOverview } from "../../components/forecast/AdminForecastOverview";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import foodSharingBanner from "../../mobile/assets/food-sharing-banner.png";
import { aiForecastService } from "../../services/aiForecastService";
import { extractApiErrorMessage } from "../../services/apiClient";
import { adminMonitoringService } from "../../services/redistributionService";
import { adminService } from "../../services/stakeholderService";
import { ecoStaggerContainerVariants } from "../../shared/motion/tokens";
import { isNativeMobileApp } from "../../shared/utils/platform";
import type { ForecastSummaryData, ModelMetricsData } from "../../types/forecast";
import type { AdminDashboardData } from "../../types/phase2";

export function AdminDashboardPage() {
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [mapMarkers, setMapMarkers] = useState<MapMarkerItem[]>([]);
  const [forecastSummary, setForecastSummary] = useState<ForecastSummaryData | null>(null);
  const [modelMetrics, setModelMetrics] = useState<ModelMetricsData | null>(null);
  const [forecastLoading, setForecastLoading] = useState(true);
  const [forecastError, setForecastError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    aiForecastService
      .getSummary()
      .then((res) => {
        if (active) {
          setForecastSummary(res);
          setForecastError(null);
        }
      })
      .catch((err) => {
        if (active) setForecastError(extractApiErrorMessage(err));
      })
      .finally(() => {
        if (active) setForecastLoading(false);
      });

    aiForecastService
      .getModelMetrics()
      .then((m) => {
        if (active) setModelMetrics(m);
      })
      .catch(() => null);

    Promise.all([
      adminService.getDashboard(),
      adminMonitoringService.listDonations(1).catch(() => null),
      adminService.listNGOs({ page: 1, limit: 25 }).catch(() => null),
    ])
      .then(([res, donationsRes, ngosRes]) => {
        if (!active) return;
        setData(res);
        const nextMarkers: MapMarkerItem[] = [];
        donationsRes?.items?.forEach((d) => {
          if (typeof d.latitude === "number" && typeof d.longitude === "number") {
            nextMarkers.push({
              id: `don-${String(d.id ?? "")}`,
              kind: "donation",
              title: String(d.food_name ?? "Donation"),
              subtitle: `${String(d.remaining_quantity ?? 0)} ${String(d.unit ?? "")}`.trim(),
              status: d.status ? String(d.status) : undefined,
              address: d.pickup_address ? String(d.pickup_address) : undefined,
              city: d.pickup_city ? String(d.pickup_city) : undefined,
              latitude: d.latitude,
              longitude: d.longitude,
            });
          }
        });
        ngosRes?.items?.forEach((n) => {
          const lat = n.ngo?.latitude;
          const lng = n.ngo?.longitude;
          if (typeof lat === "number" && typeof lng === "number") {
            nextMarkers.push({
              id: `ngo-${n.ngo.id}`,
              kind: "ngo",
              title: n.ngo.organization_name || n.account?.full_name || "Partner NGO",
              subtitle: `Capacity: ${n.ngo.daily_capacity_meals ?? 0} meals`,
              status: n.ngo.verification_status,
              address: n.ngo.address,
              city: n.ngo.city,
              latitude: lat,
              longitude: lng,
            });
          }
        });
        setMapMarkers(nextMarkers);
      })
      .catch((err) => {
        if (active) setError(extractApiErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const nativeMobile = isNativeMobileApp();

  return (
    <DashboardLayout
      title={nativeMobile ? "Admin Console" : "Admin Control Center"}
      subtitle={
        nativeMobile
          ? "Operations & NGO approvals"
          : "Live MongoDB Atlas stakeholder metrics, NGO verification queue, and audit trail."
      }
    >
      {loading ? (
        <DashboardSkeleton compact={nativeMobile} cards={4} />
      ) : error ? (
        <AlertBanner variant="error" message={error} />
      ) : data ? (
        <motion.div
          variants={ecoStaggerContainerVariants}
          initial="hidden"
          animate="visible"
          className="space-y-5 sm:space-y-6"
        >
          {nativeMobile ? (
            <section className="relative overflow-hidden rounded-3xl bg-[#0F3828] text-white shadow-sm">
              <img
                src={foodSharingBanner}
                alt="EcoShare AI Platform Overview"
                className="absolute inset-0 h-full w-full object-cover opacity-45"
              />
              <div className="relative bg-gradient-to-r from-[#092C1D]/95 via-[#0F3828]/85 to-[#0F3828]/45 p-5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A6E8C7]">
                  EcoShare AI · Platform Ops
                </p>
                <p className="font-display mt-1 text-3xl font-extrabold">
                  {data.total_users} Users
                </p>
                <p className="mt-1 text-xs text-[#CDE8DA]">
                  {data.approved_ngos} approved NGOs · {data.pending_ngo_verifications} pending review
                </p>
                <div className="mt-4 flex gap-2">
                  <Link
                    to="/admin/operations"
                    className="touch-target flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#22A06B] px-3 py-2.5 text-xs font-bold text-white shadow-sm"
                  >
                    <Truck className="h-4 w-4" />
                    Operations
                  </Link>
                  <Link
                    to="/admin/ngos/pending"
                    className="touch-target flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-white/15 px-3 py-2.5 text-xs font-semibold text-white backdrop-blur-xs"
                  >
                    Pending NGOs
                  </Link>
                </div>
              </div>
            </section>
          ) : (
            <RescueHeroBanner
              badgeText="LIVE RESCUE NETWORK · ADMIN"
              headline="Platform Operations & Governance"
              description="Oversee verified NGOs, active food donors, and volunteer rescue riders in real time across MongoDB Atlas."
              primaryAction={{
                label: "Operations Monitor",
                to: "/admin/operations",
                icon: Truck,
              }}
              secondaryAction={{
                label: "Pending NGOs",
                to: "/admin/ngos/pending",
                icon: ClipboardCheck,
              }}
              impactLabel="Approved NGOs"
              impactValue={data.approved_ngos}
              impactSubtext={`${data.total_users} total stakeholders`}
            />
          )}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            <StatCard label="Registered Users" value={data.total_users} icon={Users} tone="emerald" />
            <StatCard label="Food Donors" value={data.total_donors} icon={Utensils} />
            <StatCard label="NGO Organizations" value={data.total_ngos} icon={Building2} />
            <StatCard label="Volunteers" value={data.total_volunteers} icon={Truck} />
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            <StatCard
              label="Pending NGOs"
              value={data.pending_ngo_verifications}
              icon={ClipboardCheck}
              tone="amber"
            />
            <StatCard
              label="Approved NGOs"
              value={data.approved_ngos}
              icon={CheckCircle2}
              tone="emerald"
            />
            <StatCard label="Rejected NGOs" value={data.rejected_ngos} icon={XCircle} tone="red" />
            <StatCard
              label="Suspended Accounts"
              value={data.suspended_accounts}
              icon={ShieldAlert}
              tone="red"
            />
          </div>

          {data.pending_ngo_verifications > 0 && (
            <div className="flex flex-col gap-3 rounded-2xl border border-[#D99A24]/30 bg-[#D99A24]/10 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <p className="text-sm text-[#17251D]">
                <strong>{data.pending_ngo_verifications}</strong> NGO application
                {data.pending_ngo_verifications === 1 ? " is" : "s are"} awaiting verification
                review.
              </p>
              <Link
                to="/admin/ngos/pending"
                className="touch-target inline-flex items-center justify-center rounded-xl bg-[#123D2C] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#16865B]"
              >
                Review Pending NGOs
              </Link>
            </div>
          )}

          <AdminForecastOverview
            summary={forecastSummary}
            metrics={modelMetrics}
            loading={forecastLoading}
            error={forecastError}
          />

          <DashboardMap
            title="Platform Network Map (Donations & NGOs)"
            subtitle="Live geolocated surplus donations and registered NGOs from MongoDB Atlas."
            markers={mapMarkers}
          />

          <div className="grid min-w-0 gap-5 lg:grid-cols-2 lg:gap-6">
            {/* Recent Registrations */}
            <section className="min-w-0 overflow-hidden rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-[#17251D]">
                  Recent Registrations
                </h2>
                <Link
                  to="/admin/users"
                  className="text-xs font-semibold text-[#16865B] hover:text-[#123D2C]"
                >
                  Manage Users →
                </Link>
              </div>
              {data.recent_registrations.length === 0 ? (
                <EmptyState
                  icon={Users}
                  title="No users found"
                  description="Newly registered accounts will appear here."
                />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {data.recent_registrations.map((u) => (
                    <li
                      key={u.id}
                      className="flex flex-col gap-2 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-[#17251D]">{u.full_name}</p>
                        <p className="truncate text-xs text-[#66756B]">{u.email}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                        <RoleBadge role={u.role} />
                        <StatusBadge status={u.account_status} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Recent Audit Logs */}
            <section className="min-w-0 overflow-hidden rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs sm:p-6">
              <h2 className="font-display mb-4 text-base font-bold text-[#17251D]">
                Recent Audit Trail
              </h2>
              {data.recent_audit_logs.length === 0 ? (
                <EmptyState
                  icon={ClipboardCheck}
                  title="No audit events yet"
                  description="Sensitive actions and authentication events will be recorded here."
                />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {data.recent_audit_logs.map((log) => (
                    <li
                      key={log.id}
                      className="flex flex-col gap-1 py-3 text-xs sm:flex-row sm:items-start sm:justify-between sm:gap-3"
                    >
                      <div className="min-w-0">
                        <p className="break-words font-semibold text-[#17251D]">{log.action}</p>
                        <p className="mt-0.5 break-all font-mono text-[11px] text-[#66756B]">
                          Actor: {log.actor_user_id}
                        </p>
                      </div>
                      <time className="text-[11px] text-[#66756B] sm:shrink-0">
                        {new Date(log.created_at).toLocaleString()}
                      </time>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </motion.div>
      ) : null}
    </DashboardLayout>
  );
}
