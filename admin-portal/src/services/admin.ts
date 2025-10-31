import axios from "axios";

// ==========================================================
// 🌐 BASE API CONFIG
// ==========================================================
const API = import.meta.env.VITE_API_BASE || "https://derick-unmentionable-overdistantly.ngrok-free.dev";

const api = axios.create({
  baseURL: API,
  headers: { "Content-Type": "application/json" },
});

// ==========================================================
// 🔐 AUTH TOKEN HANDLING
// ==========================================================

// ✅ Legacy-compatible token setter (used by Drivers.tsx and others)
export function setAuthToken(token?: string) {
  if (token) {
    localStorage.setItem("admin_token", token);
    api.defaults.headers.common["Authorization"] = `Bearer ${token}`;
  } else {
    localStorage.removeItem("admin_token");
    delete api.defaults.headers.common["Authorization"];
  }
}

// ✅ Auto-attach token from localStorage or sessionStorage
api.interceptors.request.use((config) => {
  const token =
    localStorage.getItem("admin_token") ||
    sessionStorage.getItem("admin_token");
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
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
// 🔧 Always normalize to an array so UI never crashes on .map()
export const fetchDrivers = async (): Promise<Array<{id:string; name?:string; email?:string}>> => {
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
// Always normalize to an array so UI never crashes on .map()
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


// ==========================================================
// 📊 REPORTS
// ==========================================================
export const fetchReports = () => api.get("/admin/analytics");

// ==========================================================
// 👤 USERS
// ==========================================================
// Always normalize to an array so UI never crashes on .map()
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

// ✅ Create new alert
export const createAlert = (payload: {
  message: string;
  route_id?: string;
  vehicle_id?: string;
  type?: string;
  target?: "users" | "drivers" | "all";
}) => api.post("/alerts", payload);

// ✅ Delete alert
export const deleteAlert = (id: string) => api.delete(`/alerts/${id}`);

// ✅ Resolve alert
export const resolveAlert = (id: string) => api.patch(`/alerts/${id}/resolve`);

// ==========================================================
// 🧩 DEFAULT EXPORT (optional for convenience)
// ==========================================================
export default api;
