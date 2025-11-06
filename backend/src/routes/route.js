// backend/src/routes/route.js
import { Router } from "express";
import { authenticate, requireAdmin } from "../middleware/auth.js";
import { getRoutePolylineForStops } from "../utils/googleDirections.js";

function genId() {
  return (
    Math.random().toString(36).slice(2, 10) +
    Math.random().toString(36).slice(2, 10)
  );
}

function normalizeDirections(directions = {}) {
  const to = Array.isArray(directions.to) ? directions.to : [];
  let fro = Array.isArray(directions.fro) ? directions.fro : [];

  const norm = (arr) =>
    arr.map((s, i) => ({
      stop_id: s.stop_id || s.id || Math.random().toString(36).slice(2),
      stop_name: s.stop_name || s.name || `Stop ${i + 1}`,
      location: {
        latitude: Number(s.location?.latitude ?? s.lat ?? 0),
        longitude: Number(s.location?.longitude ?? s.lng ?? s.lon ?? 0),
      },
      sequence: Number.isFinite(s.sequence) ? Number(s.sequence) : i,
      ...Object.fromEntries(
        Object.entries(s || {}).filter(
          ([k]) =>
            ![
              "stop_id",
              "id",
              "stop_name",
              "name",
              "location",
              "lat",
              "lon",
              "lng",
              "sequence",
            ].includes(k)
        )
      ),
    }));

  const toN = norm(to);
  let froN = norm(fro);

  if (!fro.length) {
    froN = [...toN].reverse().map((s, i) => ({ ...s, sequence: i }));
  } else {
    froN = froN.map((s, i) => ({
      ...s,
      sequence: Number.isFinite(s.sequence) ? Number(s.sequence) : i,
    }));
  }
  return { to: toN, fro: froN };
}

