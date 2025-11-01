import React, { useEffect } from "react";
import api from "../services/admin";

type Vehicle = {
  id: string;
  route_id: string;
  route_name?: string;
  direction: "to" | "fro";
  lat: number;
  lon: number;
  status?: string;
  occupancy?: number;
  capacity?: number;
};

export default function VehicleLayer(props: {
  routeId: string | undefined;
  direction: "to" | "fro";
  onData: (vehicles: Vehicle[]) => void;
}) {
  const { routeId, direction, onData } = props;

  useEffect(() => {
    let timer: any;

    const tick = async () => {
      try {
        const res = await api.get("/routes/drivers");
        const raw = res.data?.vehicles || res.data || [];
        const arr: Vehicle[] = Array.isArray(raw) ? raw : [];
        const filtered = arr.filter(
          (v) =>
            (!routeId || String(v.route_id) === String(routeId)) &&
            String(v.direction || "to") === String(direction)
        );
        onData(filtered);
      } catch {
        // ignore
      } finally {
        timer = setTimeout(tick, 5000); // poll every 5s
      }
    };

    tick();
    return () => clearTimeout(timer);
  }, [routeId, direction, onData]);

  return null;
}
