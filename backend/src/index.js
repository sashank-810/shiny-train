/**
 * backend/src/index.js
 * WebSocket auth-first + Direction-aware broadcast + rock-solid CORS for ngrok + localhost
 */
import express from "express";
import admin from "firebase-admin";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import cors from "cors";
import { WebSocketServer } from "ws";
import * as querystring from "querystring";
import jwt from "jsonwebtoken";
import { authenticate } from "./middleware/auth.js";

import authRoutes from "./routes/auth.js";
import vehicleRoutes from "./routes/vehicle.js";
import routeRoutes from "./routes/route.js";
import feedbackRoutes from "./routes/feedback.js";
import alertsRoutes from "./routes/alerts.js";
import adminRoutes from "./routes/admin.js";
import driverRoutes from "./routes/driver.js";
import stopsRoutes from "./routes/stops.js";
import plannerRoutes from "./routes/planner.js";
import liveRoutes from "./routes/live.js";
import assignmentRoutes from "./routes/assignment.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, "../.env") });

// ----------------------------------------------------------------------------
// Firebase init
// ----------------------------------------------------------------------------
function initFirebase() {
  if (admin.apps.length) return admin.app();

  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST?.trim();
  const projectId =
    process.env.FIREBASE_PROJECT_ID?.trim() || "midterm-transvahan";

  if (emulatorHost) {
    console.log(`🔥 Using Firestore Emulator: ${emulatorHost}`);
    admin.initializeApp({ projectId });
    const dbEmu = admin.firestore();
    dbEmu.settings({ host: emulatorHost, ssl: false });
    return admin.app();
  }

  const servicePath = path.resolve(
    process.cwd(),
    process.env.GOOGLE_APPLICATION_CREDENTIALS || ""
  );
  if (!fs.existsSync(servicePath)) {
    console.error("❌ Missing service account JSON:", servicePath);
    process.exit(1);
  }

  const serviceAccount = JSON.parse(fs.readFileSync(servicePath, "utf8"));
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
    projectId: serviceAccount.project_id || projectId,
  });
  console.log(
    `☁️ Firebase initialized (projectId=${serviceAccount.project_id})`
  );
  return admin.app();
}
initFirebase();
const db = admin.firestore();

// ----------------------------------------------------------------------------
// Express app
// ----------------------------------------------------------------------------
const app = express();
app.set("trust proxy", true); // for ngrok / x-forwarded-*

// ----- CORS allow-list -----
const ORIGIN_WHITELIST = [
  "http://localhost:3001",
  "http://127.0.0.1:3001",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];
const NGROK_RE =
  /^https:\/\/[a-z0-9-]+\.ngrok(?:-free)?\.dev$|^https:\/\/[a-z0-9-]+\.ngrok\.io$/i;

function isAllowedOrigin(origin) {
  if (!origin) return true; // curl/postman/same-origin
  if (ORIGIN_WHITELIST.includes(origin)) return true;
  if (NGROK_RE.test(origin)) return true;
  return false;
}

// ----- Absolute first: universal CORS responder (handles OPTIONS quickly) -----
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (isAllowedOrigin(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin || "*");
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Credentials", "true");
  }

  if (req.method === "OPTIONS") {
    const reqMethod =
      req.headers["access-control-request-method"] ||
      "GET,POST,PUT,PATCH,DELETE,OPTIONS";
    const reqHeaders =
      req.headers["access-control-request-headers"] ||
      "Content-Type, Authorization, ngrok-skip-browser-warning, X-Requested-With";

    res.setHeader("Access-Control-Allow-Methods", reqMethod);
    res.setHeader("Access-Control-Allow-Headers", reqHeaders);
    return res.sendStatus(isAllowedOrigin(origin) ? 204 : 403);
  }
  next();
});

