// admin-portal/src/components/RouteMapEditor.tsx
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  MapContainer,
  TileLayer,
  Marker,
  Polyline,
  Popup,
  useMap,
  useMapEvents,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

// ---------- Inline SVG icons ----------
const stopSvg =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 48 48">
      <defs>
        <linearGradient id="g" x1="0" x2="0" y1="0" y2="1">
          <stop stop-color="#2563eb" offset="0"/>
          <stop stop-color="#1d4ed8" offset="1"/>
        </linearGradient>
      </defs>
      <path d="M24 2C14 2 6 10 6 20c0 12 16 26 17.4 27.2.3.2.9.2 1.2 0C26 46 42 32 42 20 42 10 34 2 24 2z" fill="url(#g)"/>
      <circle cx="24" cy="20" r="7" fill="#fff"/>
    </svg>`
  );

const tempPinSvg =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 48 48">
      <path d="M24 2C14 2 6 10 6 20c0 12 16 26 17.4 27.2.3.2.9.2 1.2 0C26 46 42 32 42 20 42 10 34 2 24 2z" fill="#ef4444"/>
      <circle cx="24" cy="20" r="7" fill="#fff"/>
    </svg>`
  );

const vehicleSvg =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 48 48">
      <path d="M8 34c0-6 4-18 4-18 1-3 4-6 7-6h10c3 0 6 3 7 6 0 0 4 12 4 18v4c0 1-1 2-2 2h-2a3 3 0 0 1-6 0H18a3 3 0 0 1-6 0h-2c-1 0-2-1-2-2v-4Z" fill="#16a34a"/>
      <circle cx="16" cy="38" r="3" fill="#fff"/><circle cx="32" cy="38" r="3" fill="#fff"/>
    </svg>`
  );

// High-demand “glow” pin
const demandSvg =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 48 48">
      <defs>
        <radialGradient id="d" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stop-color="#f97316" stop-opacity="1"/>
          <stop offset="1" stop-color="#ea580c" stop-opacity="0.15"/>
        </radialGradient>
      </defs>
      <circle cx="24" cy="24" r="18" fill="url(#d)"/>
      <circle cx="24" cy="24" r="7" fill="#ea580c" stroke="#fff" stroke-width="2"/>
      <path d="M22 23h2v-5h2v7h-4z" fill="#fff"/>
    </svg>`
  );

const stopIcon = L.icon({
  iconUrl: stopSvg,
  iconSize: [32, 32],
  iconAnchor: [16, 30],
});
const tempIcon = L.icon({
  iconUrl: tempPinSvg,
  iconSize: [32, 32],
  iconAnchor: [16, 30],
});
const vehicleIcon = L.icon({
  iconUrl: vehicleSvg,
  iconSize: [34, 34],
  iconAnchor: [17, 28],
});
const demandIcon = L.icon({
  iconUrl: demandSvg,
  iconSize: [40, 40],
  iconAnchor: [20, 20],
});

// ---------- Types ----------
type Stop = {
  stop_id?: string;
  stop_name: string;
  location: { latitude: number; longitude: number };
  sequence?: number;
  [k: string]: any;
};

type OverlayRoute = {
  id: string;
  name: string;
  color: string;
  to: Stop[];
  fro: Stop[];
};

type Vehicle = {
  id?: string;
  vehicle_id?: string;
  plateNo?: string;
  route_id?: string;
  direction?: "to" | "fro" | string;
  lat?: number;
  lng?: number;
  lon?: number;
  status?: string;
  occupancy?: number;
  capacity?: number;
  location?: {
    lat?: number;
    lng?: number;
    lon?: number;
    latitude?: number;
    longitude?: number;
  };
  [k: string]: any;
};

type DemandPoint = {
  id?: string;
  route_id?: string;
  direction?: "to" | "fro" | string;
  vehicle_id?: string;
  lat?: number;
  lon?: number;
  lng?: number;
  ts?: number;
  [k: string]: any;
};

// ---------- Helpers ----------
function useMapController() {
  const map = useMap();
  return {
    fly(lat: number, lon: number, zoom = 16) {
      map.flyTo([lat, lon], zoom, { duration: 0.5 });
    },
    fitBounds(latlngs: [number, number][]) {
      if (!latlngs.length) return;
      const b = L.latLngBounds(latlngs as any);
      map.fitBounds(b.pad(0.12));
    },
    onUserInteract(cb: () => void) {
      map.on("zoomstart", cb);
      map.on("movestart", cb);
      return () => {
        map.off("zoomstart", cb);
        map.off("movestart", cb);
      };
    },
  };
}

