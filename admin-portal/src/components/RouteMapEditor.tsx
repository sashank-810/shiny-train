import React from "react";
import { MapContainer, TileLayer, Marker, Polyline, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

// Fix default marker icons (Vite/Leaflet quirk)
import marker2x from "leaflet/dist/images/marker-icon-2x.png";
import marker from "leaflet/dist/images/marker-icon.png";
import shadow from "leaflet/dist/images/marker-shadow.png";
L.Icon.Default.mergeOptions({
  iconRetinaUrl: marker2x,
  iconUrl: marker,
  shadowUrl: shadow,
});

type Stop = {
  stop_id?: string;
  stop_name: string;
  location: { latitude: number; longitude: number };
  sequence?: number;
};

export default function RouteMapEditor(props: {
  stops: Stop[];
  loading?: boolean;
  onMapClick(lat: number, lon: number): void;
  onMarkerMove(stop_id: string, lat: number, lon: number): void;
  onRenameStop(stop_id: string): void;
  onDeleteStop(stop_id: string): void;
}) {
  const { stops, onMapClick, onMarkerMove, onRenameStop, onDeleteStop, loading } = props;

  const center = stops.length
    ? [stops[0].location.latitude, stops[0].location.longitude]
    : [12.9716, 77.5946];

  const ClickHandler = () => {
    useMapEvents({
      click(e) {
        onMapClick(e.latlng.lat, e.latlng.lng);
      },
    });
    return null;
  };

  return (
    <div className="route-map-editor">
      <MapContainer
        center={center as any}
        zoom={14}
        style={{ width: "100%", height: "100%" }}
        scrollWheelZoom
      >
        <TileLayer
          attribution='&copy; OpenStreetMap contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <ClickHandler />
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
                contextmenu: () => onDeleteStop(s.stop_id!), // right click to delete
              }}
            />
          );
        })}
        {stops.length > 1 && (
          <Polyline positions={stops.map((s) => [s.location.latitude, s.location.longitude]) as any} />
        )}
      </MapContainer>
      {loading && <div className="map-loading">Loading…</div>}
    </div>
  );
}
