import axios from "axios";

// ==========================================================
// 🌐 BASE API CONFIG
// ==========================================================
//
// Priority:
//   1. VITE_API_BASE (from Vite env: .env, .env.local etc.)
//   2. fallback: http://localhost:5001
//
const rawEnv =
  (import.meta as any)?.env?.VITE_API_BASE &&
  String((import.meta as any).env.VITE_API_BASE).trim();

const DEFAULT_LOCAL = "http://localhost:5001";

const API_BASE = rawEnv && rawEnv.length > 0 ? rawEnv : DEFAULT_LOCAL;
const IS_NGROK = /ngrok/i.test(API_BASE);

console.log("[Admin API] baseURL =", API_BASE);

const api = axios.create({
  baseURL: API_BASE,
  headers: {
    "Content-Type": "application/json",
    ...(IS_NGROK ? { "ngrok-skip-browser-warning": "true" } : {}),
  },
  // Avoid hanging forever on a dead endpoint
  timeout: 15000,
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

api.interceptors.request.use(
  (config) => {
    const token =
      localStorage.getItem("admin_token") ||
      sessionStorage.getItem("admin_token");

    if (token) {
      config.headers = config.headers || {};
      (config.headers as any).Authorization = `Bearer ${token}`;
    }

    // Safe for localhost; required for ngrok
    (config.headers as any)["ngrok-skip-browser-warning"] = "true";

    return config;
  },
  (error) => Promise.reject(error)
);

// Optional: simple response logger, helps debugging slow calls
api.interceptors.response.use(
  (response) => response,
  (error) => {
    console.error(
      "[Admin API error]",
      error?.config?.method?.toUpperCase(),
      error?.config?.url,
      error?.message
    );
    return Promise.reject(error);
  }
);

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

export const resolveAlert = (id: string) =>
  api.patch(`/alerts/${id}/resolve`);

export default api;
