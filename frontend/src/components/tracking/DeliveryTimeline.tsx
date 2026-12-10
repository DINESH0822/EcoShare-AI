import { CheckCircle2, Circle, XCircle } from "lucide-react";

const MILESTONES: Array<{ key: string; label: string }> = [
  { key: "ASSIGNED", label: "Volunteer Assigned" },
  { key: "ACCEPTED", label: "Assignment Accepted" },
  { key: "PICKUP_IN_PROGRESS", label: "En Route to Pickup" },
  { key: "PICKED_UP", label: "Food Picked Up" },
  { key: "IN_TRANSIT", label: "In Transit to NGO" },
  { key: "DELIVERED", label: "Delivered to NGO" },
  { key: "RECEIVED", label: "NGO Receipt Confirmed" },
  { key: "DISTRIBUTED", label: "Distributed to Beneficiaries" },
];

interface DeliveryTimelineProps {
  currentStatus: string;
  trackingStartedAt?: string | null;
  trackingStoppedAt?: string | null;
}

export function DeliveryTimeline({
  currentStatus,
  trackingStartedAt,
  trackingStoppedAt,
}: DeliveryTimelineProps) {
  const isTerminalFailure = currentStatus === "FAILED" || currentStatus === "CANCELLED";
  const currentIdx = MILESTONES.findIndex((m) => m.key === currentStatus);

  return (
    <div className="space-y-2.5">
      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
        Delivery Progress
      </h4>

      {isTerminalFailure && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800">
          <XCircle className="h-4 w-4 shrink-0" />
          <span>Delivery {currentStatus}</span>
        </div>
      )}

      <ol className="space-y-1.5">
        {MILESTONES.map((step, idx) => {
          const done = currentIdx >= idx && currentIdx !== -1;
          const isCurrent = currentIdx === idx;
          return (
            <li
              key={step.key}
              className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${
                isCurrent
                  ? "bg-emerald-50 font-semibold text-emerald-900 border border-emerald-200"
                  : done
                    ? "text-emerald-800"
                    : "text-slate-400"
              }`}
            >
              <span className="flex items-center gap-2">
                {done ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                ) : (
                  <Circle className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                )}
                {step.label}
              </span>
              {isCurrent && (
                <span className="text-[10px] font-bold uppercase text-emerald-700">Current</span>
              )}
            </li>
          );
        })}
      </ol>

      {(trackingStartedAt || trackingStoppedAt) && (
        <div className="border-t border-slate-100 pt-2 text-[11px] text-slate-500 space-y-0.5">
          {trackingStartedAt && (
            <p>Tracking started: {new Date(trackingStartedAt).toLocaleString()}</p>
          )}
          {trackingStoppedAt && (
            <p>Tracking stopped: {new Date(trackingStoppedAt).toLocaleString()}</p>
          )}
        </div>
      )}
    </div>
  );
}
