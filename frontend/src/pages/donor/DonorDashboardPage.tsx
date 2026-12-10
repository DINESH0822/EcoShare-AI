import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Package, PlusCircle, Scale, Utensils } from "lucide-react";
import { Link } from "react-router-dom";

import { AlertBanner } from "../../components/common/AlertBanner";
import { EmptyState } from "../../components/common/EmptyState";
import { LoadingSpinner } from "../../components/common/LoadingSpinner";
import { StatCard } from "../../components/common/StatCard";
import { ActivityPanel } from "../../components/dashboard/ActivityPanel";
import { ProfileCompletionCard } from "../../components/dashboard/ProfileCompletionCard";
import { RescueHeroBanner } from "../../components/dashboard/RescueHeroBanner";
import { DashboardMap, type MapMarkerItem } from "../../components/DashboardMap";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { extractApiErrorMessage } from "../../services/apiClient";
import { donationService } from "../../services/redistributionService";
import { donorService } from "../../services/stakeholderService";
import type { DonorDashboardData } from "../../types/phase2";

export function DonorDashboardPage() {
  const [data, setData] = useState<DonorDashboardData | null>(null);
  const [mapMarkers, setMapMarkers] = useState<MapMarkerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      donorService.getDashboard(),
      donationService.listMy({ page: 1, limit: 25 }).catch(() => null),
    ])
      .then(([res, donationsRes]) => {
        if (!active) return;
        setData(res);
        if (donationsRes?.items) {
          const markers: MapMarkerItem[] = donationsRes.items
            .filter((d) => typeof d.latitude === "number" && typeof d.longitude === "number")
            .map((d) => ({
              id: d.id,
              kind: "donation",
              title: d.food_name,
              subtitle: `${d.remaining_quantity} ${d.unit} remaining`,
              status: d.status,
              address: d.pickup_address,
              city: d.pickup_city,
              latitude: d.latitude as number,
              longitude: d.longitude as number,
            }));
          setMapMarkers(markers);
        }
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
      title="Donor Dashboard"
      subtitle="Track your surplus food contributions and maintain donor profile readiness."
    >
      {loading ? (
        <LoadingSpinner label="Loading donor dashboard..." />
      ) : error ? (
        <AlertBanner variant="error" message={error} />
      ) : data ? (
        <div className="space-y-6">
          <RescueHeroBanner
            badgeText="LIVE RESCUE NETWORK · DONOR"
            headline="Share Surplus, Nourish Communities"
            description="List surplus meals in seconds, review ranked NGO requests, and track volunteer bike & vehicle pickups from kitchen to community."
            primaryAction={{
              label: "Create Donation",
              to: "/donor/donations/new",
              icon: PlusCircle,
            }}
            secondaryAction={{
              label: "My Donations",
              to: "/donor/donations",
              icon: Package,
            }}
            impactLabel="Surplus shared"
            impactValue={`${data.total_food_quantity_kg.toFixed(1)} kg`}
            impactSubtext={`${data.completed_donations} completed rescues`}
          />

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard label="Total Donations" value={data.total_donations} icon={Utensils} tone="emerald" />
            <StatCard label="Active" value={data.active_donations} icon={Package} />
            <StatCard label="Completed" value={data.completed_donations} icon={CheckCircle2} tone="emerald" />
            <StatCard label="Pending" value={data.pending_donations} icon={Clock} tone="amber" />
            <StatCard
              label="Total Food (kg)"
              value={data.total_food_quantity_kg.toFixed(1)}
              icon={Scale}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <ProfileCompletionCard
              completion={data.profile_completion}
              profilePath="/donor/profile"
            />
            <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs">
              <h2 className="font-display mb-4 text-base font-bold text-[#112a1f]">
                Surplus Food Listings
              </h2>
              {data.total_donations === 0 ? (
                <div className="space-y-4">
                  <EmptyState
                    icon={Utensils}
                    title="No donation records yet"
                    description="Create your first surplus food listing to match with verified NGOs and volunteer pickup teams."
                  />
                  <div className="flex justify-center">
                    <Link
                      to="/donor/donations/new"
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      <PlusCircle className="h-4 w-4" />
                      Create Donation
                    </Link>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-600">
                  {data.total_donations} donation records tracked in MongoDB.
                </p>
              )}
            </section>
          </div>

          <DashboardMap
            title="Your Surplus Donation Locations"
            subtitle="Real pickup pins saved on your donations in MongoDB Atlas."
            markers={mapMarkers}
          />

          <ActivityPanel items={data.recent_activity} />
        </div>
      ) : null}
    </DashboardLayout>
  );
}
