import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardList,
  MapPin,
  Package,
  Scale,
  Search,
  Truck,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";

import { AlertBanner } from "../../components/common/AlertBanner";
import { DashboardSkeleton } from "../../components/common/DashboardSkeleton";
import { EmptyState } from "../../components/common/EmptyState";
import { StatCard } from "../../components/common/StatCard";
import { VerificationBadge } from "../../components/common/StatusBadges";
import { ActivityPanel } from "../../components/dashboard/ActivityPanel";
import { ProfileCompletionCard } from "../../components/dashboard/ProfileCompletionCard";
import { RescueHeroBanner } from "../../components/dashboard/RescueHeroBanner";
import { DashboardMap, type MapMarkerItem } from "../../components/DashboardMap";
import { DemandForecastPanel } from "../../components/forecast/DemandForecastPanel";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import foodSharingBanner from "../../mobile/assets/food-sharing-banner.png";
import { aiForecastService } from "../../services/aiForecastService";
import { extractApiErrorMessage } from "../../services/apiClient";
import { donationService } from "../../services/redistributionService";
import { ngoService } from "../../services/stakeholderService";
import { ecoStaggerContainerVariants } from "../../shared/motion/tokens";
import { isNativeMobileApp } from "../../shared/utils/platform";
import type { ModelMetricsData, NGODemandForecastData } from "../../types/forecast";
import type { NGODashboardData } from "../../types/phase2";
import type { DonationRecord } from "../../types/redistribution";

