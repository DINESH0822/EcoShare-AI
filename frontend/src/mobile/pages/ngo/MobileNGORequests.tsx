import { useEffect, useState } from "react";
import { ClipboardCheck, ShieldAlert, XCircle } from "lucide-react";

import { AlertBanner } from "../../../components/common/AlertBanner";
import { ConfirmDialog } from "../../../components/common/ConfirmDialog";
import { EmptyState } from "../../../components/common/EmptyState";
import { LoadingSpinner } from "../../../components/common/LoadingSpinner";
import { useAuth } from "../../../context/AuthContext";
import { useToast } from "../../../context/ToastContext";
import { extractApiErrorMessage } from "../../../services/apiClient";
import { requestAllocationService } from "../../../services/redistributionService";
import type { FoodRequestRecord } from "../../../types/redistribution";
import { MobileAppShell } from "../../layouts/MobileAppShell";

export function MobileNGORequests() {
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
      showToast("Request cancelled.", "info");
      setCancelTarget(null);
      setRefreshTick((t) => t + 1);
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setCancelling(false);
    }
  };

  return (
    <MobileAppShell title="Food Requests" subtitle="Approval & allocation status">
      {!isApprovedNGO ? (
        <div className="rounded-3xl border border-[#D99A24]/30 bg-[#D99A24]/10 p-5 text-xs font-semibold text-[#17251D]">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-[#D99A24]" />
            Approved NGO verification required to manage food requests.
          </div>
        </div>
      ) : loading ? (
        <LoadingSpinner label="Loading food requests..." />
      ) : error ? (
        <AlertBanner variant="error" message={error} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="No requests yet"
          description="Browse available surplus food in Discover to submit a request."
        />
      ) : (
        <div className="space-y-3">
          {items.map((req) => (
            <article
              key={req.id}
              className="rounded-3xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-[#17251D]">
                    {req.donation?.food_name || "Food Batch"}
                  </h3>
                  <p className="mt-0.5 text-xs text-[#66756B]">
                    Urgency: {req.urgency} · Beneficiaries: {req.beneficiaries_count}
                  </p>
                </div>
                <span className="rounded-full bg-[#E2F3EA] px-2.5 py-0.5 text-[11px] font-bold text-[#0F3828]">
                  {req.status}
                </span>
              </div>

              <div className="mt-3 rounded-2xl bg-[#F7FAF8] p-3 text-xs">
                <p>
                  Requested:{" "}
                  <strong>
                    {req.requested_quantity} {req.donation?.unit || ""}
                  </strong>
                  {req.allocated_quantity > 0 && (
                    <span className="ml-2 font-bold text-[#16865B]">
                      ({req.allocated_quantity} allocated)
                    </span>
                  )}
                </p>
                {req.decision_reason && (
                  <p className="mt-1 text-[#66756B]">Notes: {req.decision_reason}</p>
                )}
              </div>

              {req.status === "PENDING" && (
                <button
                  type="button"
                  onClick={() => setCancelTarget(req)}
                  className="touch-target mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-2xl border border-[#D94F4F]/30 bg-[#D94F4F]/10 py-2.5 text-xs font-bold text-[#D94F4F]"
                >
                  <XCircle className="h-4 w-4" />
                  Cancel Request
                </button>
              )}
            </article>
          ))}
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
    </MobileAppShell>
  );
}
