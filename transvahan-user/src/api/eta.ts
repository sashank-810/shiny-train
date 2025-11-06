// transvahan-user/src/api/eta.ts
import { http } from "./client";

export interface StopLike {
  stop_id?: string;
  id?: string;
  sequence?: number;
  stop_name?: string;
  lat: number;
  lon: number;
}

/**
 * Call backend to compute ETA from a vehicle's current location
 * to a target stop on a given route/direction.
 */
export async function fetchETAForStop(params: {
  routeId: string | number;
  direction: "to" | "fro";
  vehicleLabel: string;
  vehicleLat: number;
  vehicleLon: number;
  stop: StopLike;
}) {
  const { routeId, direction, vehicleLabel, vehicleLat, vehicleLon, stop } =
    params;

  const stopId =
    stop.stop_id ||
    stop.id ||
    `${routeId}_${direction}_${typeof stop.sequence === "number" ? stop.sequence : "x"}`;

  const payload = {
    route_id: String(routeId),
    stop_id: String(stopId),
    direction,
    vehicle_label: vehicleLabel,
    current_lat: stop.lat != null ? vehicleLat : vehicleLat, // keep TS happy
    current_lon: stop.lon != null ? vehicleLon : vehicleLon,
    target_lat: stop.lat,
    target_lon: stop.lon,
  };

  const { data } = await http.post("/eta/stop", payload);
  return data;
}
