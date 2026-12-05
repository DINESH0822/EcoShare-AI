import { useEffect, useState } from "react";
import { Eye, Package, PlusCircle, XCircle } from "lucide-react";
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
      subtitle="Manage surplus food listings, review NGO requests, and track deliveries."
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-900/10 bg-white p-4 shadow-2xs">
          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            aria-label="Filter donations by status"
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-[#112a1f] focus:border-emerald-600 focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="AVAILABLE">AVAILABLE</option>
            <option value="REQUESTED">REQUESTED</option>
            <option value="PARTIALLY_ALLOCATED">PARTIALLY_ALLOCATED</option>
            <option value="ALLOCATED">ALLOCATED</option>
            <option value="PICKUP_SCHEDULED">PICKUP_SCHEDULED</option>
            <option value="PICKED_UP">PICKED_UP</option>
            <option value="IN_TRANSIT">IN_TRANSIT</option>
            <option value="DELIVERED">DELIVERED</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="CANCELLED">CANCELLED</option>
            <option value="EXPIRED">EXPIRED</option>
          </select>

          <Link
            to="/donor/donations/new"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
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
          <div className="overflow-hidden rounded-2xl border border-emerald-900/10 bg-white shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-emerald-900/10 bg-[#f6fbf8] text-xs font-semibold uppercase text-slate-500">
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
                      <tr key={d.id} className="hover:bg-emerald-50/40">
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-[#112a1f]">{d.food_name}</p>
                          <p className="text-xs text-slate-500">
                            {d.food_category.replace(/_/g, " ")} · {d.dietary_type} · {d.pickup_city}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-700">
                          {d.remaining_quantity} / {d.quantity} {d.unit} remaining
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-500">
                          {new Date(d.expires_at).toLocaleString()}
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="inline-flex rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                            {d.status}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex items-center gap-2">
                            <Link
                              to={`/donor/donations/${d.id}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <Eye className="h-3.5 w-3.5 text-emerald-700" />
                              Manage
                            </Link>
                            {canCancel && (
                              <button
                                type="button"
                                onClick={() => setCancelTarget(d)}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100"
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

            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
              <span>
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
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
