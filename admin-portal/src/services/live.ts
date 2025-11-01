// admin-portal/src/services/live.ts
import api from "./admin";

export async function getLiveVehicles(routeId: string) {
  const res = await api.get(`/live/${routeId}`);
  return res.data;
}

export async function updateVehicleCapacity(vehicleId: string, capacity: number) {
  const res = await api.put(`/live/${vehicleId}/capacity`, { capacity });
  return res.data;
}
