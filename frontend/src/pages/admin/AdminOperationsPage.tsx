import { useEffect, useMemo, useState } from "react";
import { Activity, ChevronLeft, ChevronRight, Search } from "lucide-react";

import { AlertBanner } from "../../components/common/AlertBanner";
import { EmptyState } from "../../components/common/EmptyState";
import { LoadingSpinner } from "../../components/common/LoadingSpinner";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { LiveTrackingPanel } from "../../components/tracking/LiveTrackingPanel";
import { extractApiErrorMessage } from "../../services/apiClient";
import { adminMonitoringService } from "../../services/redistributionService";

type MonitorTab = "donations" | "requests" | "allocations" | "deliveries";

const STATUS_OPTIONS_BY_TAB: Record<MonitorTab, string[]> = {
  donations: [
    "AVAILABLE",
    "REQUESTED",
    "PARTIALLY_ALLOCATED",
    "ALLOCATED",
    "PICKUP_SCHEDULED",
    "PICKED_UP",
    "IN_TRANSIT",
    "DELIVERED",
    "COMPLETED",
    "CANCELLED",
    "EXPIRED",
  ],
  requests: ["PENDING", "APPROVED", "REJECTED", "CANCELLED"],
  allocations: [
    "ASSIGNMENT_PENDING",
    "ASSIGNED",
    "ACCEPTED",
    "PICKUP_IN_PROGRESS",
    "PICKED_UP",
    "IN_TRANSIT",
    "DELIVERED",
    "RECEIVED",
    "DISTRIBUTED",
    "FAILED",
    "CANCELLED",
  ],
  deliveries: [
    "ASSIGNMENT_PENDING",
    "ASSIGNED",
    "ACCEPTED",
    "PICKUP_IN_PROGRESS",
    "PICKED_UP",
    "IN_TRANSIT",
    "DELIVERED",
    "RECEIVED",
    "DISTRIBUTED",
    "FAILED",
    "CANCELLED",
  ],
};

const PAGE_LIMIT = 12;

