import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { Loader2, LocateFixed, MapPin, Search } from "lucide-react";

export interface PickedLocation {
  latitude: number;
  longitude: number;
  address?: string;
  city?: string;
  state?: string;
  pin_code?: string;
}

interface LocationPickerProps {
  latitude?: number | null;
  longitude?: number | null;
  onChange: (location: PickedLocation) => void;
  heightClass?: string;
  label?: string;
}

interface NominatimResult {
  lat: string;
  lon: string;
  display_name: string;
  address?: {
    road?: string;
    suburb?: string;
    neighbourhood?: string;
    city?: string;
    town?: string;
    village?: string;
    state_district?: string;
    state?: string;
    postcode?: string;
  };
}

const DEFAULT_CENTER: [number, number] = [20.5937, 78.9629];

function createPinIcon(): L.DivIcon {
  return L.divIcon({
    className: "ecoshare-map-pin",
    html: `<div style="width:28px;height:28px;border-radius:9999px;background:#047857;border:3px solid #ffffff;box-shadow:0 4px 12px rgba(4,120,87,0.45);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:9999px;background:#ecfdf5;"></div></div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

function parseNominatimAddress(item: NominatimResult): Omit<PickedLocation, "latitude" | "longitude"> {
  const addr = item.address ?? {};
  const streetParts = [addr.road, addr.neighbourhood, addr.suburb].filter(Boolean);
  const city = addr.city || addr.town || addr.village || addr.state_district || "";
  return {
    address: streetParts.length > 0 ? streetParts.join(", ") : item.display_name.split(",").slice(0, 2).join(",").trim(),
    city,
    state: addr.state || "",
    pin_code: addr.postcode || "",
  };
}

export function LocationPicker({
  latitude,
  longitude,
  onChange,
  heightClass = "h-64",
  label = "Interactive Map & GPS Location",
}: LocationPickerProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const [gpsLoading, setGpsLoading] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [suggestions, setSuggestions] = useState<NominatimResult[]>([]);
  const [resolvedAddress, setResolvedAddress] = useState<string>("");
  const [locationError, setLocationError] = useState<string | null>(null);

  const hasCoords =
    typeof latitude === "number" &&
    !Number.isNaN(latitude) &&
    typeof longitude === "number" &&
    !Number.isNaN(longitude);

  const reverseGeocode = async (lat: number, lng: number) => {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`,
        { headers: { Accept: "application/json" } }
      );
      if (!res.ok) return;
      const data = (await res.json()) as NominatimResult;
      if (data?.display_name) {
        setResolvedAddress(data.display_name);
        const parsed = parseNominatimAddress(data);
        onChangeRef.current({
          latitude: Number(lat.toFixed(6)),
          longitude: Number(lng.toFixed(6)),
          ...parsed,
        });
      }
    } catch {
      // Reverse geocoding is best-effort; coordinates remain saved cleanly
    }
  };

  // Initialize Leaflet + OpenStreetMap once and clean up on unmount
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const initialLat = hasCoords ? (latitude as number) : DEFAULT_CENTER[0];
    const initialLng = hasCoords ? (longitude as number) : DEFAULT_CENTER[1];
    const initialZoom = hasCoords ? 15 : 5;

    const map = L.map(mapContainerRef.current, {
      center: [initialLat, initialLng],
      zoom: initialZoom,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);

    const marker = L.marker([initialLat, initialLng], {
      draggable: true,
      icon: createPinIcon(),
    }).addTo(map);

    const commitPoint = (lat: number, lng: number) => {
      const roundedLat = Number(lat.toFixed(6));
      const roundedLng = Number(lng.toFixed(6));
      setLocationError(null);
      onChangeRef.current({ latitude: roundedLat, longitude: roundedLng });
      void reverseGeocode(roundedLat, roundedLng);
    };

    marker.on("dragend", () => {
      const pos = marker.getLatLng();
      commitPoint(pos.lat, pos.lng);
    });

    map.on("click", (ev: L.LeafletMouseEvent) => {
      marker.setLatLng(ev.latlng);
      commitPoint(ev.latlng.lat, ev.latlng.lng);
    });

    mapInstanceRef.current = map;
    markerRef.current = marker;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external lat/lng updates onto the map marker
  useEffect(() => {
    if (!mapInstanceRef.current || !markerRef.current || !hasCoords) return;
    const nextLatLng = L.latLng(latitude as number, longitude as number);
    const currentLatLng = markerRef.current.getLatLng();
    if (
      Math.abs(currentLatLng.lat - nextLatLng.lat) > 0.00001 ||
      Math.abs(currentLatLng.lng - nextLatLng.lng) > 0.00001
    ) {
      markerRef.current.setLatLng(nextLatLng);
      mapInstanceRef.current.setView(nextLatLng, Math.max(mapInstanceRef.current.getZoom(), 14));
    }
  }, [hasCoords, latitude, longitude]);

  const handleUseCurrentLocation = () => {
    setLocationError(null);
    if (!navigator.geolocation) {
      setLocationError(
        "Browser geolocation is not supported here. Click on the map or drag the pin to set your location manually."
      );
      return;
    }

    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        if (markerRef.current && mapInstanceRef.current) {
          markerRef.current.setLatLng([lat, lng]);
          mapInstanceRef.current.setView([lat, lng], 16);
        }
        onChangeRef.current({ latitude: lat, longitude: lng });
        void reverseGeocode(lat, lng).finally(() => setGpsLoading(false));
      },
      (err) => {
        setGpsLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setLocationError(
            "Location permission was denied. You can still search an address or click/drag the pin on the map."
          );
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setLocationError(
            "GPS position is currently unavailable. Please select your location manually on the map."
          );
        } else if (err.code === err.TIMEOUT) {
          setLocationError(
            "GPS detection timed out. Please try again or pick a point manually on the map."
          );
        } else {
          setLocationError("Unable to read GPS location. Please select a point on the map.");
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  const handleAddressSearch = async () => {
    const q = searchQuery.trim();
    if (q.length < 3) return;
    setSearchLoading(true);
    setLocationError(null);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=5&q=${encodeURIComponent(q)}`,
        { headers: { Accept: "application/json" } }
      );
      if (!res.ok) throw new Error("Search failed");
      const data = (await res.json()) as NominatimResult[];
      setSuggestions(data);
      if (data.length === 0) {
        setLocationError("No matching places found. Try clicking directly on the map.");
      }
    } catch {
      setLocationError("Address lookup unavailable right now. Click on the map to set coordinates.");
    } finally {
      setSearchLoading(false);
    }
  };

  const handleSelectSuggestion = (item: NominatimResult) => {
    const lat = Number(Number(item.lat).toFixed(6));
    const lng = Number(Number(item.lon).toFixed(6));
    if (markerRef.current && mapInstanceRef.current) {
      markerRef.current.setLatLng([lat, lng]);
      mapInstanceRef.current.setView([lat, lng], 16);
    }
    setResolvedAddress(item.display_name);
    setSuggestions([]);
    setSearchQuery(item.display_name);
    const parsed = parseNominatimAddress(item);
    onChangeRef.current({ latitude: lat, longitude: lng, ...parsed });
  };

  return (
    <div className="space-y-3 rounded-2xl border border-emerald-900/10 bg-[#f6fbf8] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-emerald-700" />
          <span className="text-xs font-semibold uppercase tracking-wider text-[#112a1f]">
            {label}
          </span>
        </div>

        <button
          type="button"
          onClick={handleUseCurrentLocation}
          disabled={gpsLoading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700/20 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 shadow-2xs transition hover:bg-emerald-50 disabled:opacity-60"
        >
          {gpsLoading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <LocateFixed className="h-3.5 w-3.5" />
          )}
          {gpsLoading ? "Detecting GPS..." : "Use Current GPS"}
        </button>
      </div>

      {/* Address Search Bar */}
      <div className="relative">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleAddressSearch();
                }
              }}
              placeholder="Search street, area, or city (OpenStreetMap)..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-8 text-xs text-[#112a1f] placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/15"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleAddressSearch()}
            disabled={searchLoading || searchQuery.trim().length < 3}
            className="rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50"
          >
            {searchLoading ? "Searching..." : "Find"}
          </button>
        </div>

        {suggestions.length > 0 && (
          <ul className="absolute z-[500] mt-1 max-h-44 w-full overflow-y-auto rounded-xl border border-emerald-900/15 bg-white shadow-lg">
            {suggestions.map((item, idx) => (
              <li key={`${item.lat}-${item.lon}-${idx}`}>
                <button
                  type="button"
                  onClick={() => handleSelectSuggestion(item)}
                  className="w-full border-b border-slate-100 px-3 py-2 text-left text-xs text-slate-700 last:border-b-0 hover:bg-emerald-50"
                >
                  {item.display_name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {locationError && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {locationError}
        </p>
      )}

      {/* Leaflet Map Canvas */}
      <div
        ref={mapContainerRef}
        className={`w-full overflow-hidden rounded-xl border border-emerald-900/15 bg-white ${heightClass}`}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <span>
          Click anywhere on the map or drag the green pin to set exact coordinates.
        </span>
        {hasCoords && (
          <span className="font-mono font-semibold text-emerald-800">
            {(latitude as number).toFixed(5)}, {(longitude as number).toFixed(5)}
          </span>
        )}
      </div>

      {resolvedAddress && (
        <p className="truncate rounded-lg bg-white px-2.5 py-1.5 text-[11px] text-slate-600 border border-emerald-900/10">
          <strong className="text-[#112a1f]">Detected Address:</strong> {resolvedAddress}
        </p>
      )}
    </div>
  );
}
