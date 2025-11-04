// admin-portal/src/components/DemandLayer.tsx
import React, { useEffect } from "react";
import api from "../services/admin";

type DemandPoint = {
  id: string;
  route_id?: string;
  direction?: "to" | "fro" | string;
  vehicle_id?: string;
  lat: number;
  lon: number;
  ts?: number;
};

function normalizeDemand(raw: any[], defaultDirection: "to" | "fro"): DemandPoint[] {
  const out: DemandPoint[] = [];

  for (const s of (Array.isArray(raw) ? raw : []) as any[]) {
    const lat = Number(s.lat);
    const lon = Number(s.lon ?? s.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const dir =
      s.direction === "to" || s.direction === "fro"
        ? (s.direction as "to" | "fro")
        : defaultDirection;

    out.push({
      id:
        String(s.vehicle_id || s.route_id || "d") +
        "-" +
        String(s.ts ?? `${lat}-${lon}`),
      route_id: s.route_id ? String(s.route_id) : undefined,
      direction: dir,
      vehicle_id: s.vehicle_id ? String(s.vehicle_id) : undefined,
      lat,
      lon,
      ts: typeof s.ts === "number" ? s.ts : undefined,
    });
  }

  return out;
}

/**
 * Polls /driver/demand/active and streams “high demand” points
 * to the parent via onData. Does NOT render anything itself.
 */
export default function DemandLayer(props: {
  routeId?: string;
  direction: "to" | "fro";
  onData: (points: DemandPoint[]) => void;
}) {
  const { routeId, direction, onData } = props;

  useEffect(() => {
    let timer: any;

    const tick = async () => {
      try {
        const params: any = { direction };
        if (routeId) params.route_id = routeId;

        const res = await api.get("/driver/demand/active", { params });
        const points = normalizeDemand(res.data || [], direction);
        onData(points);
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
