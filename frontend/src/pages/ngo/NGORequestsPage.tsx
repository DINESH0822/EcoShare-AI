import { useEffect, useState } from "react";
import { ClipboardCheck, ShieldAlert, XCircle } from "lucide-react";

import { AlertBanner } from "../../components/common/AlertBanner";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { EmptyState } from "../../components/common/EmptyState";
import { LoadingSpinner } from "../../components/common/LoadingSpinner";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { extractApiErrorMessage } from "../../services/apiClient";
import { requestAllocationService } from "../../services/redistributionService";
import type { FoodRequestRecord } from "../../types/redistribution";

export function NGORequestsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isApprovedNGO =
    user?.account_status === "ACTIVE" && user?.profile?.verification_status === "APPROVED";

  const [items, setItems] = useState<FoodRequestRecord[]>([]);
  const [loading, setLoading] = useState(isApprovedNGO);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [cancelTarget, setCancelTarget] = useState<FoodRequestRecord | null>(null);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (!isApprovedNGO) return;
    let active = true;
    requestAllocationService
      .listMyRequests({ page: 1, limit: 25 })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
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

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await requestAllocationService.cancelMyRequest(cancelTarget.id);
      showToast("Food request cancelled.", "info");
      setCancelTarget(null);
      setRefreshTick((t) => t + 1);
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setCancelling(false);
    }
  };

  return (
    <DashboardLayout
      title="My Food Requests"
      subtitle="Track approval status and allocated quantities for submitted requests."
    >
      {!isApprovedNGO ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
          <div className="flex items-center gap-2 font-bold">
            <ShieldAlert className="h-4 w-4" />
            Approved NGO verification required to submit or manage food requests.
          </div>
        </div>
      ) : loading ? (
        <LoadingSpinner label="Loading food requests..." />
      ) : error ? (
        <AlertBanner variant="error" message={error} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="No requests submitted yet"
          description="Browse available donations to submit a food request."
        />
      ) : (
        <>
          {/* Mobile Card List */}
          <div className="space-y-3 md:hidden">
            {items.map((req) => (
              <article
                key={req.id}
                className="rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate font-display text-base font-bold text-[#17251D]">
                      {req.donation?.food_name || "Food Batch"}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#66756B]">
                      Urgency: {req.urgency} · Beneficiaries: {req.beneficiaries_count}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full border border-[#16865B]/20 bg-[#E8F5EE] px-2.5 py-0.5 text-[11px] font-semibold text-[#123D2C]">
                    {req.status}
                  </span>
                </div>

                <div className="mt-3 rounded-xl bg-[#F7FAF8] p-3 text-xs text-[#17251D]">
                  <p>
                    Requested:{" "}
                    <strong>
                      {req.requested_quantity} {req.donation?.unit || ""}
                    </strong>
                    {req.allocated_quantity > 0 && (
                      <span className="ml-2 font-semibold text-[#16865B]">
                        ({req.allocated_quantity} allocated)
                      </span>
                    )}
                  </p>
                  {req.decision_reason && (
                    <p className="mt-1 text-[#66756B]">Notes: {req.decision_reason}</p>
                  )}
                </div>

                {req.status === "PENDING" && (
                  <div className="mt-3 border-t border-[#123D2C]/10 pt-3">
                    <button
                      type="button"
                      onClick={() => setCancelTarget(req)}
                      className="touch-target inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#D94F4F]/30 bg-[#D94F4F]/10 px-3 py-2 text-xs font-semibold text-[#D94F4F] hover:bg-[#D94F4F]/15"
                    >
                      <XCircle className="h-4 w-4" />
                      Cancel Request
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-hidden rounded-2xl border border-[#123D2C]/10 bg-white shadow-2xs md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#123D2C]/10 bg-[#F7FAF8] text-xs font-semibold uppercase text-[#66756B]">
                  <tr>
                    <th className="px-4 py-3">Donation</th>
                    <th className="px-4 py-3">Requested / Allocated</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Decision Notes</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((req) => (
                    <tr key={req.id} className="hover:bg-[#E8F5EE]/40">
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-[#17251D]">
                          {req.donation?.food_name || "Food Batch"}
                        </p>
                        <p className="text-xs text-[#66756B]">
                          Urgency: {req.urgency} · Beneficiaries: {req.beneficiaries_count}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#17251D]">
                        {req.requested_quantity} {req.donation?.unit || ""} requested
                        {req.allocated_quantity > 0 && (
                          <span className="block font-semibold text-[#16865B]">
                            {req.allocated_quantity} allocated
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="rounded-full border border-[#16865B]/20 bg-[#E8F5EE] px-2.5 py-0.5 text-xs font-semibold text-[#123D2C]">
                          {req.status}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#66756B]">
                        {req.decision_reason || "—"}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        {req.status === "PENDING" && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(req)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#D94F4F]/30 bg-[#D94F4F]/10 px-2.5 py-1.5 text-xs font-semibold text-[#D94F4F] hover:bg-[#D94F4F]/15"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Cancel
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Food Request"
        description="Withdraw this pending food request?"
        confirmLabel="Cancel Request"
        tone="danger"
        isProcessing={cancelling}
        onConfirm={() => void confirmCancel()}
        onCancel={() => setCancelTarget(null)}
      />
    </DashboardLayout>
  );
}
