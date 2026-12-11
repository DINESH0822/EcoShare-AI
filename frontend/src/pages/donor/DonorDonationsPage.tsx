import { useEffect, useState } from "react";
import { Clock, Eye, MapPin, Package, PlusCircle, XCircle } from "lucide-react";
import { Link } from "react-router-dom";

import { AlertBanner } from "../../components/common/AlertBanner";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { EmptyState } from "../../components/common/EmptyState";
import { LoadingSpinner } from "../../components/common/LoadingSpinner";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { useToast } from "../../context/ToastContext";
import { extractApiErrorMessage } from "../../services/apiClient";
import { donationService } from "../../services/redistributionService";
import type { DonationRecord } from "../../types/redistribution";

const STATUS_CHIPS = [
  { value: "", label: "All" },
  { value: "AVAILABLE", label: "Available" },
  { value: "REQUESTED", label: "Requested" },
  { value: "PARTIALLY_ALLOCATED", label: "Partial" },
  { value: "ALLOCATED", label: "Allocated" },
  { value: "IN_TRANSIT", label: "In Transit" },
  { value: "DELIVERED", label: "Delivered" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CANCELLED", label: "Cancelled" },
  { value: "EXPIRED", label: "Expired" },
];

export function DonorDonationsPage() {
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
    <DashboardLayout
      title="My Donations"
      subtitle="Manage surplus listings, review NGO requests, and track pickups."
    >
      <div className="space-y-4 sm:space-y-5">
        {/* Filter Chips + Create CTA */}
        <div className="flex flex-col gap-3 rounded-2xl border border-[#123D2C]/10 bg-white p-3.5 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:p-4">
          <div
            role="tablist"
            aria-label="Filter donations by status"
            className="flex gap-1.5 overflow-x-auto pb-1 sm:pb-0"
          >
            {STATUS_CHIPS.map((chip) => {
              const active = statusFilter === chip.value;
              return (
                <button
                  key={chip.value || "all"}
                  type="button"
                  onClick={() => {
                    setPage(1);
                    setStatusFilter(chip.value);
                  }}
                  className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? "bg-[#123D2C] text-white"
                      : "bg-[#F0F5F1] text-[#66756B] hover:bg-[#E8F5EE] hover:text-[#123D2C]"
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          <Link
            to="/donor/donations/new"
            className="touch-target inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#16865B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#123D2C]"
          >
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            Create Donation
          </Link>
        </div>

        {error && <AlertBanner variant="error" message={error} />}

        {loading ? (
          <LoadingSpinner label="Loading donations..." />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No donations found"
            description="Create a food donation listing to connect with verified NGOs."
          />
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="space-y-3 md:hidden">
              {items.map((d) => {
                const canCancel = ["AVAILABLE", "REQUESTED", "PARTIALLY_ALLOCATED"].includes(
                  d.status
                );
                const pct = d.quantity > 0 ? Math.round((d.remaining_quantity / d.quantity) * 100) : 0;
                return (
                  <article
                    key={d.id}
                    className="rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate font-display text-base font-bold text-[#17251D]">
                          {d.food_name}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#66756B]">
                          {d.food_category.replace(/_/g, " ")} · {d.dietary_type}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full border border-[#16865B]/20 bg-[#E8F5EE] px-2.5 py-1 text-[11px] font-semibold text-[#123D2C]">
                        {d.status.replace(/_/g, " ")}
                      </span>
                    </div>

                    <div className="mt-3 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#17251D]">
                          {d.remaining_quantity} / {d.quantity} {d.unit} remaining
                        </span>
                        <span className="text-[#66756B]">{pct}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F0F5F1]">
                        <div
                          className="h-full rounded-full bg-[#16865B]"
                          style={{ width: `${Math.max(4, Math.min(100, pct))}%` }}
                        />
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#66756B]">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-[#16865B]" />
                        {d.pickup_city}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-[#D99A24]" />
                        Expires {new Date(d.expires_at).toLocaleString()}
                      </span>
                    </div>

                    <div className="mt-4 flex gap-2 border-t border-[#123D2C]/10 pt-3">
                      <Link
                        to={`/donor/donations/${d.id}`}
                        className="touch-target inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#123D2C] px-3 py-2 text-xs font-semibold text-white hover:bg-[#16865B]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Manage Listing
                      </Link>
                      {canCancel && (
                        <button
                          type="button"
                          onClick={() => setCancelTarget(d)}
                          className="touch-target inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#D94F4F]/30 bg-[#D94F4F]/10 px-3.5 py-2 text-xs font-semibold text-[#D94F4F] hover:bg-[#D94F4F]/15"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Cancel
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-hidden rounded-2xl border border-[#123D2C]/10 bg-white shadow-2xs md:block">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[#123D2C]/10 bg-[#F7FAF8] text-xs font-semibold uppercase text-[#66756B]">
                    <tr>
                      <th className="px-4 py-3">Food Batch</th>
                      <th className="px-4 py-3">Quantity</th>
                      <th className="px-4 py-3">Expires</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((d) => {
                      const canCancel = ["AVAILABLE", "REQUESTED", "PARTIALLY_ALLOCATED"].includes(
                        d.status
                      );
                      return (
                        <tr key={d.id} className="hover:bg-[#E8F5EE]/40">
                          <td className="px-4 py-3.5">
                            <p className="font-semibold text-[#17251D]">{d.food_name}</p>
                            <p className="text-xs text-[#66756B]">
                              {d.food_category.replace(/_/g, " ")} · {d.dietary_type} · {d.pickup_city}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-xs text-[#17251D]">
                            {d.remaining_quantity} / {d.quantity} {d.unit} remaining
                          </td>
                          <td className="px-4 py-3.5 text-xs text-[#66756B]">
                            {new Date(d.expires_at).toLocaleString()}
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="inline-flex rounded-full border border-[#16865B]/20 bg-[#E8F5EE] px-2.5 py-0.5 text-xs font-semibold text-[#123D2C]">
                              {d.status}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <div className="inline-flex items-center gap-2">
                              <Link
                                to={`/donor/donations/${d.id}`}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#123D2C]/15 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#17251D] hover:bg-[#F0F5F1]"
                              >
                                <Eye className="h-3.5 w-3.5 text-[#16865B]" />
                                Manage
                              </Link>
                              {canCancel && (
                                <button
                                  type="button"
                                  onClick={() => setCancelTarget(d)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#D94F4F]/30 bg-[#D94F4F]/10 px-2.5 py-1.5 text-xs font-semibold text-[#D94F4F] hover:bg-[#D94F4F]/15"
                                >
                                  <XCircle className="h-3.5 w-3.5" />
                                  Cancel
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Pagination */}
            <div className="flex items-center justify-between rounded-2xl border border-[#123D2C]/10 bg-white px-4 py-3 text-xs text-[#66756B] shadow-2xs">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="touch-target rounded-xl border border-[#123D2C]/15 bg-white px-3.5 py-1.5 font-semibold text-[#17251D] disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="touch-target rounded-xl border border-[#123D2C]/15 bg-white px-3.5 py-1.5 font-semibold text-[#17251D] disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Food Donation"
        description={`Cancel "${cancelTarget?.food_name ?? ""}"? Any pending NGO requests for this batch will be declined.`}
        confirmLabel="Confirm Cancellation"
        tone="danger"
        isProcessing={cancelling}
        onConfirm={() => void confirmCancel()}
        onCancel={() => setCancelTarget(null)}
      />
    </DashboardLayout>
  );
}
