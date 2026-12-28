import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MapPin,
  Navigation,
  Play,
  Square,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Loader2,
  Clock,
  Route as RouteIcon,
  Gauge,
  PackageCheck,
  Radio,
} from 'lucide-react';
import { trackingService } from '../../services/redistributionService';
import {
  TrackingSocketClient,
  type TrackingConnectionState,
  type TrackingSocketEvent,
} from '../../services/trackingSocket';
import type {
  DeliveryTrackingSnapshot,
  TrackingLocationPoint,
} from '../../types/redistribution';
import { LiveDeliveryMap, type RouteMetrics } from './LiveDeliveryMap';
import { TrackingStatusIndicator } from './TrackingStatusIndicator';
import { DeliveryTimeline } from './DeliveryTimeline';

const TERMINAL_STATUSES = new Set(['DELIVERED', 'RECEIVED', 'DISTRIBUTED', 'CANCELLED', 'FAILED']);
const GPS_THROTTLE_MS = 5000;

interface LiveTrackingPanelProps {
  allocationId: string;
  role: 'VOLUNTEER' | 'DONOR' | 'NGO' | 'ADMIN';
  pickupCoords?: { lat: number; lng: number; label?: string } | null;
  destinationCoords?: { lat: number; lng: number; label?: string } | null;
  title?: string;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

function formatAgo(isoTimestamp: string | undefined | null, nowMs: number): string {
  if (!isoTimestamp) return 'No GPS fix yet';
  const ts = Date.parse(isoTimestamp);
  if (Number.isNaN(ts)) return 'Unknown';
  const sec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (sec < 5) return 'Just now';
  if (sec < 60) return `${sec}s ago`;
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `${mins}m ago`;
  return `${Math.floor(mins / 60)}h ago`;
}

function legHeadline(status: string, volunteerName?: string | null): string {
  const rider = volunteerName || 'Assigned volunteer';
  switch (status) {
    case 'ASSIGNED':
    case 'ACCEPTED':
      return `${rider} accepted pickup — preparing to head to donor`;
    case 'PICKUP_IN_PROGRESS':
      return `${rider} is on the way to Donor Pickup`;
    case 'PICKED_UP':
    case 'IN_TRANSIT':
      return `Food picked up — ${rider} is heading to NGO`;
    case 'DELIVERED':
      return 'Arrived & Delivered at NGO destination';
    case 'RECEIVED':
    case 'DISTRIBUTED':
      return 'Food verified & received by NGO';
    case 'FAILED':
    case 'CANCELLED':
      return 'Delivery tracking ended';
    default:
      return 'Live delivery tracking';
  }
}

export const LiveTrackingPanel: React.FC<LiveTrackingPanelProps> = ({
  allocationId,
  role,
  pickupCoords,
  destinationCoords,
  title = 'Live Delivery Tracking',
}) => {
  const [snapshot, setSnapshot] = useState<DeliveryTrackingSnapshot | null>(null);
  const [trailPoints, setTrailPoints] = useState<TrackingLocationPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [connectionState, setConnectionState] = useState<TrackingConnectionState>('disconnected');
  const [routeMetrics, setRouteMetrics] = useState<RouteMetrics | null>(null);
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const watchIdRef = useRef<number | null>(null);
  const lastSentAtRef = useRef<number>(0);
  const lastSentCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const socketRef = useRef<TrackingSocketClient | null>(null);

  const appendTrailPoint = useCallback((pt: TrackingLocationPoint) => {
    setTrailPoints((prev) => {
      if (prev.length > 0) {
        const last = prev[prev.length - 1];
        if (
          Math.abs(last.latitude - pt.latitude) < 1e-6 &&
          Math.abs(last.longitude - pt.longitude) < 1e-6
        ) {
          return prev;
        }
      }
      return [...prev.slice(-199), pt];
    });
  }, []);

  const fetchSnapshot = useCallback(async () => {
    try {
      const [data, hist] = await Promise.all([
        trackingService.getStatus(allocationId),
        trackingService.getHistory(allocationId, 120).catch(() => null),
      ]);
      setSnapshot(data);
      if (hist?.points) {
        setTrailPoints([...hist.points].reverse());
      }
      setError(null);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unable to load live tracking status.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [allocationId]);

  useEffect(() => {
    let active = true;
    Promise.all([
      trackingService.getStatus(allocationId),
      trackingService.getHistory(allocationId, 120).catch(() => null),
    ])
      .then(([data, hist]) => {
        if (!active) return;
        setSnapshot(data);
        if (hist?.points) {
          setTrailPoints([...hist.points].reverse());
        }
        setError(null);
      })
      .catch((err: unknown) => {
        if (active) {
          const message =
            err instanceof Error ? err.message : 'Unable to load live tracking status.';
          setError(message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [allocationId]);

  // 1-second live telemetry clock while tracking is active
  useEffect(() => {
    if (!snapshot?.tracking_active) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [snapshot?.tracking_active]);

  // WebSocket subscription for live updates
  useEffect(() => {
    const handleEvent = (event: TrackingSocketEvent) => {
      if (event.type === 'snapshot') {
        setSnapshot((cur) => ({ ...(cur ?? {}), ...event }));
      } else if (event.type === 'location_update') {
        appendTrailPoint(event.latest_location);
        setSnapshot((cur) =>
          cur
            ? {
                ...cur,
                tracking_active: true,
                latest_location: event.latest_location,
                gps_pings_count: (cur.gps_pings_count ?? 0) + 1,
                ...(event.geofence_status ? { geofence_status: event.geofence_status } : {}),
                ...(event.sla_status ? { sla_status: event.sla_status } : {}),
                ...(event.delay_alert !== undefined ? { delay_alert: event.delay_alert } : {}),
                ...(event.delay_reason !== undefined ? { delay_reason: event.delay_reason } : {}),
              }
            : cur
        );
      } else if (event.type === 'geofence_event') {
        setSnapshot((cur) =>
          cur ? { ...cur, geofence_status: event.geofence_status } : cur
        );
      } else if (event.type === 'delay_alert') {
        setSnapshot((cur) =>
          cur
            ? {
                ...cur,
                sla_status: event.sla_status,
                delay_alert: true,
                delay_reason: event.delay_reason ?? cur.delay_reason,
              }
            : cur
        );
      } else if (event.type === 'tracking_started') {
        setSnapshot((cur) =>
          cur
            ? {
                ...cur,
                tracking_active: true,
                tracking_started_at: event.tracking_started_at,
                tracking_stopped_at: null,
              }
            : cur
        );
      } else if (event.type === 'tracking_stopped') {
        setSnapshot((cur) =>
          cur
            ? {
                ...cur,
                tracking_active: false,
                tracking_stopped_at: event.tracking_stopped_at,
                tracking_stop_reason: event.reason,
              }
            : cur
        );
      } else if (event.type === 'status_update') {
        setSnapshot((cur) =>
          cur ? { ...cur, delivery_status: event.delivery_status } : cur
        );
      }
    };

    const client = new TrackingSocketClient(
      allocationId,
      handleEvent,
      setConnectionState
    );
    socketRef.current = client;
    client.connect();

    return () => {
      client.disconnect();
      socketRef.current = null;
    };
  }, [allocationId, appendTrailPoint]);

  // Polling fallback when WebSocket is disconnected or reconnecting
  useEffect(() => {
    if (connectionState === 'live') return;
    if (snapshot && TERMINAL_STATUSES.has(snapshot.delivery_status)) return;

    const timer = window.setInterval(() => {
      void fetchSnapshot();
    }, 10000);
    return () => window.clearInterval(timer);
  }, [connectionState, fetchSnapshot, snapshot]);

  // Volunteer-only live geolocation broadcaster
  const stopGpsWatch = useCallback(() => {
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (role !== 'VOLUNTEER') return;
    if (!snapshot?.tracking_active || TERMINAL_STATUSES.has(snapshot.delivery_status)) {
      stopGpsWatch();
      return;
    }
    if (!('geolocation' in navigator)) {
      return;
    }
    if (watchIdRef.current !== null) return;

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        if (now - lastSentAtRef.current < GPS_THROTTLE_MS) {
          return;
        }
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const prev = lastSentCoordsRef.current;
        if (prev && prev.lat === lat && prev.lng === lng) {
          return;
        }

        lastSentAtRef.current = now;
        lastSentCoordsRef.current = { lat, lng };

        void trackingService
          .submitLocation(allocationId, {
            latitude: lat,
            longitude: lng,
            accuracy_m: pos.coords.accuracy ?? undefined,
            heading: pos.coords.heading ?? undefined,
            speed_mps: pos.coords.speed ?? undefined,
            recorded_at: new Date(pos.timestamp || now).toISOString(),
          })
          .then((res) => {
            setGpsError(null);
            if (res?.latest_location) {
              appendTrailPoint(res.latest_location);
              setSnapshot((cur) =>
                cur
                  ? {
                      ...cur,
                      latest_location: res.latest_location,
                      gps_pings_count: (cur.gps_pings_count ?? 0) + 1,
                    }
                  : cur
              );
            }
          })
          .catch((err: unknown) => {
            const msg =
              err instanceof Error ? err.message : 'Failed to send GPS location.';
            setGpsError(msg);
          });
      },
      (geoErr) => {
        if (geoErr.code === geoErr.PERMISSION_DENIED) {
          setGpsError('Location permission denied. Enable Android GPS permission to broadcast.');
        } else if (geoErr.code === geoErr.POSITION_UNAVAILABLE) {
          setGpsError('GPS signal unavailable. Move to an open area and retry.');
        } else {
          setGpsError('GPS timeout. Waiting for next location fix...');
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 4000,
        timeout: 15000,
      }
    );

    return () => {
      stopGpsWatch();
    };
  }, [
    allocationId,
    appendTrailPoint,
    role,
    snapshot?.delivery_status,
    snapshot?.tracking_active,
    stopGpsWatch,
  ]);

  const handleStartTracking = async () => {
    if (!('geolocation' in navigator)) {
      setGpsError('Browser geolocation is not supported on this device.');
      return;
    }
    setActionLoading(true);
    setGpsError(null);
    try {
      await trackingService.start(allocationId);
      await fetchSnapshot();
    } catch (err: unknown) {
      setGpsError(err instanceof Error ? err.message : 'Could not start tracking.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleStopTracking = async () => {
    setActionLoading(true);
    try {
      await trackingService.stop(allocationId, 'Stopped by volunteer');
      stopGpsWatch();
      await fetchSnapshot();
    } catch (err: unknown) {
      setGpsError(err instanceof Error ? err.message : 'Could not stop tracking.');
    } finally {
      setActionLoading(false);
    }
  };

  const resolvedPickupCoords = pickupCoords ?? snapshot?.pickup_coords ?? null;
  const resolvedDestCoords = destinationCoords ?? snapshot?.destination_coords ?? null;

  // Derive real GPS telemetry & live food throughput strictly from actual GPS + allocation data
  const telemetry = useMemo(() => {
    const loc = snapshot?.latest_location;
    let speedKmh: number | null = null;
    if (loc?.speed_mps != null && loc.speed_mps >= 0) {
      speedKmh = Number((loc.speed_mps * 3.6).toFixed(1));
    } else if (trailPoints.length >= 2) {
      const a = trailPoints[trailPoints.length - 2];
      const b = trailPoints[trailPoints.length - 1];
      const dtHours =
        (Date.parse(b.recorded_at) - Date.parse(a.recorded_at)) / 3_600_000;
      if (dtHours > 0) {
        const km = haversineKm(a.latitude, a.longitude, b.latitude, b.longitude);
        const est = km / dtHours;
        if (est <= 120) {
          speedKmh = Number(est.toFixed(1));
        }
      }
    }

    const startIso = snapshot?.picked_up_at || snapshot?.tracking_started_at;
    const endMs = snapshot?.delivered_at ? Date.parse(snapshot.delivered_at) : nowMs;
    const startMs = startIso ? Date.parse(startIso) : NaN;
    const elapsedMin =
      !Number.isNaN(startMs) && endMs > startMs ? Math.floor((endMs - startMs) / 60000) : 0;

    const qtyKg = snapshot?.quantity_kg ?? null;
    let throughputKgPerHr: number | null = null;
    if (qtyKg != null && qtyKg > 0 && !Number.isNaN(startMs) && endMs - startMs >= 60_000) {
      throughputKgPerHr = Number((qtyKg / ((endMs - startMs) / 3_600_000)).toFixed(1));
    }

    return {
      speedKmh,
      elapsedMin,
      throughputKgPerHr,
      accuracyM: loc?.accuracy_m != null ? Math.round(loc.accuracy_m) : null,
      lastFixAgo: formatAgo(loc?.recorded_at, nowMs),
      pingsCount: Math.max(snapshot?.gps_pings_count ?? 0, trailPoints.length),
    };
  }, [snapshot, trailPoints, nowMs]);

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-emerald-100 bg-white p-6 text-sm text-emerald-700">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading live delivery tracking...
      </div>
    );
  }

  if (error || !snapshot) {
    return (
      <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
        <div className="flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error ?? 'Tracking data is currently unavailable.'}</span>
        </div>
        <button
          type="button"
          onClick={() => void fetchSnapshot()}
          className="rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
        >
          Retry
        </button>
      </div>
    );
  }

  const isTerminal = TERMINAL_STATUSES.has(snapshot.delivery_status);
  const volunteerLoc = snapshot.latest_location;

  return (
    <div className="overflow-hidden rounded-2xl border border-[#123D2C]/15 bg-[#f6fbf8] shadow-sm">
      {/* Swiggy / Blinkit style Top Live Status Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#123D2C]/10 bg-[#123D2C] px-4 py-3 text-white">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 text-[#A6E8C7]">
            <Navigation className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h4 className="truncate text-sm font-bold text-white">{title}</h4>
            <p className="truncate text-xs text-[#CDE8DA]">
              {legHeadline(snapshot.delivery_status, snapshot.volunteer_name)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {snapshot.geofence_status === 'AT_PICKUP' && (
            <span className="rounded-full bg-sky-500/90 px-2.5 py-1 text-[11px] font-bold text-white">
              Arrived near Pickup (≤150m)
            </span>
          )}
          {snapshot.geofence_status === 'AT_NGO' && (
            <span className="rounded-full bg-emerald-400/95 px-2.5 py-1 text-[11px] font-bold text-[#123D2C]">
              Arrived at NGO (≤150m)
            </span>
          )}
          {routeMetrics && (
            <span className="rounded-full bg-[#22A06B] px-3 py-1 text-xs font-bold text-white">
              ETA {routeMetrics.durationMin} min {routeMetrics.legLabel}
              {routeMetrics.routeSource === 'haversine_fallback' ? ' · Est.' : ''}
            </span>
          )}
          <TrackingStatusIndicator
            connectionState={connectionState}
            trackingActive={snapshot.tracking_active}
            latestLocation={snapshot.latest_location}
          />
        </div>
      </div>

      {snapshot.delay_alert && snapshot.delay_reason && (
        <div className="flex items-center gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs font-medium text-rose-800">
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-600" />
          <span>
            <strong>SLA Alert ({snapshot.sla_status || 'DELAYED'}):</strong> {snapshot.delay_reason}
          </span>
        </div>
      )}

      {/* Volunteer GPS Broadcast Bar */}
      {role === 'VOLUNTEER' && !isTerminal && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#123D2C]/10 bg-white px-4 py-2.5">
          <p className="text-xs font-medium text-[#475569]">
            {snapshot.tracking_active
              ? 'Broadcasting your real device GPS position to Donor, NGO & Admin.'
              : 'Tap Start Live GPS to stream your real scooter location along the route.'}
          </p>
          {!snapshot.tracking_active ? (
            <button
              type="button"
              disabled={actionLoading}
              onClick={() => void handleStartTracking()}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl bg-[#16865B] px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#123D2C] disabled:opacity-50"
            >
              {actionLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              Start Live GPS
            </button>
          ) : (
            <button
              type="button"
              disabled={actionLoading}
              onClick={() => void handleStopTracking()}
              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
            >
              {actionLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Square className="h-3.5 w-3.5" />
              )}
              Stop GPS
            </button>
          )}
        </div>
      )}

      {gpsError && (
        <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{gpsError}</span>
        </div>
      )}

      {/* Map + Live Rider & Throughput HUD */}
      <div className="grid grid-cols-1 lg:grid-cols-3">
        <div className="p-2.5 lg:col-span-2 lg:p-3">
          <LiveDeliveryMap
            allocationId={allocationId}
            volunteerLocation={volunteerLoc}
            trailPoints={trailPoints}
            deliveryStatus={snapshot.delivery_status}
            pickupCoords={resolvedPickupCoords}
            destinationCoords={resolvedDestCoords}
            onRouteMetrics={setRouteMetrics}
          />
        </div>

        {/* Live Telemetry, Throughput & Timeline Sidebar / Mobile Sheet */}
        <div className="border-t border-emerald-100 bg-white lg:border-l lg:border-t-0">
          <button
            type="button"
            onClick={() => setMobileSheetExpanded((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-semibold text-[#112a1f] lg:hidden"
          >
            <span>Live Rider Telemetry, Throughput &amp; Timeline</span>
            {mobileSheetExpanded ? (
              <ChevronDown className="h-4 w-4 text-slate-500" />
            ) : (
              <ChevronUp className="h-4 w-4 text-slate-500" />
            )}
          </button>

          <div
            className={`space-y-3 p-4 ${
              mobileSheetExpanded ? 'block' : 'hidden lg:block'
            }`}
          >
            {/* Picker / Rider Card */}
            <div className="rounded-xl border border-[#123D2C]/10 bg-[#F7FAF8] p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#66756B]">
                    Picker &amp; Deliverer
                  </p>
                  <p className="truncate text-sm font-bold text-[#17251D]">
                    {snapshot.volunteer_name || 'Awaiting volunteer'}
                  </p>
                </div>
                {snapshot.volunteer_vehicle && (
                  <span className="shrink-0 rounded-full bg-[#E8F5EE] px-2.5 py-0.5 text-[10px] font-bold text-[#123D2C]">
                    {snapshot.volunteer_vehicle.replace(/_/g, ' ')}
                  </span>
                )}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#66756B]">
                <span className="inline-flex items-center gap-1">
                  <Radio className="h-3 w-3 text-[#16865B]" />
                  Fix: {telemetry.lastFixAgo}
                </span>
                <span>Pings: {telemetry.pingsCount}</span>
                {telemetry.accuracyM !== null && <span>±{telemetry.accuracyM}m</span>}
              </div>
            </div>

            {/* Distance, ETA, Speed & Live Throughput Grid */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-emerald-100 bg-[#f6fbf8] p-2.5">
                <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
                  <RouteIcon className="h-3.5 w-3.5 text-emerald-700" />
                  Distance {routeMetrics?.legLabel || ''}
                </div>
                <div className="mt-1 text-sm font-bold text-[#112a1f]">
                  {routeMetrics ? `${routeMetrics.distanceKm.toFixed(1)} km` : 'Awaiting coords'}
                </div>
              </div>

              <div className="rounded-xl border border-emerald-100 bg-[#f6fbf8] p-2.5">
                <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
                  <Clock className="h-3.5 w-3.5 text-emerald-700" />
                  Estimated ETA
                </div>
                <div className="mt-1 text-sm font-bold text-[#112a1f]">
                  {routeMetrics
                    ? `${Math.max(1, Math.round(routeMetrics.durationMin))} min`
                    : 'Awaiting coords'}
                </div>
              </div>

              <div className="rounded-xl border border-emerald-100 bg-[#f6fbf8] p-2.5">
                <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
                  <Gauge className="h-3.5 w-3.5 text-emerald-700" />
                  Rider Speed
                </div>
                <div className="mt-1 text-sm font-bold text-[#112a1f]">
                  {telemetry.speedKmh !== null ? `${telemetry.speedKmh} km/h` : 'Stationary'}
                </div>
              </div>

              <div className="rounded-xl border border-emerald-100 bg-[#f6fbf8] p-2.5">
                <div className="flex items-center gap-1 text-[11px] font-medium text-slate-500">
                  <PackageCheck className="h-3.5 w-3.5 text-emerald-700" />
                  Live Throughput
                </div>
                <div className="mt-1 text-sm font-bold text-[#112a1f]">
                  {telemetry.throughputKgPerHr !== null
                    ? `${telemetry.throughputKgPerHr} kg/hr`
                    : snapshot.quantity_kg != null
                      ? `${snapshot.quantity_kg} kg batch`
                      : 'Active'}
                </div>
                {snapshot.allocated_quantity != null && (
                  <div className="text-[10px] text-slate-500">
                    {snapshot.allocated_quantity} {snapshot.unit || 'units'} · {telemetry.elapsedMin}m elapsed
                  </div>
                )}
              </div>
            </div>

            {!volunteerLoc && (
              <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span>
                  {snapshot.tracking_active
                    ? 'Waiting for the volunteer device to transmit its first GPS fix.'
                    : 'Live GPS tracking has not started for this delivery yet.'}
                </span>
              </div>
            )}

            <DeliveryTimeline
              currentStatus={snapshot.delivery_status}
              trackingStartedAt={snapshot.tracking_started_at}
              trackingStoppedAt={snapshot.tracking_stopped_at}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default LiveTrackingPanel;
