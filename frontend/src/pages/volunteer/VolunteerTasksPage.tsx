import { useEffect, useState } from "react";
import { CheckCircle2, ClipboardList, Truck } from "lucide-react";

import { AlertBanner } from "../../components/common/AlertBanner";
import { EmptyState } from "../../components/common/EmptyState";
import { LoadingSpinner } from "../../components/common/LoadingSpinner";
import { DashboardLayout } from "../../components/layout/DashboardLayout";
import { LiveTrackingPanel } from "../../components/tracking/LiveTrackingPanel";
import { useToast } from "../../context/ToastContext";
import { extractApiErrorMessage } from "../../services/apiClient";
import { deliveryTrackingService } from "../../services/redistributionService";
import type { AllocationRecord, VolunteerTaskRecord } from "../../types/redistribution";

const NEXT_ACTIONS: Record<string, Array<{ status: string; label: string }>> = {
  ASSIGNED: [{ status: "ACCEPTED", label: "Accept Assignment" }],
  ACCEPTED: [
    { status: "PICKUP_IN_PROGRESS", label: "Start Pickup" },
    { status: "PICKED_UP", label: "Mark Picked Up" },
  ],
  PICKUP_IN_PROGRESS: [{ status: "PICKED_UP", label: "Mark Picked Up" }],
  PICKED_UP: [
    { status: "IN_TRANSIT", label: "Mark In Transit" },
    { status: "DELIVERED", label: "Confirm Delivered" },
  ],
  IN_TRANSIT: [{ status: "DELIVERED", label: "Confirm Delivered" }],
};

