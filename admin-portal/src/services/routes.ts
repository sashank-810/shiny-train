import api from "./admin";

// Basic route APIs
export async function listRoutes() {
  const res = await api.get("/routes");
  return res.data;
}
export async function getRoute(id: string) {
  const res = await api.get(`/routes/${id}`);
  return res.data;
}
export async function createRoute(payload: { route_name: string }) {
  const res = await api.post("/routes", payload);
  return res.data; // { id }
}
export async function updateRoute(id: string, payload: any) {
  const res = await api.put(`/routes/${id}`, payload);
  return res.data;
}
export async function deleteRoute(id: string) {
  const res = await api.delete(`/routes/${id}`);
  return res.data;
}

/** Geocode by name/place (OpenStreetMap Nominatim) */
export async function geocodeName(q: string) {
  if (!q || !q.trim()) return [];
  const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
    q
  )}&limit=5&addressdetails=1`;
  const res = await fetch(url, {
    headers: {
      // polite headers, Nominatim allows CORS
      "Accept-Language": "en",
      // Note: browsers set User-Agent; we cannot override it here
    },
  });
  const data = await res.json();
  return (Array.isArray(data) ? data : []).map((x: any) => ({
    display: x.display_name,
    lat: parseFloat(x.lat),
    lon: parseFloat(x.lon),
    bbox: x.boundingbox?.map((n: string) => parseFloat(n)) || null, // [s,n,w,e]
    type: x.type,
  }));
}
