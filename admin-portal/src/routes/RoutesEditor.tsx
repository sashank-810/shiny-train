import React, { useEffect, useMemo, useState } from "react";
import RouteMapEditor from "../components/RouteMapEditor";
import VehicleLayer from "../components/VehicleLayer";

import {
  listRoutes,
  getRoute,
  createRoute,
  updateRoute,
  deleteRoute as apiDeleteRoute,
} from "../services/routes";
import "../styles/route-editor.css";

type DirectionKey = "to" | "fro";
type Stop = {
  stop_id?: string;
  stop_name: string;
  location: { latitude: number; longitude: number };
  sequence?: number;
  [k: string]: any;
};
type RouteDoc = { id: string; route_name: string; directions: { to: Stop[]; fro: Stop[] } };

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
        !["stop_id","id","stop_name","name","lat","lon","lng","sequence","location"].includes(k)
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
const PALETTE = ["#2563eb","#16a34a","#ef4444","#f59e0b","#a855f7","#0891b2","#f43f5e","#22c55e","#0ea5e9","#eab308"];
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

  // load list and overlays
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
  }, []);

  // load selected route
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

  const currentStops = useMemo<Stop[]>(
    () => (model?.directions?.[dir] || []).map((s, i) => ({ ...s, sequence: i })),
    [model, dir]
  );

  const addNewLine = async () => {
    const name = prompt("Enter new line name:", "New Line");
    if (!name) return;
    const created = await createRoute({ route_name: name.trim() });
    const row = { id: created.id, route_name: name.trim() };
    setRoutes((r) => [...r, row]);
    setSelectedId(created.id);
    setModel(emptyRoute(name.trim()));
    setOverlays((o) => [...o, { id: created.id, name: name.trim(), color: colorFor(created.id), to: [], fro: [] }]);
    setDir("to");
  };

  const deleteLine = async () => {
    if (!model?.id) return;
    if (!confirm(`Delete line "${model.route_name}"? This cannot be undone.`)) return;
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
    setModel((m) => ({ ...m, route_name: name.trim() }));
    setRoutes((rs) => rs.map((r) => (r.id === model.id ? { ...r, route_name: name.trim() } : r)));
    setOverlays((os) => os.map((o) => (o.id === model.id ? { ...o, name: name.trim() } : o)));
  };

  const onAddStopAt = (lat: number, lon: number) => {
    const label =
      prompt("Stop name:", `Stop ${currentStops.length + 1}`) ||
      `Stop ${currentStops.length + 1}`;
    const stop: Stop = {
      stop_id: crypto.randomUUID(),
      stop_name: label,
      location: { latitude: lat, longitude: lon },
      sequence: currentStops.length,
    };
    setModel((m) => ({
      ...m,
      directions: { ...m.directions, [dir]: [...(m.directions[dir] || []), stop] },
    }));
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
  const onDeleteStop = (stop_id: string) => {
    setModel((m) => ({
      ...m,
      directions: {
        ...m.directions,
        [dir]: (m.directions[dir] || [])
          .filter((x) => x.stop_id !== stop_id)
          .map((s, i) => ({ ...s, sequence: i })),
      },
    }));
  };
  const moveStop = (stop_id: string, delta: number) => {
    const arr = [...currentStops];
    const i = arr.findIndex((s) => s.stop_id === stop_id);
    if (i < 0) return;
    const j = i + delta;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    const renum = arr.map((s, idx) => ({ ...s, sequence: idx }));
    setModel((m) => ({ ...m, directions: { ...m.directions, [dir]: renum } }));
  };

  const save = async () => {
    if (!model.route_name?.trim()) {
      alert("Route name is required.");
      return;
    }
    setSaving(true);
    try {
      const to = (model.directions.to || []).map((s, i) => ({
        ...s,
        stop_id: s.stop_id || crypto.randomUUID(),
        stop_name: s.stop_name,
        location: { latitude: s.location.latitude, longitude: s.location.longitude },
        sequence: i,
      }));
      const fro = autoReverse
        ? reverseStops(to)
        : (model.directions.fro || []).map((s, i) => ({
            ...s,
            stop_id: s.stop_id || crypto.randomUUID(),
            stop_name: s.stop_name,
            location: { latitude: s.location.latitude, longitude: s.location.longitude },
            sequence: i,
          }));

      await updateRoute(model.id || crypto.randomUUID(), {
        route_name: model.route_name,
        directions: { to, fro },
      });

      setOverlays((os) =>
        os.map((o) =>
          o.id === model.id
            ? { ...o, name: model.route_name, to, fro, color: o.color || colorFor(model.id || model.route_name) }
            : o
        )
      );

      alert("Saved!");
    } catch (e: any) {
      console.error(e);
      alert(e?.response?.data?.error || "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const primaryColor = colorFor(model.id || model.route_name);
  const filteredRoutes = routes.filter((r) =>
    (r.route_name + " " + r.id).toLowerCase().includes(filter.toLowerCase())
  );

  const overlaysForMap = overlays;

  const viewStops = useMemo<Stop[]>(() => {
    if (dir === "to") return (model.directions.to || []).map((s, i) => ({ ...s, sequence: i }));
    if (autoReverse) return reverseStops(model.directions.to || []);
    return (model.directions.fro || []).map((s, i) => ({ ...s, sequence: i }));
  }, [dir, model, autoReverse]);

  const froReadonly = dir === "fro" && autoReverse;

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
              style={{ padding: "6px 8px", border: "1px solid #ddd", borderRadius: 6 }}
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
            <button className="btn" onClick={addNewLine}>+ New Line</button>
          </div>

          <div className="col">
            <label>Direction:</label>
            <div className="seg">
              <button className={`seg-btn ${dir === "to" ? "active" : ""}`} onClick={() => setDir("to")}>to</button>
              <button className={`seg-btn ${dir === "fro" ? "active" : ""}`} onClick={() => setDir("fro")}>fro</button>
            </div>
          </div>

          <div className="col">
            <label style={{ marginRight: 6 }}>Auto-reverse fro</label>
            <input type="checkbox" checked={autoReverse} onChange={(e) => setAutoReverse(e.target.checked)} />
          </div>

          <div className="col grow" />
          <div className="col align-right">
            <button className="btn secondary" onClick={renameLine}>Rename Line</button>
            <button className="btn danger" onClick={deleteLine}>Delete Line</button>
            <button className="btn primary" disabled={saving} onClick={save}>
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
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

          <RouteMapEditor
            stops={viewStops}
            primaryColor={primaryColor}
            overlays={overlaysForMap}
            vehicles={liveVehicles}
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
                      {s.location.latitude.toFixed(5)}, {s.location.longitude.toFixed(5)}
                    </div>
                  </div>
                  <div className="stop-actions">
                    <button className="btn xs" disabled={froReadonly} onClick={() => moveStop(s.stop_id!, -1)}>↑</button>
                    <button className="btn xs" disabled={froReadonly} onClick={() => moveStop(s.stop_id!, +1)}>↓</button>
                    <button className="btn xs" disabled={froReadonly} onClick={() => onRenameStop(s.stop_id!)}>Rename</button>
                    <button className="btn xs danger" disabled={froReadonly} onClick={() => onDeleteStop(s.stop_id!)}>Delete</button>
                  </div>
                </div>
              </li>
            ))}
          </ol>
          <p className="hint">
            Tip: use the map or search box to drop a pin; confirm to add a stop. Click a stop to rename, right-click to delete.
          </p>
        </div>
      </div>
    </div>
  );
}
