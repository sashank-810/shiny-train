// transvahan-user/src/api/client.ts
/**
 * src/api/client.ts
 * FINAL MERGED VERSION ✅ (adds sendDemand + getDriverAssignment + subscribeReservations)
 */
import axios from "axios";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { endpoints } from "./endpoints";
import { API, LoginRequest, LoginResponse } from "./types";
import { Route, Vehicle, NextArrival } from "../types";
import { wsConnect } from "./ws";

const NGROK_BACKEND = "https://derick-unmentionable-overdistantly.ngrok-free.dev";
const LOCAL_API_URL = "http://10.24.240.208:5001";

const API_BASE_URL =
  NGROK_BACKEND && NGROK_BACKEND.trim() !== ""
    ? NGROK_BACKEND
    : (Constants?.expoConfig as any)?.extra?.API_BASE_URL || LOCAL_API_URL;

const WS_URL =
  API_BASE_URL.replace(/^https?:/, API_BASE_URL.startsWith("https") ? "wss:" : "ws:") + "/ws";

const http = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
});

let cachedToken: string | null = null;
export const setToken = (t: string | null) => {
  cachedToken = t;
};

async function resolveToken(): Promise<string | null> {
  if (cachedToken) return cachedToken;
  try {
    const keys = ["auth_token", "token", "accessToken", "jwt"];
    for (const k of keys) {
      const v = await AsyncStorage.getItem(k);
      if (v) {
        cachedToken = v;
        return v;
      }
    }
    const userJson = await AsyncStorage.getItem("auth_user");
    if (userJson) {
      const user = JSON.parse(userJson);
      const t =
        user?.token ||
        user?.authToken ||
        user?.accessToken ||
        user?.jwt ||
        user?.idToken ||
        null;
      if (t) cachedToken = t;
      return t;
    }
  } catch {}
  return null;
}

http.interceptors.request.use(async (config) => {
  try {
    const token = await resolveToken();
    if (token) {
      config.headers = config.headers || {};
      (config.headers as any).Authorization = `Bearer ${token}`;
    }
  } catch {}
  return config;
});

export const apiClient: API & {
  loginDriver?: (body: { email: string; password: string }) => Promise<LoginResponse>;
  sendTelemetry?: (body: any) => Promise<any>;
  updateOccupancy?: (body: any) => Promise<any>;
  controlTrip?: (body: any) => Promise<any>;
  getAlerts?: () => Promise<any[]>;
  subscribeAlerts?: (cb: (alert: any) => void) => void;
  sendDemand?: (body: {
    vehicle_id: string;
    route_id: string;
    direction?: "to" | "fro";
    stop_id?: string | null;
    lat: number;
    lon: number;
    high?: boolean;
    occupancy?: number;
  }) => Promise<any>;
  getDriverAssignment?: () => Promise<any>;
  subscribeReservations?: (cb: (msg: any) => void) => Promise<() => void>;
} = {
  async login(body: LoginRequest) {
    const { data } = await http.post<LoginResponse>(endpoints.login, body);
    if (data?.token) setToken(data.token);
    return data;
  },

  async loginDriver(body) {
    const { data } = await http.post<LoginResponse>("/auth/driver/login", body);
    if (data?.token) setToken(data.token);
    return data;
  },

  async getRoutes() {
    const { data } = await http.get<Route[]>(endpoints.routes);
    return data;
  },

  async getVehicles() {
    const { data } = await http.get<Vehicle[]>(endpoints.vehicles);
    return data;
  },

  async getNextArrivals() {
    const { data } = await http.get<NextArrival[]>(endpoints.nextArrivals);
    return data;
  },

  async subscribeVehicles(cb) {
    console.log("🚘 [WS] Subscribing to vehicles via ws.ts ...");
    const disconnect = await wsConnect((msg) => {
      if (msg.type === "vehicle" || msg.type === "demand_update") cb(msg);
    });
    return disconnect;
  },

  async subscribeAlerts(cb) {
    console.log("🔔 [WS] Subscribing to alerts via ws.ts ...");
    const disconnect = await wsConnect((msg) => {
      if (["alert", "alert_created", "alert_resolved", "alert_deleted"].includes(msg.type)) {
        cb(msg);
      }
    });
    return disconnect;
  },

  // NEW: reservation + heat WebSocket subscription
  async subscribeReservations(cb) {
    console.log("🪑 [WS] Subscribing to reservations via ws.ts ...");
    const disconnect = await wsConnect((msg) => {
      if (msg.type === "reservation_update" || msg.type === "heat_update") {
        cb(msg);
      }
    });
    return disconnect;
  },

  async sendTelemetry(body) {
    const { data } = await http.post("/driver/telemetry", body);
    return data;
  },

  async updateOccupancy(body) {
    const { data } = await http.post("/driver/occupancy", body);
    return data;
  },

  async controlTrip(body) {
    const { data } = await http.post("/driver/trip", body);
    return data;
  },

  async getAlerts() {
    const { data } = await http.get("/alerts");
    return data;
  },

  // ✅ DRIVER → DEMAND SIGNAL
  async sendDemand(body) {
    const { data } = await http.post("/driver/demand", body);
    return data;
  },

  // ✅ DRIVER → fetch active assignment (route_id, vehicle_id, direction)
  async getDriverAssignment() {
    const { data } = await http.get("/driver/assignment");
    return data; // { assignment: {...} }
  },
};

console.log("[API] Using base URL:", API_BASE_URL);
console.log("[WS] Using WebSocket URL:", WS_URL);
export { http };
