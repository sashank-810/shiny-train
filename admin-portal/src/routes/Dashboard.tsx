// admin-portal/src/routes/Dashboard.tsx
import React, { useEffect, useState } from "react";
import { fetchReports } from "../services/admin";

type Stats = {
  peakUsage?: string;
  activeDrivers?: number;
  totalUsers?: number;
};

export default function Dashboard() {
  const [stats, setStats] = useState<Stats>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        setLoading(true);
        setError(null);

        const res = await fetchReports();
        if (cancelled) return;

        const data = res?.data || {};
        setStats({
          peakUsage: data.peakUsage,
          activeDrivers: data.activeDrivers,
          totalUsers: data.totalUsers,
        });
      } catch (err: any) {
        if (cancelled) return;
        console.error("Dashboard /admin/analytics failed:", err);
        setError(
          err?.response?.data?.error ||
            err?.message ||
            "Failed to load dashboard stats."
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div>
      <h2>Overview</h2>

      {loading && <p>Loading latest stats…</p>}
      {error && (
        <p style={{ color: "#b91c1c", fontSize: 13 }}>
          {error} (analytics)
        </p>
      )}

      <div className="grid">
        <div className="card">
          <h3>Peak Usage</h3>
          <p>{stats.peakUsage ?? "—"}</p>
        </div>
        <div className="card">
          <h3>Active Drivers</h3>
          <p>{stats.activeDrivers ?? "—"}</p>
        </div>
        <div className="card">
          <h3>Total Users</h3>
          <p>{stats.totalUsers ?? "—"}</p>
        </div>
      </div>
    </div>
  );
}
