import { useEffect, useState } from "react";
import { CheckCircle2, ShieldAlert, Truck } from "lucide-react";

import { AlertBanner } from "../../../components/common/AlertBanner";
import { EmptyState } from "../../../components/common/EmptyState";
import { LoadingSpinner } from "../../../components/common/LoadingSpinner";
import { LiveTrackingPanel } from "../../../components/tracking/LiveTrackingPanel";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { extractApiErrorMessage } from "../../../services/apiClient";
import { deliveryTrackingService } from "../../../services/redistributionService";
import type { AllocationRecord } from "../../../types/redistribution";
import { MobileAppShell } from "../../layouts/MobileAppShell";

export function MobileNGODeliveries() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isApprovedNGO =
    user?.account_status === "ACTIVE" && user?.profile?.verification_status === "APPROVED";

  const [items, setItems] = useState<AllocationRecord[]>([]);
  const [loading, setLoading] = useState(isApprovedNGO);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [trackedAllocationId, setTrackedAllocationId] = useState<string | null>(null);

  const [receiptQty, setReceiptQty] = useState<Record<string, string>>({});
  const [damagedQty, setDamagedQty] = useState<Record<string, string>>({});
  const [discrepancyNotes, setDiscrepancyNotes] = useState<Record<string, string>>({});

  const [distQty, setDistQty] = useState<Record<string, string>>({});
  const [beneficiariesServed, setBeneficiariesServed] = useState<Record<string, string>>({});
  const [groupName, setGroupName] = useState<Record<string, string>>({});
  const [distNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!isApprovedNGO) return;
    let active = true;
    deliveryTrackingService
      .listNGODeliveries()
      .then((res) => {
        if (!active) return;
        setItems(res);
        const rq: Record<string, string> = {};
        const dq: Record<string, string> = {};
        res.forEach((a) => {
          rq[a.id] = String(a.allocated_quantity);
          dq[a.id] = String(a.received_quantity ?? a.allocated_quantity);
        });
        setReceiptQty(rq);
        setDistQty(dq);
        setError(null);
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
  }, [isApprovedNGO, refreshTick]);

  const handleConfirmReceipt = async (alloc: AllocationRecord) => {
    setBusyId(alloc.id);
    try {
      await deliveryTrackingService.confirmNGOReceipt(alloc.id, {
        received_quantity: Number(receiptQty[alloc.id] ?? alloc.allocated_quantity),
        damaged_quantity: Number(damagedQty[alloc.id] ?? 0),
        discrepancy_notes: (discrepancyNotes[alloc.id] ?? "").trim(),
      });
      showToast("Receipt confirmed.", "success");
      setRefreshTick((t) => t + 1);
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleRecordDistribution = async (alloc: AllocationRecord) => {
    setBusyId(alloc.id);
    try {
      await deliveryTrackingService.recordNGODistribution(alloc.id, {
        distributed_quantity: Number(distQty[alloc.id] ?? alloc.allocated_quantity),
        beneficiaries_served: Number(beneficiariesServed[alloc.id] ?? 25),
        beneficiary_group_name: (groupName[alloc.id] ?? "Community Shelter").trim(),
        distribution_notes: (distNotes[alloc.id] ?? "").trim(),
      });
      showToast("Distribution logged.", "success");
      setRefreshTick((t) => t + 1);
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <MobileAppShell title="Deliveries" subtitle="Live tracking, receipt & distribution">
      {!isApprovedNGO ? (
        <div className="rounded-3xl border border-[#D99A24]/30 bg-[#D99A24]/10 p-5 text-xs font-semibold text-[#17251D]">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[#D99A24]" />
            Approved NGO verification required to manage deliveries.
          </div>
        </div>
      ) : loading ? (
        <LoadingSpinner label="Loading deliveries..." />
      ) : error ? (
        <AlertBanner variant="error" message={error} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Truck}
          title="No incoming deliveries"
          description="Approved allocations will appear here as volunteers pick up food."
        />
      ) : (
        <div className="space-y-4">
          {items.map((alloc) => (
            <section
              key={alloc.id}
              className="rounded-3xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-[#17251D]">
                    {alloc.food_name} — {alloc.allocated_quantity} {alloc.unit}
                  </h2>
                  <p className="mt-0.5 text-xs text-[#66756B]">
                    From {alloc.pickup_city} · Volunteer: {alloc.volunteer_name || "Pending"}
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-[#E2F3EA] px-2.5 py-0.5 text-[11px] font-bold text-[#0F3828]">
                  {alloc.status}
                </span>
              </div>

              <button
                type="button"
                onClick={() =>
                  setTrackedAllocationId((cur) => (cur === alloc.id ? null : alloc.id))
                }
                className="touch-target mt-3 w-full rounded-2xl bg-[#F0F5F1] py-2.5 text-xs font-bold text-[#16865B]"
              >
                {trackedAllocationId === alloc.id ? "Hide Live Tracking" : "Track Live Delivery"}
              </button>

              {trackedAllocationId === alloc.id && (
                <div className="mt-3">
                  <LiveTrackingPanel
                    allocationId={alloc.id}
                    role="NGO"
                    title={`Incoming: ${alloc.food_name}`}
                  />
                </div>
              )}

              {alloc.status === "DELIVERED" && (
                <div className="mt-4 space-y-2.5 border-t border-[#123D2C]/10 pt-3">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      placeholder={`Received (${alloc.unit})`}
                      value={receiptQty[alloc.id] ?? ""}
                      onChange={(e) =>
                        setReceiptQty((p) => ({ ...p, [alloc.id]: e.target.value }))
                      }
                      className="min-h-[42px] rounded-xl border border-[#123D2C]/15 px-3 text-sm"
                    />
                    <input
                      type="number"
                      min="0"
                      step="any"
                      placeholder="Damaged"
                      value={damagedQty[alloc.id] ?? "0"}
                      onChange={(e) =>
                        setDamagedQty((p) => ({ ...p, [alloc.id]: e.target.value }))
                      }
                      className="min-h-[42px] rounded-xl border border-[#123D2C]/15 px-3 text-sm"
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Discrepancy notes (optional)"
                    value={discrepancyNotes[alloc.id] ?? ""}
                    onChange={(e) =>
                      setDiscrepancyNotes((p) => ({ ...p, [alloc.id]: e.target.value }))
                    }
                    className="min-h-[42px] w-full rounded-xl border border-[#123D2C]/15 px-3 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busyId === alloc.id}
                    onClick={() => void handleConfirmReceipt(alloc)}
                    className="touch-target w-full rounded-2xl bg-[#16865B] py-3 text-xs font-bold text-white"
                  >
                    Confirm Food Receipt
                  </button>
                </div>
              )}

              {alloc.status === "RECEIVED" && (
                <div className="mt-4 space-y-2.5 border-t border-[#123D2C]/10 pt-3">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min="0.5"
                      step="any"
                      placeholder="Distributed Qty"
                      value={distQty[alloc.id] ?? ""}
                      onChange={(e) => setDistQty((p) => ({ ...p, [alloc.id]: e.target.value }))}
                      className="min-h-[42px] rounded-xl border border-[#123D2C]/15 px-3 text-sm"
                    />
                    <input
                      type="number"
                      min="1"
                      placeholder="Beneficiaries"
                      value={beneficiariesServed[alloc.id] ?? "25"}
                      onChange={(e) =>
                        setBeneficiariesServed((p) => ({ ...p, [alloc.id]: e.target.value }))
                      }
                      className="min-h-[42px] rounded-xl border border-[#123D2C]/15 px-3 text-sm"
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Recipient Shelter / Ward"
                    value={groupName[alloc.id] ?? "Community Shelter"}
                    onChange={(e) => setGroupName((p) => ({ ...p, [alloc.id]: e.target.value }))}
                    className="min-h-[42px] w-full rounded-xl border border-[#123D2C]/15 px-3 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busyId === alloc.id}
                    onClick={() => void handleRecordDistribution(alloc)}
                    className="touch-target w-full rounded-2xl bg-[#0F3828] py-3 text-xs font-bold text-white"
                  >
                    Record Distribution
                  </button>
                </div>
              )}

              {alloc.status === "DISTRIBUTED" && alloc.distribution_record && (
                <div className="mt-3 flex items-center gap-2 rounded-2xl bg-[#E8F5EE] p-3 text-xs font-semibold text-[#0F3828]">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16865B]" />
                  <span>
                    Distributed {String(alloc.distribution_record.distributed_quantity ?? "")}{" "}
                    {alloc.unit} to {String(alloc.distribution_record.beneficiaries_served ?? "")}{" "}
                    beneficiaries ({String(alloc.distribution_record.beneficiary_group_name ?? "")})
                  </span>
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </MobileAppShell>
  );
}
