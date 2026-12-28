import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, ClipboardList, Clock, Truck, XCircle } from "lucide-react";
import { Link } from "react-router-dom";

import { AlertBanner } from "../../components/common/AlertBanner";
import { DashboardSkeleton } from "../../components/common/DashboardSkeleton";
import { EmptyState } from "../../components/common/EmptyState";
import { StatCard } from "../../components/common/StatCard";
import { AvailabilityBadge } from "../../components/common/StatusBadges";
import { ActivityPanel } from "../../components/dashboard/ActivityPanel";
import { ProfileCompletionCard } from "../../components/dashboard/ProfileCompletionCard";
import { RescueHeroBanner } from "../../components/dashboard/RescueHeroBanner";
import { DashboardMap, type MapMarkerItem } from "../../components/DashboardMap";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import foodSharingBanner from "../../mobile/assets/food-sharing-banner.png";
import { extractApiErrorMessage } from "../../services/apiClient";
import { volunteerService } from "../../services/stakeholderService";
import { ecoStaggerContainerVariants } from "../../shared/motion/tokens";
import { isNativeMobileApp } from "../../shared/utils/platform";
import type { VolunteerDashboardData } from "../../types/phase2";

export function VolunteerDashboardPage() {
  const [data, setData] = useState<VolunteerDashboardData | null>(null);
  const [mapMarkers, setMapMarkers] = useState<MapMarkerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      volunteerService.getDashboard(),
      volunteerService.getProfile().catch(() => null),
    ])
      .then(([res, profileRes]) => {
        if (!active) return;
        setData(res);
        const profile = profileRes?.profile;
        if (profile && typeof profile.latitude === "number" && typeof profile.longitude === "number") {
          setMapMarkers([
            {
              id: `vol-${profile.id}`,
              kind: "task",
              title: "Your Dispatch Base",
              subtitle: `${profile.transportation_type} · ${profile.availability_status}`,
              status: profile.availability_status,
              address: profile.address,
              city: profile.city,
              latitude: profile.latitude,
              longitude: profile.longitude,
            },
          ]);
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
      title={nativeMobile ? "Volunteer Hub" : "Volunteer Dashboard"}
      subtitle={
        nativeMobile
          ? "Pickup assignments & live GPS"
          : "Manage pickup availability and prepare for rescue delivery assignments."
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
                alt="EcoShare Volunteer Food Rescue"
                className="absolute inset-0 h-full w-full object-cover opacity-50"
              />
              <div className="relative bg-gradient-to-r from-[#092C1D]/95 via-[#0F3828]/85 to-[#0F3828]/45 p-5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A6E8C7]">
                  Rescue · Redistribute · Nourish
                </p>
                <p className="font-display mt-1 text-3xl font-extrabold">
                  {data.completed_tasks} Runs
                </p>
                <p className="mt-1 text-xs text-[#CDE8DA]">
                  {data.active_tasks} active in queue · {data.total_assigned_tasks} total assigned
                </p>
                <div className="mt-4 flex gap-2">
                  <Link
                    to="/volunteer/tasks"
                    className="touch-target flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#22A06B] px-3 py-2.5 text-xs font-bold text-white shadow-sm"
                  >
                    <Truck className="h-4 w-4" />
                    Tasks &amp; Live GPS
                  </Link>
                  <Link
                    to="/volunteer/profile"
                    className="touch-target flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-white/15 px-3 py-2.5 text-xs font-semibold text-white backdrop-blur-xs"
                  >
                    Availability
                  </Link>
                </div>
              </div>
            </section>
          ) : (
            <RescueHeroBanner
              badgeText="LIVE RESCUE NETWORK · VOLUNTEER"
              headline="Collect & Deliver Surplus Meals"
              description="Accept nearby food rescue pickups, ride to donor kitchens, and hand off fresh meals safely to verified NGO partners."
              primaryAction={{
                label: "Tasks & Deliveries",
                to: "/volunteer/tasks",
                icon: Truck,
              }}
              secondaryAction={{
                label: "Update Availability",
                to: "/volunteer/profile",
                icon: ClipboardList,
              }}
              impactLabel="Completed runs"
              impactValue={data.completed_tasks}
              impactSubtext={`${data.active_tasks} active in queue`}
            />
          )}

          <div className="flex flex-col gap-3 rounded-2xl border border-[#123D2C]/10 bg-white px-4 py-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#66756B]">
                Current Dispatch Availability
              </p>
              <p className="mt-1 text-xs text-[#66756B] sm:text-sm">
                Update availability and service zones anytime from your Volunteer Profile.
              </p>
            </div>
            <AvailabilityBadge status={data.availability_status} />
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            <StatCard label="Assigned" value={data.total_assigned_tasks} icon={ClipboardList} />
            <StatCard label="Active" value={data.active_tasks} icon={Clock} tone="amber" />
            <StatCard label="Completed" value={data.completed_tasks} icon={CheckCircle2} tone="emerald" />
            <StatCard label="Cancelled" value={data.cancelled_tasks} icon={XCircle} tone="red" />
          </div>

          <div className="grid min-w-0 gap-5 lg:grid-cols-2">
            <ProfileCompletionCard
              completion={data.profile_completion}
              profilePath="/volunteer/profile"
            />
            <section className="min-w-0 overflow-hidden rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs sm:p-6">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-[#17251D]">
                  Pickup &amp; Delivery Queue
                </h2>
                <Link
                  to="/volunteer/tasks"
                  className="text-xs font-semibold text-[#16865B] hover:text-[#123D2C]"
                >
                  Open Tasks →
                </Link>
              </div>
              {data.total_assigned_tasks === 0 ? (
                <div className="space-y-4">
                  <EmptyState
                    icon={Truck}
                    title="No pickup tasks assigned yet"
                    description="Visit Tasks & Deliveries to accept open food rescue pickups or view new assignments."
                  />
                  <div className="flex justify-center">
                    <Link
                      to="/volunteer/tasks"
                      className="touch-target inline-flex items-center gap-2 rounded-xl bg-[#16865B] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#123D2C]"
                    >
                      <Truck className="h-4 w-4" />
                      Open Tasks &amp; Deliveries
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-[#66756B]">
                    You have <strong className="text-[#17251D]">{data.active_tasks}</strong> active and{" "}
                    <strong className="text-[#17251D]">{data.total_assigned_tasks}</strong> total tasks recorded in MongoDB.
                  </p>
                  <Link
                    to="/volunteer/tasks"
                    className="touch-target inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#123D2C] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#16865B] sm:w-auto"
                  >
                    <Truck className="h-4 w-4" />
                    Go to Tasks &amp; Live GPS
                  </Link>
                </div>
              )}
            </section>
          </div>

          <DashboardMap
            title="Volunteer Dispatch Base Location"
            subtitle="Your saved base coordinates from Volunteer Profile."
            markers={mapMarkers}
            emptyMessage="No base coordinates saved yet. Open Volunteer Profile and use LocationPicker to set your service base."
          />

          <ActivityPanel items={data.recent_activity} />
        </motion.div>
      ) : null}
    </DashboardLayout>
  );
}