function hashStops(stops: Stop[]) {
  return stops
    .map((s) =>
      `${s.location.latitude.toFixed(6)},${s.location.longitude.toFixed(6)}`
    )
    .join("|");
}

export default function RouteMapEditor(props: {
  stops: Stop[];
  primaryColor?: string;
  overlays?: OverlayRoute[];
  vehicles?: Vehicle[];
  demands?: DemandPoint[]; // 🔥 new
  onMapClick(lat: number, lon: number): void;
  onMarkerMove?(stop_id: string, lat: number, lon: number): void; // not used but kept for compatibility
  onRenameStop(stop_id: string): void;
  onDeleteStop(stop_id: string): void;
  loading?: boolean;
}) {
  const {
    stops,
    overlays = [],
    vehicles = [],
    demands = [],
    primaryColor = "#2563eb",
    onMapClick,
    onRenameStop,
    onDeleteStop,
    loading,
  } = props;

  // ----- Initial center (uncontrolled after mount) -----
  const initialCenter = useMemo<[number, number]>(() => {
    if (stops.length)
      return [stops[0].location.latitude, stops[0].location.longitude];
    const ov = overlays.find((o) => o.to.length);
    if (ov) return [ov.to[0].location.latitude, ov.to[0].location.longitude];
    return [12.9716, 77.5946]; // Bengaluru fallback
  }, []); // compute once

  // ----- Pause auto-fit when user interacts -----
  const userTouchedRef = useRef(false);
  const unpauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevStopsHashRef = useRef<string>("");

  const Controller: React.FC = () => {
    const ctl = useMapController();
    useEffect(() => {
      const off = ctl.onUserInteract(() => {
        userTouchedRef.current = true;
        if (unpauseTimerRef.current) clearTimeout(unpauseTimerRef.current);
        unpauseTimerRef.current = setTimeout(() => {
          userTouchedRef.current = false;
        }, 15000);
      });
      return off;
    }, []);
    return null;
  };

  // ----- Auto-fit only when stops actually change & user not interacting -----
  const FitOnStops: React.FC = () => {
    const ctl = useMapController();
    useEffect(() => {
      const h = hashStops(stops);
      const changed = h !== prevStopsHashRef.current;
      if (changed && !userTouchedRef.current) {
        const latlngs = stops.map(
          (s) => [s.location.latitude, s.location.longitude] as [number, number]
        );
        if (latlngs.length >= 2) ctl.fitBounds(latlngs);
      }
      if (changed) prevStopsHashRef.current = h;
    }, [stops]);
    return null;
  };

  // ----- Click to add: show temp marker with confirm -----
  const [temp, setTemp] = useState<{ lat: number; lon: number } | null>(null);
  const ClickCatcher = () => {
    useMapEvents({
      click(e) {
        setTemp({ lat: e.latlng.lat, lon: e.latlng.lng });
      },
    });
    return null;
  };

  // ----- Search by name → center and drop temp marker -----
  const controllerRef = useRef<ReturnType<typeof useMapController> | null>(
    null
  );
  const GrabController = () => {
    controllerRef.current = useMapController() as any;
    return null;
  };

  const [q, setQ] = useState("");
  const [searchBusy, setSearchBusy] = useState(false);
  const doSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = q.trim();
    if (!query) return;
    setSearchBusy(true);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
        query
      )}&limit=1`;
      const res = await fetch(url, { headers: { "Accept-Language": "en" } });
      const data = (await res.json()) as Array<any>;
      if (data[0]) {
        const lat = parseFloat(data[0].lat);
        const lon = parseFloat(data[0].lon);
        controllerRef.current?.fly(lat, lon, 17);
        setTemp({ lat, lon });
      }
    } finally {
      setSearchBusy(false);
    }
  };

  const latlngs = (arr: Stop[]) =>
    arr.map(
      (s) => [s.location.latitude, s.location.longitude] as [number, number]
    );

  // ---------- SMOOTHED VEHICLES (fixes blinking when parent sends [])
  const [smoothedVehicles, setSmoothedVehicles] = useState<Vehicle[]>([]);
  useEffect(() => {
    setSmoothedVehicles((prev) => {
      if (!vehicles || vehicles.length === 0) {
        // don't clear to avoid blink when feed briefly empty
        return prev;
      }
      return vehicles;
    });
  }, [vehicles]);

  // ---------- Helper to safely read vehicle coordinates ----------
  const resolvedVehicles = useMemo(() => {
    return (smoothedVehicles || []).map((v) => {
      // latitude
      const latRaw =
        typeof v.lat === "number"
          ? v.lat
          : typeof v.location?.lat === "number"
          ? v.location.lat
          : typeof v.location?.latitude === "number"
          ? v.location.latitude
          : undefined;

      // longitude: accept lon, lng, location.lon, location.lng, location.longitude
      const lngRaw =
        typeof v.lon === "number"
          ? v.lon
          : typeof v.lng === "number"
          ? v.lng
          : typeof v.location?.lon === "number"
          ? v.location.lon
          : typeof v.location?.lng === "number"
          ? v.location.lng
          : typeof v.location?.longitude === "number"
          ? v.location.longitude
          : undefined;

      const lat = typeof latRaw === "number" ? latRaw : NaN;
      const lng = typeof lngRaw === "number" ? lngRaw : NaN;

      return {
        ...v,
        _lat: lat,
        _lng: lng,
      } as Vehicle & { _lat: number; _lng: number };
    });
  }, [smoothedVehicles]);

  // ---------- Normalize demand points ----------
  const resolvedDemand = useMemo(() => {
    return (demands || [])
      .map((d) => {
        const lat = Number(
          typeof d.lat === "number" ? d.lat : undefined
        );
        const lon = Number(
          typeof d.lon === "number"
            ? d.lon
            : typeof d.lng === "number"
            ? d.lng
            : undefined
        );
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;

        const id =
          d.id ||
          `${d.route_id || "route"}-${d.vehicle_id || "veh"}-${lat.toFixed(
            5
          )}-${lon.toFixed(5)}-${d.ts || ""}`;

        return {
          id,
          lat,
          lon,
          route_id: d.route_id,
          direction: d.direction,
          vehicle_id: d.vehicle_id,
          ts: d.ts,
        };
      })
      .filter(Boolean) as {
      id: string;
      lat: number;
      lon: number;
      route_id?: string;
      direction?: string;
      vehicle_id?: string;
      ts?: number;
    }[];
  }, [demands]);

  return (
    <div className="route-map-editor" style={{ position: "relative" }}>
      {/* Kill Leaflet fade animation for markers to avoid flicker */}
      <style>
        {`
          .leaflet-fade-anim .leaflet-marker-icon,
          .leaflet-fade-anim .leaflet-popup {
            transition: none !important;
          }
        `}
      </style>

      {/* Search UI */}
      <form
        onSubmit={doSearch}
        className="map-search"
        style={{
          position: "absolute",
          zIndex: 1000,
          top: 10,
          left: 10,
          display: "flex",
          gap: 6,
          background: "rgba(255,255,255,0.95)",
          padding: 8,
          borderRadius: 8,
          boxShadow: "0 1px 4px rgba(0,0,0,.12)",
        }}
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by place/name…"
          style={{
            width: 260,
            border: "1px solid #ddd",
            borderRadius: 6,
            padding: "6px 8px",
          }}
        />
        <button className="btn" type="submit" disabled={searchBusy}>
          {searchBusy ? "…" : "Search"}
        </button>
      </form>

      {/* NOTE: pass center/zoom once; don't control afterwards */}
      <MapContainer
        center={initialCenter as any}
        zoom={14}
        style={{ width: "100%", height: "100%" }}
        scrollWheelZoom
      >
        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <GrabController />
        <ClickCatcher />
        <Controller />
        <FitOnStops />

        {/* Faint overlays for other lines */}
        {overlays.map((r) => (
          <React.Fragment key={r.id}>
            {r.to.length > 1 && (
              <Polyline
                positions={latlngs(r.to) as any}
                pathOptions={{ color: r.color, weight: 3, opacity: 0.35 }}
              />
            )}
            {r.fro.length > 1 && (
              <Polyline
                positions={latlngs(r.fro) as any}
                pathOptions={{
                  color: r.color,
                  weight: 2,
                  opacity: 0.2,
                  dashArray: "6 6",
                }}
              />
            )}
          </React.Fragment>
        ))}

        {/* Main editable route polyline */}
        {stops.length > 1 && (
          <Polyline
            positions={latlngs(stops) as any}
            pathOptions={{
              color: primaryColor,
              weight: 5,
              opacity: 0.95,
            }}
          />
        )}

        {/* Route stop markers (non-draggable) with right-click confirmation */}
        {stops.map((s) => {
          const pos: [number, number] = [
            s.location.latitude,
            s.location.longitude,
          ];
          return (
            <Marker
              key={s.stop_id}
              position={pos}
              icon={stopIcon}
              eventHandlers={{
                click: () => onRenameStop(s.stop_id!),
                contextmenu: (e) => {
                  // ✅ Confirm before deleting
                  e.originalEvent?.preventDefault();
                  e.originalEvent?.stopPropagation();
                  const ok = window.confirm(
                    `Delete stop "${s.stop_name}"? This cannot be undone.`
                  );
                  if (ok) {
                    onDeleteStop(s.stop_id!);
                  }
                },
              }}
            >
              <Popup>
                <div
                  style={{ minWidth: 160 }}
                  onClick={(e) => e.stopPropagation()} // prevent bubbling to map
                >
                  <div style={{ fontWeight: 700, marginBottom: 6 }}>
                    {s.stop_name}
                  </div>
                  <div style={{ fontSize: 12, color: "#444" }}>
                    {s.location.latitude.toFixed(5)},{" "}
                    {s.location.longitude.toFixed(5)}
                  </div>
                  <div
                    style={{
                      marginTop: 8,
                      display: "flex",
                      gap: 8,
                    }}
                  >
                    <button
                      className="btn xs"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRenameStop(s.stop_id!);
                      }}
                    >
                      Rename
                    </button>
                    <button
                      className="btn xs danger"
                      onClick={(e) => {
                        e.stopPropagation();
                        const ok = window.confirm(
                          `Delete stop "${s.stop_name}"? This cannot be undone.`
                        );
                        if (ok) onDeleteStop(s.stop_id!);
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </Popup>
            </Marker>
          );
        })}

        {/* Temporary pin after search/map click → confirm add */}
        {temp && (
          <Marker position={[temp.lat, temp.lon]} icon={tempIcon}>
            <Popup>
              <div
                style={{ minWidth: 160 }}
                onClick={(e) => e.stopPropagation()} // ✅ prevent map click beneath popup
              >
                <div style={{ fontWeight: 700, marginBottom: 6 }}>
                  Add this as a stop?
                </div>
                <div style={{ fontSize: 12, color: "#444" }}>
                  {temp.lat.toFixed(5)}, {temp.lon.toFixed(5)}
                </div>
                <div
                  style={{
                    marginTop: 8,
                    display: "flex",
                    gap: 8,
                  }}
                >
                  <button
                    className="btn xs primary"
                    onClick={(e) => {
                      e.stopPropagation();
                      onMapClick(temp.lat, temp.lon);
                      setTemp(null);
                    }}
                  >
                    Yes
                  </button>
                  <button
                    className="btn xs"
                    onClick={(e) => {
                      e.stopPropagation();
                      setTemp(null);
                    }}
                  >
                    No
                  </button>
                </div>
              </div>
            </Popup>
          </Marker>
        )}

        {/* Live vehicles for this line & direction */}
        {resolvedVehicles.map((v) => {
          const lat = v._lat;
          const lng = v._lng;
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

          const pos: [number, number] = [lat, lng];
          // ✅ stable key based only on identity (no coords)
          const key = String(
            v.id || v.vehicle_id || v.plateNo || "vehicle"
          );

          return (
            <Marker
              key={key}
              position={pos}
              icon={vehicleIcon}
              zIndexOffset={1000}
            >
              <Popup>
                <div style={{ minWidth: 180 }}>
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>
                    Transvahan
                  </div>
                  <div style={{ fontSize: 12, color: "#444" }}>
                    Status:{" "}
                    <b>
                      {(v.status || "unknown")
                        .toString()
                        .toUpperCase()}
                    </b>
                  </div>
                  {v.direction && (
                    <div style={{ fontSize: 12, color: "#444" }}>
                      Direction: <b>{v.direction}</b>
                    </div>
                  )}
                  <div style={{ fontSize: 12, color: "#444" }}>
                    Occupancy:{" "}
                    <b>
                      {typeof v.occupancy === "number"
                        ? v.occupancy
                        : 0}
                      /
                      {typeof v.capacity === "number"
                        ? v.capacity
                        : 0}
                    </b>
                  </div>
                </div>
              </Popup>
            </Marker>
          );
        })}

        {/* High-demand markers */}
        {resolvedDemand.map((d) => (
          <Marker key={d.id} position={[d.lat, d.lon]} icon={demandIcon}>
            <Popup>
              <div style={{ minWidth: 180 }}>
                <div
                  style={{
                    fontWeight: 700,
                    marginBottom: 4,
                    color: "#ea580c",
                  }}
                >
                  High demand
                </div>
                {d.vehicle_id && (
                  <div style={{ fontSize: 12, color: "#444" }}>
                    Vehicle: <b>{d.vehicle_id}</b>
                  </div>
                )}
                {d.route_id && (
                  <div style={{ fontSize: 12, color: "#444" }}>
                    Route: <b>{d.route_id}</b>
                  </div>
                )}
                {d.ts && (
                  <div style={{ fontSize: 12, color: "#444" }}>
                    Since:{" "}
                    {new Date(d.ts).toLocaleTimeString(undefined, {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </div>
                )}
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>

      {loading && <div className="map-loading">Loading…</div>}
    </div>
  );
}
