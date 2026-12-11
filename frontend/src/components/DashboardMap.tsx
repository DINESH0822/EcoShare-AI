import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { MapPin } from "lucide-react";

export interface MapMarkerItem {
  id: string;
  kind: "donation" | "ngo" | "task";
  title: string;
  subtitle?: string;
  status?: string;
  address?: string;
  city?: string;
  latitude: number;
  longitude: number;
}

interface DashboardMapProps {
  title?: string;
  subtitle?: string;
  markers: MapMarkerItem[];
  emptyMessage?: string;
  heightClass?: string;
}

const KIND_COLORS: Record<MapMarkerItem["kind"], { bg: string; label: string }> = {
  donation: { bg: "#059669", label: "Surplus Donation" },
  ngo: { bg: "#0284c7", label: "Partner NGO" },
  task: { bg: "#d97706", label: "Delivery Task" },
};

function createMarkerIcon(kind: MapMarkerItem["kind"]): L.DivIcon {
  const color = KIND_COLORS[kind].bg;
  return L.divIcon({
    className: "ecoshare-dashboard-pin",
    html: `<div style="width:24px;height:24px;border-radius:9999px;background:${color};border:2.5px solid #ffffff;box-shadow:0 3px 10px rgba(15,23,42,0.3);"></div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
}

export function DashboardMap({
  title = "Operational Locations Map",
  subtitle = "Live coordinates stored in MongoDB Atlas.",
  markers,
  emptyMessage = "No geolocated records yet. Save coordinates using the map picker in your profile or donation form to view pins here.",
  heightClass = "h-72",
}: DashboardMapProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const [selected, setSelected] = useState<MapMarkerItem | null>(null);

  const validMarkers = markers.filter(
    (m) =>
      typeof m.latitude === "number" &&
      !Number.isNaN(m.latitude) &&
      typeof m.longitude === "number" &&
      !Number.isNaN(m.longitude)
  );

  useEffect(() => {
    if (!mapContainerRef.current || validMarkers.length === 0) return;

    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
      mapInstanceRef.current = null;
    }

    const first = validMarkers[0];
    const map = L.map(mapContainerRef.current, {
      center: [first.latitude, first.longitude],
      zoom: 12,
      zoomControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);

    const bounds: [number, number][] = [];
    validMarkers.forEach((item) => {
      bounds.push([item.latitude, item.longitude]);
      const marker = L.marker([item.latitude, item.longitude], {
        icon: createMarkerIcon(item.kind),
      }).addTo(map);

      const popupLines = [
        `<div style="font-family:Inter,sans-serif;min-width:150px;">`,
        `<div style="font-size:10px;font-weight:700;text-transform:uppercase;color:${KIND_COLORS[item.kind].bg};">${KIND_COLORS[item.kind].label}</div>`,
        `<div style="font-size:13px;font-weight:700;color:#112a1f;margin-top:2px;">${item.title.replace(/</g, "&lt;")}</div>`,
        item.city ? `<div style="font-size:11px;color:#475569;margin-top:2px;">${item.city.replace(/</g, "&lt;")}</div>` : "",
        item.status ? `<div style="font-size:10px;font-weight:600;color:#065f46;margin-top:4px;">Status: ${item.status.replace(/</g, "&lt;")}</div>` : "",
        `</div>`,
      ].join("");

      marker.bindPopup(popupLines);
      marker.on("click", () => {
        setSelected(item);
      });
    });

    if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
    } else if (bounds.length === 1) {
      map.setView(bounds[0], 13);
    }

    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(validMarkers)]);

  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-[#123D2C]/10 bg-white p-4 shadow-2xs sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold text-[#112a1f]">{title}</h2>
          <p className="text-xs text-slate-500">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
            Donations
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-600" />
            NGOs
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-600" />
            Tasks
          </span>
        </div>
      </div>

      {validMarkers.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-emerald-900/15 bg-[#f6fbf8] px-4 py-10 text-center">
          <MapPin className="mb-2 h-6 w-6 text-emerald-700/60" />
          <p className="max-w-md text-xs text-slate-600">{emptyMessage}</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div
            ref={mapContainerRef}
            className={`w-full overflow-hidden rounded-xl border border-emerald-900/15 bg-[#f6fbf8] ${heightClass}`}
          />

          {selected && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-700/15 bg-emerald-50/60 px-4 py-2.5 text-xs">
              <div>
                <span className="font-bold text-[#112a1f]">{selected.title}</span>
                {selected.subtitle && (
                  <span className="ml-2 text-slate-600">· {selected.subtitle}</span>
                )}
                {(selected.address || selected.city) && (
                  <p className="mt-0.5 text-[11px] text-slate-600">
                    {[selected.address, selected.city].filter(Boolean).join(", ")}
                  </p>
                )}
              </div>
              <span className="font-mono text-[11px] font-semibold text-emerald-800">
                {selected.latitude.toFixed(4)}, {selected.longitude.toFixed(4)}
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