export function VolunteerTasksPage() {
  const { showToast } = useToast();

  const [available, setAvailable] = useState<AllocationRecord[]>([]);
  const [myTasks, setMyTasks] = useState<VolunteerTaskRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notesByTask, setNotesByTask] = useState<Record<string, string>>({});
  const [trackedAllocationId, setTrackedAllocationId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      deliveryTrackingService.listAvailableTasks(1),
      deliveryTrackingService.listMyTasks(),
    ])
      .then(([availRes, myRes]) => {
        if (!active) return;
        setAvailable(availRes.items);
        setMyTasks(myRes);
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
  }, [refreshTick]);

  const handleAccept = async (allocationId: string) => {
    setBusyId(allocationId);
    try {
      await deliveryTrackingService.acceptTask(allocationId);
      showToast("Delivery assignment accepted.", "success");
      setRefreshTick((t) => t + 1);
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusUpdate = async (taskId: string, status: string, isFailure = false) => {
    const note = (notesByTask[taskId] ?? "").trim();
    if (isFailure && !note) {
      showToast("Please enter a reason in delivery notes before reporting failure.", "error");
      return;
    }
    setBusyId(taskId);
    try {
      await deliveryTrackingService.updateTaskStatus(taskId, {
        status,
        notes: note,
        ...(isFailure ? { failure_reason: note } : {}),
      });
      showToast(`Task updated to ${status}.`, "success");
      setRefreshTick((t) => t + 1);
    } catch (err) {
      showToast(extractApiErrorMessage(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <DashboardLayout
      title="Pickup Tasks & Deliveries"
      subtitle="Accept open food rescue assignments and update live pickup and delivery progress."
    >
      {loading ? (
        <LoadingSpinner label="Loading volunteer tasks..." />
      ) : error ? (
        <AlertBanner variant="error" message={error} />
      ) : (
        <div className="space-y-6">
          {/* Available Tasks */}
          <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs">
            <div className="mb-4 flex items-center gap-2">
              <Truck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[#112a1f]">
                Available Pickup Tasks ({available.length})
              </h2>
            </div>

            {available.length === 0 ? (
              <EmptyState
                icon={Truck}
                title="No unassigned pickups right now"
                description="Newly allocated food batches awaiting volunteer pickup will appear here."
              />
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {available.map((alloc) => (
                  <div
                    key={alloc.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-[#f6fbf8] p-4 text-sm"
                  >
                    <div className="space-y-1">
                      <p className="font-bold text-[#112a1f]">
                        {alloc.food_name} ({alloc.allocated_quantity} {alloc.unit})
                      </p>
                      <p className="text-xs text-slate-600">
                        Pickup: {alloc.pickup_address}, {alloc.pickup_city}
                      </p>
                      <p className="text-xs text-slate-600">
                        Deliver to: <strong>{alloc.ngo_name}</strong> ({alloc.delivery_address || alloc.delivery_city})
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === alloc.id}
                      onClick={() => void handleAccept(alloc.id)}
                      className="mt-4 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                    >
                      {busyId === alloc.id ? "Accepting..." : "Accept Assignment"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* My Assignments & History */}
          <section className="rounded-2xl border border-emerald-900/10 bg-white p-6 shadow-2xs">
            <div className="mb-4 flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[#112a1f]">
                My Assignments &amp; Delivery History ({myTasks.length})
              </h2>
            </div>

            {myTasks.length === 0 ? (
              <EmptyState
                icon={CheckCircle2}
                title="No assignments yet"
                description="Accept an available pickup task above to start your delivery log."
              />
            ) : (
              <div className="space-y-4">
                {myTasks.map((task) => {
                  const actions = NEXT_ACTIONS[task.status] ?? [];
                  const canFail = ["ACCEPTED", "PICKUP_IN_PROGRESS", "PICKED_UP", "IN_TRANSIT"].includes(
                    task.status
                  );
                  return (
                    <div
                      key={task.id}
                      className="rounded-xl border border-slate-200 bg-[#f6fbf8] p-4 text-sm"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-[#112a1f]">
                            {task.food_name} — {task.allocated_quantity} {task.unit}
                          </p>
                          <p className="text-xs text-slate-600">
                            Pickup: {task.pickup_address}, {task.pickup_city} → NGO:{" "}
                            <strong>{task.ngo_name}</strong> ({task.delivery_address || task.delivery_city})
                          </p>
                          {task.failure_reason && (
                            <p className="mt-1 text-xs text-red-700">
                              Reason: {task.failure_reason}
                            </p>
                          )}
                        </div>
                        <span className="rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                          {task.status}
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
                        <button
                          type="button"
                          onClick={() =>
                            setTrackedAllocationId((cur) =>
                              cur === task.allocation_id ? null : task.allocation_id
                            )
                          }
                          className="rounded-xl border border-emerald-200 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
                        >
                          {trackedAllocationId === task.allocation_id
                            ? "Hide Live GPS"
                            : "Live GPS Tracking"}
                        </button>
                      </div>
                      {trackedAllocationId === task.allocation_id && (
                        <div className="mt-3">
                          <LiveTrackingPanel
                            allocationId={task.allocation_id}
                            role="VOLUNTEER"
                            title={`Live GPS: ${task.food_name}`}
                          />
                        </div>
                      )}
                      {(actions.length > 0 || canFail) && (
                        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
                          <input
                            type="text"
                            placeholder="Delivery notes (required if reporting failure)..."
                            value={notesByTask[task.id] ?? ""}
                            onChange={(e) =>
                              setNotesByTask((prev) => ({ ...prev, [task.id]: e.target.value }))
                            }
                            className="min-w-56 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-[#112a1f]"
                          />
                          {actions.map((act) => (
                            <button
                              key={act.status}
                              type="button"
                              disabled={busyId === task.id}
                              onClick={() => void handleStatusUpdate(task.id, act.status)}
                              className="rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                            >
                              {act.label}
                            </button>
                          ))}
                          {canFail && (
                            <button
                              type="button"
                              disabled={busyId === task.id}
                              onClick={() => void handleStatusUpdate(task.id, "FAILED", true)}
                              className="rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
                            >
                              Report Failed
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </DashboardLayout>
  );
}