// Keep ngrok banner suppressed
app.use((req, res, next) => {
  if (req.headers["ngrok-skip-browser-warning"] === undefined) {
    req.headers["ngrok-skip-browser-warning"] = "true";
  }
  res.setHeader("ngrok-skip-browser-warning", "true");
  next();
});

// (Optional) cors package — reflect origin for non-OPTIONS too
app.use(
  cors({
    origin(origin, cb) {
      if (isAllowedOrigin(origin)) return cb(null, true);
      return cb(new Error("CORS: origin not allowed"));
    },
    credentials: true,
  })
);

app.use(express.json({ limit: "1mb" }));

// Simple request logger
app.use((req, res, next) => {
  const start = Date.now();
  console.log(`➡️  ${req.method} ${req.originalUrl}`);
  res.on("finish", () => {
    const ms = Date.now() - start;
    console.log(`⬅️  ${req.method} ${req.originalUrl} -> ${res.statusCode} (${ms}ms)`);
  });
  next();
});

// ---------------- Routes that don't need wss ----------------
app.use("/auth", authRoutes(db));

// Public read-only alias for vehicles (admin map polling)
app.use("/vehicles", vehicleRoutes(db));
// Auth-protected vehicle write endpoints
app.use("/vehicle", authenticate, vehicleRoutes(db));

app.use("/routes", routeRoutes(db));
app.use("/stops", routeRoutes(db)); // legacy fallback
app.use("/feedback", authenticate, feedbackRoutes(db));

/**
 * ✅ Analytics endpoint for the admin dashboard.
 * Path: GET /admin/analytics
 *
 * NOTE: This is intentionally NOT behind `authenticate` so the
 * admin dashboard can load stats even if there is some token issue.
 * If you want to protect it later, just add `authenticate` back.
 */
app.get("/admin/analytics", async (req, res) => {
  try {
    console.log("📊 Computing admin analytics…");

    const [driversSnap, usersSnap] = await Promise.all([
      db.collection("drivers").get(),
      db.collection("users").get(),
    ]);

    const activeDrivers = driversSnap.size;
    const totalUsers = usersSnap.size;

    const payload = {
      peakUsage: "Not computed yet", // TODO: refine later from trips/seat_status
      activeDrivers,
      totalUsers,
    };

    console.log("📊 Admin analytics result:", payload);
    return res.json(payload);
  } catch (err) {
    console.error("❌ /admin/analytics error:", err);
    return res.status(500).json({
      error: "Failed to compute analytics",
      details: err.message || String(err),
    });
  }
});

// Existing admin routes (kept intact/protected)
app.use("/admin", authenticate, adminRoutes(db));

// 🔐 Admin-only assignments (driver ↔ vehicle ↔ route)
app.use("/assignments", assignmentRoutes(db));

console.log("🛠️ Routes loaded successfully.");

// ----------------------------------------------------------------------------
// HTTP + WebSocket Server
// ----------------------------------------------------------------------------
const PORT = process.env.PORT || 5001;
const server = app.listen(PORT, () =>
  console.log(`🚀 Backend running on http://localhost:${PORT}`)
);

const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (req, socket, head) => {
  try {
    const url = req.url || "";
    let rawRole = "";

    const pathMatch = (url || "").match(/^\/ws\/([a-z]+)/i);
    if (pathMatch) rawRole = pathMatch[1];

    if (!rawRole && url.includes("?")) {
      const parsed = querystring.parse(url.split("?")[1]);
      rawRole = parsed.role
        ? String(parsed.role).toLowerCase().trim()
        : "";
    }

    const headerRaw = req.headers["x-user-role"]
      ? String(req.headers["x-user-role"]).toLowerCase().trim()
      : "";

    const candidate = rawRole || headerRaw || "";
    req.roleParam = ["user", "driver", "admin"].includes(candidate)
      ? candidate
      : "user";
  } catch {
    req.roleParam = "user";
  }

  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit("connection", ws, req);
  });
});

