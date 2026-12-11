import { useEffect, useState } from "react";
import { Activity } from "lucide-react";

import { AlertBanner } from "../../components/common/AlertBanner";
import { EmptyState } from "../../components/common/EmptyState";
import { LoadingSpinner } from "../../components/common/LoadingSpinner";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { LiveTrackingPanel } from "../../components/tracking/LiveTrackingPanel";
import { extractApiErrorMessage } from "../../services/apiClient";
import { adminMonitoringService } from "../../services/redistributionService";

type MonitorTab = "donations" | "requests" | "allocations" | "deliveries";

export function AdminOperationsPage() {
  const [tab, setTab] = useState<MonitorTab>("donations");
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [total, setTotal] = useState(0);
  const [trackedAllocationId, setTrackedAllocationId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const req =
      tab === "donations"
        ? adminMonitoringService.listDonations()
        : tab === "requests"
          ? adminMonitoringService.listRequests()
          : tab === "allocations"
            ? adminMonitoringService.listAllocations()
            : adminMonitoringService.listDeliveries();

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
  }, [tab]);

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

        {error && <AlertBanner variant="error" message={error} />}

        {loading ? (
          <LoadingSpinner label={`Loading ${tab}...`} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Activity}
            title={`No ${tab} recorded yet`}
            description={`Live ${tab} records from MongoDB Atlas will appear here.`}
          />
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#123D2C]/10 bg-white px-4 py-3 text-xs font-semibold text-[#66756B] shadow-2xs">
              Showing {items.length} of {total} {tab}
            </div>

            {/* Mobile Card List */}
            <div className="space-y-3 md:hidden">
              {items.map((item) => {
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
                    {items.map((item) => (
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
