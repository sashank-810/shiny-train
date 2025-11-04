import React, { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { listRoutes } from "../services/routes";
import { fetchDrivers, fetchVehicles, setAuthToken } from "../services/admin";
import {
  fetchAssignments,
  createAssignment,
  deleteAssignment,
  Assignment,
  DirectionKey,
} from "../services/assignments";

type RouteOption = { id: string; route_name: string };
type Driver = { id: string; name?: string; email?: string };
type Vehicle = {
  id: string;
  vehicle_id?: string;
  plateNo?: string;
};

const directionLabels: Record<DirectionKey, string> = {
  to: "To (outbound)",
  fro: "Fro (return)",
};

export default function Assignments() {
  const { token } = useAuth();
  const [routes, setRoutes] = useState<RouteOption[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState<{
    route_id: string;
    direction: DirectionKey;
    vehicle_id: string;
    driver_id: string;
  }>({
    route_id: "",
    direction: "to",
    vehicle_id: "",
    driver_id: "",
  });

  useEffect(() => {
    if (token) setAuthToken(token);
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const loadAll = async () => {
    try {
      setLoading(true);
      setError(null);
      const [routeList, driverList, vehicleList, assignmentList] =
        await Promise.all([
          listRoutes(),
          fetchDrivers(),
          fetchVehicles(),
          fetchAssignments(),
        ]);

      const normalizedRoutes: RouteOption[] = (routeList || []).map(
        (r: any) => ({
          id: r.id || r.route_id,
          route_name: r.route_name || r.name || r.line || r.id,
        })
      );

      setRoutes(normalizedRoutes);
      setDrivers(Array.isArray(driverList) ? driverList : []);
      setVehicles(Array.isArray(vehicleList) ? vehicleList : []);
      setAssignments(Array.isArray(assignmentList) ? assignmentList : []);
    } catch (err: any) {
      console.error("Failed to load assignments screen:", err);
      setError(
        err?.response?.data?.error ||
          err?.message ||
          "Failed to load assignments"
      );
      setRoutes([]);
      setDrivers([]);
      setVehicles([]);
      setAssignments([]);
    } finally {
      setLoading(false);
    }
  };

  const reloadAssignments = async () => {
    try {
      const list = await fetchAssignments();
      setAssignments(Array.isArray(list) ? list : []);
    } catch (err: any) {
      console.error("Reload assignments failed:", err);
      setAssignments([]);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.route_id || !form.vehicle_id || !form.driver_id) {
      alert("Please select route, vehicle and driver.");
      return;
    }

    try {
      setSaving(true);
      setError(null);
      await createAssignment(form);
      setForm((prev) => ({ ...prev, vehicle_id: "", driver_id: "" }));
      await reloadAssignments();
    } catch (err: any) {
      console.error("Create assignment failed:", err);
      const msg =
        err?.response?.data?.error ||
        err?.message ||
        "Failed to create assignment";
      alert(msg);
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (
      !window.confirm(
        "Remove this mapping? The driver & vehicle become free for another line."
      )
    ) {
      return;
    }
    try {
      setSaving(true);
      setError(null);
      await deleteAssignment(id);
      await reloadAssignments();
    } catch (err: any) {
      console.error("Delete assignment failed:", err);
      const msg =
        err?.response?.data?.error ||
        err?.message ||
        "Failed to delete assignment";
      alert(msg);
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const routeLabel = (route_id: string) => {
    const r = routes.find((x) => x.id === route_id);
    return r?.route_name || route_id || "—";
  };

  const vehicleLabel = (vehicle_id: string, fallback?: string) => {
    const v = vehicles.find((x) => x.id === vehicle_id);
    return v?.plateNo || v?.vehicle_id || fallback || vehicle_id || "—";
  };

  const driverLabel = (driver_id: string, name?: string, email?: string) => {
    const d = drivers.find((x) => x.id === driver_id);
    const finalName = d?.name || name || "—";
    const finalEmail = d?.email || email || "";
    return finalEmail ? `${finalName} (${finalEmail})` : finalName;
  };

  return (
    <div>
      <h2>Assignments: Route ↔ Vehicle ↔ Driver</h2>

      <div className="card">
        <h3>Create Mapping</h3>
        <p className="muted">
          Each driver can control only one vehicle, each vehicle belongs to one
          driver, and each route-direction can have at most one active vehicle.
        </p>
        <form className="form-row" onSubmit={handleCreate}>
          <select
            value={form.route_id}
            onChange={(e) => setForm({ ...form, route_id: e.target.value })}
          >
            <option value="">Select route</option>
            {routes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.route_name}
              </option>
            ))}
          </select>

          <select
            value={form.direction}
            onChange={(e) =>
              setForm({ ...form, direction: e.target.value as DirectionKey })
            }
          >
            <option value="to">{directionLabels.to}</option>
            <option value="fro">{directionLabels.fro}</option>
          </select>

          <select
            value={form.vehicle_id}
            onChange={(e) => setForm({ ...form, vehicle_id: e.target.value })}
          >
            <option value="">Select vehicle</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {vehicleLabel(v.id, v.plateNo || v.vehicle_id)}
              </option>
            ))}
          </select>

          <select
            value={form.driver_id}
            onChange={(e) => setForm({ ...form, driver_id: e.target.value })}
          >
            <option value="">Select driver</option>
            {drivers.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name || d.email || d.id}
              </option>
            ))}
          </select>

          <button className="btn" type="submit" disabled={saving}>
            {saving ? "Saving…" : "Add Mapping"}
          </button>
        </form>
      </div>

      <div className="card">
        <h3>Current Assignments</h3>
        {error && <p style={{ color: "#b91c1c" }}>Error: {error}</p>}
        {loading ? (
          <p>Loading…</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Route</th>
                <th>Direction</th>
                <th>Vehicle</th>
                <th>Driver</th>
                <th>Status</th>
                <th style={{ width: 120 }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {assignments.length ? (
                assignments.map((a) => (
                  <tr key={a.id}>
                    <td>{routeLabel(a.route_id)}</td>
                    <td>{directionLabels[a.direction]}</td>
                    <td>{vehicleLabel(a.vehicle_id, a.vehicle_plate)}</td>
                    <td>
                      {driverLabel(
                        a.driver_id,
                        a.driver_name,
                        a.driver_email
                      )}
                    </td>
                    <td>{a.active === false ? "Inactive" : "Active"}</td>
                    <td>
                      <button
                        className="btn secondary"
                        type="button"
                        onClick={() => handleDelete(a.id)}
                        disabled={saving}
                      >
                        Unassign
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6}>No assignments defined yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