export default function routeRoutes(db) {
  const router = Router();

  // ----------------------------------------------------------------------------
  // PUBLIC: GET routes summary
  // ----------------------------------------------------------------------------
  router.get("/", async (_req, res) => {
    try {
      const snapshot = await db.collection("routes").get();
      const routes = snapshot.docs.map((doc) => {
        const d = doc.data();
        const routeName = d.route_name || d.line || d.routeName || doc.id;
        const toStops = d.directions?.to || [];
        const froStops = d.directions?.fro || [];
        return {
          id: doc.id,
          route_id: doc.id,
          route_name: routeName,
          to_count: toStops.length,
          fro_count: froStops.length,
          start: toStops[0]?.stop_name || d.start?.name || "Unknown",
          end:
            toStops[toStops.length - 1]?.stop_name ||
            d.end?.name ||
            "Unknown",
          directions: d.directions || {},
        };
      });
      res.json(Array.isArray(routes) ? routes : []);
    } catch (err) {
      console.error("❌ Routes fetch error:", err);
      res.status(500).json({ error: "Failed to fetch routes" });
    }
  });

  // ----------------------------------------------------------------------------
  // PUBLIC: GET flattened stops
  // ----------------------------------------------------------------------------
  router.get("/stops/all", async (_req, res) => {
    try {
      const snapshot = await db.collection("routes").get();
      const stops = [];
      snapshot.forEach((doc) => {
        const d = doc.data();
        const route_id = doc.id;
        const route_name = d.route_name || d.line || route_id;
        if (d.directions?.to) {
          d.directions.to.forEach((s, idx) => {
            stops.push({
              route_id,
              route_name,
              stop_name: s.stop_name,
              lat: s.location?.latitude,
              lon: s.location?.longitude,
              direction: "to",
              sequence: idx,
            });
          });
        }
        if (d.directions?.fro) {
          d.directions.fro.forEach((s, idx) => {
            stops.push({
              route_id,
              route_name,
              stop_name: s.stop_name,
              lat: s.location?.latitude,
              lon: s.location?.longitude,
              direction: "fro",
              sequence: idx,
            });
          });
        }
      });
      res.json(stops);
    } catch (err) {
      console.error("❌ Stops fetch error:", err);
      res.status(500).json({ error: "Failed to fetch stops" });
    }
  });

  // ----------------------------------------------------------------------------
  // PUBLIC: GET drivers by route (+ demand_high)
  // ----------------------------------------------------------------------------
  router.get("/drivers", async (_req, res) => {
    try {
      const now = Date.now();
      const since = now - 10 * 60 * 1000;

      const vSnap = await db.collection("vehicles").get();
      const vehicles = [];
      vSnap.forEach((doc) => {
        const v = doc.data();
        if (v.status === "active" || v.location) {
          vehicles.push({
            id: doc.id,
            route_id: v.currentRoute ?? "unknown",
            route_name: v.route_name ?? "Unknown",
            direction: v.direction ?? "to",
            lat: v.location?.lat ?? 0,
            lon: v.location?.lng ?? 0,
            occupancy: v.occupancy ?? 0,
            capacity: v.capacity ?? 4,
            vacant: (v.capacity ?? 4) - (v.occupancy ?? 0),
            status: v.status ?? "inactive",
            updated_at: v.location?.timestamp
              ? new Date(v.location.timestamp).toISOString()
              : new Date().toISOString(),
            _mirror_demand_high: v.demand_high || false,
            _mirror_demand_ts: v.demand_ts || 0,
          });
        }
      });

      const sSnap = await db
        .collection("demand_signals")
        .where("ts", ">=", since)
        .get();
      const demandByVehicle = {};
      sSnap.forEach((d) => {
        const s = d.data();
        if (s.expires_at > now && s.high) {
          demandByVehicle[s.vehicle_id] = true;
        }
      });

      const merged = vehicles.map((v) => {
        const freshMirror =
          v._mirror_demand_high && v._mirror_demand_ts > since;
        const demand_high = !!(demandByVehicle[v.id] || freshMirror);
        const { _mirror_demand_high, _mirror_demand_ts, ...rest } = v;
        return { ...rest, demand_high };
      });

      const grouped = {};
      for (const a of merged) {
        const key = `${a.route_id}_${a.direction}`;
        if (!grouped[key]) grouped[key] = [];
        grouped[key].push(a);
      }

      res.json({ count: merged.length, grouped, vehicles: merged });
    } catch (err) {
      console.error("❌ Drivers fetch error:", err);
      res.status(500).json({ error: "Failed to fetch active drivers" });
    }
  });

  // ---------------------------------------------------------------------------
// PUBLIC – road-following route shape using Google Directions
//          GET /routes/:id/shape?direction=to|fro&force=1
// ---------------------------------------------------------------------------
router.get("/:id/shape", async (req, res) => {
  try {
    const { id } = req.params;
    const dirRaw = (req.query.direction || "to").toString().toLowerCase();
    const direction = dirRaw === "fro" ? "fro" : "to";
    const force =
      req.query.force === "1" ||
      req.query.force === "true" ||
      req.query.force === "yes";

    const docRef = db.collection("routes").doc(id);
    const doc = await docRef.get();
    if (!doc.exists) {
      return res.status(404).json({ error: "Route not found" });
    }
    const d = doc.data() || {};

    // 1) Cache, unless force=1
    const cache = d.shape_cache?.[direction];
    if (
      !force &&
      cache &&
      Array.isArray(cache.points) &&
      cache.points.length > 1
    ) {
      return res.json({
        route_id: id,
        direction,
        points: cache.points,
        from_cache: true,
      });
    }

    // 2) Ordered stops from Firestore
    const rawStops = (d.directions?.[direction] || []).slice();
    const stops = rawStops
      .map((s, i) => ({
        ...s,
        sequence: Number.isFinite(s.sequence) ? s.sequence : i,
      }))
      .sort((a, b) => a.sequence - b.sequence)
      .filter(
        (s) =>
          typeof s.location?.latitude === "number" &&
          typeof s.location?.longitude === "number"
      );

    if (stops.length < 2) {
      return res.status(400).json({
        error:
          "Not enough stops with coordinates to build a route shape",
      });
    }

    // 3) Build road-following polyline (multi-waypoint + pairwise fallback)
    let pointsToReturn = await getRoutePolylineForStops(stops);

    if (!pointsToReturn || pointsToReturn.length < 2) {
      // We explicitly DO NOT fabricate straight lines here
      return res.status(502).json({
        error:
          "Google Directions could not build a usable road-following polyline",
      });
    }

    // 4) Cache result
    try {
      const existingCache = d.shape_cache || {};
      existingCache[direction] = {
        points: pointsToReturn,
        updated_at: new Date().toISOString(),
      };
      await docRef.set({ shape_cache: existingCache }, { merge: true });
    } catch (err) {
      console.error("⚠️ Failed to cache route shape:", err.message || err);
    }

    res.json({
      route_id: id,
      direction,
      points: pointsToReturn,
      from_cache: false,
    });
  } catch (err) {
    console.error("❌ Route shape error:", err);
    res.status(500).json({ error: "Failed to compute route shape" });
  }
});



  // ----------------------------------------------------------------------------
  // PUBLIC: GET single route detail
  // ----------------------------------------------------------------------------
  router.get("/:id", async (req, res) => {
    try {
      const { id } = req.params;
      const routeDoc = await db.collection("routes").doc(id).get();
      if (!routeDoc.exists)
        return res.status(404).json({ error: "Route not found" });

      const d = routeDoc.data();
      const routeName = d.route_name || d.line || d.routeName || id;
      const toStops = (d.directions?.to || []).map((s, idx) => ({
        ...s,
        lat: s.location?.latitude,
        lon: s.location?.longitude,
        direction: "to",
        sequence: Number.isFinite(s.sequence) ? s.sequence : idx,
        route_id: id,
        route_name: routeName,
      }));
      const froStops = (d.directions?.fro || []).map((s, idx) => ({
        ...s,
        lat: s.location?.latitude,
        lon: s.location?.longitude,
        direction: "fro",
        sequence: Number.isFinite(s.sequence) ? s.sequence : idx,
        route_id: id,
        route_name: routeName,
      }));

      res.json({
        id,
        route_name: routeName,
        directions: { to: toStops, fro: froStops },
        total_stops: toStops.length + froStops.length,
      });
    } catch (err) {
      console.error("❌ Route detail fetch error:", err);
      res.status(500).json({ error: "Failed to fetch route detail" });
    }
  });

  // ============================================================================
  // ADMIN CRUD
  // ============================================================================
  router.post("/", authenticate, requireAdmin, async (req, res) => {
    try {
      const { route_name } = req.body || {};
      if (!route_name || !String(route_name).trim()) {
        return res.status(400).json({ error: "route_name is required" });
      }
      const ref = await db.collection("routes").add({
        route_name: String(route_name).trim(),
        directions: { to: [], fro: [] },
        created_at: new Date().toISOString(),
      });
      res.json({ id: ref.id });
    } catch (err) {
      console.error("❌ Create route error:", err);
      res.status(500).json({ error: "Failed to create route" });
    }
  });

  router.put("/:id", authenticate, requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const { route_name, directions } = req.body || {};
      const payload = {};
      if (route_name) payload["route_name"] = String(route_name).trim();
      if (directions) payload["directions"] = normalizeDirections(directions);
      await db.collection("routes").doc(id).set(payload, { merge: true });
      res.json({ ok: true });
    } catch (err) {
      console.error("❌ Update route error:", err);
      res.status(500).json({ error: "Failed to update route" });
    }
  });

  router.delete("/:id", authenticate, requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      await db.collection("routes").doc(id).delete();
      res.json({ ok: true });
    } catch (err) {
      console.error("❌ Delete route error:", err);
      res.status(500).json({ error: "Failed to delete route" });
    }
  });

  router.post("/:id/stops", authenticate, requireAdmin, async (req, res) => {
    try {
      const { id } = req.params;
      const { direction = "to", stop_name, latitude, longitude } =
        req.body || {};
      if (!["to", "fro"].includes(direction))
        return res
          .status(400)
          .json({ error: "direction must be 'to' or 'fro'" });
      if (!stop_name)
        return res.status(400).json({ error: "stop_name required" });

      const doc = await db.collection("routes").doc(id).get();
      if (!doc.exists)
        return res.status(404).json({ error: "Route not found" });
      const d = doc.data() || {};
      const dirs = normalizeDirections(d.directions || {});
      const newStop = {
        stop_id: genId(),
        stop_name: String(stop_name),
        location: {
          latitude: Number(latitude),
          longitude: Number(longitude),
        },
        sequence: dirs[direction].length,
      };
      dirs[direction].push(newStop);
      await db
        .collection("routes")
        .doc(id)
        .set({ directions: dirs }, { merge: true });
      res.json(newStop);
    } catch (err) {
      console.error("❌ Add stop error:", err);
      res.status(500).json({ error: "Failed to add stop" });
    }
  });

  router.put("/:id/stops/:stopId", authenticate, requireAdmin, async (req, res) => {
    try {
      const { id, stopId } = req.params;
      const {
        direction = "to",
        stop_name,
        latitude,
        longitude,
        sequence,
      } = req.body || {};
      if (!["to", "fro"].includes(direction))
        return res
          .status(400)
          .json({ error: "direction must be 'to' or 'fro'" });

      const doc = await db.collection("routes").doc(id).get();
      if (!doc.exists)
        return res.status(404).json({ error: "Route not found" });
      const d = doc.data() || {};
      const dirs = normalizeDirections(d.directions || {});
      const idx = dirs[direction].findIndex((s) => s.stop_id === stopId);
      if (idx < 0) return res.status(404).json({ error: "Stop not found" });

      const prev = dirs[direction][idx];
      const next = { ...prev };
      if (stop_name) next.stop_name = String(stop_name);
      if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
        next.location = {
          latitude: Number(latitude),
          longitude: Number(longitude),
        };
      }
      dirs[direction][idx] = next;

      if (Number.isFinite(sequence)) {
        const arr = dirs[direction];
        const [moved] = arr.splice(idx, 1);
        const target = Math.max(0, Math.min(arr.length, Number(sequence)));
        arr.splice(target, 0, moved);
        dirs[direction] = arr.map((s, i) => ({ ...s, sequence: i }));
      }

      await db
        .collection("routes")
        .doc(id)
        .set({ directions: dirs }, { merge: true });
      res.json({ ok: true });
    } catch (err) {
      console.error("❌ Update stop error:", err);
      res.status(500).json({ error: "Failed to update stop" });
    }
  });

  router.delete("/:id/stops/:stopId", authenticate, requireAdmin, async (req, res) => {
    try {
      const { id, stopId } = req.params;
      const { direction = "to" } = req.query;
      const dir = typeof direction === "string" ? direction : "to";
      if (!["to", "fro"].includes(dir))
        return res
          .status(400)
          .json({ error: "direction must be 'to' or 'fro'" });

      const doc = await db.collection("routes").doc(id).get();
      if (!doc.exists)
        return res.status(404).json({ error: "Route not found" });
      const d = doc.data() || {};
      const dirs = normalizeDirections(d.directions || {});
      dirs[dir] = dirs[dir]
        .filter((s) => s.stop_id !== stopId)
        .map((s, i) => ({ ...s, sequence: i }));

      await db
        .collection("routes")
        .doc(id)
        .set({ directions: dirs }, { merge: true });
      res.json({ ok: true });
    } catch (err) {
      console.error("❌ Delete stop error:", err);
      res.status(500).json({ error: "Failed to delete stop" });
    }
  });

  return router;
}
