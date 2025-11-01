/**
 * transvahan-user/src/api/ws.ts
 * Adds pass-through for demand_update ✅
 */
import NetInfo from "@react-native-community/netinfo";
import AsyncStorage from "@react-native-async-storage/async-storage";

console.log("🚀 [TransVahan WS] DEFENSIVE NORMALIZER ACTIVE");

const DEFAULT_API = "https://derick-unmentionable-overdistantly.ngrok-free.dev";
const WS_RETRY_INTERVAL = 5000;

let currentWs: WebSocket | null = null;
let isConnecting = false;
let reconnectTimer: NodeJS.Timeout | null = null;

async function detectRole(): Promise<"user" | "driver" | "admin"> {
  try {
    const lastLoginUrl = await AsyncStorage.getItem("last_login_endpoint");
    if (lastLoginUrl?.includes("/driver/login")) return "driver";
    const userJson = await AsyncStorage.getItem("auth_user");
    if (userJson) {
      const user = JSON.parse(userJson);
      const raw = (
        user?.role || user?.type || user?.roleName || user?.userRole || user?.category || ""
      ).toString().toLowerCase().trim();
      if (["driver", "drivers"].includes(raw)) return "driver";
      if (["admin", "admins"].includes(raw)) return "admin";
      return "user";
    }
    return "user";
  } catch {
    return "user";
  }
}

async function getAuthToken(): Promise<string | null> {
  try {
    const keys = ["auth_token", "token", "accessToken", "jwt"];
    for (const k of keys) {
      const v = await AsyncStorage.getItem(k);
      if (v) return v;
    }
    const userJson = await AsyncStorage.getItem("auth_user");
    if (userJson) {
      const user = JSON.parse(userJson);
      return user?.token || user?.authToken || user?.accessToken || user?.jwt || user?.idToken || null;
    }
    return null;
  } catch {
    return null;
  }
}

function normalizeAndFilterMessage(msg: any, role: "user" | "driver" | "admin") {
  if (!msg || typeof msg !== "object") return null;

  let type = (msg.type || "").toString();
  if (type === "alert" || type === "alert_created") type = "alert_created";
  if (type === "alert_resolved") type = "alert_resolved";
  if (type === "alert_deleted") type = "alert_deleted";
  if (type === "demand_update") type = "demand_update"; // ✅

  const payload = msg?.data ?? msg;
  const audience = (msg?.audience ?? payload?.target ?? "all").toString().toLowerCase();

  const mismatch =
    (audience === "users" && role !== "user") ||
    (audience === "drivers" && role !== "driver") ||
    (audience === "admins" && role !== "admin");

  if (mismatch) {
    console.log(`🚫 Dropping message type=${type} audience=${audience} for role=${role}`);
    return null;
  }

  return { type, audience, data: payload };
}

export async function wsConnect(onMessage: (data: any) => void) {
  const role = await detectRole();
  const token = await getAuthToken();
  const wsUrl = DEFAULT_API.replace(/^http/, "ws") + `/ws?role=${encodeURIComponent(role)}`;

  const messageQueue: string[] = [];

  function sendSafe(obj: any) {
    const msg = JSON.stringify(obj);
    if (currentWs && currentWs.readyState === WebSocket.OPEN) currentWs.send(msg);
    else messageQueue.push(msg);
  }
  function flushQueue() {
    if (currentWs && currentWs.readyState === WebSocket.OPEN) {
      while (messageQueue.length > 0) {
        const msg = messageQueue.shift();
        if (msg) currentWs.send(msg);
      }
    }
  }

  function connect() {
    if (isConnecting) return;
    if (currentWs) {
      if (currentWs.readyState === WebSocket.OPEN) {
        sendSafe({ type: "auth", token });
        setTimeout(flushQueue, 250);
        return;
      }
      if (currentWs.readyState === WebSocket.CONNECTING) return;
    }

    isConnecting = true;

    try {
      currentWs = new WebSocket(wsUrl);
    } catch {
      isConnecting = false;
      return;
    }

    currentWs.onopen = () => {
      isConnecting = false;
      sendSafe({ type: "auth", token });
      setTimeout(flushQueue, 250);
    };

    currentWs.onmessage = (ev) => {
      try {
        const raw = JSON.parse(ev.data);
        const normalized = normalizeAndFilterMessage(raw, role);
        if (!normalized) return;
        onMessage({ type: normalized.type, data: normalized.data, audience: normalized.audience });
      } catch {}
    };

    currentWs.onerror = () => {};
    currentWs.onclose = () => {
      isConnecting = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(connect, WS_RETRY_INTERVAL);
    };
  }

  connect();

  const netInfoSubscription = NetInfo.addEventListener((s) => {
    if (s.isConnected) {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(connect, 1000);
    }
  });

  return () => {
    try { currentWs?.close(); } catch {}
    if ((netInfoSubscription as any)?.remove) (netInfoSubscription as any).remove();
  };
}
