import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Sparkles, Truck, XCircle } from "lucide-react";
import { useParams } from "react-router-dom";

import { AIRescueInsight } from "../../../components/AIRescueInsight";
import { AlertBanner } from "../../../components/common/AlertBanner";
import { EmptyState } from "../../../components/common/EmptyState";
import { LoadingSpinner } from "../../../components/common/LoadingSpinner";
import { MatchScoreCard } from "../../../components/MatchScoreCard";
import { LiveTrackingPanel } from "../../../components/tracking/LiveTrackingPanel";
import { useToast } from "../../../context/ToastContext";
import { extractApiErrorMessage } from "../../../services/apiClient";
import {
  donationService,
  requestAllocationService,
} from "../../../services/redistributionService";
import type {
  ActiveVolunteerOption,
  AllocationRecord,
  DonationRecord,
  FoodRequestRecord,
  RecommendedNGORecord,
} from "../../../types/redistribution";
import { MobileAppShell } from "../../layouts/MobileAppShell";

export function MobileDonorDonationDetail() {
  const { donationId = "" } = useParams();
  const { showToast } = useToast();

  const [donation, setDonation] = useState<DonationRecord | null>(null);
  const [requests, setRequests] = useState<FoodRequestRecord[]>([]);
  const [allocations, setAllocations] = useState<AllocationRecord[]>([]);
  const [volunteers, setVolunteers] = useState<ActiveVolunteerOption[]>([]);
  const [recommendations, setRecommendations] = useState<RecommendedNGORecord[]>([]);
  const [recLoading, setRecLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const [allocInputs, setAllocInputs] = useState<Record<string, string>>({});
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({});
  const [selectedVol, setSelectedVol] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [trackedAllocationId, setTrackedAllocationId] = useState<string | null>(null);
  const [editQty, setEditQty] = useState("");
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
        setRequests(reqs);
        setAllocations(allocs);
        setVolunteers(vols);
        const defaults: Record<string, string> = {};
        reqs.forEach((r) => {
          defaults[r.id] = String(
            Math.min(r.requested_quantity, d.remaining_quantity || r.requested_quantity)
          );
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
        if (active) setRecommendations(res.recommendations);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setRecLoading(false);
      });

    return () => {
      active = false;
    };
  }, [donationId, refreshTick]);

  const handleSaveQty = async (e: FormEvent) => {
    e.preventDefault();
    setSavingEdit(true);
    try {
      await donationService.update(donationId, { quantity: Number(editQty) });
      showToast("Listing quantity updated.", "success");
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
      showToast(`Approved ${qty} ${donation?.unit ?? ""} for ${req.ngo_name}.`, "success");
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
      showToast("Volunteer assigned.", "success");
      setRefreshTick((t) => t + 1);
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <MobileAppShell
      title={donation?.food_name ?? "Donation"}
      subtitle={donation ? `${donation.remaining_quantity}/${donation.quantity} ${donation.unit} left` : "Loading..."}
      showBack
      backTo="/donor/donations"
    >
      {loading ? (
        <LoadingSpinner label="Loading batch..." />
      ) : error ? (
        <AlertBanner variant="error" message={error} />
      ) : donation ? (
        <div className="space-y-4">
          {/* Batch Summary */}
          <section className="rounded-3xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs">
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-[#17251D]">{donation.food_name}</h2>
              <span className="rounded-full bg-[#E2F3EA] px-2.5 py-1 text-[11px] font-bold text-[#0F3828]">
                {donation.status.replace(/_/g, " ")}
              </span>
            </div>
            <p className="mt-1 text-xs text-[#66756B]">{donation.description || "No description"}</p>
            <p className="mt-2 text-xs font-medium text-[#17251D]">
              Expires: {new Date(donation.expires_at).toLocaleString()}
            </p>

            {["AVAILABLE", "REQUESTED"].includes(donation.status) && (
              <form onSubmit={handleSaveQty} className="mt-3 flex gap-2 border-t border-[#123D2C]/10 pt-3">
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={editQty}
                  onChange={(e) => setEditQty(e.target.value)}
                  className="min-h-[44px] w-28 rounded-xl border border-[#123D2C]/15 px-3 text-sm"
                />
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="touch-target flex-1 rounded-xl bg-[#F0F5F1] px-3 text-xs font-bold text-[#17251D]"
                >
                  {savingEdit ? "Saving..." : `Update Qty (${donation.unit})`}
                </button>
              </form>
            )}
          </section>

          {/* Rule-Based Matching */}
          <section className="space-y-3 rounded-3xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 font-display text-sm font-bold text-[#17251D]">
                <Sparkles className="h-4 w-4 text-[#16865B]" />
                Recommended NGOs
              </h3>
              <span className="rounded-full bg-[#E2F3EA] px-2 py-0.5 text-[10px] font-bold text-[#0F3828]">
                Rule-Based
              </span>
            </div>
            {recLoading ? (
              <LoadingSpinner label="Evaluating NGO compatibility..." />
            ) : recommendations.length === 0 ? (
              <EmptyState
                icon={Sparkles}
                title="No NGO matches yet"
                description="Verified NGOs matching this category & city appear here."
              />
            ) : (
              <div className="space-y-3">
                <AIRescueInsight
                  foodName={donation.food_name}
                  remainingQuantity={donation.remaining_quantity}
                  unit={donation.unit}
                  recommendations={recommendations}
                  pendingRequestsCount={requests.filter((r) => r.status === "PENDING").length}
                  onJumpToRequests={() =>
                    document.getElementById("mobile-requests")?.scrollIntoView({ behavior: "smooth" })
                  }
                />
                {recommendations.slice(0, 3).map((rec, idx) => (
                  <MatchScoreCard
                    key={rec.ngo_id}
                    recommendation={rec}
                    rank={idx + 1}
                    onJumpToRequests={() =>
                      document.getElementById("mobile-requests")?.scrollIntoView({ behavior: "smooth" })
                    }
                  />
                ))}
              </div>
            )}
          </section>

          {/* Incoming Requests */}
          <section
            id="mobile-requests"
            className="space-y-3 rounded-3xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs"
          >
            <h3 className="font-display text-sm font-bold text-[#17251D]">
              NGO Requests ({requests.length})
            </h3>
            {requests.length === 0 ? (
              <EmptyState
                icon={CheckCircle2}
                title="No requests yet"
                description="Verified NGOs discovering this food batch will submit requests here."
              />
            ) : (
              <div className="space-y-3">
                {requests.map((req) => (
                  <div key={req.id} className="rounded-2xl bg-[#F7FAF8] p-3.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-bold text-[#17251D]">{req.ngo_name}</p>
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#0F3828]">
                        {req.status}
                      </span>
                    </div>
                    <p className="mt-1 text-[#66756B]">
                      Requested: <strong>{req.requested_quantity} {donation.unit}</strong> · Urgency: {req.urgency}
                    </p>
                    {req.status === "PENDING" && donation.remaining_quantity > 0 && (
                      <div className="mt-3 space-y-2 border-t border-[#123D2C]/10 pt-2.5">
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="number"
                            min="0.5"
                            max={Math.min(req.requested_quantity, donation.remaining_quantity)}
                            step="any"
                            value={allocInputs[req.id] ?? ""}
                            onChange={(e) =>
                              setAllocInputs((p) => ({ ...p, [req.id]: e.target.value }))
                            }
                            className="min-h-[42px] rounded-xl border border-[#123D2C]/15 bg-white px-3 text-sm"
                          />
                          <input
                            type="text"
                            placeholder="Optional note"
                            value={decisionNotes[req.id] ?? ""}
                            onChange={(e) =>
                              setDecisionNotes((p) => ({ ...p, [req.id]: e.target.value }))
                            }
                            className="min-h-[42px] rounded-xl border border-[#123D2C]/15 bg-white px-3 text-xs"
                          />
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => void handleApprove(req)}
                            className="touch-target flex-1 rounded-xl bg-[#16865B] py-2 font-bold text-white"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => void handleReject(req)}
                            aria-label="Decline request"
                            className="touch-target rounded-xl border border-[#D94F4F]/30 bg-[#D94F4F]/10 px-4 text-[#D94F4F]"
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

          {/* Allocations & Live Delivery Tracking */}
          <section className="space-y-3 rounded-3xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs">
            <h3 className="flex items-center gap-1.5 font-display text-sm font-bold text-[#17251D]">
              <Truck className="h-4 w-4 text-[#16865B]" />
              Allocations &amp; Live Tracking ({allocations.length})
            </h3>
            {allocations.length === 0 ? (
              <EmptyState
                icon={Truck}
                title="No allocations yet"
                description="Approve an NGO request above to dispatch a volunteer."
              />
            ) : (
              <div className="space-y-3">
                {allocations.map((alloc) => (
                  <div key={alloc.id} className="rounded-2xl bg-[#F7FAF8] p-3.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-[#17251D]">
                          {alloc.ngo_name} — {alloc.allocated_quantity} {alloc.unit}
                        </p>
                        <p className="mt-0.5 text-[#66756B]">
                          Volunteer: {alloc.volunteer_name || "Awaiting pickup"}
                        </p>
                      </div>
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-[#0F3828]">
                        {alloc.status}
                      </span>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setTrackedAllocationId((cur) => (cur === alloc.id ? null : alloc.id))
                        }
                        className="touch-target rounded-xl bg-white px-3.5 py-2 font-bold text-[#16865B] shadow-2xs"
                      >
                        {trackedAllocationId === alloc.id ? "Hide Live Map" : "Track Live Delivery"}
                      </button>
                    </div>

                    {trackedAllocationId === alloc.id && (
                      <div className="mt-3">
                        <LiveTrackingPanel
                          allocationId={alloc.id}
                          role="DONOR"
                          title={`Delivery to ${alloc.ngo_name}`}
                        />
                      </div>
                    )}

                    {alloc.status === "ASSIGNMENT_PENDING" && (
                      <div className="mt-3 flex gap-2 border-t border-[#123D2C]/10 pt-2.5">
                        <select
                          value={selectedVol[alloc.id] ?? ""}
                          onChange={(e) =>
                            setSelectedVol((p) => ({ ...p, [alloc.id]: e.target.value }))
                          }
                          className="min-h-[42px] flex-1 rounded-xl border border-[#123D2C]/15 bg-white px-3 text-xs"
                        >
                          <option value="">Select volunteer...</option>
                          {volunteers.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.full_name} ({v.city || "Local"})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={busyId === alloc.id}
                          onClick={() => void handleAssignVolunteer(alloc.id)}
                          className="touch-target rounded-xl bg-[#0F3828] px-4 text-xs font-bold text-white"
                        >
                          Assign
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}
    </MobileAppShell>
  );
}
