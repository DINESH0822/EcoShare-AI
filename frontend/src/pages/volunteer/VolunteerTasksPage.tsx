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
          <section className="rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs sm:p-6">
            <div className="mb-4 flex items-center gap-2">
              <Truck className="h-4 w-4 text-[#16865B]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[#17251D]">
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
                    className="flex flex-col justify-between rounded-2xl border border-[#123D2C]/10 bg-[#F7FAF8] p-4 text-sm"
                  >
                    <div className="space-y-1.5">
                      <p className="font-display font-bold text-[#17251D]">
                        {alloc.food_name} ({alloc.allocated_quantity} {alloc.unit})
                      </p>
                      <p className="text-xs text-[#66756B]">
                        Pickup: {alloc.pickup_address}, {alloc.pickup_city}
                      </p>
                      <p className="text-xs text-[#66756B]">
                        Deliver to: <strong className="text-[#17251D]">{alloc.ngo_name}</strong> ({alloc.delivery_address || alloc.delivery_city})
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === alloc.id}
                      onClick={() => void handleAccept(alloc.id)}
                      className="touch-target mt-4 w-full rounded-xl bg-[#16865B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#123D2C] disabled:opacity-60"
                    >
                      {busyId === alloc.id ? "Accepting..." : "Accept Assignment"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* My Assignments & History */}
          <section className="rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs sm:p-6">
            <div className="mb-4 flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-[#16865B]" aria-hidden="true" />
              <h2 className="font-display text-base font-bold text-[#17251D]">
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
                      className="rounded-2xl border border-[#123D2C]/10 bg-[#F7FAF8] p-4 text-sm"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-display font-bold text-[#17251D]">
                            {task.food_name} — {task.allocated_quantity} {task.unit}
                          </p>
                          <p className="mt-0.5 text-xs text-[#66756B]">
                            Pickup: {task.pickup_address}, {task.pickup_city} → NGO:{" "}
                            <strong className="text-[#17251D]">{task.ngo_name}</strong> ({task.delivery_address || task.delivery_city})
                          </p>
                          {task.failure_reason && (
                            <p className="mt-1 text-xs text-[#D94F4F]">
                              Reason: {task.failure_reason}
                            </p>
                          )}
                        </div>
                        <span className="rounded-full border border-[#16865B]/20 bg-white px-2.5 py-0.5 text-xs font-semibold text-[#123D2C]">
                          {task.status}
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#123D2C]/10 pt-3">
                        <button
                          type="button"
                          onClick={() =>
                            setTrackedAllocationId((cur) =>
                              cur === task.allocation_id ? null : task.allocation_id
                            )
                          }
                          className="touch-target inline-flex items-center justify-center rounded-xl border border-[#123D2C]/15 bg-white px-3.5 py-2 text-xs font-semibold text-[#16865B] hover:bg-[#E8F5EE]"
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
                        <div className="mt-3 flex flex-col gap-2.5 border-t border-[#123D2C]/10 pt-3 sm:flex-row sm:flex-wrap sm:items-center">
                          <input
                            type="text"
                            placeholder="Delivery notes (required if reporting failure)..."
                            value={notesByTask[task.id] ?? ""}
                            onChange={(e) =>
                              setNotesByTask((prev) => ({ ...prev, [task.id]: e.target.value }))
                            }
                            className="min-h-[44px] w-full rounded-xl border border-[#123D2C]/15 bg-white px-3 py-2 text-xs text-[#17251D] sm:min-w-56 sm:flex-1"
                          />
                          <div className="flex flex-wrap gap-2">
                            {actions.map((act) => (
                              <button
                                key={act.status}
                                type="button"
                                disabled={busyId === task.id}
                                onClick={() => void handleStatusUpdate(task.id, act.status)}
                                className="touch-target flex-1 rounded-xl bg-[#16865B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#123D2C] disabled:opacity-60 sm:flex-none"
                              >
                                {act.label}
                              </button>
                            ))}
                            {canFail && (
                              <button
                                type="button"
                                disabled={busyId === task.id}
                                onClick={() => void handleStatusUpdate(task.id, "FAILED", true)}
                                className="touch-target rounded-xl border border-[#D94F4F]/30 bg-[#D94F4F]/10 px-3.5 py-2 text-xs font-semibold text-[#D94F4F] hover:bg-[#D94F4F]/15 disabled:opacity-60"
                              >
                                Report Failed
                              </button>
                            )}
                          </div>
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