export function AdminOperationsPage() {
  const [tab, setTab] = useState<MonitorTab>("donations");
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [total, setTotal] = useState(0);
  const [trackedAllocationId, setTrackedAllocationId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const statusParam = statusFilter || undefined;
    const req =
      tab === "donations"
        ? adminMonitoringService.listDonations(page, statusParam)
        : tab === "requests"
          ? adminMonitoringService.listRequests(page, statusParam)
          : tab === "allocations"
            ? adminMonitoringService.listAllocations(page, statusParam)
            : adminMonitoringService.listDeliveries(page, statusParam);

    req
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setTotal(res.total);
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
  }, [tab, page, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const haystack = [
        item.id,
        item.allocation_id,
        item.food_name,
        item.ngo_name,
        item.pickup_city,
        item.delivery_city,
        item.status,
      ]
        .map((v) => String(v ?? "").toLowerCase())
        .join(" ");
      return haystack.includes(q);
    });
  }, [items, searchQuery]);

  return (
    <DashboardLayout
      title="Operations Monitor"
      subtitle="Platform-wide read-only visibility across donations, requests, allocations, and deliveries."
    >
      <div className="space-y-5">
        <div className="flex gap-1.5 overflow-x-auto rounded-2xl border border-[#123D2C]/10 bg-white p-2 shadow-2xs">
          {(["donations", "requests", "allocations", "deliveries"] as MonitorTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setLoading(true);
                setTab(t);
                setPage(1);
                setStatusFilter("");
                setSearchQuery("");
                setTrackedAllocationId(null);
              }}
              className={`touch-target shrink-0 flex-1 rounded-xl px-4 py-2 text-xs font-semibold capitalize transition-colors ${
                tab === t
                  ? "bg-[#123D2C] text-white"
                  : "text-[#66756B] hover:bg-[#E8F5EE] hover:text-[#123D2C]"
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3 rounded-2xl border border-[#123D2C]/10 bg-white p-3.5 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A198]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search current page of ${tab} by item, NGO, city, or ID...`}
              aria-label={`Search ${tab}`}
              className="w-full rounded-xl border border-[#123D2C]/15 bg-[#F7FAF8] py-2 pl-9 pr-3 text-xs text-[#17251D] placeholder:text-[#94A198] focus:border-[#16865B] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setLoading(true);
                setStatusFilter(e.target.value);
                setPage(1);
                setTrackedAllocationId(null);
              }}
              aria-label={`Filter ${tab} by status`}
              className="rounded-xl border border-[#123D2C]/15 bg-[#F7FAF8] px-3 py-2 text-xs font-medium text-[#17251D] focus:border-[#16865B] focus:bg-white focus:outline-none"
            >
              <option value="">All statuses</option>
              {STATUS_OPTIONS_BY_TAB[tab].map((s) => (
                <option key={s} value={s}>
                  {s.replace(/_/g, " ")}
                </option>
              ))}
            </select>
            {(statusFilter || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  if (statusFilter) setLoading(true);
                  setStatusFilter("");
                  setSearchQuery("");
                  setPage(1);
                }}
                className="rounded-xl border border-[#123D2C]/15 bg-white px-3 py-2 text-xs font-semibold text-[#123D2C] hover:bg-[#E8F5EE]"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {error && <AlertBanner variant="error" message={error} />}

        {loading ? (
          <LoadingSpinner label={`Loading ${tab}...`} />
        ) : visibleItems.length === 0 ? (
          <EmptyState
            icon={Activity}
            title={statusFilter || searchQuery ? `No matching ${tab} on page ${page}` : `No ${tab} recorded yet`}
            description={
              statusFilter || searchQuery
                ? "Adjust the status filter or search query to inspect other records."
                : `Live ${tab} records from MongoDB Atlas will appear here.`
            }
          />
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#123D2C]/10 bg-white px-4 py-3 text-xs font-semibold text-[#66756B] shadow-2xs">
              <span>
                Showing {visibleItems.length} record(s) on page {page} of {totalPages} ({total} total{" "}
                {tab})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => {
                    setLoading(true);
                    setPage((p) => Math.max(1, p - 1));
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#123D2C]/15 bg-white px-2.5 py-1 text-xs font-semibold text-[#123D2C] hover:bg-[#E8F5EE] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <span className="text-[11px] font-bold text-[#17251D]">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => {
                    setLoading(true);
                    setPage((p) => Math.min(totalPages, p + 1));
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#123D2C]/15 bg-white px-2.5 py-1 text-xs font-semibold text-[#123D2C] hover:bg-[#E8F5EE] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Mobile Card List */}
            <div className="space-y-3 md:hidden">
              {visibleItems.map((item) => {
                const allocId = String(item.allocation_id ?? item.id);
                return (
                  <article
                    key={String(item.id)}
                    className="min-w-0 overflow-hidden rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 break-words font-display text-sm font-bold text-[#17251D]">
                        {String(item.food_name || item.ngo_name || item.id)}
                      </p>
                      <span className="shrink-0 rounded-full border border-[#16865B]/20 bg-[#E8F5EE] px-2.5 py-0.5 text-[11px] font-semibold text-[#123D2C]">
                        {String(item.status || "—")}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#66756B]">
                      {String(
                        item.quantity ?? item.requested_quantity ?? item.allocated_quantity ?? ""
                      )}{" "}
                      {String(item.unit ?? "")} ·{" "}
                      {String(item.pickup_city || item.delivery_city || "—")}
                    </p>
                    <p className="mt-1 text-[11px] text-[#94A198]">
                      Updated:{" "}
                      {item.updated_at ? new Date(String(item.updated_at)).toLocaleString() : "—"}
                    </p>
                    {tab === "deliveries" && (
                      <div className="mt-3 border-t border-[#123D2C]/10 pt-3">
                        <button
                          type="button"
                          onClick={() =>
                            setTrackedAllocationId((cur) => (cur === allocId ? null : allocId))
                          }
                          className="touch-target w-full rounded-xl border border-[#123D2C]/15 bg-[#F7FAF8] px-3 py-2 text-xs font-semibold text-[#16865B] hover:bg-[#E8F5EE]"
                        >
                          {trackedAllocationId === allocId
                            ? "Hide Live Delivery Map"
                            : "Track Live Delivery"}
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-hidden rounded-2xl border border-[#123D2C]/10 bg-white shadow-2xs md:block">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#123D2C]/10 bg-[#F7FAF8] uppercase text-[#66756B]">
                    <tr>
                      <th className="px-4 py-3">Item / Organization</th>
                      <th className="px-4 py-3">Quantity / City</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Updated</th>
                      {tab === "deliveries" && <th className="px-4 py-3">Live Tracking</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleItems.map((item) => (
                      <tr key={String(item.id)} className="hover:bg-[#E8F5EE]/40">
                        <td className="px-4 py-3 font-medium text-[#17251D]">
                          {String(item.food_name || item.ngo_name || item.id)}
                        </td>
                        <td className="px-4 py-3 text-[#66756B]">
                          {String(
                            item.quantity ??
                              item.requested_quantity ??
                              item.allocated_quantity ??
                              ""
                          )}{" "}
                          {String(item.unit ?? "")} ·{" "}
                          {String(item.pickup_city || item.delivery_city || "")}
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded-full border border-[#16865B]/20 bg-[#E8F5EE] px-2.5 py-0.5 font-semibold text-[#123D2C]">
                            {String(item.status || "—")}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-[#66756B]">
                          {item.updated_at ? new Date(String(item.updated_at)).toLocaleString() : "—"}
                        </td>
                        {tab === "deliveries" && (
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => {
                                const allocId = String(item.allocation_id ?? item.id);
                                setTrackedAllocationId((cur) => (cur === allocId ? null : allocId));
                              }}
                              className="rounded-lg border border-[#123D2C]/15 bg-[#F7FAF8] px-2.5 py-1 text-xs font-semibold text-[#16865B] hover:bg-[#E8F5EE]"
                            >
                              {trackedAllocationId === String(item.allocation_id ?? item.id)
                                ? "Hide"
                                : "Track"}
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {tab === "deliveries" && trackedAllocationId && (
              <div className="rounded-2xl border border-[#123D2C]/10 bg-white p-3 shadow-2xs sm:p-4">
                <LiveTrackingPanel
                  allocationId={trackedAllocationId}
                  role="ADMIN"
                  title="Admin Live Delivery Monitor"
                />
              </div>
            )}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
