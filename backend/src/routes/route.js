import { Router } from "express";

export default function routeRoutes(db) {
  const router = Router();

  /**
   * ✅ GET /routes
   * Returns all route summaries
   */
  router.get("/", async (req, res) => {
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
          start:
            toStops.length > 0
              ? toStops[0].stop_name
              : d.start?.name || "Unknown",
          end:
            toStops.length > 0
              ? toStops[toStops.length - 1].stop_name
              : d.end?.name || "Unknown",
          directions: d.directions || {},
        };
      });

      res.json(routes);
    } catch (err) {
      console.error("❌ Routes fetch error:", err);
      res.status(500).json({ error: "Failed to fetch routes" });
    }
  });

  /**
   * ✅ GET /routes/stops/all
   * Returns flattened list of all stops across all routes
   */
  router.get("/stops/all", async (req, res) => {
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

  /**
   * ✅ GET /routes/drivers
   * Returns all active drivers grouped by route and direction
   */
  router.get("/drivers", async (req, res) => {
    try {
      const snapshot = await db.collection("vehicles").get();
      const active = [];

      snapshot.forEach((doc) => {
        const v = doc.data();

        if (v.status === "active" || v.location) {
          active.push({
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
          });
        }
      });

      const grouped = {};
      for (const a of active) {
        const key = `${a.route_id}_${a.direction}`;
        if (!grouped[key]) grouped[key] = [];
        grouped[key].push(a);
      }

      res.json({
        count: active.length,
        grouped,
        vehicles: active,
      });
    } catch (err) {
      console.error("❌ Drivers fetch error:", err);
      res.status(500).json({ error: "Failed to fetch active drivers" });
    }
  });

  /**
   * ✅ GET /routes/:id
   * Returns single route detail
   */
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
        sequence: idx,
        route_id: id,
        route_name: routeName,
      }));

      const froStops = (d.directions?.fro || []).map((s, idx) => ({
        ...s,
        lat: s.location?.latitude,
        lon: s.location?.longitude,
        direction: "fro",
        sequence: idx,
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

  return router;
}
