import { useEffect, useState } from "react";
import { Building2, CheckCircle2, ClipboardList, Package, Scale, Users } from "lucide-react";
import { Link } from "react-router-dom";

import { AlertBanner } from "../../components/common/AlertBanner";
import { EmptyState } from "../../components/common/EmptyState";
import { LoadingSpinner } from "../../components/common/LoadingSpinner";
import { StatCard } from "../../components/common/StatCard";
import { VerificationBadge } from "../../components/common/StatusBadges";
import { ActivityPanel } from "../../components/dashboard/ActivityPanel";
import { ProfileCompletionCard } from "../../components/dashboard/ProfileCompletionCard";
import { RescueHeroBanner } from "../../components/dashboard/RescueHeroBanner";
import { DashboardMap, type MapMarkerItem } from "../../components/DashboardMap";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { extractApiErrorMessage } from "../../services/apiClient";
import { donationService } from "../../services/redistributionService";
import { ngoService } from "../../services/stakeholderService";
import type { NGODashboardData } from "../../types/phase2";

export function NGODashboardPage() {
  const [data, setData] = useState<NGODashboardData | null>(null);
  const [mapMarkers, setMapMarkers] = useState<MapMarkerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      ngoService.getDashboard(),
      ngoService.getProfile().catch(() => null),
    ])
      .then(async ([res, profileRes]) => {
        if (!active) return;
        setData(res);
        const profile = profileRes?.profile;
        const nextMarkers: MapMarkerItem[] = [];
        if (profile && typeof profile.latitude === "number" && typeof profile.longitude === "number") {
          nextMarkers.push({
            id: `ngo-${profile.id}`,
            kind: "ngo",
            title: profile.organization_name || "Your NGO Center",
            subtitle: "Verified NGO location",
            status: profile.verification_status,
            address: profile.address,
            city: profile.city,
            latitude: profile.latitude,
            longitude: profile.longitude,
          });
        }
        if (res.verification_status === "APPROVED") {
          const avail = await donationService.browseAvailable({ page: 1, limit: 25 }).catch(() => null);
          if (avail?.items) {
            avail.items.forEach((d) => {
              if (typeof d.latitude === "number" && typeof d.longitude === "number") {
                nextMarkers.push({
                  id: d.id,
                  kind: "donation",
                  title: d.food_name,
                  subtitle: `${d.remaining_quantity} ${d.unit} available`,
                  status: d.status,
                  address: d.pickup_address,
                  city: d.pickup_city,
                  latitude: d.latitude,
                  longitude: d.longitude,
                });
              }
            });
          }
        }
        if (active) setMapMarkers(nextMarkers);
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
      title="NGO Dashboard"
      subtitle="Monitor organization verification, capacity readiness, and redistribution metrics."
    >
      {loading ? (
        <LoadingSpinner label="Loading NGO dashboard..." />
      ) : error ? (
        <AlertBanner variant="error" message={error} />
      ) : data ? (
        <div className="space-y-6">
          <RescueHeroBanner
            badgeText="LIVE RESCUE NETWORK · NGO PARTNER"
            headline="Coordinate Pickups & Community Relief"
            description="Browse verified surplus food nearby, submit urgent meal requests, and confirm volunteer deliveries straight to your distribution center."
            primaryAction={{
              label: "Browse Surplus Food",
              to: "/ngo/browse",
              icon: Package,
            }}
            secondaryAction={{
              label: "Track Deliveries",
              to: "/ngo/deliveries",
              icon: ClipboardList,
            }}
            impactLabel="Food received"
            impactValue={`${data.total_food_received_kg.toFixed(1)} kg`}
            impactSubtext={`${data.completed_distributions} distributions logged`}
          />

          {/* Verification Status Banner */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-emerald-900/10 bg-white p-5 shadow-2xs">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Verification Status:
                </span>
                <VerificationBadge status={data.verification_status} />
              </div>
              {data.verification_status === "PENDING" && (
                <p className="text-xs text-slate-600">
                  Your organization registration is awaiting administrator review. Complete your
                  organization profile and upload registration documents to speed up approval.
                </p>
              )}
              {data.verification_status === "REJECTED" && (
                <p className="text-xs text-red-700">
                  Rejected: {data.rejection_reason || "No reason recorded."}
                </p>
              )}
              {data.verification_status === "APPROVED" && (
                <p className="text-xs text-emerald-700">
                  Approved for EcoShare AI redistribution operations.
                </p>
              )}
            </div>
            <Link
              to="/ngo/verification"
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              View Verification Details
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard
              label="Donations Received"
              value={data.total_donations_received}
              icon={Package}
              tone="emerald"
            />
            <StatCard label="Active Requests" value={data.active_requests} icon={ClipboardList} />
            <StatCard
              label="Distributions"
              value={data.completed_distributions}
              icon={CheckCircle2}
              tone="emerald"
            />
            <StatCard
              label="Food Received (kg)"
              value={data.total_food_received_kg.toFixed(1)}
              icon={Scale}
            />
            <StatCard label="Beneficiaries" value={data.beneficiary_count} icon={Users} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <ProfileCompletionCard
              completion={data.profile_completion}
              profilePath="/ngo/profile"
            />
            <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs">
              <h2 className="font-display mb-4 text-base font-bold text-[#112a1f]">
                Food Requests &amp; Distribution
              </h2>
              {data.active_requests === 0 && data.total_donations_received === 0 ? (
                <EmptyState
                  icon={Building2}
                  title="No donation requests yet"
                  description="Approved NGOs will be able to browse and request matched food batches in Phase 3."
                />
              ) : (
                <p className="text-sm text-slate-600">
                  {data.active_requests} active requests tracked in MongoDB.
                </p>
              )}
            </section>
          </div>

          <DashboardMap
            title="NGO Center & Available Surplus Map"
            subtitle="Your NGO location and available geolocated surplus donations."
            markers={mapMarkers}
          />

          <ActivityPanel items={data.recent_activity} />
        </div>
      ) : null}
    </DashboardLayout>
  );
}
