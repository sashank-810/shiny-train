// backend/src/services/etaService.js
import fetch from "node-fetch";

const ETA_BASE = process.env.ETA_SERVICE_URL || "http://localhost:8000"; // legacy ML service
const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_API_KEY;

/**
 * Legacy: Call the structured-feature ETA endpoint (/predict_eta) on the ML service.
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
 * New implementation: use Google Maps Distance Matrix API to compute ETA.
 */
export async function getETAGeo(payload) {
  const {
    current_lat,
    current_lon,
    target_lat,
    target_lon,
    route_id,
    stop_id,
    vehicle_label,
  } = payload || {};

  if (
    typeof current_lat !== "number" ||
    typeof current_lon !== "number" ||
    typeof target_lat !== "number" ||
    typeof target_lon !== "number"
  ) {
    throw new Error("Invalid coordinates for Google Maps ETA");
  }

  if (!GOOGLE_MAPS_API_KEY) {
    throw new Error(
      "GOOGLE_MAPS_API_KEY is not set in backend environment variables"
    );
  }

  try {
    const origin = `${current_lat},${current_lon}`;
    const destination = `${target_lat},${target_lon}`;

    const url = new URL(
      "https://maps.googleapis.com/maps/api/distancematrix/json"
    );
    url.searchParams.set("origins", origin);
    url.searchParams.set("destinations", destination);
    url.searchParams.set("mode", "driving");
    url.searchParams.set("key", GOOGLE_MAPS_API_KEY);

    const res = await fetch(url.toString());

    if (!res.ok) {
      const txt = await res.text();
      throw new Error(
        `Google Maps ETA HTTP ${res.status}: ${txt.slice(0, 500)}`
      );
    }

    const json = await res.json();

    if (json.status !== "OK") {
      throw new Error(
        `Google Maps ETA API status ${json.status}: ${
          json.error_message || "no error_message"
        }`
      );
    }

    const row = json.rows?.[0];
    const elem = row?.elements?.[0];

    if (!elem || elem.status !== "OK") {
      throw new Error(
        `Google Maps ETA element status ${elem?.status || "UNKNOWN"}`
      );
    }

    const distanceMeters = elem.distance?.value ?? null; // meters
    const durationSeconds = elem.duration?.value ?? null; // seconds

    const nowSeconds = Math.floor(Date.now() / 1000);
    const arrivalTimestampUtc =
      durationSeconds != null ? nowSeconds + durationSeconds : null;

    return {
      // Core ETA
      eta_seconds: durationSeconds,
      eta_s: durationSeconds,
      eta_minutes: durationSeconds != null ? durationSeconds / 60 : null,

      // Arrival time
      arrival_timestamp_utc: arrivalTimestampUtc,

      // Distance
      distance_meters: distanceMeters,
      distance_m: distanceMeters,
      distance_text: elem.distance?.text ?? null,

      // Extra context
      status: json.status,
      origin,
      destination,
      provider: "google_maps_distance_matrix",

      // Useful for debugging
      route_id,
      stop_id,
      vehicle_label: vehicle_label || null,
    };
  } catch (err) {
    console.error("❌ Google Maps ETA fetch failed:", err);
    throw new Error(
      `Google Maps ETA failed: ${err?.message || String(err)}`
    );
  }
}
