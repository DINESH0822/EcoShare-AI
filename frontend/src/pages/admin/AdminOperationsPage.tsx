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
        <div className="flex flex-wrap gap-2 rounded-2xl border border-emerald-900/10 bg-white p-2 shadow-2xs">
          {(["donations", "requests", "allocations", "deliveries"] as MonitorTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setLoading(true);
                setTab(t);
              }}
              className={`rounded-xl px-4 py-2 text-xs font-semibold capitalize transition-colors ${
                tab === t
                  ? "bg-emerald-700 text-white"
                  : "text-slate-600 hover:bg-emerald-50 hover:text-emerald-900"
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
          <div className="overflow-hidden rounded-2xl border border-emerald-900/10 bg-white shadow-2xs">
            <div className="border-b border-emerald-900/10 bg-[#f6fbf8] px-4 py-3 text-xs font-semibold text-slate-600">
              Showing {items.length} of {total} {tab}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 bg-white uppercase text-slate-500">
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
                    <tr key={String(item.id)} className="hover:bg-emerald-50/40">
                      <td className="px-4 py-3 font-medium text-[#112a1f]">
                        {String(item.food_name || item.ngo_name || item.id)}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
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
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-800">
                          {String(item.status || "—")}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-500">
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
                            className="rounded-lg border border-emerald-200 bg-[#f6fbf8] px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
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
            {tab === "deliveries" && trackedAllocationId && (
              <div className="border-t border-emerald-900/10 p-4">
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
