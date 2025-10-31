import React, { useEffect, useState } from "react";
import { fetchDrivers, createDriver, deleteDriver, updateDriver, setAuthToken } from "../services/admin";
import { useAuth } from "../context/AuthContext";

type Driver = { id: string; name?: string; email?: string };

export default function Drivers() {
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { token } = useAuth();

  useEffect(() => {
    if (token) setAuthToken(token);
    load();
    // eslint-disable-next-line
  }, [token]);

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const list = await fetchDrivers(); // ✅ now returns an array
      setDrivers(Array.isArray(list) ? list : []);
    } catch (err: any) {
      console.error(err);
      setDrivers([]);
      setError(err?.response?.data?.error || err?.message || "Failed to fetch drivers");
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async () => {
    if (!form.name || !form.email || !form.password) return alert("Fill all fields");
    try {
      setLoading(true);
      await createDriver(form);
      setForm({ name: "", email: "", password: "" });
      await load();
    } catch (err: any) {
      alert(err?.response?.data?.error || "Create failed");
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete driver?")) return;
    try {
      setLoading(true);
      await deleteDriver(id);
      await load();
    } catch (err: any) {
      alert(err?.response?.data?.error || "Delete failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <h2>Manage Drivers</h2>

      <div className="card form-row">
        <input
          placeholder="Name"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
        <input
          placeholder="Email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
        />
        <input
          placeholder="Password"
          type="password"          // 🔒 was plain input; keep features but safer UX
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
        />
        <button className="btn" onClick={handleCreate} disabled={loading}>
          Add Driver
        </button>
      </div>

      <div className="card">
        <h3>Drivers</h3>
        {error && <p style={{ color: "#ef4444" }}>Error: {error}</p>}
        {loading ? (
          <p>Loading…</p>
        ) : (
          <table className="table">
            <thead>
              <tr><th>Name</th><th>Email</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {(drivers || []).map((d) => (
                <tr key={d.id || d.email}>
                  <td>{d.name ?? "—"}</td>
                  <td>{d.email ?? "—"}</td>
                  <td>
                    <button className="btn" onClick={() => handleDelete(d.id)}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
              {!drivers?.length && !error && (
                <tr><td colSpan={3}>No drivers found.</td></tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
