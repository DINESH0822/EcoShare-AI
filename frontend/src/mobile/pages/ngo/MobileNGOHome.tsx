import { useEffect, useState } from "react";
import { ArrowRight, Building2, CheckCircle2, ClipboardList, MapPin, Package, Scale, Search, ShieldCheck, Truck, Users } from "lucide-react";
import { Link } from "react-router-dom";

import { AlertBanner } from "../../../components/common/AlertBanner";
import { EmptyState } from "../../../components/common/EmptyState";
import { LoadingSpinner } from "../../../components/common/LoadingSpinner";
import { VerificationBadge } from "../../../components/common/StatusBadges";
import { ActivityPanel } from "../../../components/dashboard/ActivityPanel";
import { ProfileCompletionCard } from "../../../components/dashboard/ProfileCompletionCard";
import { DashboardMap, type MapMarkerItem } from "../../../components/DashboardMap";
import { extractApiErrorMessage } from "../../../services/apiClient";
import { donationService } from "../../../services/redistributionService";
import { ngoService } from "../../../services/stakeholderService";
import type { NGODashboardData } from "../../../types/phase2";
import type { DonationRecord } from "../../../types/redistribution";
import { MobileAppShell } from "../../layouts/MobileAppShell";

export function MobileNGOHome() {
  const [data, setData] = useState<NGODashboardData | null>(null);
  const [nearby, setNearby] = useState<DonationRecord[]>([]);
  const [mapMarkers, setMapMarkers] = useState<MapMarkerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([ngoService.getDashboard(), ngoService.getProfile().catch(() => null)])
      .then(async ([res, profileRes]) => {
        if (!active) return;
        setData(res);
        const markers: MapMarkerItem[] = [];
        const profile = profileRes?.profile;
        if (profile && typeof profile.latitude === "number" && typeof profile.longitude === "number") {
          markers.push({
            id: `ngo-${profile.id}`,
            kind: "ngo",
            title: profile.organization_name || "Your NGO Center",
            subtitle: "Verified NGO hub",
            status: profile.verification_status,
            address: profile.address,
            city: profile.city,
            latitude: profile.latitude,
            longitude: profile.longitude,
          });
        }
        if (res.verification_status === "APPROVED") {
          const avail = await donationService.browseAvailable({ page: 1, limit: 20 }).catch(() => null);
          if (avail?.items) {
            setNearby(avail.items.slice(0, 4));
            avail.items.forEach((d) => {
              if (typeof d.latitude === "number" && typeof d.longitude === "number") {
                markers.push({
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
        if (active) setMapMarkers(markers);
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
    <MobileAppShell title="NGO Hub" subtitle="Food discovery & community relief">
      {loading ? (
        <LoadingSpinner label="Loading NGO hub..." />
      ) : error ? (
        <AlertBanner variant="error" message={error} />
      ) : data ? (
        <div className="space-y-4">
          {/* Pine Summary Card */}
          <section className="rounded-3xl bg-[#0F3828] p-5 text-white shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A6E8C7]">
                  Food Received
                </p>
                <p className="font-display mt-1 text-3xl font-extrabold">
                  {data.total_food_received_kg.toFixed(1)} kg
                </p>
                <p className="mt-1 text-xs text-[#CDE8DA]">
                  {data.beneficiary_count} beneficiaries · {data.completed_distributions} distributions
                </p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15">
                <Scale className="h-5 w-5 text-[#A6E8C7]" />
              </span>
            </div>
            <div className="mt-4 flex gap-2">
              <Link
                to="/ngo/browse"
                className="touch-target flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#22A06B] px-3 py-2.5 text-xs font-bold text-white"
              >
                <Search className="h-4 w-4" />
                Discover Food
              </Link>
              <Link
                to="/ngo/deliveries"
                className="touch-target flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-white/15 px-3 py-2.5 text-xs font-semibold text-white"
              >
                <Truck className="h-4 w-4" />
                Deliveries
              </Link>
            </div>
          </section>

          {/* Verification Status Card */}
          <div className="flex items-center justify-between gap-3 rounded-3xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#16865B]" />
                <span className="text-xs font-bold text-[#17251D]">Verification</span>
                <VerificationBadge status={data.verification_status} />
              </div>
              <p className="mt-1 text-xs text-[#66756B]">
                {data.verification_status === "APPROVED"
                  ? "Verified to request and receive surplus meals."
                  : data.rejection_reason || "Awaiting admin verification."}
              </p>
            </div>
            <Link
              to="/ngo/verification"
              className="shrink-0 rounded-xl bg-[#F0F5F1] px-3 py-2 text-xs font-bold text-[#0F3828]"
            >
              Status
            </Link>
          </div>

          {/* Compact 2x2 Metrics */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl border border-[#123D2C]/10 bg-white p-3.5 shadow-2xs">
              <Package className="h-4 w-4 text-[#16865B]" />
              <p className="font-display mt-2 text-xl font-bold text-[#17251D]">
                {data.total_donations_received}
              </p>
              <p className="text-[11px] text-[#66756B]">Received Batches</p>
            </div>
            <div className="rounded-2xl border border-[#123D2C]/10 bg-white p-3.5 shadow-2xs">
              <ClipboardList className="h-4 w-4 text-[#D99A24]" />
              <p className="font-display mt-2 text-xl font-bold text-[#17251D]">
                {data.active_requests}
              </p>
              <p className="text-[11px] text-[#66756B]">Active Requests</p>
            </div>
            <div className="rounded-2xl border border-[#123D2C]/10 bg-white p-3.5 shadow-2xs">
              <CheckCircle2 className="h-4 w-4 text-[#16865B]" />
              <p className="font-display mt-2 text-xl font-bold text-[#17251D]">
                {data.completed_distributions}
              </p>
              <p className="text-[11px] text-[#66756B]">Distributions</p>
            </div>
            <div className="rounded-2xl border border-[#123D2C]/10 bg-white p-3.5 shadow-2xs">
              <Users className="h-4 w-4 text-[#3979C6]" />
              <p className="font-display mt-2 text-xl font-bold text-[#17251D]">
                {data.beneficiary_count}
              </p>
              <p className="text-[11px] text-[#66756B]">Beneficiaries</p>
            </div>
          </div>

          <ProfileCompletionCard completion={data.profile_completion} profilePath="/ngo/profile" />

          {/* Nearby Available Food Feed */}
          <section className="rounded-3xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-[#17251D]">Available Surplus</h2>
              <Link
                to="/ngo/browse"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#16865B]"
              >
                Browse
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            {nearby.length === 0 ? (
              <EmptyState
                icon={Building2}
                title="No matching listings yet"
                description="Verified NGOs can browse newly published donations in Discover."
              />
            ) : (
              <div className="space-y-2.5">
                {nearby.map((d) => (
                  <Link
                    key={d.id}
                    to="/ngo/browse"
                    className="flex items-center justify-between gap-3 rounded-2xl bg-[#F7FAF8] p-3.5 active:bg-[#E8F5EE]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#17251D]">{d.food_name}</p>
                      <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-[#66756B]">
                        <MapPin className="h-3 w-3 shrink-0 text-[#16865B]" />
                        {d.remaining_quantity} {d.unit} · {d.pickup_city}
                      </p>
                    </div>
                    {d.match_preview && (
                      <span className="shrink-0 rounded-full bg-[#E2F3EA] px-2.5 py-1 text-[11px] font-bold text-[#0F3828]">
                        {d.match_preview.score}/100
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            )}
          </section>

          <DashboardMap
            title="NGO & Surplus Map"
            subtitle="Your NGO hub and active geolocated donations."
            markers={mapMarkers}
          />

          <ActivityPanel items={data.recent_activity} />
        </div>
      ) : null}
    </MobileAppShell>
  );
}
