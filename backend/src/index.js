/**
 * backend/src/index.js
 * WebSocket auth-first + Direction-aware broadcast + robust CORS for ngrok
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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, "../.env") });

// ----------------------------------------------------------------------------
// Firebase init
// ----------------------------------------------------------------------------
function initFirebase() {
  if (admin.apps.length) return admin.app();

  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST?.trim();
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim() || "midterm-transvahan";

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
  console.log(`☁️ Firebase initialized (projectId=${serviceAccount.project_id})`);
  return admin.app();
}
initFirebase();
const db = admin.firestore();

// ----------------------------------------------------------------------------
// Express + CORS (explicit to allow Authorization + ngrok header)
// ----------------------------------------------------------------------------
const app = express();

const corsOptions = {
  origin: (origin, cb) => cb(null, true),          // allow all (or list your domains)
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: [
    "Content-Type",
    "Authorization",
    "ngrok-skip-browser-warning",
    "X-Requested-With",
  ],
  exposedHeaders: [],
};

app.use((req, res, next) => {
  // ensure header survives through proxies
  if (req.headers["ngrok-skip-browser-warning"] === undefined) {
    req.headers["ngrok-skip-browser-warning"] = "true";
  }
  res.setHeader("ngrok-skip-browser-warning", "true");
  next();
});

app.use(cors(corsOptions));
app.use(express.json({ limit: "1mb" }));

// Routers
app.use("/auth", authRoutes(db));
app.use("/vehicle", authenticate, vehicleRoutes(db));
app.use("/routes", routeRoutes(db));      // public: read + admin-protected write inside
app.use("/stops", routeRoutes(db));       // legacy fallback
app.use("/feedback", authenticate, feedbackRoutes(db));
app.use("/admin", authenticate, adminRoutes(db));
app.use("/driver", driverRoutes(db));

console.log("🛠️ Routes loaded successfully.");

// ----------------------------------------------------------------------------
// HTTP + WebSocket Server
// ----------------------------------------------------------------------------
const PORT = process.env.PORT || 5001;
const server = app.listen(PORT, () =>
  console.log(`🚀 Backend running on http://localhost:${PORT}`)
);

const wss = new WebSocketServer({ noServer: true });

// Upgrade handler: capture role from path/query if present (fallback)
server.on("upgrade", (req, socket, head) => {
  try {
    const url = req.url || "";
    let rawRole = "";

    const pathMatch = (url || "").match(/^\/ws\/([a-z]+)/i);
    if (pathMatch) rawRole = pathMatch[1];

    if (!rawRole && url.includes("?")) {
      const parsed = querystring.parse(url.split("?")[1]);
      rawRole = parsed.role ? String(parsed.role).toLowerCase().trim() : "";
    }

    const headerRaw = req.headers["x-user-role"]
      ? String(req.headers["x-user-role"]).toLowerCase().trim()
      : "";

    const candidate = rawRole || headerRaw || "";
    req.roleParam = ["user", "driver"].includes(candidate) ? candidate : "user";
  } catch {
    req.roleParam = "user";
  }

  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit("connection", ws, req);
  });
});

// WebSocket
wss.on("connection", (ws, req) => {
  let roleGuess = req.roleParam || "user";
  const clientIp =
    req.headers["x-forwarded-for"]?.split(",")[0] ||
    req.socket.remoteAddress ||
    "unknown";

  let broadcastInterval = null;
  let authTimer = null;
  let authenticated = false;

  const startBroadcast = () => {
    if (broadcastInterval) return;

    ws.userRole = roleGuess;
    ws.role = ws.userRole;
    ws._roleHint = ws.userRole;

    try {
      ws.send(
        JSON.stringify({
          type: "welcome",
          data: { role: ws.userRole, ip: clientIp, time: new Date().toISOString() },
        })
      );
    } catch {}

    broadcastInterval = setInterval(async () => {
      try {
        const snapshot = await db.collection("vehicles").get();
        snapshot.forEach((doc) => {
          const v = doc.data();
          const shaped = {
            id: doc.id,
            vehicle_id: v.plateNo ?? doc.id,
            route_id: v.currentRoute ?? "unknown",
            direction: v.direction ?? "to",
            lat: v.location?.lat ?? 0,
            lng: v.location?.lng ?? 0,
            occupancy: v.occupancy ?? 0,
            capacity: v.capacity ?? 4,
            vacant: (v.capacity ?? 4) - (v.occupancy ?? 0),
            status: v.status ?? "inactive",
            updated_at: v.location?.timestamp
              ? new Date(v.location.timestamp).toISOString()
              : new Date().toISOString(),
          };

          if (ws.readyState === ws.OPEN) {
            ws.send(JSON.stringify({ type: "vehicle", data: shaped }));
          }
        });
      } catch (err) {
        console.error("WebSocket broadcast error:", err);
      }
    }, 5001);
  };

  // Fallback if auth not received
  authTimer = setTimeout(() => {
    if (!authenticated) {
      startBroadcast();
    }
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
          const tokenRole = (decoded.role || decoded.userRole || decoded.type || "")
            .toString()
            .toLowerCase()
            .trim();
          if (["driver", "user", "admin"].includes(tokenRole)) roleGuess = tokenRole;

          ws.user = decoded;
          ws.userRole = roleGuess;
          ws.role = ws.userRole;
          ws._roleHint = ws.userRole;
          authenticated = true;

          ws.send(JSON.stringify({ type: "auth_ack", success: true, role: ws.userRole }));
        } catch (err) {
          ws.send(JSON.stringify({ type: "auth_ack", success: false, error: "invalid_token" }));
        } finally {
          startBroadcast();
        }
        return;
      }

      if (msg.type === "ping") {
        ws.send(JSON.stringify({ type: "pong", time: Date.now() }));
        return;
      }
    } catch (err) {
      console.warn("WS parse error:", err);
    }
  });

  ws.on("close", () => {
    if (authTimer) clearTimeout(authTimer);
    if (broadcastInterval) clearInterval(broadcastInterval);
  });

  ws.on("error", (err) => {
    console.warn(`WS error [ip=${clientIp}]:`, err);
  });
});

// Alerts / Stops / Planner / Health
const alertsRouter = alertsRoutes(db, wss);
app.use("/alerts", alertsRouter);
app.use("/stops", stopsRoutes());
app.use("/planner", plannerRoutes());

app.get("/health", async (_req, res) => {
  try {
    await db.collection("users").limit(1).get();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

import liveRoutes from "./routes/live.js";
app.use("/live", liveRoutes(db, wss));

export { db, wss };
