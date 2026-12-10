import { useEffect, useState } from "react";
import { Radio, RefreshCw, WifiOff } from "lucide-react";

import type { TrackingConnectionState } from "../../services/trackingSocket";
import type { TrackingLocationPoint } from "../../types/redistribution";

interface TrackingStatusIndicatorProps {
  connectionState: TrackingConnectionState;
  trackingActive: boolean;
  latestLocation: TrackingLocationPoint | null;
}

export function TrackingStatusIndicator({
  connectionState,
  trackingActive,
  latestLocation,
}: TrackingStatusIndicatorProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const recordedMs = latestLocation?.recorded_at
    ? new Date(latestLocation.recorded_at).getTime()
    : null;
  const isStale =
    trackingActive && recordedMs !== null && !Number.isNaN(recordedMs) && nowMs - recordedMs > 60000;

  let badgeClass = "border-slate-200 bg-slate-100 text-slate-700";
  let label = "Disconnected";
  let Icon = WifiOff;

  if (connectionState === "reconnecting" || connectionState === "connecting") {
    badgeClass = "border-amber-200 bg-amber-50 text-amber-800";
    label = connectionState === "connecting" ? "Connecting..." : "Reconnecting...";
    Icon = RefreshCw;
  } else if (isStale) {
    badgeClass = "border-amber-200 bg-amber-50 text-amber-800";
    label = "Stale GPS (>60s)";
    Icon = Radio;
  } else if (connectionState === "live" && trackingActive) {
    badgeClass = "border-emerald-200 bg-emerald-50 text-emerald-800";
    label = "Live GPS";
    Icon = Radio;
  } else if (connectionState === "live") {
    badgeClass = "border-emerald-200 bg-emerald-50 text-emerald-800";
    label = "Connected (Standby)";
    Icon = Radio;
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-semibold ${badgeClass}`}
      >
        <Icon
          className={`h-3 w-3 ${
            connectionState === "reconnecting" || connectionState === "connecting"
              ? "animate-spin"
              : connectionState === "live" && trackingActive && !isStale
                ? "animate-pulse"
                : ""
          }`}
        />
        {label}
      </span>

      {typeof latestLocation?.accuracy_m === "number" && (
        <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] text-slate-600">
          GPS ±{Math.round(latestLocation.accuracy_m)}m
        </span>
      )}

      {latestLocation?.recorded_at && (
        <span className="text-[11px] text-slate-500">
          Updated: {new Date(latestLocation.recorded_at).toLocaleTimeString()}
        </span>
      )}
    </div>
  );
}
