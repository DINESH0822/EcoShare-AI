import { useEffect, useState } from "react";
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
import { EmptyState } from "../../components/common/EmptyState";
import { LoadingSpinner } from "../../components/common/LoadingSpinner";
import { StatCard } from "../../components/common/StatCard";
import { RoleBadge, StatusBadge } from "../../components/common/StatusBadges";
import { RescueHeroBanner } from "../../components/dashboard/RescueHeroBanner";
import { DashboardMap, type MapMarkerItem } from "../../components/DashboardMap";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { extractApiErrorMessage } from "../../services/apiClient";
import { adminMonitoringService } from "../../services/redistributionService";
import { adminService } from "../../services/stakeholderService";
import type { AdminDashboardData } from "../../types/phase2";

export function AdminDashboardPage() {
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [mapMarkers, setMapMarkers] = useState<MapMarkerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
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

  return (
    <DashboardLayout
      title="Admin Control Center"
      subtitle="Live MongoDB Atlas stakeholder metrics, NGO verification queue, and audit trail."
    >
      {loading ? (
        <LoadingSpinner label="Loading platform aggregations..." />
      ) : error ? (
        <AlertBanner variant="error" message={error} />
      ) : data ? (
        <div className="space-y-6">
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

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Registered Users" value={data.total_users} icon={Users} tone="emerald" />
            <StatCard label="Food Donors" value={data.total_donors} icon={Utensils} />
            <StatCard label="NGO Organizations" value={data.total_ngos} icon={Building2} />
            <StatCard label="Volunteers" value={data.total_volunteers} icon={Truck} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4">
              <p className="text-sm text-amber-900">
                <strong>{data.pending_ngo_verifications}</strong> NGO application
                {data.pending_ngo_verifications === 1 ? " is" : "s are"} awaiting verification
                review.
              </p>
              <Link
                to="/admin/ngos/pending"
                className="rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                Review Pending NGOs
              </Link>
            </div>
          )}

          <DashboardMap
            title="Platform Network Map (Donations & NGOs)"
            subtitle="Live geolocated surplus donations and registered NGOs from MongoDB Atlas."
            markers={mapMarkers}
          />

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Recent Registrations */}
            <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-[#112a1f]">
                  Recent Registrations
                </h2>
                <Link
                  to="/admin/users"
                  className="text-xs font-semibold text-emerald-700 hover:text-emerald-800"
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
                    <li key={u.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-[#112a1f]">{u.full_name}</p>
                        <p className="truncate text-xs text-slate-500">{u.email}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <RoleBadge role={u.role} />
                        <StatusBadge status={u.account_status} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Recent Audit Logs */}
            <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs">
              <h2 className="font-display mb-4 text-base font-bold text-[#112a1f]">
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
                    <li key={log.id} className="flex items-start justify-between gap-3 py-3 text-xs">
                      <div>
                        <p className="font-semibold text-[#112a1f]">{log.action}</p>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                          Actor: {log.actor_user_id}
                        </p>
                      </div>
                      <time className="shrink-0 text-slate-500">
                        {new Date(log.created_at).toLocaleString()}
                      </time>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      ) : null}
    </DashboardLayout>
  );
}
