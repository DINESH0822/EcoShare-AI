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
        <div className="overflow-hidden rounded-2xl border border-emerald-900/10 bg-white shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-emerald-900/10 bg-[#f6fbf8] text-xs font-semibold uppercase text-slate-500">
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
                  <tr key={req.id} className="hover:bg-emerald-50/40">
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-[#112a1f]">
                        {req.donation?.food_name || "Food Batch"}
                      </p>
                      <p className="text-xs text-slate-500">
                        Urgency: {req.urgency} · Beneficiaries: {req.beneficiaries_count}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-700">
                      {req.requested_quantity} {req.donation?.unit || ""} requested
                      {req.allocated_quantity > 0 && (
                        <span className="block font-semibold text-emerald-700">
                          {req.allocated_quantity} allocated
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                        {req.status}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500">
                      {req.decision_reason || "—"}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      {req.status === "PENDING" && (
                        <button
                          type="button"
                          onClick={() => setCancelTarget(req)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100"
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
