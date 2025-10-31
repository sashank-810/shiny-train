import React, { useEffect, useMemo, useState } from "react";
import RouteMapEditor from "../components/RouteMapEditor";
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
};

type RouteDoc = {
  id: string;
  route_name: string;
  directions: { to: Stop[]; fro: Stop[] };
};

function emptyRoute(name = "New Line"): RouteDoc {
  return {
    id: "",
    route_name: name,
    directions: { to: [], fro: [] },
  };
}

export default function RoutesEditor() {
  const [routes, setRoutes] = useState<{ id: string; route_name: string }[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [model, setModel] = useState<RouteDoc>(emptyRoute());
  const [dir, setDir] = useState<DirectionKey>("to");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const currentStops = useMemo<Stop[]>(
    () => (model?.directions?.[dir] || []).map((s, i) => ({ ...s, sequence: i })),
    [model, dir]
  );

  // Load list
  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const data = await listRoutes();
        setRoutes(data.map((r: any) => ({ id: r.id, route_name: r.route_name || r.id })));
        if (data.length && !selectedId) {
          setSelectedId(data[0].id);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // Load one
  useEffect(() => {
    if (!selectedId) return;
    (async () => {
      setLoading(true);
      try {
        const full = await getRoute(selectedId);
        const merged: RouteDoc = {
          id: full.id,
          route_name: full.route_name || full.id,
          directions: {
            to: (full.directions?.to || []).map((s: any, i: number) => ({
              stop_id: s.stop_id || s.id || `${full.id}-to-${i}`,
              stop_name: s.stop_name || s.name || `Stop ${i + 1}`,
              location: {
                latitude: s.lat ?? s.location?.latitude ?? 0,
                longitude: s.lon ?? s.lng ?? s.location?.longitude ?? 0,
              },
              sequence: i,
            })),
            fro: (full.directions?.fro || []).map((s: any, i: number) => ({
              stop_id: s.stop_id || s.id || `${full.id}-fro-${i}`,
              stop_name: s.stop_name || s.name || `Stop ${i + 1}`,
              location: {
                latitude: s.lat ?? s.location?.latitude ?? 0,
                longitude: s.lon ?? s.lng ?? s.location?.longitude ?? 0,
              },
              sequence: i,
            })),
          },
        };
        setModel(merged);
      } finally {
        setLoading(false);
      }
    })();
  }, [selectedId]);

  const addNewLine = async () => {
    const name = prompt("Enter new line name:", "New Line");
    if (!name) return;
    const created = await createRoute({ route_name: name });
    setRoutes((r) => [...r, { id: created.id, route_name: name }]);
    setSelectedId(created.id);
  };

  const deleteLine = async () => {
    if (!model?.id) return;
    if (!confirm(`Delete line "${model.route_name}"? This cannot be undone.`)) return;
    await apiDeleteRoute(model.id);
    setRoutes((r) => r.filter((x) => x.id !== model.id));
    setModel(emptyRoute());
    setSelectedId(routes[0]?.id || "");
  };

  const renameLine = async () => {
    const name = prompt("Rename line:", model.route_name);
    if (!name || !name.trim()) return;
    setModel((m) => ({ ...m, route_name: name.trim() }));
  };

  const onAddStopAt = (lat: number, lon: number) => {
    const label = prompt("Stop name:", `Stop ${currentStops.length + 1}`) || `Stop ${currentStops.length + 1}`;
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
  };

  const onMarkerMove = (stop_id: string, lat: number, lon: number) => {
    setModel((m) => ({
      ...m,
      directions: {
        ...m.directions,
        [dir]: (m.directions[dir] || []).map((s) =>
          s.stop_id === stop_id
            ? { ...s, location: { latitude: lat, longitude: lon } }
            : s
        ),
      },
    }));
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
        [dir]: (m.directions[dir] || []).filter((x) => x.stop_id !== stop_id).map((s, i) => ({ ...s, sequence: i })),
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
      // PUT the entire route doc (name + directions)
      const payload = {
        route_name: model.route_name,
        directions: {
          to: (model.directions.to || []).map((s, i) => ({
            stop_id: s.stop_id || crypto.randomUUID(),
            stop_name: s.stop_name,
            location: { latitude: s.location.latitude, longitude: s.location.longitude },
            sequence: i,
          })),
          fro: (model.directions.fro || []).map((s, i) => ({
            stop_id: s.stop_id || crypto.randomUUID(),
            stop_name: s.stop_name,
            location: { latitude: s.location.latitude, longitude: s.location.longitude },
            sequence: i,
          })),
        },
      };

      if (!model.id) {
        // If someone loaded empty model and renamed it → treat as create
        const created = await createRoute({ route_name: payload.route_name });
        await updateRoute(created.id, payload);
        setSelectedId(created.id);
        setRoutes((r) => [...r, { id: created.id, route_name: payload.route_name }]);
        setModel((m) => ({ ...m, id: created.id }));
      } else {
        await updateRoute(model.id, payload);
        setRoutes((r) => r.map((x) => (x.id === model.id ? { ...x, route_name: payload.route_name } : x)));
      }
      alert("Saved!");
    } catch (e: any) {
      console.error(e);
      alert(e?.response?.data?.error || "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="route-editor">
      <div className="re-header">
        <div className="row">
          <div className="col">
            <label>Line:</label>
            <select
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
            >
              {routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.route_name}
                </option>
              ))}
            </select>
            <button className="btn" onClick={addNewLine}>+ New Line</button>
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
          <RouteMapEditor
            stops={currentStops}
            onMapClick={onAddStopAt}
            onMarkerMove={onMarkerMove}
            onRenameStop={onRenameStop}
            onDeleteStop={onDeleteStop}
            loading={loading}
          />
        </div>
        <div className="list-col">
          <h3>{model.route_name} — {dir.toUpperCase()}</h3>
          <ol className="stops">
            {currentStops.map((s) => (
              <li key={s.stop_id}>
                <div className="stop-row">
                  <div className="stop-main">
                    <div className="stop-name">{s.stop_name}</div>
                    <div className="stop-sub">
                      {s.location.latitude.toFixed(5)}, {s.location.longitude.toFixed(5)}
                    </div>
                  </div>
                  <div className="stop-actions">
                    <button className="btn xs" onClick={() => moveStop(s.stop_id!, -1)}>↑</button>
                    <button className="btn xs" onClick={() => moveStop(s.stop_id!, +1)}>↓</button>
                    <button className="btn xs" onClick={() => onRenameStop(s.stop_id!)}>Rename</button>
                    <button className="btn xs danger" onClick={() => onDeleteStop(s.stop_id!)}>Delete</button>
                  </div>
                </div>
              </li>
            ))}
          </ol>
          <p className="hint">Tip: click on the map to add a stop; drag markers to reposition.</p>
        </div>
      </div>
    </div>
  );
}