wss.on("connection", (ws, req) => {
  let roleGuess = req.roleParam || "user";
  const clientIp =
    req.headers["x-forwarded-for"]?.split(",")[0] ||
    req.socket.remoteAddress ||
    "unknown";

  let broadcastInterval = null;
  let authTimer = null;
  let authenticated = false;

  const DEMAND_TTL_MS = 8 * 60 * 1000;

  const startBroadcast = () => {
    if (broadcastInterval) return;

    ws.userRole = roleGuess;

    try {
      ws.send(
        JSON.stringify({
          type: "welcome",
          data: {
            role: ws.userRole,
            ip: clientIp,
            time: new Date().toISOString(),
          },
        })
      );
    } catch {}

    broadcastInterval = setInterval(async () => {
      try {
        const snapshot = await db.collection("vehicles").get();
        const now = Date.now();

        snapshot.forEach((doc) => {
          const v = doc.data();

          const demandTs = Number(v.demand_ts || 0);
          const demandActive =
            !!v.demand_high && demandTs && now - demandTs < DEMAND_TTL_MS;

          const shaped = {
            id: doc.id,
            vehicle_id: v.plateNo ?? v.vehicle_id ?? doc.id,
            route_id: v.currentRoute ?? "unknown",
            direction: v.direction ?? "to",
            lat: v.location?.lat ?? v.location?.latitude ?? 0,
            lng: v.location?.lng ?? v.location?.longitude ?? 0,
            occupancy: v.occupancy ?? 0,
            capacity: v.capacity ?? 4,
            vacant: (v.capacity ?? 4) - (v.occupancy ?? 0),
            status: v.status ?? "inactive",
            updated_at: v.location?.timestamp
              ? new Date(v.location.timestamp).toISOString()
              : new Date().toISOString(),
            demand_high: demandActive,
          };

          if (ws.readyState === ws.OPEN) {
            ws.send(JSON.stringify({ type: "vehicle", data: shaped }));
          }
        });
      } catch (err) {
        console.error("WebSocket broadcast error:", err);
      }
    }, 5000);
  };

  authTimer = setTimeout(() => {
    if (!authenticated) startBroadcast();
  }, 4000);

  ws.on("message", (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (!msg || typeof msg !== "object") return;

      if (msg.type === "auth") {
        clearTimeout(authTimer);
        const token = msg.token || msg.jwt || msg.authToken;
        if (!token) {
          startBroadcast();
          return;
        }

        try {
          const secret = process.env.JWT_SECRET || "secret";
          const decoded = jwt.verify(token, secret);
          const tokenRole = (
            decoded.role ||
            decoded.userRole ||
            decoded.type ||
            ""
          )
            .toString()
            .toLowerCase()
            .trim();
          if (["driver", "user", "admin"].includes(tokenRole))
            roleGuess = tokenRole;
          ws.user = decoded;
          ws.userRole = roleGuess;
          authenticated = true;
          ws.send(
            JSON.stringify({ type: "auth_ack", success: true, role: ws.userRole })
          );
        } catch {
          ws.send(
            JSON.stringify({
              type: "auth_ack",
              success: false,
              error: "invalid_token",
            })
          );
        } finally {
          startBroadcast();
        }
        return;
      }

      if (msg.type === "ping") {
        ws.send(JSON.stringify({ type: "pong", time: Date.now() }));
        return;
      }
    } catch {
      // ignore
    }
  });

  ws.on("close", () => {
    if (authTimer) clearTimeout(authTimer);
    if (broadcastInterval) clearInterval(broadcastInterval);
  });
});

// Routes needing wss
app.use("/driver", driverRoutes(db, wss));
app.use("/alerts", alertsRoutes(db, wss));
app.use("/stops", stopsRoutes());
app.use("/planner", plannerRoutes());
app.use("/live", liveRoutes(db, wss));

app.get("/health", async (_req, res) => {
  try {
    await db.collection("users").limit(1).get();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

export { db, wss };
