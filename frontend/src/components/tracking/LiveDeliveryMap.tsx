import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { Crosshair, Maximize2, MapPin, Navigation } from "lucide-react";

import { trackingService } from "../../services/redistributionService";
import type { TrackingLocationPoint } from "../../types/redistribution";

export interface RouteMetrics {
  distanceKm: number;
  durationMin: number;
  legLabel: string;
  routeSource?: "osrm" | "haversine_fallback" | null;
}

interface LiveDeliveryMapProps {
  allocationId?: string;
  volunteerLocation: TrackingLocationPoint | null;
  trailPoints?: TrackingLocationPoint[];
  deliveryStatus?: string;
  pickupCoords?: { lat: number; lng: number; label?: string } | null;
  destinationCoords?: { lat: number; lng: number; label?: string } | null;
  onRouteMetrics?: (metrics: RouteMetrics | null) => void;
  heightClass?: string;
}

const PRE_PICKUP_STATUSES = new Set([
  "ASSIGNMENT_PENDING",
  "ASSIGNED",
  "ACCEPTED",
  "PICKUP_IN_PROGRESS",
]);

function computeBearingDeg(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number | null {
  if (Math.abs(lat1 - lat2) < 1e-6 && Math.abs(lon1 - lon2) < 1e-6) {
    return null;
  }
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLon = toRad(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(dLon);
  const brng = (Math.atan2(y, x) * 180) / Math.PI;
  return (brng + 360) % 360;
}

function createPin(color: string, label: string): L.DivIcon {
  return L.divIcon({
    className: "ecoshare-live-pin",
    html: `<div style="display:flex;flex-direction:column;align-items:center;"><div style="background:${color};color:#fff;font-size:10px;font-weight:700;padding:3px 8px;border-radius:999px;border:2px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,0.28);white-space:nowrap;">${label}</div><div style="width:2px;height:6px;background:${color};"></div></div>`,
    iconSize: [96, 30],
    iconAnchor: [48, 30],
  });
}

function createScooterIcon(bearingDeg: number | null, isActive: boolean): L.DivIcon {
  const facingLeft = bearingDeg !== null && bearingDeg > 180 && bearingDeg < 360;
  const flipCss = facingLeft ? "transform: scaleX(-1);" : "";
  const headingArrow =
    bearingDeg !== null
      ? `<div style="position:absolute;inset:-4px;transform:rotate(${Math.round(bearingDeg)}deg);pointer-events:none;"><div style="width:0;height:0;margin:-5px auto 0;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:8px solid #123D2C;"></div></div>`
      : "";
  const pulseRing = isActive
    ? `<div style="position:absolute;inset:-6px;border-radius:999px;background:rgba(34,160,107,0.32);animation:ecoRiderPulse 1.8s cubic-bezier(0,0,0.2,1) infinite;pointer-events:none;"></div>`
    : "";

  return L.divIcon({
    className: "ecoshare-scooter-pin",
    html: `
      <div style="position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center;">
        ${pulseRing}
        ${headingArrow}
        <div style="position:relative;width:38px;height:38px;border-radius:999px;background:#123D2C;border:2.5px solid #ffffff;box-shadow:0 4px 12px rgba(18,61,44,0.38);display:flex;align-items:center;justify-content:center;">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" style="${flipCss}">
            <circle cx="6.5" cy="17.5" r="2.5" stroke="#A6E8C7" stroke-width="2" />
            <circle cx="17.5" cy="17.5" r="2.5" stroke="#A6E8C7" stroke-width="2" />
            <path d="M9 17.5h5l2-6h2.5" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M13 7.5h2.5l1.5 4" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
            <rect x="4" y="9" width="6" height="5" rx="1.2" fill="#22A06B" stroke="#ffffff" stroke-width="1.3" />
          </svg>
        </div>
      </div>
    `,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  });
}

export function LiveDeliveryMap({
  allocationId,
  volunteerLocation,
  trailPoints = [],
  deliveryStatus = "IN_TRANSIT",
  pickupCoords,
  destinationCoords,
  onRouteMetrics,
  heightClass = "h-72 sm:h-96",
}: LiveDeliveryMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const volMarkerRef = useRef<L.Marker | null>(null);
  const pickupMarkerRef = useRef<L.Marker | null>(null);
  const destMarkerRef = useRef<L.Marker | null>(null);
  const trailLayerRef = useRef<L.Polyline | null>(null);
  const plannedLegLayerRef = useRef<L.Polyline | null>(null);
  const routeLayerRef = useRef<L.Polyline | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const lastAnimPosRef = useRef<[number, number] | null>(null);
  const lastBearingRef = useRef<number | null>(null);
  const onRouteMetricsRef = useRef(onRouteMetrics);
  const followRiderRef = useRef(true);

  const [followRider, setFollowRider] = useState(true);
  const [routeError, setRouteError] = useState(false);

  useEffect(() => {
    onRouteMetricsRef.current = onRouteMetrics;
  }, [onRouteMetrics]);

  useEffect(() => {
    followRiderRef.current = followRider;
  }, [followRider]);

  const hasAnyPoint = Boolean(volunteerLocation || pickupCoords || destinationCoords);
  const isPrePickup = PRE_PICKUP_STATUSES.has(deliveryStatus);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || !hasAnyPoint || mapRef.current) return;

    const initial: [number, number] = volunteerLocation
      ? [volunteerLocation.latitude, volunteerLocation.longitude]
      : pickupCoords
        ? [pickupCoords.lat, pickupCoords.lng]
        : [destinationCoords!.lat, destinationCoords!.lng];

    const map = L.map(containerRef.current, {
      center: initial,
      zoom: 14,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);

    map.on("dragstart", () => {
      setFollowRider(false);
    });

    mapRef.current = map;

    return () => {
      if (animFrameRef.current !== null) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
      map.remove();
      mapRef.current = null;
      volMarkerRef.current = null;
      pickupMarkerRef.current = null;
      destMarkerRef.current = null;
      trailLayerRef.current = null;
      plannedLegLayerRef.current = null;
      routeLayerRef.current = null;
      lastAnimPosRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasAnyPoint]);

  // Sync Pickup & NGO Destination pins whenever coordinates resolve
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (pickupCoords) {
      if (pickupMarkerRef.current) {
        pickupMarkerRef.current.setLatLng([pickupCoords.lat, pickupCoords.lng]);
      } else {
        pickupMarkerRef.current = L.marker([pickupCoords.lat, pickupCoords.lng], {
          icon: createPin("#0284c7", "Pickup"),
        })
          .bindPopup(pickupCoords.label || "Donor Pickup")
          .addTo(map);
      }
    }

    if (destinationCoords) {
      if (destMarkerRef.current) {
        destMarkerRef.current.setLatLng([destinationCoords.lat, destinationCoords.lng]);
      } else {
        destMarkerRef.current = L.marker([destinationCoords.lat, destinationCoords.lng], {
          icon: createPin("#16865B", "NGO Drop"),
        })
          .bindPopup(destinationCoords.label || "NGO Destination")
          .addTo(map);
      }
    }
  }, [pickupCoords, destinationCoords, hasAnyPoint]);

  // Draw real GPS breadcrumb trail behind the scooter
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const coords: [number, number][] = trailPoints.map((pt) => [pt.latitude, pt.longitude]);
    if (
      volunteerLocation &&
      (coords.length === 0 ||
        Math.abs(coords[coords.length - 1][0] - volunteerLocation.latitude) > 1e-6 ||
        Math.abs(coords[coords.length - 1][1] - volunteerLocation.longitude) > 1e-6)
    ) {
      coords.push([volunteerLocation.latitude, volunteerLocation.longitude]);
    }

    if (coords.length >= 2) {
      if (trailLayerRef.current) {
        trailLayerRef.current.setLatLngs(coords);
      } else {
        trailLayerRef.current = L.polyline(coords, {
          color: "#22A06B",
          weight: 4,
          opacity: 0.7,
          dashArray: "4 6",
        }).addTo(map);
      }
    }
  }, [trailPoints, volunteerLocation]);

  // Smoothly glide scooter marker on real GPS updates with heading orientation
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !volunteerLocation) return;

    const targetLatLng: [number, number] = [
      volunteerLocation.latitude,
      volunteerLocation.longitude,
    ];

    const prevPos = lastAnimPosRef.current;
    const derivedBearing =
      volunteerLocation.heading != null && !Number.isNaN(volunteerLocation.heading)
        ? Number(volunteerLocation.heading)
        : prevPos
          ? computeBearingDeg(prevPos[0], prevPos[1], targetLatLng[0], targetLatLng[1])
          : lastBearingRef.current;

    if (derivedBearing !== null) {
      lastBearingRef.current = derivedBearing;
    }

    const activeStatuses = new Set([
      "ASSIGNED",
      "ACCEPTED",
      "PICKUP_IN_PROGRESS",
      "PICKED_UP",
      "IN_TRANSIT",
    ]);
    const isMoving = activeStatuses.has(deliveryStatus);

    if (!volMarkerRef.current) {
      volMarkerRef.current = L.marker(targetLatLng, {
        icon: createScooterIcon(lastBearingRef.current, isMoving),
        zIndexOffset: 500,
      })
        .bindPopup("Live Picker / Delivery Scooter")
        .addTo(map);
      lastAnimPosRef.current = targetLatLng;
      map.setView(targetLatLng, 15);
      return;
    }

    volMarkerRef.current.setIcon(createScooterIcon(lastBearingRef.current, isMoving));

    const startLatLng = prevPos ?? targetLatLng;
    const distanceChanged =
      Math.abs(startLatLng[0] - targetLatLng[0]) > 1e-6 ||
      Math.abs(startLatLng[1] - targetLatLng[1]) > 1e-6;

    if (!distanceChanged) {
      if (followRiderRef.current) {
        map.panTo(targetLatLng, { animate: true });
      }
      return;
    }

    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
    }

    const durationMs = 1200;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);
      // Smooth ease-out cubic
      const eased = 1 - Math.pow(1 - t, 3);
      const lat = startLatLng[0] + (targetLatLng[0] - startLatLng[0]) * eased;
      const lng = startLatLng[1] + (targetLatLng[1] - startLatLng[1]) * eased;

      volMarkerRef.current?.setLatLng([lat, lng]);
      lastAnimPosRef.current = [lat, lng];

      if (t < 1) {
        animFrameRef.current = requestAnimationFrame(step);
      } else {
        animFrameRef.current = null;
        if (followRiderRef.current) {
          map.panTo(targetLatLng, { animate: true });
        }
      }
    };

    animFrameRef.current = requestAnimationFrame(step);
  }, [volunteerLocation, deliveryStatus]);

  // Leg-aware real OSRM road route (Rider -> Pickup before pickup, Rider -> NGO after pickup)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const legOrigin = volunteerLocation
      ? { lat: volunteerLocation.latitude, lng: volunteerLocation.longitude }
      : pickupCoords;

    const legTarget =
      isPrePickup && volunteerLocation && pickupCoords
        ? pickupCoords
        : destinationCoords ?? pickupCoords;

    const legLabel =
      isPrePickup && pickupCoords && volunteerLocation
        ? "to Pickup"
        : destinationCoords
          ? "to NGO"
          : "to Target";

    // Optional planned dashed secondary path Pickup -> NGO during leg 1
    if (isPrePickup && pickupCoords && destinationCoords) {
      const plannedPts: [number, number][] = [
        [pickupCoords.lat, pickupCoords.lng],
        [destinationCoords.lat, destinationCoords.lng],
      ];
      if (plannedLegLayerRef.current) {
        plannedLegLayerRef.current.setLatLngs(plannedPts);
      } else {
        plannedLegLayerRef.current = L.polyline(plannedPts, {
          color: "#64748b",
          weight: 2.5,
          opacity: 0.45,
          dashArray: "6 6",
        }).addTo(map);
      }
    } else if (plannedLegLayerRef.current) {
      plannedLegLayerRef.current.remove();
      plannedLegLayerRef.current = null;
    }

    if (!legOrigin || !legTarget) {
      onRouteMetricsRef.current?.(null);
      return;
    }

    let cancelled = false;

    const applyRoute = (
      latLngs: [number, number][],
      distanceKm: number,
      durationMin: number,
      routeSource: "osrm" | "haversine_fallback",
      label: string
    ) => {
      if (cancelled) return;
      const isFallback = routeSource === "haversine_fallback";
      if (routeLayerRef.current) {
        routeLayerRef.current.setLatLngs(latLngs);
        routeLayerRef.current.setStyle({
          color: isFallback ? "#D97706" : "#16865B",
          dashArray: isFallback ? "6 6" : undefined,
        });
      } else {
        routeLayerRef.current = L.polyline(latLngs, {
          color: isFallback ? "#D97706" : "#16865B",
          weight: 4.5,
          opacity: 0.9,
          ...(isFallback ? { dashArray: "6 6" } : {}),
        }).addTo(map);
      }
      setRouteError(isFallback);
      onRouteMetricsRef.current?.({
        distanceKm,
        durationMin,
        legLabel: label,
        routeSource,
      });
    };

    if (allocationId) {
      trackingService
        .getRoute(allocationId)
        .then((res) => {
          if (cancelled || !res.available || !res.geometry?.length || res.distance_km == null || res.eta_minutes == null) {
            return;
          }
          applyRoute(
            res.geometry,
            res.distance_km,
            res.eta_minutes,
            res.route_source ?? "haversine_fallback",
            res.leg_label || legLabel
          );
        })
        .catch(() => {
          if (!cancelled) {
            setRouteError(true);
            onRouteMetricsRef.current?.(null);
          }
        });
      return () => {
        cancelled = true;
      };
    }

    const controller = new AbortController();
    fetch(
      `https://router.project-osrm.org/route/v1/driving/${legOrigin.lng},${legOrigin.lat};${legTarget.lng},${legTarget.lat}?overview=full&geometries=geojson`,
      { signal: controller.signal }
    )
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("OSRM unavailable"))))
      .then((data) => {
        const route = data?.routes?.[0];
        if (!route?.geometry?.coordinates) {
          onRouteMetricsRef.current?.(null);
          return;
        }
        const latLngs: [number, number][] = route.geometry.coordinates.map(
          ([lng, lat]: [number, number]) => [lat, lng]
        );
        applyRoute(
          latLngs,
          Number((route.distance / 1000).toFixed(2)),
          Math.max(1, Math.round(route.duration / 60)),
          "osrm",
          legLabel
        );
      })
      .catch((err) => {
        if (err?.name !== "AbortError") {
          setRouteError(true);
          onRouteMetricsRef.current?.(null);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [allocationId, volunteerLocation, pickupCoords, destinationCoords, isPrePickup]);

  const handleFitRoute = () => {
    const map = mapRef.current;
    if (!map) return;
    const pts: [number, number][] = [];
    if (volunteerLocation) pts.push([volunteerLocation.latitude, volunteerLocation.longitude]);
    if (pickupCoords) pts.push([pickupCoords.lat, pickupCoords.lng]);
    if (destinationCoords) pts.push([destinationCoords.lat, destinationCoords.lng]);
    if (pts.length >= 2) {
      setFollowRider(false);
      map.fitBounds(L.latLngBounds(pts), { padding: [36, 36], maxZoom: 16 });
    } else if (pts.length === 1) {
      map.setView(pts[0], 15);
    }
  };

  const handleFollowRider = () => {
    const map = mapRef.current;
    setFollowRider(true);
    if (map && volunteerLocation) {
      map.setView([volunteerLocation.latitude, volunteerLocation.longitude], 16, {
        animate: true,
      });
    }
  };

  if (!hasAnyPoint) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-emerald-900/15 bg-[#f6fbf8] px-4 py-12 text-center">
        <MapPin className="mb-2 h-6 w-6 text-emerald-700/60" />
        <p className="text-xs font-medium text-slate-600">
          Waiting for live rider GPS coordinates or saved pickup/NGO map pins.
        </p>
      </div>
    );
  }

  return (
    <div className="relative space-y-2">
      <div className="relative overflow-hidden rounded-xl border border-emerald-900/15 bg-[#f6fbf8]">
        <div ref={containerRef} className={`w-full ${heightClass}`} />

        {/* Swiggy / Blinkit style Map Overlay Controls */}
        <div className="pointer-events-none absolute right-2.5 top-2.5 z-[400] flex flex-col gap-1.5">
          {volunteerLocation && (
            <button
              type="button"
              onClick={handleFollowRider}
              className={`pointer-events-auto inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-[11px] font-semibold shadow-sm backdrop-blur-xs transition-colors ${
                followRider
                  ? "border-[#16865B] bg-[#123D2C] text-white"
                  : "border-[#123D2C]/15 bg-white/95 text-[#17251D] hover:bg-[#E8F5EE]"
              }`}
            >
              <Crosshair className="h-3 w-3" />
              Follow Scooter
            </button>
          )}
          <button
            type="button"
            onClick={handleFitRoute}
            className="pointer-events-auto inline-flex items-center gap-1 rounded-full border border-[#123D2C]/15 bg-white/95 px-2.5 py-1.5 text-[11px] font-semibold text-[#17251D] shadow-sm backdrop-blur-xs hover:bg-[#E8F5EE]"
          >
            <Maximize2 className="h-3 w-3" />
            Fit Route
          </button>
        </div>
      </div>

      {routeError && (
        <p className="flex items-center gap-1.5 px-1 text-[11px] text-slate-500">
          <Navigation className="h-3 w-3" />
          Road routing/ETA temporarily unavailable; live GPS scooter marker remains active.
        </p>
      )}
    </div>
  );
}
