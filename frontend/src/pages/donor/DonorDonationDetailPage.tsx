import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, CheckCircle2, Sparkles, Truck, XCircle } from "lucide-react";
import { Link, useParams } from "react-router-dom";

import { AIRescueInsight } from "../../components/AIRescueInsight";
import { AlertBanner } from "../../components/common/AlertBanner";
import { EmptyState } from "../../components/common/EmptyState";
import { LoadingSpinner } from "../../components/common/LoadingSpinner";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { LiveTrackingPanel } from "../../components/tracking/LiveTrackingPanel";
import { MatchScoreCard } from "../../components/MatchScoreCard";
import { useToast } from "../../context/ToastContext";
import { extractApiErrorMessage } from "../../services/apiClient";
import {
  donationService,
  requestAllocationService,
} from "../../services/redistributionService";
import { resolveUploadedAssetUrl } from "../../services/stakeholderService";
import { isNativeMobileApp } from "../../shared/utils/platform";
import type {
  ActiveVolunteerOption,
  AllocationRecord,
  DonationRecord,
  FoodRequestRecord,
  RecommendedNGORecord,
} from "../../types/redistribution";

export function DonorDonationDetailPage() {
  const { donationId = "" } = useParams();
  const { showToast } = useToast();

  const [donation, setDonation] = useState<DonationRecord | null>(null);
  const [requests, setRequests] = useState<FoodRequestRecord[]>([]);
  const [allocations, setAllocations] = useState<AllocationRecord[]>([]);
  const [volunteers, setVolunteers] = useState<ActiveVolunteerOption[]>([]);
  const [recommendations, setRecommendations] = useState<RecommendedNGORecord[]>([]);
  const [recLoading, setRecLoading] = useState(true);
  const [recError, setRecError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const [allocInputs, setAllocInputs] = useState<Record<string, string>>({});
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({});
  const [selectedVol, setSelectedVol] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [trackedAllocationId, setTrackedAllocationId] = useState<string | null>(null);

  const [editQty, setEditQty] = useState("");
  const [editInstructions, setEditInstructions] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      donationService.getDetail(donationId),
      donationService.listRequestsForDonation(donationId),
      requestAllocationService.listMyAllocations(donationId),
      requestAllocationService.listAvailableVolunteers(),
    ])
      .then(([d, reqs, allocs, vols]) => {
        if (!active) return;
        setDonation(d);
        setEditQty(String(d.quantity));
        setEditInstructions(d.pickup_instructions ?? "");
        setRequests(reqs);
        setAllocations(allocs);
        setVolunteers(vols);
        const defaults: Record<string, string> = {};
        reqs.forEach((r) => {
          defaults[r.id] = String(Math.min(r.requested_quantity, d.remaining_quantity || r.requested_quantity));
        });
        setAllocInputs(defaults);
        setError(null);
      })
      .catch((err) => {
        if (active) setError(extractApiErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    donationService
      .getRecommendedNGOs(donationId, 6)
      .then((res) => {
        if (!active) return;
        setRecommendations(res.recommendations);
        setRecError(null);
      })
      .catch((err) => {
        if (active) setRecError(extractApiErrorMessage(err));
      })
      .finally(() => {
        if (active) setRecLoading(false);
      });

    return () => {
      active = false;
    };
  }, [donationId, refreshTick]);

  const scrollToRequests = () => {
    document.getElementById("incoming-requests")?.scrollIntoView({ behavior: "smooth" });
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    setSavingEdit(true);
    try {
      await donationService.update(donationId, {
        quantity: Number(editQty),
        pickup_instructions: editInstructions.trim(),
      });
      showToast("Donation updated.", "success");
      setRefreshTick((t) => t + 1);
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setSavingEdit(false);
    }
  };

  const handleApprove = async (req: FoodRequestRecord) => {
    setBusyId(req.id);
    try {
      const qty = Number(allocInputs[req.id] || req.requested_quantity);
      await requestAllocationService.approveRequest(req.id, {
        allocated_quantity: qty,
        notes: decisionNotes[req.id] || "",
      });
      showToast(`Allocated ${qty} ${donation?.unit ?? ""} to ${req.ngo_name}.`, "success");
      setRefreshTick((t) => t + 1);
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (req: FoodRequestRecord) => {
    setBusyId(req.id);
    try {
      await requestAllocationService.rejectRequest(req.id, decisionNotes[req.id] || "");
      showToast(`Declined request from ${req.ngo_name}.`, "info");
      setRefreshTick((t) => t + 1);
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleAssignVolunteer = async (allocationId: string) => {
    const volId = selectedVol[allocationId];
    if (!volId) {
      showToast("Select a volunteer first.", "error");
      return;
    }
    setBusyId(allocationId);
    try {
      await requestAllocationService.assignVolunteer(allocationId, { volunteer_user_id: volId });
      showToast("Volunteer assigned to pickup.", "success");
      setRefreshTick((t) => t + 1);
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  const nativeMobile = isNativeMobileApp();

  return (
    <DashboardLayout
      title={donation?.food_name ?? "Donation Details"}
      subtitle="Review incoming NGO requests, allocate quantities, and track volunteer deliveries."
      showBack
      backTo="/donor/donations"
    >
      <div className="space-y-6">
        {!nativeMobile && (
          <Link
            to="/donor/donations"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to My Donations
          </Link>
        )}

        {loading ? (
          <LoadingSpinner label="Loading donation details..." />
        ) : error ? (
          <AlertBanner variant="error" message={error} />
        ) : donation ? (
          <>
            {/* Summary Card */}
            <section className="rounded-2xl border border-[#123D2C]/10 bg-white p-5 shadow-2xs sm:p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-lg font-bold text-[#17251D] sm:text-xl">
                      {donation.food_name}
                    </h2>
                    <span className="rounded-full border border-[#16865B]/20 bg-[#E8F5EE] px-2.5 py-0.5 text-xs font-semibold text-[#123D2C]">
                      {donation.status.replace(/_/g, " ")}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-[#66756B]">{donation.description || "No description"}</p>
                </div>
                <div className="rounded-xl border border-[#123D2C]/10 bg-[#F7FAF8] px-3.5 py-2.5 text-xs text-[#66756B] sm:text-right">
                  <p className="font-semibold text-[#17251D]">
                    {donation.remaining_quantity} / {donation.quantity} {donation.unit} remaining
                  </p>
                  <p className="mt-0.5">Expires: {new Date(donation.expires_at).toLocaleString()}</p>
                </div>
              </div>

              {donation.food_images.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-3">
                  {donation.food_images.map((img) => (
                    <img
                      key={img.id}
                      src={resolveUploadedAssetUrl(img.url) ?? ""}
                      alt={donation.food_name}
                      className="h-20 w-24 rounded-xl border border-slate-200 object-cover"
                    />
                  ))}
                </div>
              )}

              {["AVAILABLE", "REQUESTED"].includes(donation.status) && (
                <form
                  onSubmit={handleSaveEdit}
                  className="mt-5 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4 sm:items-end"
                >
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Edit Quantity ({donation.unit})
                    </label>
                      <input
                        type="number"
                        min="1"
                        step="any"
                        value={editQty}
                        onChange={(e) => setEditQty(e.target.value)}
                        className="mt-1 min-h-[44px] w-full rounded-xl border border-[#123D2C]/15 px-3 py-2 text-sm text-[#17251D]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-[#66756B]">
                        Pickup Instructions
                      </label>
                      <input
                        type="text"
                        value={editInstructions}
                        onChange={(e) => setEditInstructions(e.target.value)}
                        className="mt-1 min-h-[44px] w-full rounded-xl border border-[#123D2C]/15 px-3 py-2 text-sm text-[#17251D]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={savingEdit}
                      className="touch-target rounded-xl border border-[#123D2C]/15 bg-[#F7FAF8] px-4 py-2 text-xs font-semibold text-[#17251D] hover:bg-[#E8F5EE]"
                    >
                      {savingEdit ? "Saving..." : "Update Listing"}
                    </button>
                </form>
              )}
            </section>

            {/* Rule-Based Recommended Verified NGOs */}
            <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-[#112a1f]">
                    Recommended Verified NGOs (Rule-Based Matching)
                  </h2>
                </div>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                  Engine: rule_based_v1
                </span>
              </div>

              {recLoading ? (
                <LoadingSpinner label="Evaluating verified NGO compatibility..." />
              ) : recError ? (
                <AlertBanner variant="error" message={recError} />
              ) : recommendations.length === 0 ? (
                <EmptyState
                  icon={Sparkles}
                  title="No verified NGOs matched yet"
                  description="Approved NGOs matching this donation's city, category, and storage requirements will appear here."
                />
              ) : (
                <div className="space-y-4">
                  <AIRescueInsight
                    foodName={donation.food_name}
                    remainingQuantity={donation.remaining_quantity}
                    unit={donation.unit}
                    recommendations={recommendations}
                    pendingRequestsCount={requests.filter((r) => r.status === "PENDING").length}
                    onJumpToRequests={scrollToRequests}
                  />
                  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {recommendations.map((rec, idx) => (
                      <MatchScoreCard
                        key={rec.ngo_id}
                        recommendation={rec}
                        rank={idx + 1}
                        onJumpToRequests={scrollToRequests}
                      />
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Incoming Requests */}
            <section
              id="incoming-requests"
              className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs"
            >
              <h2 className="font-display mb-4 text-base font-bold text-[#112a1f]">
                Incoming NGO Requests ({requests.length})
              </h2>
              {requests.length === 0 ? (
                <EmptyState
                  icon={CheckCircle2}
                  title="No requests received yet"
                  description="Approved NGOs browsing available food can submit requests for this listing."
                />
              ) : (
                <div className="space-y-4">
                  {requests.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-xl border border-slate-200 bg-[#f6fbf8] p-4 text-sm"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-bold text-[#112a1f]">{req.ngo_name}</p>
                            <span className="rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                              {req.status}
                            </span>
                            <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                              Urgency: {req.urgency}
                            </span>
                            {req.match_score && (
                              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                                Match {req.match_score.score}/100
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-slate-600">
                            Requested: <strong>{req.requested_quantity} {donation.unit}</strong> ·
                            Beneficiaries: {req.beneficiaries_count}
                            {req.ngo_details?.city ? ` · ${req.ngo_details.city}` : ""}
                          </p>
                          {req.notes && <p className="mt-1 text-xs text-slate-500">Notes: {req.notes}</p>}
                          {req.match_score && req.match_score.reasons.length > 0 && (
                            <p className="mt-1 text-[11px] text-emerald-800">
                              {req.match_score.reasons.join(" · ")}
                            </p>
                          )}
                        </div>
                      </div>

                      {req.status === "PENDING" && donation.remaining_quantity > 0 && (
                        <div className="mt-4 grid gap-3 border-t border-[#123D2C]/10 pt-3 sm:grid-cols-4 sm:items-end">
                          <div>
                            <label className="block text-xs font-semibold text-[#66756B]">
                              Allocate Qty ({donation.unit})
                            </label>
                            <input
                              type="number"
                              min="0.5"
                              max={Math.min(req.requested_quantity, donation.remaining_quantity)}
                              step="any"
                              value={allocInputs[req.id] ?? ""}
                              onChange={(e) =>
                                setAllocInputs((prev) => ({ ...prev, [req.id]: e.target.value }))
                              }
                              className="mt-1 min-h-[44px] w-full rounded-xl border border-[#123D2C]/15 bg-white px-3 py-1.5 text-sm"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold text-[#66756B]">
                              Approval / Rejection Notes
                            </label>
                            <input
                              type="text"
                              placeholder="Optional note for NGO"
                              value={decisionNotes[req.id] ?? ""}
                              onChange={(e) =>
                                setDecisionNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                              }
                              className="mt-1 min-h-[44px] w-full rounded-xl border border-[#123D2C]/15 bg-white px-3 py-1.5 text-sm"
                            />
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={busyId === req.id}
                              onClick={() => void handleApprove(req)}
                              className="touch-target flex-1 rounded-xl bg-[#16865B] px-3 py-2 text-xs font-semibold text-white hover:bg-[#123D2C] disabled:opacity-60"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={busyId === req.id}
                              onClick={() => void handleReject(req)}
                              aria-label="Reject request"
                              className="touch-target inline-flex items-center justify-center rounded-xl border border-[#D94F4F]/30 bg-[#D94F4F]/10 px-3.5 py-2 text-xs font-semibold text-[#D94F4F] hover:bg-[#D94F4F]/15 disabled:opacity-60"
                            >
                              <XCircle className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Allocations & Delivery Tracking */}
            <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs">
              <div className="mb-4 flex items-center gap-2">
                <Truck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-[#112a1f]">
                  Allocations &amp; Delivery Tracking ({allocations.length})
                </h2>
              </div>
              {allocations.length === 0 ? (
                <EmptyState
                  icon={Truck}
                  title="No allocations created yet"
                  description="Approve an NGO request above to allocate food and assign a volunteer."
                />
              ) : (
                <div className="space-y-4">
                  {allocations.map((alloc) => (
                    <div
                      key={alloc.id}
                      className="rounded-xl border border-slate-200 bg-[#f6fbf8] p-4 text-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-bold text-[#112a1f]">
                            {alloc.ngo_name} — {alloc.allocated_quantity} {alloc.unit}
                          </p>
                          <p className="text-xs text-slate-500">
                            Volunteer: {alloc.volunteer_name || "Awaiting volunteer"} · Delivery to:{" "}
                            {alloc.delivery_address || alloc.delivery_city || "NGO address"}
                          </p>
                        </div>
                        <span className="rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                          {alloc.status}
                        </span>
                      </div>

                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setTrackedAllocationId((cur) => (cur === alloc.id ? null : alloc.id))
                          }
                          className="rounded-lg border border-emerald-200 bg-white px-3 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                        >
                          {trackedAllocationId === alloc.id
                            ? "Hide Live Tracking"
                            : "Track Live Delivery"}
                        </button>
                      </div>

                      {trackedAllocationId === alloc.id && (
                        <div className="mt-3">
                          <LiveTrackingPanel
                            allocationId={alloc.id}
                            role="DONOR"
                            title={`Live Delivery to ${alloc.ngo_name}`}
                          />
                        </div>
                      )}

                      {alloc.status === "ASSIGNMENT_PENDING" && (
                        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
                          <select
                            value={selectedVol[alloc.id] ?? ""}
                            onChange={(e) =>
                              setSelectedVol((prev) => ({ ...prev, [alloc.id]: e.target.value }))
                            }
                            className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-[#112a1f]"
                          >
                            <option value="">Select active volunteer...</option>
                            {volunteers.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.full_name} ({v.city || "N/A"} · {v.transportation_type})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={busyId === alloc.id}
                            onClick={() => void handleAssignVolunteer(alloc.id)}
                            className="rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                          >
                            Assign Volunteer
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : null}
      </div>
    </DashboardLayout>
  );
}
