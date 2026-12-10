import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { MapPin, Navigation } from "lucide-react";

import type { TrackingLocationPoint } from "../../types/redistribution";

export interface RouteMetrics {
  distanceKm: number;
  durationMin: number;
}

interface LiveDeliveryMapProps {
  volunteerLocation: TrackingLocationPoint | null;
  pickupCoords?: { lat: number; lng: number; label?: string } | null;
  destinationCoords?: { lat: number; lng: number; label?: string } | null;
  onRouteMetrics?: (metrics: RouteMetrics | null) => void;
  heightClass?: string;
}

function createPin(color: string, label: string): L.DivIcon {
  return L.divIcon({
    className: "ecoshare-live-pin",
    html: `<div style="display:flex;flex-direction:column;align-items:center;"><div style="background:${color};color:#fff;font-size:10px;font-weight:700;padding:2px 6px;border-radius:999px;border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.28);white-space:nowrap;">${label}</div></div>`,
    iconSize: [70, 24],
    iconAnchor: [35, 12],
  });
}

export function LiveDeliveryMap({
  volunteerLocation,
  pickupCoords,
  destinationCoords,
  onRouteMetrics,
  heightClass = "h-64 sm:h-80",
}: LiveDeliveryMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const volMarkerRef = useRef<L.Marker | null>(null);
  const routeLayerRef = useRef<L.Polyline | null>(null);
  const onRouteMetricsRef = useRef(onRouteMetrics);
  const [routeError, setRouteError] = useState(false);

  useEffect(() => {
    onRouteMetricsRef.current = onRouteMetrics;
  }, [onRouteMetrics]);

  const hasAnyPoint = Boolean(volunteerLocation || pickupCoords || destinationCoords);

  // Initialize Leaflet map
  useEffect(() => {
    if (!containerRef.current || !hasAnyPoint || mapRef.current) return;

    const initial: [number, number] = volunteerLocation
      ? [volunteerLocation.latitude, volunteerLocation.longitude]
      : pickupCoords
        ? [pickupCoords.lat, pickupCoords.lng]
        : [destinationCoords!.lat, destinationCoords!.lng];

    const map = L.map(containerRef.current, {
      center: initial,
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);

    if (pickupCoords) {
      L.marker([pickupCoords.lat, pickupCoords.lng], {
        icon: createPin("#0284c7", "Pickup"),
      })
        .bindPopup(pickupCoords.label || "Pickup Location")
        .addTo(map);
    }

    if (destinationCoords) {
      L.marker([destinationCoords.lat, destinationCoords.lng], {
        icon: createPin("#047857", "NGO"),
      })
        .bindPopup(destinationCoords.label || "NGO Destination")
        .addTo(map);
    }

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      volMarkerRef.current = null;
      routeLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasAnyPoint]);

  // Update volunteer marker smoothly when GPS coordinates arrive
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !volunteerLocation) return;

    const latLng: [number, number] = [volunteerLocation.latitude, volunteerLocation.longitude];
    if (!volMarkerRef.current) {
      volMarkerRef.current = L.marker(latLng, {
        icon: createPin("#d97706", "Volunteer"),
      })
        .bindPopup("Live Volunteer GPS")
        .addTo(map);
      map.setView(latLng, 15);
    } else {
      volMarkerRef.current.setLatLng(latLng);
      map.panTo(latLng, { animate: true });
    }
  }, [volunteerLocation]);

  // Fetch real OSRM road route when both volunteer/origin and destination coordinates exist
  useEffect(() => {
    const map = mapRef.current;
    const origin = volunteerLocation
      ? { lat: volunteerLocation.latitude, lng: volunteerLocation.longitude }
      : pickupCoords;

    if (!map || !origin || !destinationCoords) {
      onRouteMetricsRef.current?.(null);
      return;
    }

    const controller = new AbortController();
    fetch(
      `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${destinationCoords.lng},${destinationCoords.lat}?overview=full&geometries=geojson`,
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
        if (routeLayerRef.current) {
          routeLayerRef.current.setLatLngs(latLngs);
        } else {
          routeLayerRef.current = L.polyline(latLngs, {
            color: "#059669",
            weight: 4,
            opacity: 0.85,
          }).addTo(map);
        }
        setRouteError(false);
        onRouteMetricsRef.current?.({
          distanceKm: Number((route.distance / 1000).toFixed(2)),
          durationMin: Math.max(1, Math.round(route.duration / 60)),
        });
      })
      .catch((err) => {
        if (err?.name !== "AbortError") {
          setRouteError(true);
          onRouteMetricsRef.current?.(null);
        }
      });

    return () => controller.abort();
  }, [volunteerLocation, pickupCoords, destinationCoords]);

  if (!hasAnyPoint) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-emerald-900/15 bg-[#f6fbf8] px-4 py-10 text-center">
        <MapPin className="mb-2 h-6 w-6 text-emerald-700/60" />
        <p className="text-xs font-medium text-slate-600">
          Waiting for live volunteer GPS coordinates or saved pickup/NGO pins.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div
        ref={containerRef}
        className={`w-full overflow-hidden rounded-xl border border-emerald-900/15 bg-[#f6fbf8] ${heightClass}`}
      />
      {routeError && (
        <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
          <Navigation className="h-3 w-3" />
          Road routing/ETA temporarily unavailable; live GPS marker remains active.
        </p>
      )}
    </div>
  );
}
