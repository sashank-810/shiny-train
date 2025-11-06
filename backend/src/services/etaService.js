// backend/src/services/etaService.js
import fetch from "node-fetch";

const ETA_BASE = process.env.ETA_SERVICE_URL || "http://localhost:8000";

/**
 * Call the structured-feature ETA endpoint (/predict_eta).
 * Expects the payload to match the FastAPI ETARequest schema:
 * {
 *   route_id, stop_id, hour_bin, dow,
 *   remaining_distance_m, speed_mps,
 *   delta_t_from_start_s, baseline_eta_s
 * }
 */
export async function getETA(payload) {
  const res = await fetch(`${ETA_BASE}/predict_eta`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`ETA service error ${res.status}: ${txt}`);
  }
  return await res.json();
}

/**
 * Call the coordinate-based ETA endpoint (/predict_eta_geo).
 * Payload should match GeoETARequest:
 * {
 *   current_lat, current_lon,
 *   target_lat, target_lon,
 *   route_id, stop_id,
 *   speed_mps, delta_t_from_start_s, baseline_eta_s
 * }
 */
export async function getETAGeo(payload) {
  const res = await fetch(`${ETA_BASE}/predict_eta_geo`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`ETA service error ${res.status}: ${txt}`);
  }
  return await res.json();
}
