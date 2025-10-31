import React, { useEffect, useState } from "react";
import { fetchVehicles } from "../services/admin";

type Vehicle = {
  id: string;
  vehicle_id?: string;
  plateNo?: string;
  status?: string;
  occupancy?: number;
  capacity?: number;
};

export default function Vehicles() {
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        setError(null);
        const list = await fetchVehicles(); // now normalized to array
        setVehicles(Array.isArray(list) ? list : []);
      } catch (err: any) {
        console.error("Failed to fetch vehicles:", err);
        setVehicles([]);
        setError(err?.response?.data?.error || err?.message || "Failed to fetch vehicles");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div>
      <h2>Vehicles</h2>
      <div className="card">
        {error && <p style={{ color: "#ef4444" }}>Error: {error}</p>}
        {loading ? (
          <p>Loading…</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Plate</th>
                <th>Status</th>
                <th>Occupancy</th>
                <th>Capacity</th>
              </tr>
            </thead>
            <tbody>
              {(vehicles || []).map((v) => (
                <tr key={v.id}>
                  <td>{v.id}</td>
                  <td>{v.vehicle_id ?? v.plateNo ?? "—"}</td>
                  <td>{v.status ?? "—"}</td>
                  <td>{typeof v.occupancy === "number" ? v.occupancy : "—"}</td>
                  <td>{typeof v.capacity === "number" ? v.capacity : "—"}</td>
                </tr>
              ))}
              {!vehicles?.length && !error && (
                <tr>
                  <td colSpan={5}>No vehicles found.</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
