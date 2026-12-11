import { useEffect, useState } from "react";
import { Clock, Eye, MapPin, Package, Plus, XCircle } from "lucide-react";
import { Link } from "react-router-dom";

import { AlertBanner } from "../../../components/common/AlertBanner";
import { ConfirmDialog } from "../../../components/common/ConfirmDialog";
import { EmptyState } from "../../../components/common/EmptyState";
import { LoadingSpinner } from "../../../components/common/LoadingSpinner";
import { useToast } from "../../../context/ToastContext";
import { extractApiErrorMessage } from "../../../services/apiClient";
import { donationService } from "../../../services/redistributionService";
import type { DonationRecord } from "../../../types/redistribution";
import { MobileAppShell } from "../../layouts/MobileAppShell";

const STATUS_CHIPS = [
  { value: "", label: "All" },
  { value: "AVAILABLE", label: "Available" },
  { value: "REQUESTED", label: "Requested" },
  { value: "PARTIALLY_ALLOCATED", label: "Partial" },
  { value: "ALLOCATED", label: "Allocated" },
  { value: "IN_TRANSIT", label: "In Transit" },
  { value: "DELIVERED", label: "Delivered" },
  { value: "COMPLETED", label: "Completed" },
];

export function MobileDonorDonations() {
  const { showToast } = useToast();
  const [items, setItems] = useState<DonationRecord[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [cancelTarget, setCancelTarget] = useState<DonationRecord | null>(null);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    let active = true;
    donationService
      .listMy({ page, limit: 10, status: statusFilter || undefined })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setTotalPages(res.total_pages);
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
  }, [page, statusFilter, refreshTick]);

  const confirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await donationService.cancel(cancelTarget.id);
      showToast("Donation cancelled.", "info");
      setCancelTarget(null);
      setRefreshTick((t) => t + 1);
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setCancelling(false);
    }
  };

  return (
    <MobileAppShell
      title="My Donations"
      subtitle="Tap a batch to manage requests & live GPS"
      fab={
        <Link
          to="/donor/donations/new"
          aria-label="Create donation"
          className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0F3828] text-white shadow-xl active:bg-[#16865B]"
        >
          <Plus className="h-6 w-6" />
        </Link>
      }
    >
      <div className="space-y-4">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {STATUS_CHIPS.map((c) => (
            <button
              key={c.value || "all"}
              type="button"
              onClick={() => {
                setPage(1);
                setStatusFilter(c.value);
              }}
              className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold ${
                statusFilter === c.value
                  ? "bg-[#0F3828] text-white"
                  : "bg-white text-[#66756B] shadow-2xs"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        {error && <AlertBanner variant="error" message={error} />}

        {loading ? (
          <LoadingSpinner label="Loading donations..." />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No donations found"
            description="Tap + to create a new surplus food listing."
          />
        ) : (
          <div className="space-y-3">
            {items.map((d) => {
              const canCancel = ["AVAILABLE", "REQUESTED", "PARTIALLY_ALLOCATED"].includes(d.status);
              const pct = d.quantity > 0 ? Math.round((d.remaining_quantity / d.quantity) * 100) : 0;
              return (
                <article
                  key={d.id}
                  className="rounded-3xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate font-display text-base font-bold text-[#17251D]">
                        {d.food_name}
                      </h3>
                      <p className="text-xs text-[#66756B]">
                        {d.food_category.replace(/_/g, " ")} · {d.dietary_type}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-[#E2F3EA] px-2.5 py-1 text-[11px] font-bold text-[#0F3828]">
                      {d.status.replace(/_/g, " ")}
                    </span>
                  </div>

                  <div className="mt-3 space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-[#17251D]">
                        {d.remaining_quantity} / {d.quantity} {d.unit} left
                      </span>
                      <span className="text-[#66756B]">{pct}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFF4F0]">
                      <div
                        className="h-full rounded-full bg-[#16865B]"
                        style={{ width: `${Math.max(4, Math.min(100, pct))}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-3 text-xs text-[#66756B]">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-[#16865B]" />
                      {d.pickup_city}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-[#D99A24]" />
                      {new Date(d.expires_at).toLocaleString()}
                    </span>
                  </div>

                  <div className="mt-4 flex gap-2">
                    <Link
                      to={`/donor/donations/${d.id}`}
                      className="touch-target inline-flex flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[#0F3828] px-4 py-2.5 text-xs font-bold text-white"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Manage
                    </Link>
                    {canCancel && (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(d)}
                        className="touch-target inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[#D94F4F]/30 bg-[#D94F4F]/10 px-4 py-2.5 text-xs font-bold text-[#D94F4F]"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel
                      </button>
                    )}
                  </div>
                </article>
              );
            })}

            {totalPages > 1 && (
              <div className="flex items-center justify-between rounded-2xl bg-white px-4 py-3 text-xs text-[#66756B]">
                <span>
                  Page {page} / {totalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="rounded-xl border border-[#123D2C]/15 px-3 py-1.5 font-semibold disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded-xl border border-[#123D2C]/15 px-3 py-1.5 font-semibold disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Food Donation"
        description={`Cancel "${cancelTarget?.food_name ?? ""}"? Pending NGO requests will be declined.`}
        confirmLabel="Confirm Cancellation"
        tone="danger"
        isProcessing={cancelling}
        onConfirm={() => void confirmCancel()}
        onCancel={() => setCancelTarget(null)}
      />
    </MobileAppShell>
  );
}
