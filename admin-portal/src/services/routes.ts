import api from "./admin";

export async function listRoutes() {
  const res = await api.get("/routes");
  return res.data;
}

export async function getRoute(id: string) {
  const res = await api.get(`/routes/${id}`);
  return res.data;
}

export async function createRoute(payload: { route_name: string }) {
  const res = await api.post("/routes", payload); // admin-protected in backend
  return res.data; // { id }
}

export async function updateRoute(id: string, payload: any) {
  const res = await api.put(`/routes/${id}`, payload); // admin-protected
  return res.data;
}

export async function deleteRoute(id: string) {
  const res = await api.delete(`/routes/${id}`); // admin-protected
  return res.data;
}
