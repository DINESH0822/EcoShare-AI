import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  MapPin,
  Package,
  PlusCircle,
  Scale,
  Utensils,
} from "lucide-react";
import { Link } from "react-router-dom";

import { AlertBanner } from "../../components/common/AlertBanner";
import { DashboardSkeleton } from "../../components/common/DashboardSkeleton";
import { EmptyState } from "../../components/common/EmptyState";
import { StatCard } from "../../components/common/StatCard";
import { ActivityPanel } from "../../components/dashboard/ActivityPanel";
import { ProfileCompletionCard } from "../../components/dashboard/ProfileCompletionCard";
import { RescueHeroBanner } from "../../components/dashboard/RescueHeroBanner";
import { DashboardMap, type MapMarkerItem } from "../../components/DashboardMap";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import foodSharingBanner from "../../mobile/assets/food-sharing-banner.png";
import { extractApiErrorMessage } from "../../services/apiClient";
import { donationService } from "../../services/redistributionService";
import { donorService } from "../../services/stakeholderService";
import { ecoStaggerContainerVariants, ecoStaggerItemVariants } from "../../shared/motion/tokens";
import { isNativeMobileApp } from "../../shared/utils/platform";
import type { DonorDashboardData } from "../../types/phase2";
import type { DonationRecord } from "../../types/redistribution";

export function DonorDashboardPage() {
  const [data, setData] = useState<DonorDashboardData | null>(null);
  const [recentDonations, setRecentDonations] = useState<DonationRecord[]>([]);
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
          setRecentDonations(donationsRes.items.slice(0, 4));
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

  const nativeMobile = isNativeMobileApp();

  return (
    <DashboardLayout
      title="Donor Dashboard"
      subtitle={
        nativeMobile
          ? "Donor Rescue Feed"
          : "Share surplus food, review ranked NGO requests, and follow rescues."
      }
    >
      {loading ? (
        <DashboardSkeleton compact={nativeMobile} cards={5} />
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
            <>
              <section className="relative overflow-hidden rounded-3xl bg-[#0F3828] text-white shadow-sm">
                <img
                  src={foodSharingBanner}
                  alt="Share Food, Reduce Waste, Feed People"
                  className="absolute inset-0 h-full w-full object-cover opacity-55"
                />
                <div className="relative bg-gradient-to-r from-[#092C1D]/95 via-[#0F3828]/85 to-[#0F3828]/40 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A6E8C7]">
                        Share Food · Reduce Waste
                      </p>
                      <p className="font-display mt-1 text-3xl font-extrabold">
                        {data.total_food_quantity_kg.toFixed(1)} kg
                      </p>
                      <p className="mt-1 text-xs text-[#CDE8DA]">
                        {data.completed_donations} completed rescues · {data.active_donations} active
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 flex gap-2">
                    <Link
                      to="/donor/donations/new"
                      className="touch-target flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#22A06B] px-3 py-2.5 text-xs font-bold text-white shadow-sm"
                    >
                      <PlusCircle className="h-4 w-4" />
                      New Donation
                    </Link>
                    <Link
                      to="/donor/donations"
                      className="touch-target flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-white/15 px-3 py-2.5 text-xs font-semibold text-white backdrop-blur-xs"
                    >
                      All Listings
                    </Link>
                  </div>
                </div>
              </section>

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
            </>
          ) : (
            <>
              <RescueHeroBanner
                badgeText="LIVE RESCUE NETWORK · DONOR"
                headline="Share Surplus, Nourish Communities"
                description="List surplus meals in seconds, review ranked NGO requests, and track volunteer pickups from kitchen to community."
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

              <motion.div variants={ecoStaggerItemVariants} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 lg:gap-4">
                <StatCard label="Total Listings" value={data.total_donations} icon={Utensils} tone="emerald" />
                <StatCard label="Active" value={data.active_donations} icon={Package} />
                <StatCard label="Completed" value={data.completed_donations} icon={CheckCircle2} tone="emerald" />
                <StatCard label="Pending" value={data.pending_donations} icon={Clock} tone="amber" />
                <div className="col-span-2 sm:col-span-1">
                  <StatCard
                    label="Food Shared (kg)"
                    value={data.total_food_quantity_kg.toFixed(1)}
                    icon={Scale}
                  />
                </div>
              </motion.div>
            </>
          )}

          <div className="grid min-w-0 gap-5 lg:grid-cols-2">
            <ProfileCompletionCard
              completion={data.profile_completion}
              profilePath="/donor/profile"
            />

            <section className="min-w-0 overflow-hidden rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs sm:p-6">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-[#17251D]">
                  Recent Food Listings
                </h2>
                <Link
                  to="/donor/donations"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#16865B] hover:text-[#123D2C]"
                >
                  View all
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              {recentDonations.length === 0 ? (
                <div className="space-y-4">
                  <EmptyState
                    icon={Utensils}
                    title="No donation records yet"
                    description="Create your first surplus food listing to match with verified NGOs and volunteer pickup teams."
                  />
                  <div className="flex justify-center">
                    <Link
                      to="/donor/donations/new"
                      className="touch-target inline-flex items-center gap-2 rounded-xl bg-[#16865B] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#123D2C]"
                    >
                      <PlusCircle className="h-4 w-4" />
                      Create Donation
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {recentDonations.map((d) => (
                    <Link
                      key={d.id}
                      to={`/donor/donations/${d.id}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#123D2C]/10 bg-[#F7FAF8] p-3.5 transition-colors hover:border-[#16865B]/30 hover:bg-[#E8F5EE]/50"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#17251D]">
                          {d.food_name}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-[#66756B]">
                          <MapPin className="h-3 w-3 shrink-0 text-[#16865B]" />
                          {d.remaining_quantity}/{d.quantity} {d.unit} · {d.pickup_city}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full border border-[#16865B]/20 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#123D2C]">
                        {d.status.replace(/_/g, " ")}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>

          <DashboardMap
            title="Your Surplus Donation Locations"
            subtitle="Real pickup pins saved on your donations in MongoDB Atlas."
            markers={mapMarkers}
          />

          <ActivityPanel items={data.recent_activity} />
        </motion.div>
      ) : null}
    </DashboardLayout>
  );
}
