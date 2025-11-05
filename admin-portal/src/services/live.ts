// Lightweight helper for subscribing to live vehicle updates over WebSocket.
// Includes a dev-friendly simulator fallback so the admin map always has
// live markers between 8 AM and 7 AM, even if the backend feed is empty.

export type LiveVehicle = {
  id: string;
  line_id: string | null;
  lat: number;
  lon: number;
  occupancy?: number; // can be ratio or passenger count
  capacity?: number; // optional, for utilization calc
  heading_deg?: number;
  last_updated?: string;
  driver_name?: string; // optional, for map search
};

type LiveOptions = {
  lineId?: string;
  onUpdate: (vehicles: LiveVehicle[]) => void;
  onStatusChange?: (connected: boolean) => void;
};

// Choose WS endpoint via env when possible
const WS_URL =
  (import.meta as any).env?.VITE_LIVE_WS_URL ||
  `ws://${window.location.hostname}:5001/live`;

// ---------------------------------------------------------------------------
// 🔄 Simple client-side simulator (used only if live WS has no data)
// ---------------------------------------------------------------------------

const SERVICE_START_HOUR = 8;
const SERVICE_END_HOUR = 7; // 7 AM next day

function isWithinServiceHours(date: Date): boolean {
  const h = date.getHours();
  return h >= SERVICE_START_HOUR || h < SERVICE_END_HOUR;
}

type SimRoute = {
  line_id: string;
  center: { lat: number; lon: number };
  radiusKm: number;
};

const SIM_ROUTES: SimRoute[] = [
  {
    line_id: "line-1",
    center: { lat: 12.9716, lon: 77.5946 },
    radiusKm: 1.0,
  },
  {
    line_id: "line-2",
    center: { lat: 12.975, lon: 77.6 },
    radiusKm: 0.8,
  },
  {
    line_id: "line-3",
    center: { lat: 12.968, lon: 77.59 },
    radiusKm: 0.7,
  },
];

// Generate a snapshot of simulated vehicles (per line & direction)
function buildSimSnapshot(lineIdFilter?: string): LiveVehicle[] {
  const now = new Date();
  if (!isWithinServiceHours(now)) return [];

  const t = now.getTime() / 1000;
  const hour = now.getHours() + now.getMinutes() / 60;
  const morningPeak = Math.exp(-0.5 * Math.pow((hour - 9) / 1.3, 2));
  const eveningPeak = Math.exp(-0.5 * Math.pow((hour - 18) / 1.3, 2));
  const peak = Math.max(morningPeak, eveningPeak);

  const routes =
    lineIdFilter && lineIdFilter !== ""
      ? SIM_ROUTES.filter((r) => String(r.line_id) === String(lineIdFilter))
      : SIM_ROUTES;

  const result: LiveVehicle[] = [];

  routes.forEach((route, rIdx) => {
    const baseCap = 18 + rIdx * 4;
    const vehiclesPerDirection = 2;

    ["to", "fro"].forEach((dir, dirIdx) => {
      for (let i = 0; i < vehiclesPerDirection; i++) {
        // 5-minute loops with per-vehicle phase offsets
        const phase =
          (t / 300 + rIdx * 0.35 + dirIdx * 0.22 + i * 0.17) % 1;
        const baseAngle = phase * 2 * Math.PI;
        const angle = dir === "fro" ? baseAngle + Math.PI : baseAngle;

        const radiusDeg = (route.radiusKm / 111) * 0.75; // ~km->deg

        const lat =
          route.center.lat +
          radiusDeg * Math.cos(angle + 0.1 * Math.sin(t / 41 + i));
        const lon =
          route.center.lon +
          (radiusDeg *
            Math.sin(angle + 0.1 * Math.cos(t / 37 + dirIdx))) /
            Math.cos((route.center.lat * Math.PI) / 180);

        const baseUtil = 0.3;
        const occRatio = Math.min(
          0.95,
          baseUtil + 0.55 * peak + 0.1 * Math.sin(2 * Math.PI * phase)
        );
        const capacity = baseCap;
        const occupancy = Math.round(capacity * occRatio);

        result.push({
          id: `sim-${route.line_id}-${dir}-${i}`,
          line_id: route.line_id,
          lat,
          lon,
          occupancy,
          capacity,
          heading_deg: (angle * 180) / Math.PI,
          last_updated: now.toISOString(),
          driver_name:
            dir === "to" ? "Sim Driver (To campus)" : "Sim Driver (Fro)",
        });
      }
    });
  });

  return result;
}

