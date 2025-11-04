// admin-portal/src/routes/RoutesEditor.tsx
import React, { useEffect, useMemo, useState } from "react";
import RouteMapEditor from "../components/RouteMapEditor";
import VehicleLayer from "../components/VehicleLayer";
import DemandLayer from "../components/DemandLayer";

import {
  listRoutes,
  getRoute,
  createRoute,
  updateRoute,
  deleteRoute as apiDeleteRoute,
  deleteStop as apiDeleteStop,
  addStop as apiAddStop,
  updateStop as apiUpdateStop,
} from "../services/routes";
import { fetchAssignments, Assignment } from "../services/assignments";
import { fetchVehicles } from "../services/admin";
import "../styles/route-editor.css";

type DirectionKey = "to" | "fro";
type Stop = {
  stop_id?: string;
  stop_name: string;
  location: { latitude: number; longitude: number };
  sequence?: number;
  [k: string]: any;
};
type RouteDoc = {
  id: string;
  route_name: string;
  directions: { to: Stop[]; fro: Stop[] };
};

type AssignmentStatus = {
  route_id: string;
  direction: DirectionKey;
  vehicle_id?: string;
  vehicle_plate?: string;
  driver_id?: string;
  driver_name?: string;
  driver_email?: string;
  status?: string;
  occupancy?: number;
  capacity?: number;
  lat?: number;
  lon?: number;
};

function emptyRoute(name = "New Line"): RouteDoc {
  return { id: "", route_name: name, directions: { to: [], fro: [] } };
}

function toStops(arr: any[], idPrefix: string): Stop[] {
  return (arr || []).map((s: any, i: number) => ({
    stop_id: s.stop_id || s.id || `${idPrefix}-${i}`,
    stop_name: s.stop_name || s.name || `Stop ${i + 1}`,
    location: {
      latitude: Number(s.lat ?? s.location?.latitude ?? 0),
      longitude: Number(s.lon ?? s.lng ?? s.location?.longitude ?? 0),
    },
    sequence: Number.isFinite(s.sequence) ? Number(s.sequence) : i,
    ...Object.fromEntries(
      Object.entries(s || {}).filter(([k]) =>
        ![
          "stop_id",
          "id",
          "stop_name",
          "name",
          "lat",
          "lon",
          "lng",
          "sequence",
          "location",
        ].includes(k)
      )
    ),
  }));
}

function normalize(full: any): RouteDoc {
  const id = String(full.id ?? "");
  const name = full.route_name || full.line || full.routeName || id || "Route";
  const to = toStops(full?.directions?.to || [], `${id}-to`);
  const fro = toStops(full?.directions?.fro || [], `${id}-fro`);
  return { id, route_name: name, directions: { to, fro } };
}

const PALETTE = [
  "#2563eb",
  "#16a34a",
  "#ef4444",
  "#f59e0b",
  "#a855f7",
  "#0891b2",
  "#f43f5e",
  "#22c55e",
  "#0ea5e9",
  "#eab308",
];
function colorFor(key: string) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
function reverseStops(stops: Stop[]): Stop[] {
  const rev = [...stops].reverse();
  return rev.map((s, i) => ({ ...s, sequence: i }));
}

