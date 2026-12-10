import React, { useCallback, useEffect, useRef, useState } from 'react';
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
} from 'lucide-react';
import { trackingService } from '../../services/redistributionService';
import {
  TrackingSocketClient,
  type TrackingConnectionState,
  type TrackingSocketEvent,
} from '../../services/trackingSocket';
import type {
  DeliveryTrackingSnapshot,
} from '../../types/redistribution';
import { LiveDeliveryMap, type RouteMetrics } from './LiveDeliveryMap';
import { TrackingStatusIndicator } from './TrackingStatusIndicator';
import { DeliveryTimeline } from './DeliveryTimeline';

const TERMINAL_STATUSES = new Set(['DELIVERED', 'RECEIVED', 'DISTRIBUTED', 'CANCELLED', 'FAILED']);
const GPS_THROTTLE_MS = 6000;

interface LiveTrackingPanelProps {
  allocationId: string;
  role: 'VOLUNTEER' | 'DONOR' | 'NGO' | 'ADMIN';
  pickupCoords?: { lat: number; lng: number; label?: string } | null;
  destinationCoords?: { lat: number; lng: number; label?: string } | null;
  title?: string;
}

export const LiveTrackingPanel: React.FC<LiveTrackingPanelProps> = ({
  allocationId,
  role,
  pickupCoords,
  destinationCoords,
  title = 'Live Delivery Tracking',
}) => {
  const [snapshot, setSnapshot] = useState<DeliveryTrackingSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [connectionState, setConnectionState] = useState<TrackingConnectionState>('disconnected');
  const [routeMetrics, setRouteMetrics] = useState<RouteMetrics | null>(null);
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(false);

  const watchIdRef = useRef<number | null>(null);
  const lastSentAtRef = useRef<number>(0);
  const lastSentCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const socketRef = useRef<TrackingSocketClient | null>(null);

  const fetchSnapshot = useCallback(async () => {
    try {
      const data = await trackingService.getStatus(allocationId);
      setSnapshot(data);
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
    trackingService
      .getStatus(allocationId)
      .then((data) => {
        if (active) {
          setSnapshot(data);
          setError(null);
        }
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

  // WebSocket subscription for live updates
  useEffect(() => {
    const handleEvent = (event: TrackingSocketEvent) => {
      if (event.type === 'snapshot') {
        setSnapshot(event);
        setLoading(false);
      } else if (event.type === 'location_update') {
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                tracking_active: true,
                latest_location: event.latest_location,
              }
            : prev
        );
      } else if (event.type === 'tracking_started') {
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                tracking_active: true,
                tracking_started_at: event.tracking_started_at ?? prev.tracking_started_at,
              }
            : prev
        );
      } else if (event.type === 'tracking_stopped') {
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                tracking_active: false,
                tracking_stopped_at: event.tracking_stopped_at ?? new Date().toISOString(),
                tracking_stop_reason: event.reason ?? prev.tracking_stop_reason,
              }
            : prev
        );
      } else if (event.type === 'status_update' && event.delivery_status) {
        const nextStatus = event.delivery_status;
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                delivery_status: nextStatus,
                tracking_active: TERMINAL_STATUSES.has(nextStatus)
                  ? false
                  : prev.tracking_active,
              }
            : prev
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
  }, [allocationId]);

  // Volunteer GPS watchPosition loop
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
              setSnapshot((cur) =>
                cur ? { ...cur, latest_location: res.latest_location } : cur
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
          setGpsError('Location permission denied. Please enable GPS to broadcast.');
        } else if (geoErr.code === geoErr.POSITION_UNAVAILABLE) {
          setGpsError('GPS signal unavailable. Move to an open area and retry.');
        } else {
          setGpsError('GPS timeout. Waiting for next location fix...');
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 15000,
      }
    );

    return () => {
      stopGpsWatch();
    };
  }, [allocationId, role, snapshot?.delivery_status, snapshot?.tracking_active, stopGpsWatch]);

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
    <div className="overflow-hidden rounded-2xl border border-emerald-100 bg-[#f6fbf8] shadow-sm">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-100 bg-white px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
            <Navigation className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-sm font-semibold text-[#112a1f]">{title}</h4>
            <p className="text-xs text-slate-500">
              Allocation #{allocationId.slice(-6)} • Status:{' '}
              <span className="font-medium text-emerald-700">
                {snapshot.delivery_status.replace(/_/g, ' ')}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <TrackingStatusIndicator
            connectionState={connectionState}
            trackingActive={snapshot.tracking_active}
            latestLocation={snapshot.latest_location}
          />

          {role === 'VOLUNTEER' && !isTerminal && (
            <>
              {!snapshot.tracking_active ? (
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => void handleStartTracking()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50"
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
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                >
                  {actionLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Square className="h-3.5 w-3.5" />
                  )}
                  Stop GPS
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {gpsError && (
        <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{gpsError}</span>
        </div>
      )}

      {/* Main Content: Map + Info Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <LiveDeliveryMap
            volunteerLocation={volunteerLoc}
            pickupCoords={pickupCoords}
            destinationCoords={destinationCoords}
            onRouteMetrics={setRouteMetrics}
          />
        </div>

        {/* Desktop sidebar / Mobile collapsible bottom sheet */}
        <div className="border-t border-emerald-100 bg-white lg:border-l lg:border-t-0">
          <button
            type="button"
            onClick={() => setMobileSheetExpanded((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-semibold text-[#112a1f] lg:hidden"
          >
            <span>Delivery Details &amp; Timeline</span>
            {mobileSheetExpanded ? (
              <ChevronDown className="h-4 w-4 text-slate-500" />
            ) : (
              <ChevronUp className="h-4 w-4 text-slate-500" />
            )}
          </button>

          <div
            className={`space-y-4 p-4 ${
              mobileSheetExpanded ? 'block' : 'hidden lg:block'
            }`}
          >
            {/* Route & ETA */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-emerald-100 bg-[#f6fbf8] p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                  <RouteIcon className="h-3.5 w-3.5 text-emerald-700" />
                  Distance Remaining
                </div>
                <div className="mt-1 text-sm font-semibold text-[#112a1f]">
                  {routeMetrics ? `${routeMetrics.distanceKm.toFixed(1)} km` : 'Unavailable'}
                </div>
              </div>

              <div className="rounded-xl border border-emerald-100 bg-[#f6fbf8] p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                  <Clock className="h-3.5 w-3.5 text-emerald-700" />
                  Estimated ETA
                </div>
                <div className="mt-1 text-sm font-semibold text-[#112a1f]">
                  {routeMetrics
                    ? `${Math.max(1, Math.round(routeMetrics.durationMin))} min`
                    : 'Unavailable'}
                </div>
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
