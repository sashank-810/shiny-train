import React, { useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Polyline, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { geocodeName } from "../services/routes";

// Fix Leaflet default icons for Vite
import marker2x from "leaflet/dist/images/marker-icon-2x.png";
import marker from "leaflet/dist/images/marker-icon.png";
import shadow from "leaflet/dist/images/marker-shadow.png";
L.Icon.Default.mergeOptions({ iconRetinaUrl: marker2x, iconUrl: marker, shadowUrl: shadow });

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

function useMapController() {
  const map = useMap();
  return {
    fly(lat: number, lon: number, zoom = 16) {
      map.flyTo([lat, lon], zoom, { duration: 0.6 });
    },
    fitBounds(latlngs: [number, number][]) {
      if (!latlngs.length) return;
      const b = L.latLngBounds(latlngs as any);
      map.fitBounds(b.pad(0.1));
    },
  };
}

export default function RouteMapEditor(props: {
  stops: Stop[];
  overlays?: OverlayRoute[];     // other routes to show (fainter)
  primaryColor?: string;         // color for the current route line
  onMapClick(lat: number, lon: number): void;
  onMarkerMove(stop_id: string, lat: number, lon: number): void;
  onRenameStop(stop_id: string): void;
  onDeleteStop(stop_id: string): void;
  loading?: boolean;
}) {
  const { stops, overlays = [], primaryColor = "#2563eb", onMapClick, onMarkerMove, onRenameStop, onDeleteStop, loading } = props;

  const center = useMemo<[number, number]>(() => {
    if (stops.length) return [stops[0].location.latitude, stops[0].location.longitude];
    // fallback: try first overlay
    const ov = overlays.find((o) => o.to.length);
    if (ov) return [ov.to[0].location.latitude, ov.to[0].location.longitude];
    return [12.9716, 77.5946];
  }, [stops, overlays]);

  const ClickHandler = () => {
    useMapEvents({
      click(e) {
        onMapClick(e.latlng.lat, e.latlng.lng);
      },
    });
    return null;
  };

  // --- Search by place/name (Nominatim) ---
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ display: string; lat: number; lon: number }[]>([]);
  const [busy, setBusy] = useState(false);
  const controllerRef = useRef<{ fly: Function; fitBounds: Function } | null>(null);
  const Controller = () => {
    const c = useMapController();
    controllerRef.current = c as any;
    return null;
  };
  const doSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = q.trim();
    if (!query) return setResults([]);
    setBusy(true);
    try {
      const data = await geocodeName(query);
      setResults(data);
      if (data[0]) {
        controllerRef.current?.fly(data[0].lat, data[0].lon, 16);
      }
    } finally {
      setBusy(false);
    }
  };

  // Helper to convert stops to latlngs
  const latlngs = (arr: Stop[]) => arr.map((s) => [s.location.latitude, s.location.longitude]) as [number, number][];

  return (
    <div className="route-map-editor" style={{ position: "relative" }}>
      {/* Search box (names/places) */}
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
          style={{ width: 260, border: "1px solid #ddd", borderRadius: 6, padding: "6px 8px" }}
        />
        <button className="btn" type="submit" disabled={busy}>Search</button>
      </form>

      {/* Search results list */}
      {results.length > 0 && (
        <div
          style={{
            position: "absolute",
            zIndex: 1000,
            top: 54,
            left: 10,
            background: "rgba(255,255,255,0.98)",
            borderRadius: 8,
            boxShadow: "0 1px 4px rgba(0,0,0,.12)",
            maxHeight: 220,
            overflow: "auto",
            width: 360,
            padding: 6,
          }}
        >
          {results.map((r, i) => (
            <div
              key={i}
              className="search-item"
              onClick={() => controllerRef.current?.fly(r.lat, r.lon, 17)}
              style={{ padding: 8, borderRadius: 6, cursor: "pointer" }}
            >
              {r.display}
            </div>
          ))}
        </div>
      )}

      <MapContainer center={center as any} zoom={14} style={{ width: "100%", height: "100%" }} scrollWheelZoom>
        <TileLayer
          attribution='&copy; OpenStreetMap contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <ClickHandler />
        <Controller />

        {/* Draw all overlay routes faintly, color-coded */}
        {overlays.map((r) => (
          <React.Fragment key={r.id}>
            {r.to.length > 1 && (
              <Polyline positions={latlngs(r.to) as any} pathOptions={{ color: r.color, weight: 3, opacity: 0.45 }} />
            )}
            {r.fro.length > 1 && (
              <Polyline positions={latlngs(r.fro) as any} pathOptions={{ color: r.color, weight: 2, opacity: 0.25, dashArray: "6 6" }} />
            )}
          </React.Fragment>
        ))}

        {/* Main editable route (thicker) */}
        {stops.length > 1 && (
          <Polyline positions={latlngs(stops) as any} pathOptions={{ color: primaryColor, weight: 5, opacity: 0.95 }} />
        )}

        {/* Editable markers */}
        {stops.map((s) => {
          const pos: [number, number] = [s.location.latitude, s.location.longitude];
          return (
            <Marker
              key={s.stop_id}
              position={pos}
              draggable
              eventHandlers={{
                dragend: (e) => {
                  const m = e.target as any;
                  const ll = m.getLatLng();
                  onMarkerMove(s.stop_id!, ll.lat, ll.lng);
                },
                click: () => onRenameStop(s.stop_id!),
                contextmenu: () => onDeleteStop(s.stop_id!),
              }}
            />
          );
        })}
      </MapContainer>

      {loading && <div className="map-loading">Loading…</div>}
    </div>
  );
}
