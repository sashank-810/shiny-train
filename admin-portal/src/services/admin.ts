import axios from "axios";

// ==========================================================
// 🌐 BASE API CONFIG
// ==========================================================
//
// Priority:
//   1. VITE_API_BASE        (env override from .env / .env.local)
//   2. fallback: http://localhost:5001
//
// This stops defaulting to the old ngrok URL, so the admin
// portal talks to your local backend by default.
//
const ENV_BASE =
  (import.meta as any)?.env?.VITE_API_BASE &&
  String((import.meta as any).env.VITE_API_BASE).trim();

const DEFAULT_LOCAL = "http://localhost:5001";

const API = ENV_BASE && ENV_BASE.length > 0 ? ENV_BASE : DEFAULT_LOCAL;

// Detect if we're actually talking to a ngrok URL
const IS_NGROK = /ngrok/i.test(API);

console.log("[Admin API] baseURL =", API);

const api = axios.create({
  baseURL: API,
  // Send the special header so ngrok doesn't block preflight (harmless for localhost)
  headers: {
    "Content-Type": "application/json",
    ...(IS_NGROK ? { "ngrok-skip-browser-warning": "true" } : {}),
  },
  withCredentials: false,
});

// ==========================================================
// 🔐 AUTH TOKEN HANDLING
// ==========================================================
export function setAuthToken(token?: string) {
  if (token) {
    localStorage.setItem("admin_token", token);
    api.defaults.headers.common["Authorization"] = `Bearer ${token}`;
  } else {
    localStorage.removeItem("admin_token");
    delete api.defaults.headers.common["Authorization"];
  }
}

api.interceptors.request.use((config) => {
  const token =
    localStorage.getItem("admin_token") ||
    sessionStorage.getItem("admin_token");
  if (token) {
    config.headers = config.headers || {};
    (config.headers as any).Authorization = `Bearer ${token}`;
  }
  // Ensure the ngrok header is *always* present (doesn't hurt localhost)
  (config.headers as any)["ngrok-skip-browser-warning"] = "true";
  return config;
});

// ==========================================================
// 👥 AUTH
// ==========================================================
export const adminLogin = (payload: { email: string; password: string }) =>
  api.post("/auth/admin/login", payload);

// ==========================================================
// 🧑‍✈️ DRIVERS
// ==========================================================
export const fetchDrivers = async (): Promise<
  Array<{ id: string; name?: string; email?: string }>
> => {
  const res = await api.get("/admin/drivers");
  const raw = res.data;
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.drivers)) return raw.drivers;
  if (Array.isArray(raw?.data)) return raw.data;
  if (Array.isArray(raw?.items)) return raw.items;
  if (raw && typeof raw === "object") return Object.values(raw);
  return [];
};

export const createDriver = (payload: {
  name: string;
  email: string;
  password: string;
}) => api.post("/admin/drivers", payload);

export const updateDriver = (
  id: string,
  payload: Partial<{ name: string; email: string; password: string }>
) => api.put(`/admin/drivers/${id}`, payload);

export const deleteDriver = (id: string) => api.delete(`/admin/drivers/${id}`);

// ==========================================================
// 🚍 VEHICLES
// ==========================================================
export const fetchVehicles = async (): Promise<Array<any>> => {
  const res = await api.get("/vehicle");
  const raw = res.data;
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.vehicles)) return raw.vehicles;
  if (Array.isArray(raw?.data)) return raw.data;
  if (Array.isArray(raw?.items)) return raw.items;
  if (raw && typeof raw === "object") return Object.values(raw);
  return [];
};

// ✅ NEW: Update capacity
export const updateVehicleCapacity = async (
  id: string,
  capacity: number
): Promise<void> => {
  await api.patch(`/vehicle/${id}/capacity`, { capacity });
};


// ==========================================================
// 📊 REPORTS
// ==========================================================
export const fetchReports = () => api.get("/admin/analytics");

// ==========================================================
// 👤 USERS
// ==========================================================
export const fetchUsers = async (): Promise<Array<any>> => {
  const res = await api.get("/auth/users");
  const raw = res.data;
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw?.users)) return raw.users;
  if (Array.isArray(raw?.data)) return raw.data;
  if (Array.isArray(raw?.items)) return raw.items;
  if (raw && typeof raw === "object") return Object.values(raw);
  return [];
};

// ==========================================================
// 🔔 NOTIFICATIONS / ALERTS
// ==========================================================
export const fetchNotifications = () => api.get("/alerts");
export const createAlert = (payload: {
  message: string;
  route_id?: string;
  vehicle_id?: string;
  type?: string;
  target?: "users" | "drivers" | "all";
}) => api.post("/alerts", payload);
export const deleteAlert = (id: string) => api.delete(`/alerts/${id}`);
export const resolveAlert = (id: string) => api.patch(`/alerts/${id}/resolve`);

export default api;
