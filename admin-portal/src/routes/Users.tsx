import React, { useEffect, useState } from "react";
import { fetchUsers } from "../services/admin";

type User = {
  id?: string;
  uid?: string;
  name?: string;
  email?: string;
  role?: string;
  createdAt?: string | number;
};

function formatDate(v?: string | number) {
  if (!v) return "—";
  try {
    const d = typeof v === "number" ? new Date(v) : new Date(String(v));
    return isNaN(d.getTime()) ? "—" : d.toLocaleString();
  } catch {
    return "—";
  }
}

export default function Users() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        setError(null);
        const list = await fetchUsers(); // now normalized to array
        // Coerce to simple display model
        const arr: User[] = (Array.isArray(list) ? list : []).map((u: any) => ({
          id: u.id ?? u.uid ?? u.userId ?? u._id ?? undefined,
          uid: u.uid ?? u.id,
          name: u.name ?? u.displayName ?? "—",
          email: u.email ?? u.emailAddress ?? "—",
          role: (u.role || u.userRole || u.type || "user") + "",
          createdAt: u.createdAt ?? u.created_at ?? u.metadata?.creationTime,
        }));
        setUsers(arr);
      } catch (err: any) {
        console.error("Failed to fetch users:", err);
        setUsers([]);
        setError(err?.response?.data?.error || err?.message || "Failed to fetch users");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div>
      <h2>Users</h2>
      <div className="card">
        {error && <p style={{ color: "#ef4444" }}>Error: {error}</p>}
        {loading ? (
          <p>Loading…</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>User ID</th>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Created</th>
              </tr>
            </thead>
            <tbody>
              {(users || []).map((u) => (
                <tr key={u.id || u.uid || u.email}>
                  <td>{u.id ?? u.uid ?? "—"}</td>
                  <td>{u.name ?? "—"}</td>
                  <td>{u.email ?? "—"}</td>
                  <td>{(u.role || "user").toString()}</td>
                  <td>{formatDate(u.createdAt)}</td>
                </tr>
              ))}
              {!users?.length && !error && (
                <tr>
                  <td colSpan={5}>No users found.</td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
