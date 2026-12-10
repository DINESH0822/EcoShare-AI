import { useEffect, useState } from "react";
import { CheckCircle2, ClipboardList, Clock, Truck, XCircle } from "lucide-react";
import { Link } from "react-router-dom";

import { AlertBanner } from "../../components/common/AlertBanner";
import { EmptyState } from "../../components/common/EmptyState";
import { LoadingSpinner } from "../../components/common/LoadingSpinner";
import { StatCard } from "../../components/common/StatCard";
import { AvailabilityBadge } from "../../components/common/StatusBadges";
import { ActivityPanel } from "../../components/dashboard/ActivityPanel";
import { ProfileCompletionCard } from "../../components/dashboard/ProfileCompletionCard";
import { RescueHeroBanner } from "../../components/dashboard/RescueHeroBanner";
import { DashboardMap, type MapMarkerItem } from "../../components/DashboardMap";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { extractApiErrorMessage } from "../../services/apiClient";
import { volunteerService } from "../../services/stakeholderService";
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

  return (
    <DashboardLayout
      title="Volunteer Dashboard"
      subtitle="Manage pickup availability and prepare for rescue delivery assignments."
    >
      {loading ? (
        <LoadingSpinner label="Loading volunteer dashboard..." />
      ) : error ? (
        <AlertBanner variant="error" message={error} />
      ) : data ? (
        <div className="space-y-6">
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

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-900/10 bg-white px-5 py-4 shadow-2xs">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Current Dispatch Availability
              </p>
              <p className="mt-1 text-sm text-slate-600">
                Update availability and service zones anytime from your Volunteer Profile.
              </p>
            </div>
            <AvailabilityBadge status={data.availability_status} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Assigned Tasks" value={data.total_assigned_tasks} icon={ClipboardList} />
            <StatCard label="Active Tasks" value={data.active_tasks} icon={Clock} tone="amber" />
            <StatCard label="Completed" value={data.completed_tasks} icon={CheckCircle2} tone="emerald" />
            <StatCard label="Cancelled" value={data.cancelled_tasks} icon={XCircle} tone="red" />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <ProfileCompletionCard
              completion={data.profile_completion}
              profilePath="/volunteer/profile"
            />
            <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs">
              <h2 className="font-display mb-4 text-base font-bold text-[#112a1f]">
                Pickup &amp; Delivery Queue
              </h2>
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
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      <Truck className="h-4 w-4" />
                      Open Tasks &amp; Deliveries
                    </Link>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-600">
                  {data.total_assigned_tasks} tasks recorded in MongoDB.
                </p>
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
        </div>
      ) : null}
    </DashboardLayout>
  );
}