export default function RoutesEditor() {
  const [routes, setRoutes] = useState<{ id: string; route_name: string }[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [model, setModel] = useState<RouteDoc>(emptyRoute());
  const [dir, setDir] = useState<DirectionKey>("to");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [autoReverse, setAutoReverse] = useState(true);
  const [filter, setFilter] = useState("");

  const [overlays, setOverlays] = useState<
    { id: string; name: string; color: string; to: Stop[]; fro: Stop[] }[]
  >([]);

  const [liveVehicles, setLiveVehicles] = useState<any[]>([]);
  const [demandPoints, setDemandPoints] = useState<any[]>([]);

  // assignment status for current route + direction
  const [assignStatus, setAssignStatus] = useState<AssignmentStatus | null>(
    null
  );
  const [assignLoading, setAssignLoading] = useState(false);
  const [assignError, setAssignError] = useState<string | null>(null);

  // ---------------------- load list and overlays ----------------------
  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const list = await listRoutes();
        const arr = Array.isArray(list) ? list : [];
        const rows = arr.map((r: any) => ({
          id: String(r.id || r.route_id),
          route_name: r.route_name || r.line || r.route_id || "Route",
        }));
        setRoutes(rows);
        if (rows.length && !selectedId) setSelectedId(rows[0].id);

        const details = await Promise.all(
          rows.map(async (r) => {
            try {
              const full = await getRoute(r.id);
              const n = normalize(full);
              return {
                id: n.id,
                name: n.route_name,
                color: colorFor(n.id || n.route_name),
                to: n.directions.to,
                fro: n.directions.fro,
              };
            } catch {
              return null;
            }
          })
        );
        setOverlays(details.filter(Boolean) as any[]);
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------------- load selected route ----------------------
  useEffect(() => {
    if (!selectedId) return;
    (async () => {
      setLoading(true);
      try {
        const full = await getRoute(selectedId);
        setModel(normalize(full));
      } finally {
        setLoading(false);
      }
    })();
  }, [selectedId]);

  // ---------------------- load assignment status for selected route+dir ----------------------
  useEffect(() => {
    if (!selectedId) {
      setAssignStatus(null);
      setAssignError(null);
      return;
    }

    let cancelled = false;

    (async () => {
      try {
        setAssignLoading(true);
        setAssignError(null);

        const [assignments, vehicles] = await Promise.all([
          fetchAssignments({ route_id: selectedId, includeInactive: true }),
          fetchVehicles(),
        ]);

        if (cancelled) return;

        const list: Assignment[] = Array.isArray(assignments) ? assignments : [];
        const active = list.find(
          (a) =>
            a.route_id === selectedId &&
            (a.direction as DirectionKey) === dir &&
            a.active !== false
        );

        if (!active) {
          setAssignStatus(null);
          return;
        }

        const vList = Array.isArray(vehicles) ? vehicles : [];
        const veh = vList.find((vv: any) => vv.id === active.vehicle_id);

        const status: AssignmentStatus = {
          route_id: active.route_id,
          direction: active.direction as DirectionKey,
          vehicle_id: active.vehicle_id,
          vehicle_plate:
            (active as any).vehicle_plate ||
            veh?.plateNo ||
            veh?.vehicle_id ||
            active.vehicle_id,
          driver_id: active.driver_id,
          driver_name: (active as any).driver_name,
          driver_email: (active as any).driver_email,
          status: veh?.status,
          occupancy:
            typeof veh?.occupancy === "number" ? veh.occupancy : undefined,
          capacity:
            typeof veh?.capacity === "number" ? veh.capacity : undefined,
          lat:
            veh?.location?.lat ??
            veh?.location?.latitude ??
            undefined,
          lon:
            veh?.location?.lon ??
            veh?.location?.lng ??
            veh?.location?.longitude ??
            undefined,
        };

        setAssignStatus(status);
      } catch (err: any) {
        if (cancelled) return;
        console.error("Assignment status fetch error:", err);
        setAssignStatus(null);
        setAssignError(
          err?.response?.data?.error ||
            err?.message ||
            "Failed to load assignment status"
        );
      } finally {
        if (!cancelled) setAssignLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedId, dir]);

  const currentStops = useMemo<Stop[]>(
    () =>
      (model?.directions?.[dir] || []).map((s, i) => ({
        ...s,
        sequence: i,
      })),
    [model, dir]
  );

  // ---------------------- line management ----------------------
  const addNewLine = async () => {
    const name = prompt("Enter new line name:", "New Line");
    if (!name) return;
    const trimmed = name.trim();
    const created = await createRoute({ route_name: trimmed });

    const row = { id: created.id, route_name: trimmed };
    setRoutes((r) => [...r, row]);
    setSelectedId(created.id);

    // ensure model has the Firestore id
    setModel({
      id: created.id,
      route_name: trimmed,
      directions: { to: [], fro: [] },
    });

    setOverlays((o) => [
      ...o,
      {
        id: created.id,
        name: trimmed,
        color: colorFor(created.id),
        to: [],
        fro: [],
      },
    ]);
    setDir("to");
  };

  const deleteLine = async () => {
    if (!model?.id) return;
    if (!confirm(`Delete line "${model.route_name}"? This cannot be undone.`))
      return;
    await apiDeleteRoute(model.id);
    const next = routes.filter((x) => x.id !== model.id);
    setRoutes(next);
    setOverlays((o) => o.filter((x) => x.id !== model.id));
    setModel(emptyRoute());
    setSelectedId(next[0]?.id || "");
  };

  const renameLine = async () => {
    const name = prompt("Rename line:", model.route_name);
    if (!name || !name.trim()) return;
    const trimmed = name.trim();
    setModel((m) => ({ ...m, route_name: trimmed }));
    setRoutes((rs) =>
      rs.map((r) => (r.id === model.id ? { ...r, route_name: trimmed } : r))
    );
    setOverlays((os) =>
      os.map((o) => (o.id === model.id ? { ...o, name: trimmed } : o))
    );
  };

  // ---------------------- stop operations ----------------------
  const onAddStopAt = (lat: number, lon: number) => {
    const label =
      prompt("Stop name:", `Stop ${currentStops.length + 1}`) ||
      `Stop ${currentStops.length + 1}`;

    if (!label) return;

    // If somehow we don't have an id yet, keep local until first save
    if (!model.id) {
      const stop: Stop = {
        stop_id: crypto.randomUUID(),
        stop_name: label,
        location: { latitude: lat, longitude: lon },
        sequence: currentStops.length,
      };
      setModel((m) => ({
        ...m,
        directions: {
          ...m.directions,
          [dir]: [...(m.directions[dir] || []), stop],
        },
      }));
      return;
    }

    (async () => {
      try {
        const created = await apiAddStop(model.id, {
          direction: dir,
          stop_name: label,
          latitude: lat,
          longitude: lon,
        });

        const normalized: Stop = {
          stop_id: created.stop_id || created.id || crypto.randomUUID(),
          stop_name: created.stop_name || label,
          location: {
            latitude: created.location?.latitude ?? created.lat ?? lat,
            longitude:
              created.location?.longitude ??
              created.lon ??
              created.lng ??
              lon,
          },
          sequence:
            typeof created.sequence === "number"
              ? created.sequence
              : currentStops.length,
          ...created,
        };

        setModel((m) => ({
          ...m,
          directions: {
            ...m.directions,
            [dir]: [...(m.directions[dir] || []), normalized],
          },
        }));
      } catch (err: any) {
        console.error("Add stop error:", err);
        alert(err?.response?.data?.error || "Failed to add stop");
      }
    })();
  };

  const onMarkerMove = (_stop_id: string, _lat: number, _lon: number) => {
    // Kept for compatibility; not used (stops are non-draggable)
  };

  const onRenameStop = (stop_id: string) => {
    const s = currentStops.find((x) => x.stop_id === stop_id);
    if (!s) return;
    const name = prompt("Edit stop name:", s.stop_name);
    if (name == null) return;
    setModel((m) => ({
      ...m,
      directions: {
        ...m.directions,
        [dir]: (m.directions[dir] || []).map((x) =>
          x.stop_id === stop_id ? { ...x, stop_name: name } : x
        ),
      },
    }));
  };

  // delete stop: backend first, then local state
  const onDeleteStop = (stop_id: string) => {
    (async () => {
      if (!model?.id) return;

      const s = currentStops.find((x) => x.stop_id === stop_id);
      const label = s?.stop_name || "this stop";
      const confirmMsg = `Delete "${label}" from ${dir.toUpperCase()}? This cannot be undone.`;
      if (!window.confirm(confirmMsg)) return;

      try {
        await apiDeleteStop(model.id, stop_id, dir);
      } catch (err: any) {
        console.error("Delete stop error:", err);
        alert(
          err?.response?.data?.error || "Failed to delete stop on server"
        );
        return;
      }

      setModel((m) => ({
        ...m,
        directions: {
          ...m.directions,
          [dir]: (m.directions[dir] || [])
            .filter((x) => x.stop_id !== stop_id)
            .map((s, i) => ({ ...s, sequence: i })),
        },
      }));
    })();
  };

  /**
   * ✅ Move stop up/down and persist order
   */
  const moveStop = (stop_id: string, delta: number) => {
    const arr = [...currentStops];
    const i = arr.findIndex((s) => s.stop_id === stop_id);
    if (i < 0) return;
    const j = i + delta;
    if (j < 0 || j >= arr.length) return;

    [arr[i], arr[j]] = [arr[j], arr[i]];
    const renum = arr.map((s, idx) => ({ ...s, sequence: idx }));

    setModel((m) => ({
      ...m,
      directions: { ...m.directions, [dir]: renum },
    }));

    if (!model.id) return;

    (async () => {
      try {
        await apiUpdateStop(model.id, stop_id, {
          direction: dir,
          sequence: j,
        });
      } catch (err) {
        console.error("Reorder stop error:", err);
      }
    })();
  };

  // ---------------------- save to backend ----------------------
  const save = async () => {
    if (!model.route_name?.trim()) {
      alert("Route name is required.");
      return;
    }

    const routeId = model.id || selectedId;
       if (!routeId) {
      alert("Missing route id; cannot save.");
      return;
    }

    setSaving(true);
    try {
      const to = (model.directions.to || []).map((s, i) => ({
        ...s,
        stop_id: s.stop_id || crypto.randomUUID(),
        stop_name: s.stop_name,
        location: {
          latitude: s.location.latitude,
          longitude: s.location.longitude,
        },
        sequence: i,
      }));
      const fro = autoReverse
        ? reverseStops(to)
        : (model.directions.fro || []).map((s, i) => ({
            ...s,
            stop_id: s.stop_id || crypto.randomUUID(),
            stop_name: s.stop_name,
            location: {
              latitude: s.location.latitude,
              longitude: s.location.longitude,
            },
            sequence: i,
          }));

      await updateRoute(routeId, {
        route_name: model.route_name,
        directions: { to, fro },
      });

      setOverlays((os) =>
        os.map((o) =>
          o.id === routeId
            ? {
                ...o,
                id: routeId,
                name: model.route_name,
                to,
                fro,
                color: o.color || colorFor(routeId || model.route_name),
              }
            : o
        )
      );

      setModel((m) => ({ ...m, id: routeId }));

      alert("Saved!");
    } catch (e: any) {
      console.error(e);
      alert(e?.response?.data?.error || "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  // ---------------------- derived view data ----------------------
  const primaryColor = colorFor(model.id || model.route_name);
  const filteredRoutes = routes.filter((r) =>
    (r.route_name + " " + r.id).toLowerCase().includes(filter.toLowerCase())
  );

  const overlaysForMap = overlays;

  const viewStops = useMemo<Stop[]>(() => {
    if (dir === "to")
      return (model.directions.to || []).map((s, i) => ({
        ...s,
        sequence: i,
      }));
    if (autoReverse) return reverseStops(model.directions.to || []);
    return (model.directions.fro || []).map((s, i) => ({
      ...s,
      sequence: i,
    }));
  }, [dir, model, autoReverse]);

  const froReadonly = dir === "fro" && autoReverse;

  // ---------------------- render ----------------------
  return (
    <div className="route-editor">
      <div className="re-header">
        <div className="row" style={{ gap: 10 }}>
          <div className="col">
            <label>Line:</label>
            <input
              placeholder="Search lines…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              style={{
                padding: "6px 8px",
                border: "1px solid #ddd",
                borderRadius: 6,
              }}
            />
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              style={{ marginLeft: 8 }}
            >
              {filteredRoutes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.route_name} ({r.id})
                </option>
              ))}
            </select>
            <button className="btn" onClick={addNewLine}>
              + New Line
            </button>
          </div>

          <div className="col">
            <label>Direction:</label>
            <div className="seg">
              <button
                className={`seg-btn ${dir === "to" ? "active" : ""}`}
                onClick={() => setDir("to")}
              >
                to
              </button>
              <button
                className={`seg-btn ${dir === "fro" ? "active" : ""}`}
                onClick={() => setDir("fro")}
              >
                fro
              </button>
            </div>
          </div>

          <div className="col">
            <label style={{ marginRight: 6 }}>Auto-reverse fro</label>
            <input
              type="checkbox"
              checked={autoReverse}
              onChange={(e) => setAutoReverse(e.target.checked)}
            />
          </div>

          <div className="col grow" />
          <div className="col align-right">
            <button className="btn secondary" onClick={renameLine}>
              Rename Line
            </button>
            <button className="btn danger" onClick={deleteLine}>
              Delete Line
            </button>
            <button className="btn primary" disabled={saving} onClick={save}>
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </div>

        {/* assignment summary banner */}
        <div
          className="assignment-banner"
          style={{
            marginTop: 8,
            padding: "8px 10px",
            borderRadius: 8,
            background: "#f1f5f9",
            fontSize: 13,
          }}
        >
          <strong>Assignment ({dir.toUpperCase()}): </strong>
          {assignLoading ? (
            <span>Loading…</span>
          ) : assignError ? (
            <span style={{ color: "#b91c1c" }}>Error: {assignError}</span>
          ) : !assignStatus ? (
            <span>No active vehicle assigned for this direction.</span>
          ) : (
            <span>
              Vehicle:{" "}
              <b>
                {assignStatus.vehicle_plate || assignStatus.vehicle_id || "—"}
              </b>{" "}
              | Driver ID: <b>{assignStatus.driver_id || "—"}</b>{" "}
              {assignStatus.driver_name
                ? `(${assignStatus.driver_name}${
                    assignStatus.driver_email
                      ? ` · ${assignStatus.driver_email}`
                      : ""
                  })`
                : ""}
              {"  | "}
              Status:{" "}
              <b>
                {(assignStatus.status || "unknown").toUpperCase()}
              </b>
              {typeof assignStatus.occupancy === "number" &&
                typeof assignStatus.capacity === "number" && (
                  <>
                    {" "}
                    · Occupancy:{" "}
                    <b>
                      {assignStatus.occupancy}/{assignStatus.capacity}
                    </b>
                  </>
                )}
              {typeof assignStatus.lat === "number" &&
                typeof assignStatus.lon === "number" && (
                  <>
                    {" "}
                    · Location:{" "}
                    <span>
                      {assignStatus.lat.toFixed(5)},{" "}
                      {assignStatus.lon.toFixed(5)}
                    </span>
                  </>
                )}
            </span>
          )}
        </div>
      </div>

      <div className="re-body">
        <div className="map-col">
          {/* Live vehicles for selected line+direction */}
          <VehicleLayer
            routeId={selectedId}
            direction={dir}
            onData={(rows) => setLiveVehicles(rows)}
          />

          {/* High-demand points for selected line+direction */}
          <DemandLayer
            routeId={selectedId}
            direction={dir}
            onData={(points) => setDemandPoints(points)}
          />

          <RouteMapEditor
            stops={viewStops}
            primaryColor={primaryColor}
            overlays={overlaysForMap}
            vehicles={liveVehicles}
            demands={demandPoints}
            onMapClick={froReadonly ? () => {} : onAddStopAt}
            onMarkerMove={froReadonly ? () => {} : onMarkerMove}
            onRenameStop={froReadonly ? () => {} : onRenameStop}
            onDeleteStop={froReadonly ? () => {} : onDeleteStop}
            loading={loading}
          />
          {froReadonly && (
            <div className="map-loading" style={{ left: 10 }}>
              fro is auto-reversed from to (toggle off to edit)
            </div>
          )}
        </div>

        <div className="list-col">
          <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span
              style={{
                width: 12,
                height: 12,
                borderRadius: 3,
                background: primaryColor,
                display: "inline-block",
              }}
            />
            {model.route_name} — {dir.toUpperCase()}
          </h3>
          <ol className="stops">
            {viewStops.map((s) => (
              <li key={s.stop_id}>
                <div className="stop-row">
                  <div className="stop-main">
                    <div className="stop-name">{s.stop_name}</div>
                    <div className="stop-sub">
                      {s.location.latitude.toFixed(5)},{" "}
                      {s.location.longitude.toFixed(5)}
                    </div>
                  </div>
                  <div className="stop-actions">
                    <button
                      className="btn xs"
                      disabled={froReadonly}
                      onClick={() => moveStop(s.stop_id!, -1)}
                    >
                      ↑
                    </button>
                    <button
                      className="btn xs"
                      disabled={froReadonly}
                      onClick={() => moveStop(s.stop_id!, +1)}
                    >
                      ↓
                    </button>
                    <button
                      className="btn xs"
                      disabled={froReadonly}
                      onClick={() => onRenameStop(s.stop_id!)}
                    >
                      Rename
                    </button>
                    <button
                      className="btn xs danger"
                      disabled={froReadonly}
                      onClick={() => onDeleteStop(s.stop_id!)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ol>
          <p className="hint">
            Tip: use the map or search box to drop a pin; confirm to add a stop.
            Click a stop to rename, right-click to delete.
          </p>
        </div>
      </div>
    </div>
  );
}