export function NGODashboardPage() {
  const [data, setData] = useState<NGODashboardData | null>(null);
  const [nearbyDonations, setNearbyDonations] = useState<DonationRecord[]>([]);
  const [mapMarkers, setMapMarkers] = useState<MapMarkerItem[]>([]);
  const [forecast, setForecast] = useState<NGODemandForecastData | null>(null);
  const [modelMetrics, setModelMetrics] = useState<ModelMetricsData | null>(null);
  const [forecastLoading, setForecastLoading] = useState(true);
  const [forecastError, setForecastError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      ngoService.getDashboard(),
      ngoService.getProfile().catch(() => null),
      aiForecastService.getModelMetrics().catch(() => null),
    ])
      .then(async ([res, profileRes, metricsRes]) => {
        if (!active) return;
        setData(res);
        if (metricsRes) setModelMetrics(metricsRes);
        const profile = profileRes?.profile;
        if (profile?.id) {
          aiForecastService
            .getNgoForecast(profile.id)
            .then((fc) => {
              if (active) {
                setForecast(fc);
                setForecastError(null);
              }
            })
            .catch((err) => {
              if (active) setForecastError(extractApiErrorMessage(err));
            })
            .finally(() => {
              if (active) setForecastLoading(false);
            });
        } else {
          setForecastLoading(false);
          setForecastError("NGO profile not found for demand forecasting.");
        }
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
            setNearbyDonations(avail.items.slice(0, 4));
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

  const nativeMobile = isNativeMobileApp();

  return (
    <DashboardLayout
      title={nativeMobile ? "NGO Hub" : "NGO Dashboard"}
      subtitle={
        nativeMobile
          ? "Food discovery & community relief"
          : "Monitor organization verification, capacity readiness, and redistribution metrics."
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
                alt="Share Food, Reduce Waste, Feed People"
                className="absolute inset-0 h-full w-full object-cover opacity-55"
              />
              <div className="relative bg-gradient-to-r from-[#092C1D]/95 via-[#0F3828]/85 to-[#0F3828]/40 p-5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A6E8C7]">
                  Feed People · Food Received
                </p>
                <p className="font-display mt-1 text-3xl font-extrabold">
                  {data.total_food_received_kg.toFixed(1)} kg
                </p>
                <p className="mt-1 text-xs text-[#CDE8DA]">
                  {data.beneficiary_count} beneficiaries · {data.completed_distributions} distributions
                </p>
                <div className="mt-4 flex gap-2">
                  <Link
                    to="/ngo/browse"
                    className="touch-target flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#22A06B] px-3 py-2.5 text-xs font-bold text-white shadow-sm"
                  >
                    <Search className="h-4 w-4" />
                    Discover Food
                  </Link>
                  <Link
                    to="/ngo/deliveries"
                    className="touch-target flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-white/15 px-3 py-2.5 text-xs font-semibold text-white backdrop-blur-xs"
                  >
                    <Truck className="h-4 w-4" />
                    Deliveries
                  </Link>
                </div>
              </div>
            </section>
          ) : (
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
          )}

          {/* Verification Status Banner */}
          <div className="flex flex-col gap-3 rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#66756B]">
                  Verification Status:
                </span>
                <VerificationBadge status={data.verification_status} />
              </div>
              {data.verification_status === "PENDING" && (
                <p className="text-xs text-[#66756B]">
                  Your organization registration is awaiting administrator review. Complete your
                  organization profile and upload registration documents to speed up approval.
                </p>
              )}
              {data.verification_status === "REJECTED" && (
                <p className="text-xs text-[#D94F4F]">
                  Rejected: {data.rejection_reason || "No reason recorded."}
                </p>
              )}
              {data.verification_status === "APPROVED" && (
                <p className="text-xs text-[#16865B]">
                  Approved for EcoShare AI redistribution operations.
                </p>
              )}
            </div>
            <Link
              to="/ngo/verification"
              className="touch-target inline-flex items-center justify-center rounded-xl border border-[#123D2C]/15 bg-[#F7FAF8] px-4 py-2 text-xs font-semibold text-[#17251D] hover:bg-[#E8F5EE]"
            >
              View Verification Details
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 lg:gap-4">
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
            <div className="col-span-2 sm:col-span-1">
              <StatCard label="Beneficiaries" value={data.beneficiary_count} icon={Users} />
            </div>
          </div>

          <div className="grid min-w-0 gap-5 lg:grid-cols-2">
            <ProfileCompletionCard
              completion={data.profile_completion}
              profilePath="/ngo/profile"
            />
            <section className="min-w-0 overflow-hidden rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs sm:p-6">
              <div className="mb-4 flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-[#17251D]">
                  Available Food Nearby
                </h2>
                <Link
                  to="/ngo/browse"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#16865B] hover:text-[#123D2C]"
                >
                  Browse all
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              {nearbyDonations.length === 0 ? (
                <EmptyState
                  icon={Building2}
                  title={data.active_requests > 0 ? `${data.active_requests} active requests` : "No available listings right now"}
                  description="Approved NGOs can browse and request matched food batches in Discover."
                />
              ) : (
                <div className="space-y-2.5">
                  {nearbyDonations.map((d) => (
                    <Link
                      key={d.id}
                      to="/ngo/browse"
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#123D2C]/10 bg-[#F7FAF8] p-3.5 transition-colors hover:border-[#16865B]/30 hover:bg-[#E8F5EE]/50"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#17251D]">
                          {d.food_name}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-[#66756B]">
                          <MapPin className="h-3 w-3 shrink-0 text-[#16865B]" />
                          {d.remaining_quantity} {d.unit} · {d.pickup_city}
                        </p>
                      </div>
                      {d.match_preview && (
                        <span className="shrink-0 rounded-full bg-[#E8F5EE] px-2.5 py-1 text-[11px] font-bold text-[#123D2C]">
                          {d.match_preview.score}/100
                        </span>
                      )}
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </div>

          <DemandForecastPanel
            forecast={forecast}
            metrics={modelMetrics}
            loading={forecastLoading}
            error={forecastError}
            compact={nativeMobile}
          />

          <DashboardMap
            title="NGO Center & Available Surplus Map"
            subtitle="Your NGO location and available geolocated surplus donations."
            markers={mapMarkers}
          />

          <ActivityPanel items={data.recent_activity} />
        </motion.div>
      ) : null}
    </DashboardLayout>
  );
}
