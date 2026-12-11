import { useEffect, useState } from "react";
import { CheckCircle2, ShieldAlert, Truck } from "lucide-react";

import { AlertBanner } from "../../components/common/AlertBanner";
import { EmptyState } from "../../components/common/EmptyState";
import { LoadingSpinner } from "../../components/common/LoadingSpinner";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { LiveTrackingPanel } from "../../components/tracking/LiveTrackingPanel";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { extractApiErrorMessage } from "../../services/apiClient";
import { deliveryTrackingService } from "../../services/redistributionService";
import type { AllocationRecord } from "../../types/redistribution";

export function NGODeliveriesPage() {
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
  const [distNotes, setDistNotes] = useState<Record<string, string>>({});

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
      showToast("Beneficiary distribution recorded.", "success");
      setRefreshTick((t) => t + 1);
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <DashboardLayout
      title="Incoming Deliveries & Distribution"
      subtitle="Confirm food receipt, report discrepancies, and log beneficiary meal distributions."
    >
      {!isApprovedNGO ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
          <div className="flex items-center gap-2 font-bold">
            <ShieldAlert className="h-4 w-4" />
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
          title="No incoming deliveries yet"
          description="Approved allocations will appear here as volunteers pick up and deliver food."
        />
      ) : (
        <div className="space-y-4">
          {items.map((alloc) => (
            <section
              key={alloc.id}
              className="rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-base font-bold text-[#17251D]">
                    {alloc.food_name} — {alloc.allocated_quantity} {alloc.unit}
                  </h2>
                  <p className="text-xs text-[#66756B]">
                    Pickup from: {alloc.pickup_address}, {alloc.pickup_city} · Volunteer:{" "}
                    {alloc.volunteer_name || "Pending volunteer"}
                  </p>
                </div>
                <span className="rounded-full border border-[#16865B]/20 bg-[#E8F5EE] px-2.5 py-0.5 text-xs font-semibold text-[#123D2C]">
                  {alloc.status}
                </span>
              </div>

              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setTrackedAllocationId((cur) => (cur === alloc.id ? null : alloc.id))
                  }
                  className="touch-target rounded-xl border border-[#123D2C]/15 bg-[#F7FAF8] px-3.5 py-2 text-xs font-semibold text-[#16865B] hover:bg-[#E8F5EE]"
                >
                  {trackedAllocationId === alloc.id ? "Hide Live Tracking" : "Track Live Delivery"}
                </button>
              </div>

              {trackedAllocationId === alloc.id && (
                <div className="mt-3">
                  <LiveTrackingPanel
                    allocationId={alloc.id}
                    role="NGO"
                    title={`Incoming Delivery: ${alloc.food_name}`}
                  />
                </div>
              )}

              {alloc.status === "DELIVERED" && (
                <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4 sm:items-end">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Received Qty ({alloc.unit})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={receiptQty[alloc.id] ?? ""}
                      onChange={(e) =>
                        setReceiptQty((prev) => ({ ...prev, [alloc.id]: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Damaged Qty
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={damagedQty[alloc.id] ?? "0"}
                      onChange={(e) =>
                        setDamagedQty((prev) => ({ ...prev, [alloc.id]: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Discrepancy Notes
                    </label>
                    <input
                      type="text"
                      placeholder="Optional notes"
                      value={discrepancyNotes[alloc.id] ?? ""}
                      onChange={(e) =>
                        setDiscrepancyNotes((prev) => ({ ...prev, [alloc.id]: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busyId === alloc.id}
                    onClick={() => void handleConfirmReceipt(alloc)}
                    className="touch-target rounded-xl bg-[#16865B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#123D2C] disabled:opacity-60"
                  >
                    Confirm Receipt
                  </button>
                </div>
              )}

              {alloc.status === "RECEIVED" && (
                <div className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-5 sm:items-end">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Distributed Qty
                    </label>
                    <input
                      type="number"
                      min="0.5"
                      step="any"
                      value={distQty[alloc.id] ?? ""}
                      onChange={(e) =>
                        setDistQty((prev) => ({ ...prev, [alloc.id]: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Beneficiaries
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={beneficiariesServed[alloc.id] ?? "25"}
                      onChange={(e) =>
                        setBeneficiariesServed((prev) => ({ ...prev, [alloc.id]: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">
                      Recipient Hub
                    </label>
                    <input
                      type="text"
                      placeholder="Shelter / Ward"
                      value={groupName[alloc.id] ?? "Community Shelter"}
                      onChange={(e) =>
                        setGroupName((prev) => ({ ...prev, [alloc.id]: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600">Notes</label>
                    <input
                      type="text"
                      placeholder="Distribution notes"
                      value={distNotes[alloc.id] ?? ""}
                      onChange={(e) =>
                        setDistNotes((prev) => ({ ...prev, [alloc.id]: e.target.value }))
                      }
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busyId === alloc.id}
                    onClick={() => void handleRecordDistribution(alloc)}
                    className="touch-target rounded-xl bg-[#16865B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#123D2C] disabled:opacity-60"
                  >
                    Record Distribution
                  </button>
                </div>
              )}

              {alloc.status === "DISTRIBUTED" && alloc.distribution_record && (
                <div className="mt-3 flex items-center gap-2 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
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
    </DashboardLayout>
  );
}
