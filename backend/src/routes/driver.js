// backend/src/routes/driver.js
import { Router } from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import { authenticate } from "../middleware/auth.js";

export default function driverRoutes(db, wss) {
  const router = Router();

  // ---------- Helper for safe WS broadcast ----------
  const broadcastToAll = (payloadObj) => {
    if (!wss) return;
    const payload = JSON.stringify(payloadObj);
    wss.clients.forEach((client) => {
      try {
        if (client.readyState === 1) client.send(payload);
      } catch (err) {
        // ignore
      }
    });
  };

  // ---------- Helper: get active assignment for a vehicle ----------
  // Uses only vehicle_id equality → avoids composite index requirements.
  const getActiveAssignmentForVehicle = async (vehicleId) => {
    if (!vehicleId) return null;
    try {
      const snap = await db
        .collection("assignments")
        .where("vehicle_id", "==", String(vehicleId))
        .get();

      if (snap.empty) return null;

      // Prefer a doc where active !== false; fallback to first doc.
      const docs = snap.docs;
      const preferred =
        docs.find((d) => d.data().active !== false) || docs[0];

      return { id: preferred.id, ...preferred.data() };
    } catch (err) {
      console.error("❌ getActiveAssignmentForVehicle error:", err);
      return null;
    }
  };

  // ============================================================
  // ✅ DRIVER LOGIN (Public)
  // ============================================================
  router.post("/login", async (req, res) => {
    try {
      const { email, password } = req.body;

      console.log("🟡 Driver login attempt:", email);

      const snap = await db
        .collection("drivers")
        .where("email", "==", email)
        .limit(1)
        .get();

      if (snap.empty) {
        return res.status(401).json({ error: "Driver not found" });
      }

      const d = snap.docs[0];
      const driver = d.data();

      const match = await bcrypt.compare(password, driver.password);
      console.log("🔍 Password match result:", match);

      if (!match) {
        return res.status(401).json({ error: "Invalid credentials" });
      }

      const token = jwt.sign(
        { id: d.id, email: driver.email, role: "driver" },
        process.env.JWT_SECRET || "secret",
        { expiresIn: "7d" }
      );

      await d.ref.update({ lastLoginAt: new Date().toISOString() });

      const vehicleSnap = await db
        .collection("vehicles")
        .where("assignedTo", "==", driver.email)
        .get();

      const assignedVehicles = vehicleSnap.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      }));

      console.log("✅ Driver logged in successfully");

      res.json({
        token,
        driver: {
          id: d.id,
          name: driver.name,
          email: driver.email,
          role: "driver",
        },
        assignedVehicles,
      });
    } catch (err) {
      console.error("Driver login error:", err);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // ============================================================
  // ✅ DRIVER: fetch active assignment (route, direction, vehicle)
  //    GET /driver/assignment/active?vehicleId=BUS-101
  // ============================================================
  router.get("/assignment/active", authenticate, async (req, res) => {
    try {
      const { vehicleId } = req.query;

      if (!vehicleId) {
        // No vehicleId → just say "no active assignment"
        return res.json(null);
      }

      const assignment = await getActiveAssignmentForVehicle(vehicleId);
      return res.json(assignment || null);
    } catch (err) {
      console.error("❌ Active assignment fetch error:", err);
      res.status(500).json({ error: "Failed to fetch assignment" });
    }
  });

  // ============================================================
  // ✅ TELEMETRY UPDATE (Protected)
  // ============================================================
  router.post("/telemetry", authenticate, async (req, res) => {
    try {
      const {
        vehicleId,
        lat,
        lng,
        occupancy,
        status,
        route_id: bodyRouteId,
        direction: bodyDirection,
      } = req.body;
      const driverEmail = req.user?.email;

      if (!driverEmail) {
        return res.status(401).json({ error: "Invalid driver token" });
      }
      if (!vehicleId || typeof lat !== "number" || typeof lng !== "number") {
        return res
          .status(400)
          .json({ error: "vehicleId, lat, lng required" });
      }

      // 🔍 Resolve route & direction from active assignment
      const assignment = await getActiveAssignmentForVehicle(vehicleId);
      const effectiveRouteId =
        assignment?.route_id || (bodyRouteId ? String(bodyRouteId) : null);
      const effectiveDirection =
        assignment?.direction ||
        (typeof bodyDirection === "string" && bodyDirection
          ? bodyDirection
          : null);

      const vRef = db.collection("vehicles").doc(vehicleId);
      const now = new Date();

      const update = {
        driverEmail,
        location: { lat, lng, timestamp: Date.now() },
        status: status || "active",
        currentRoute: effectiveRouteId || null,
        updatedAt: now.toISOString(),
      };

      if (typeof occupancy === "number") {
        update.occupancy = occupancy;
      }
      if (effectiveDirection) {
        update.direction = effectiveDirection;
      }

      await vRef.set(update, { merge: true });

      await db.collection("driver_activity").add({
        driverEmail,
        vehicleId,
        lat,
        lng,
        occupancy,
        status,
        route_id: effectiveRouteId || null,
        direction: effectiveDirection || null,
        type: "telemetry",
        createdAt: now.toISOString(),
      });

      broadcastToAll({
        type: "vehicle_update",
        data: { id: vehicleId, ...update },
      });

      res.json({ ok: true });
    } catch (err) {
      console.error("Telemetry error:", err);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // ============================================================
  // ✅ OCCUPANCY UPDATE (Protected)
  // ============================================================
  router.post("/occupancy", authenticate, async (req, res) => {
    try {
      const { vehicleId, delta } = req.body;
      const driverEmail = req.user?.email;

      if (!driverEmail) {
        return res.status(401).json({ error: "Invalid driver token" });
      }
      if (!vehicleId || typeof delta !== "number") {
        return res
          .status(400)
          .json({ error: "vehicleId & delta required" });
      }

      const vRef = db.collection("vehicles").doc(vehicleId);
      let next = 0;
      let capacity = 4;

      await db.runTransaction(async (tx) => {
        const doc = await tx.get(vRef);
        const current = doc.exists ? doc.data().occupancy || 0 : 0;
        capacity = doc.exists ? doc.data().capacity || 4 : 4;
        next = Math.min(Math.max(current + delta, 0), capacity);
        tx.set(
          vRef,
          { occupancy: next, updatedAt: new Date().toISOString() },
          { merge: true }
        );
      });

      await db.collection("driver_activity").add({
        driverEmail,
        vehicleId,
        delta,
        type: "occupancy_change",
        createdAt: new Date().toISOString(),
      });

      broadcastToAll({
        type: "vehicle_update",
        data: {
          id: vehicleId,
          occupancy: next,
          capacity,
          updatedAt: new Date().toISOString(),
        },
      });

      res.json({ ok: true, occupancy: next, capacity });
    } catch (err) {
      console.error("Occupancy error:", err);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // ============================================================
  // ✅ DRIVER → DEMAND SIGNAL (Protected)
  // ============================================================
  router.post("/demand", authenticate, async (req, res) => {
    try {
      const {
        vehicle_id,
        route_id: bodyRouteId,
        direction: bodyDirection = "to",
        stop_id = null,
        lat,
        lon,
        high = true,
        occupancy,
      } = req.body;

      const driverEmail = req.user?.email;
      if (!driverEmail) {
        return res.status(401).json({ error: "Invalid driver token" });
      }

      if (
        !vehicle_id ||
        typeof lat !== "number" ||
        typeof lon !== "number"
      ) {
        return res.status(400).json({
          error: "vehicle_id, lat, lon required",
        });
      }

      // 🔍 Resolve assignment for demand as well
      const assignment = await getActiveAssignmentForVehicle(vehicle_id);
      const effectiveRouteId =
        assignment?.route_id || (bodyRouteId ? String(bodyRouteId) : null);
      const effectiveDirection =
        assignment?.direction ||
        (typeof bodyDirection === "string" &&
        bodyDirection.toLowerCase() === "fro"
          ? "fro"
          : "to");

      const now = Date.now();
      const ttlMs = 8 * 60 * 1000; // 8 minutes

      const signal = {
        vehicle_id,
        route_id: effectiveRouteId || null,
        direction: effectiveDirection,
        stop_id: stop_id || null,
        lat,
        lon,
        high: !!high,
        ts: now,
        expires_at: now + ttlMs,
        driverEmail,
        occupancy: typeof occupancy === "number" ? occupancy : undefined,
      };

      // Write demand_signals
      await db.collection("demand_signals").add(signal);

      // Mirror on vehicle doc
      const vRef = db.collection("vehicles").doc(vehicle_id);
      await vRef.set(
        {
          demand_high: !!high,
          demand_ts: now,
          updatedAt: new Date().toISOString(),
          currentRoute: effectiveRouteId || null,
          direction: effectiveDirection,
        },
        { merge: true }
      );

      // Broadcast to WS clients
      broadcastToAll({
        type: "demand_update",
        data: {
          vehicle_id,
          demand_high: !!high,
          ts: now,
          route_id: effectiveRouteId || null,
          direction: effectiveDirection,
        },
      });

      res.json({ ok: true });
    } catch (err) {
      console.error("Demand signal error:", err);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // ============================================================
  // ✅ ACTIVE DEMAND FEED (Public/Lightweight)
  // ============================================================
  router.get("/demand/active", async (req, res) => {
    try {
      const { route_id, direction } = req.query;
      const now = Date.now();
      const since = now - 10 * 60 * 1000; // last 10 minutes

      const snap = await db
        .collection("demand_signals")
        .where("ts", ">=", since)
        .get();

      let rows = snap.docs
        .map((d) => d.data())
        .filter((s) => s.expires_at > now && s.high);

      if (route_id) {
        rows = rows.filter(
          (s) => String(s.route_id) === String(route_id)
        );
      }

      if (direction && (direction === "to" || direction === "fro")) {
        rows = rows.filter((s) => s.direction === direction);
      }

      res.json(rows);
    } catch (err) {
      console.error("Active demand fetch error:", err);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // ============================================================
  // ✅ TRIP START/STOP (Protected)
  // ============================================================
  router.post("/trip", authenticate, async (req, res) => {
    try {
      const { vehicleId, action, route_id: bodyRouteId } = req.body;
      const driverEmail = req.user?.email;

      if (!driverEmail) {
        return res.status(401).json({ error: "Invalid driver token" });
      }
      if (!vehicleId || !action) {
        return res
          .status(400)
          .json({ error: "vehicleId & action required" });
      }

      const assignment = await getActiveAssignmentForVehicle(vehicleId);
      const effectiveRouteId =
        assignment?.route_id || (bodyRouteId ? String(bodyRouteId) : null);
      const effectiveDirection = assignment?.direction || null;

      const vRef = db.collection("vehicles").doc(vehicleId);
      const now = new Date();

      let status = "idle";
      if (action === "start") status = "running";
      else if (action === "stop") status = "idle";

      const vUpdate = {
        driverEmail,
        status,
        currentRoute: effectiveRouteId || null,
        updatedAt: now.toISOString(),
      };
      if (effectiveDirection) vUpdate.direction = effectiveDirection;

      await vRef.set(vUpdate, { merge: true });

      await db.collection("driver_activity").add({
        driverEmail,
        vehicleId,
        route_id: effectiveRouteId || null,
        direction: effectiveDirection || null,
        status,
        type: "trip_control",
        action,
        createdAt: now.toISOString(),
      });

      broadcastToAll({
        type: "vehicle_update",
        data: {
          id: vehicleId,
          ...vUpdate,
        },
      });

      res.json({ ok: true, status });
    } catch (err) {
      console.error("Trip control error:", err);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // ============================================================
  // ✅ TRIP DIRECTION DETECTION (Protected)
  // ============================================================
  router.post("/trip/detect-direction", authenticate, async (req, res) => {
    try {
      const { vehicleId, lat, lng } = req.body;
      const driverEmail = req.user?.email;

      if (!driverEmail) {
        return res.status(401).json({ error: "Invalid driver token" });
      }
      if (!vehicleId || typeof lat !== "number" || typeof lng !== "number") {
        return res
          .status(400)
          .json({ error: "vehicleId, lat, lng required" });
      }

      const vRef = db.collection("vehicles").doc(vehicleId);
      const vSnap = await vRef.get();
      if (!vSnap.exists) {
        return res.status(404).json({ error: "Vehicle not found" });
      }

      const vehicle = vSnap.data();
      const routeId = vehicle.currentRoute || vehicle.assignedRouteId;

      if (!routeId) {
        return res
          .status(400)
          .json({ error: "Vehicle has no route assigned" });
      }

      const routeSnap = await db.collection("routes").doc(routeId).get();
      if (!routeSnap.exists) {
        return res.status(404).json({ error: "Route not found" });
      }

      const route = routeSnap.data();
      const toStops = route.directions?.to || [];
      const startStop = toStops[0];
      const endStop = toStops[toStops.length - 1];

      if (!startStop || !endStop) {
        return res
          .status(400)
          .json({ error: "Incomplete route directions" });
      }

      const distToStart = haversine(
        lat,
        lng,
        startStop.location.latitude,
        startStop.location.longitude
      );
      const distToEnd = haversine(
        lat,
        lng,
        endStop.location.latitude,
        endStop.location.longitude
      );

      const direction =
        distToStart <= distToEnd ? "to" : "fro";
      const now = new Date();

      await vRef.set(
        {
          driverEmail,
          direction,
          status: "waiting",
          directionDetectedAt: now.toISOString(),
          location: { lat, lng, timestamp: Date.now() },
          updatedAt: now.toISOString(),
        },
        { merge: true }
      );

      await db.collection("driver_activity").add({
        driverEmail,
        vehicleId,
        routeId,
        direction,
        lat,
        lng,
        status: "waiting",
        type: "direction_detected",
        createdAt: now.toISOString(),
      });

      res.json({
        ok: true,
        message: `Direction detected: ${direction.toUpperCase()}`,
        route: routeId,
        direction,
        startStop: startStop.stop_name,
        endStop: endStop.stop_name,
        distanceFromStart: Math.round(distToStart),
        distanceFromEnd: Math.round(distToEnd),
        status: "waiting",
      });
    } catch (err) {
      console.error("🚨 Trip direction detection error:", err);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  /** Utility: Haversine Distance (in meters) */
  function haversine(lat1, lon1, lat2, lon2) {
    const R = 6371e3;
    const φ1 = (lat1 * Math.PI) / 180;
    const φ2 = (lat2 * Math.PI) / 180;
    const Δφ = ((lat2 - lat1) * Math.PI) / 180;
    const Δλ = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(Δφ / 2) ** 2 +
      Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  return router;
}