// ---------------------------------------------------------------------------
// 🌐 Live connection + simulator fallback
// ---------------------------------------------------------------------------
export function connectLiveVehicles(opts: LiveOptions) {
  const { lineId, onUpdate, onStatusChange } = opts;

  let closed = false;
  let simTimer: number | null = null;
  let lastRealUpdate = 0;

  const startSimulator = () => {
    if (simTimer !== null) return;
    // Treat simulator as "connected" from UI perspective
    onStatusChange?.(true);
    simTimer = window.setInterval(() => {
      if (closed) return;
      const sim = buildSimSnapshot(lineId);
      onUpdate(sim);
    }, 4000);
  };

  const stopSimulator = () => {
    if (simTimer !== null) {
      clearInterval(simTimer);
      simTimer = null;
    }
  };

  const ws = new WebSocket(WS_URL);

  ws.onopen = () => {
    onStatusChange?.(true);

    // If backend supports filtering, send it – if not, this is harmless
    if (lineId) {
      try {
        ws.send(JSON.stringify({ type: "filter", line_id: lineId }));
      } catch {
        // ignore
      }
    }

    // If nothing real arrives within 5s, fall back to simulator
    window.setTimeout(() => {
      if (closed) return;
      if (!lastRealUpdate) {
        startSimulator();
      }
    }, 5000);
  };

  ws.onclose = () => {
    if (closed) return;
    onStatusChange?.(false);
    // Try simulator if backend WS dies
    startSimulator();
  };

  ws.onerror = () => {
    if (closed) return;
    onStatusChange?.(false);
    startSimulator();
  };

  ws.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);

      let rawVehicles: any[] = [];

      // Support array, { vehicles: [...] }, or single { type: "vehicle", data }
      if (Array.isArray(data)) {
        rawVehicles = data;
      } else if (Array.isArray(data?.vehicles)) {
        rawVehicles = data.vehicles;
      } else if (data?.type === "vehicle" && data.data) {
        rawVehicles = [data.data];
      }

      if (!rawVehicles.length) return;

      lastRealUpdate = Date.now();
      stopSimulator();

      // Normalize into LiveVehicle shape
      let vehicles: LiveVehicle[] = rawVehicles.map((vRaw: any) => {
        const lat =
          vRaw.lat ??
          vRaw.location?.lat ??
          vRaw.location?.latitude ??
          0;
        const lon =
          vRaw.lon ??
          vRaw.lng ??
          vRaw.location?.lng ??
          vRaw.location?.longitude ??
          0;

        const line_id =
          vRaw.line_id ??
          vRaw.route_id ??
          vRaw.currentRoute ??
          null;

        const capacity =
          typeof vRaw.capacity === "number" && vRaw.capacity > 0
            ? vRaw.capacity
            : 12;

        const occupancy =
          typeof vRaw.occupancy === "number" ? vRaw.occupancy : 0;

        const last_updated =
          vRaw.last_updated ??
          vRaw.updated_at ??
          (vRaw.location?.timestamp
            ? new Date(vRaw.location.timestamp).toISOString()
            : undefined);

        const driver_name =
          vRaw.driver_name ?? vRaw.driver ?? undefined;

        const id =
          vRaw.id ??
          vRaw.vehicle_id ??
          vRaw.plateNo ??
          Math.random().toString(36).slice(2);

        return {
          id: String(id),
          line_id,
          lat,
          lon,
          occupancy,
          capacity,
          heading_deg: vRaw.heading_deg,
          last_updated,
          driver_name,
        };
      });

      // Optional client-side filtering by line
      if (lineId) {
        vehicles = vehicles.filter(
          (v) => !v.line_id || String(v.line_id) === String(lineId)
        );
      }

      if (!vehicles.length) return;

      onStatusChange?.(true);
      onUpdate(vehicles);
    } catch (err) {
      console.error("Live vehicles: failed to parse message", err);
    }
  };

  // Return cleanup function
  return () => {
    closed = true;
    stopSimulator();
    try {
      ws.close();
    } catch {
      // ignore
    }
  };
}
