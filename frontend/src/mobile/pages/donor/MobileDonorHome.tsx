import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, Clock, MapPin, Package, Plus, Scale, Utensils } from "lucide-react";
import { Link } from "react-router-dom";

import { AlertBanner } from "../../../components/common/AlertBanner";
import { EmptyState } from "../../../components/common/EmptyState";
import { LoadingSpinner } from "../../../components/common/LoadingSpinner";
import { ActivityPanel } from "../../../components/dashboard/ActivityPanel";
import { ProfileCompletionCard } from "../../../components/dashboard/ProfileCompletionCard";
import { DashboardMap, type MapMarkerItem } from "../../../components/DashboardMap";
import { useAuth } from "../../../context/AuthContext";
import { extractApiErrorMessage } from "../../../services/apiClient";
import { donationService } from "../../../services/redistributionService";
import { donorService } from "../../../services/stakeholderService";
import type { DonorDashboardData } from "../../../types/phase2";
import type { DonationRecord } from "../../../types/redistribution";
import { MobileAppShell } from "../../layouts/MobileAppShell";

export function MobileDonorHome() {
  const { user } = useAuth();
  const [data, setData] = useState<DonorDashboardData | null>(null);
  const [recentDonations, setRecentDonations] = useState<DonationRecord[]>([]);
  const [mapMarkers, setMapMarkers] = useState<MapMarkerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      donorService.getDashboard(),
      donationService.listMy({ page: 1, limit: 20 }).catch(() => null),
    ])
      .then(([res, donationsRes]) => {
        if (!active) return;
        setData(res);
        if (donationsRes?.items) {
          setRecentDonations(donationsRes.items.slice(0, 4));
          setMapMarkers(
            donationsRes.items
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
              }))
          );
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

  const firstName = user?.full_name?.split(" ")[0] || "Donor";

  return (
    <MobileAppShell
      title={`Hi, ${firstName}`}
      subtitle="Donor Rescue Feed"
      fab={
        <Link
          to="/donor/donations/new"
          aria-label="Create donation"
          className="inline-flex h-14 items-center gap-2 rounded-2xl bg-[#0F3828] px-5 text-sm font-bold text-white shadow-xl active:bg-[#16865B]"
        >
          <Plus className="h-5 w-5" />
          <span>Donate</span>
        </Link>
      }
    >
      {loading ? (
        <LoadingSpinner label="Loading your mobile feed..." />
      ) : error ? (
        <AlertBanner variant="error" message={error} />
      ) : data ? (
        <div className="space-y-4">
          {/* Mobile Hero Impact Card */}
          <section className="rounded-3xl bg-[#0F3828] p-5 text-white shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A6E8C7]">
                  Total Food Shared
                </p>
                <p className="font-display mt-1 text-3xl font-extrabold">
                  {data.total_food_quantity_kg.toFixed(1)} kg
                </p>
                <p className="mt-1 text-xs text-[#CDE8DA]">
                  {data.completed_donations} completed rescues · {data.active_donations} active
                </p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15">
                <Scale className="h-5 w-5 text-[#A6E8C7]" />
              </span>
            </div>
            <div className="mt-4 flex gap-2">
              <Link
                to="/donor/donations/new"
                className="touch-target flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#22A06B] px-3 py-2.5 text-xs font-bold text-white"
              >
                <Plus className="h-4 w-4" />
                New Donation
              </Link>
              <Link
                to="/donor/donations"
                className="touch-target flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-white/15 px-3 py-2.5 text-xs font-semibold text-white"
              >
                All Listings
              </Link>
            </div>
          </section>

          {/* Horizontal KPI Chips */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl border border-[#123D2C]/10 bg-white p-3.5 shadow-2xs">
              <Utensils className="h-4 w-4 text-[#16865B]" />
              <p className="font-display mt-2 text-xl font-bold text-[#17251D]">
                {data.total_donations}
              </p>
              <p className="text-[11px] text-[#66756B]">Listings</p>
            </div>
            <div className="rounded-2xl border border-[#123D2C]/10 bg-white p-3.5 shadow-2xs">
              <Clock className="h-4 w-4 text-[#D99A24]" />
              <p className="font-display mt-2 text-xl font-bold text-[#17251D]">
                {data.pending_donations}
              </p>
              <p className="text-[11px] text-[#66756B]">Pending</p>
            </div>
            <div className="rounded-2xl border border-[#123D2C]/10 bg-white p-3.5 shadow-2xs">
              <CheckCircle2 className="h-4 w-4 text-[#16865B]" />
              <p className="font-display mt-2 text-xl font-bold text-[#17251D]">
                {data.completed_donations}
              </p>
              <p className="text-[11px] text-[#66756B]">Completed</p>
            </div>
          </div>

          <ProfileCompletionCard completion={data.profile_completion} profilePath="/donor/profile" />

          {/* Recent Donations */}
          <section className="rounded-3xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-[#17251D]">Recent Donations</h2>
              <Link
                to="/donor/donations"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#16865B]"
              >
                See all
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {recentDonations.length === 0 ? (
              <EmptyState
                icon={Package}
                title="No donations yet"
                description="Tap Donate below to list surplus meals for verified NGOs."
              />
            ) : (
              <div className="space-y-2.5">
                {recentDonations.map((d) => (
                  <Link
                    key={d.id}
                    to={`/donor/donations/${d.id}`}
                    className="flex items-center justify-between gap-3 rounded-2xl bg-[#F7FAF8] p-3.5 active:bg-[#E8F5EE]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#17251D]">{d.food_name}</p>
                      <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-[#66756B]">
                        <MapPin className="h-3 w-3 shrink-0 text-[#16865B]" />
                        {d.remaining_quantity}/{d.quantity} {d.unit} · {d.pickup_city}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-[#E2F3EA] px-2.5 py-1 text-[10px] font-bold text-[#0F3828]">
                      {d.status.replace(/_/g, " ")}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <DashboardMap
            title="Pickup Locations"
            subtitle="Saved coordinates from your donation listings."
            markers={mapMarkers}
          />

          <ActivityPanel items={data.recent_activity} />
        </div>
      ) : null}
    </MobileAppShell>
  );
}
