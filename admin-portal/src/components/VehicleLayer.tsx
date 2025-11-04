// admin-portal/src/components/VehicleLayer.tsx
import React, { useEffect } from "react";
import api from "../services/admin";

type VehicleIn = any;

type Vehicle = {
  id: string;
  route_id: string;
  direction: "to" | "fro";
  status?: string;
  occupancy?: number;
  capacity?: number;
  lat: number;     // ✅ normalized
  lng: number;     // ✅ normalized
  lon?: number;    // (compat)
  demand_high?: boolean;
};

function toVehicleArray(raw: any[], direction: "to" | "fro"): Vehicle[] {
  const out: Vehicle[] = [];

  for (const v of Array.isArray(raw) ? raw : []) {
    const loc = v.location || {};
    // Robust lat/lng extraction (handles many shapes)
    const lat =
      Number(loc.lat ?? v.lat ?? v.latitude ?? v.coord?.lat ?? v.coords?.lat ?? NaN);
    const lngRaw =
      Number(loc.lng ?? v.lng ?? v.lon ?? v.longitude ?? v.coord?.lng ?? v.coords?.lng ?? NaN);

    if (!Number.isFinite(lat) || !Number.isFinite(lngRaw)) continue; // 🚫 skip bad rows

    const route_id = String(v.currentRoute ?? v.route_id ?? "unknown");
    const dir = (v.direction === "fro" ? "fro" : "to") as "to" | "fro";

    if (dir !== direction) continue;

    out.push({
      id: String(v.id ?? v.vehicle_id ?? v.plateNo ?? Math.random()),
      route_id,
      direction: dir,
      status: v.status || "idle",
      occupancy: v.occupancy ?? 0,
      capacity: v.capacity ?? 12,
      lat,
      lng: lngRaw,
      lon: lngRaw, // compat for any consumer using `lon`
      demand_high: !!v.demand_high,
    });
  }

  return out;
}

export default function VehicleLayer(props: {
  routeId?: string;
  direction: "to" | "fro";
  onData: (vehicles: Vehicle[]) => void;
}) {
  const { routeId, direction, onData } = props;

  useEffect(() => {
    let timer: any;

    const tick = async () => {
      try {
        if (routeId) {
          // Prefer per-route live feed (already TTLs demand)
          const res = await api.get(`/live/${routeId}`);
          const vehicles = toVehicleArray(res.data || [], direction);
          onData(vehicles);
        } else {
          // Fallback: all vehicles
          const res = await api.get(`/vehicles`);
          const vehicles = toVehicleArray(res.data || [], direction);
          onData(vehicles);
        }
      } catch {
        // ignore transient errors
      } finally {
        timer = setTimeout(tick, 5000);
      }
    };

    tick();
    return () => clearTimeout(timer);
  }, [routeId, direction, onData]);

  return null;
}
