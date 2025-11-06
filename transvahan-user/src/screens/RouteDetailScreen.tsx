// transvahan-user/src/screens/RouteDetailScreen.tsx
import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
} from "react-native";
import MapView, { Marker, Polyline } from "react-native-maps";
import { apiClient as client, http } from "../api/client";
import BusMarker from "../components/BusMarker";

type LatLng = { latitude: number; longitude: number };

function computeBearing(a: LatLng, b: LatLng): number {
  if (!a || !b) return 0;
  if (a.latitude === b.latitude && a.longitude === b.longitude) return 0;

  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;

  const φ1 = toRad(a.latitude);
  const φ2 = toRad(b.latitude);
  const Δλ = toRad(b.longitude - a.longitude);

  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x =
    Math.cos(φ1) * Math.sin(φ2) -
    Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);

  const θ = Math.atan2(y, x);
  return (toDeg(θ) + 360) % 360;
}

const normalizeVehicle = (raw: any) => {
  if (!raw) return raw;

  const key = raw.vehicle_id || raw.plateNo || raw.id;

  const lat =
    raw.lat ??
    raw.latitude ??
    raw.location?.lat ??
    raw.location?.latitude;
  const lon =
    raw.lon ??
    raw.lng ??
    raw.longitude ??
    raw.location?.lng ??
    raw.location?.longitude;

  return {
    ...raw,
    vehicle_id: key,
    lat,
    lon,
  };
};

export default function RouteDetailScreen({ route }: any) {
  const { routeData, color } = route.params;

  const [stopsTo, setStopsTo] = useState<any[]>([]);
  const [stopsFro, setStopsFro] = useState<any[]>([]);
  const [direction, setDirection] = useState<"to" | "fro">("to");
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // store last position per vehicle to compute heading
  const prevPosRef = useRef<Record<string, LatLng>>({});

  // 🔹 Load stops for selected route
  useEffect(() => {
    (async () => {
      try {
        const { data } = await http.get("/routes/stops/all");

        if (!Array.isArray(data)) {
          console.warn("Unexpected stops response:", data);
          return;
        }

        // Filter stops belonging to selected route
        const routeStops = data.filter(
          (s: any) =>
            String(s.route_id).trim().toLowerCase() ===
              String(routeData.id).trim().toLowerCase() ||
            String(s.route_name).trim().toLowerCase() ===
              String(routeData.name).trim().toLowerCase()
        );

        const toStops = routeStops
          .filter((s: any) => s.direction === "to")
          .sort(
            (a: any, b: any) => (a.sequence ?? 0) - (b.sequence ?? 0)
          );

        const froStops = routeStops
          .filter((s: any) => s.direction === "fro")
          .sort(
            (a: any, b: any) => (a.sequence ?? 0) - (b.sequence ?? 0)
          );

        setStopsTo(toStops);
        setStopsFro(froStops);
      } catch (err) {
        console.warn("Error loading stops:", err);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // 🔹 Load all current drivers (once) + subscribe for live updates
  useEffect(() => {
    let disconnect: any;
    (async () => {
      try {
        // Initial snapshot from REST
        const { data } = await http.get("/routes/drivers");
        if (Array.isArray(data?.vehicles)) {
          setVehicles(
            data.vehicles.map((v: any) => normalizeVehicle(v))
          );
        }

        // Subscribe for live updates via WebSocket
        disconnect = await client.subscribeVehicles((msg: any) => {
          if (msg.type === "vehicle" && msg.data) {
            const incoming = normalizeVehicle(msg.data);
            const key =
              incoming.vehicle_id ||
              incoming.plateNo ||
              incoming.id;

            setVehicles((prev: any[]) => {
              const idx = prev.findIndex(
                (p) =>
                  (p.vehicle_id || p.plateNo || p.id) === key
              );
              if (idx !== -1) {
                const copy = [...prev];
                copy[idx] = { ...copy[idx], ...incoming };
                return copy;
              }
              return [...prev, incoming];
            });
          }
        });
      } catch (err) {
        console.warn("Error loading driver data:", err);
      }
    })();

    return () => {
      if (disconnect) disconnect();
    };
  }, []);

  // Get active direction stops
  const stops = direction === "to" ? stopsTo : stopsFro;
  const validStops = stops.filter(
    (s) =>
      typeof s.lat === "number" &&
      typeof s.lon === "number" &&
      !isNaN(s.lat) &&
      !isNaN(s.lon)
  );

  if (loading)
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={color} size="large" />
        <Text>Loading route...</Text>
      </View>
    );

  if (!validStops.length)
    return (
      <View style={styles.loading}>
        <Text>No stop data found for this route.</Text>
      </View>
    );

  const center = validStops[Math.floor(validStops.length / 2)];
  const start = validStops[0];
  const end = validStops[validStops.length - 1];

  // Filter vehicles for this route + direction
  const visibleVehicles = vehicles.filter(
    (v) =>
      String(v.route_id).trim().toLowerCase() ===
        String(routeData.id).trim().toLowerCase() &&
      v.direction?.toLowerCase() === direction.toLowerCase()
  );

  // Only keep vehicles with a non-empty label (fixes the blank bullet)
  const labeledVehicles = visibleVehicles.filter((v) =>
    ((v.vehicle_id || v.plateNo || "").toString().trim().length > 0)
  );

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.headerBar, { backgroundColor: color + "22" }]}>
        <Text style={[styles.header, { color }]}>
          {routeData.name} Line
        </Text>
      </View>

      {/* Direction Toggle */}
      <View style={styles.toggleRow}>
        <TouchableOpacity
          style={[
            styles.toggleBtn,
            direction === "to" && { backgroundColor: color },
          ]}
          onPress={() => setDirection("to")}
        >
          <Text
            style={[
              styles.toggleText,
              { color: direction === "to" ? "#fff" : color },
            ]}
          >
            To
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.toggleBtn,
            direction === "fro" && { backgroundColor: color },
          ]}
          onPress={() => setDirection("fro")}
        >
          <Text
            style={[
              styles.toggleText,
              { color: direction === "fro" ? "#fff" : color },
            ]}
          >
            Fro
          </Text>
        </TouchableOpacity>
      </View>

      {/* Map */}
      <MapView
        style={styles.map}
        initialRegion={{
          latitude: center.lat,
          longitude: center.lon,
          latitudeDelta: 0.018,
          longitudeDelta: 0.018,
        }}
      >
        {/* Polyline */}
        <Polyline
          coordinates={validStops.map((s) => ({
            latitude: s.lat,
            longitude: s.lon,
          }))}
          strokeWidth={6}
          strokeColor={color}
        />

        {/* Stop Markers */}
        {validStops.map((s, i) => (
          <Marker
            key={`${s.stop_name}_${i}`}
            coordinate={{ latitude: s.lat, longitude: s.lon }}
            title={s.stop_name}
            pinColor={color}
          />
        ))}

        {/* Vehicle Markers → Bus arrow icon with heading */}
        {labeledVehicles.map((v, i) => {
          if (
            typeof v.lat !== "number" ||
            typeof v.lon !== "number"
          )
            return null;

          const label =
            v.vehicle_id || v.plateNo || v.id || `bus_${i}`;
          const current: LatLng = {
            latitude: v.lat,
            longitude: v.lon,
          };
          const prev = prevPosRef.current[label];
          const heading = prev ? computeBearing(prev, current) : 0;
          prevPosRef.current[label] = current;

          return (
            <BusMarker
              key={`veh_${label}_${i}`}
              coordinate={current}
              heading={heading}
            />
          );
        })}
      </MapView>

      {/* Info card */}
      <View style={styles.card}>
        <Text style={styles.info}>
          🚌 <Text style={{ fontWeight: "700" }}>Direction:</Text>{" "}
          {start.stop_name} → {end.stop_name}
        </Text>
        {labeledVehicles.length > 0 ? (
          labeledVehicles.map((v, idx) => {
            const label =
              v.vehicle_id || v.plateNo || v.id || "Bus";
            return (
              <Text key={idx} style={styles.info}>
                • {label}: {v.status} — {v.occupancy}/{v.capacity}{" "}
                occupied
              </Text>
            );
          })
        ) : (
          <Text style={styles.info}>
            No active buses in this direction.
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f9fafb" },
  headerBar: { padding: 12, alignItems: "center" },
  header: { fontSize: 22, fontWeight: "700" },
  map: { flex: 1 },
  card: {
    backgroundColor: "#fff",
    padding: 12,
    borderRadius: 10,
    margin: 10,
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
  },
  info: { fontSize: 14, marginBottom: 4 },
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  toggleRow: {
    flexDirection: "row",
    justifyContent: "center",
    marginVertical: 8,
  },
  toggleBtn: {
    borderWidth: 1.5,
    borderRadius: 20,
    borderColor: "#999",
    paddingVertical: 6,
    paddingHorizontal: 18,
    marginHorizontal: 6,
  },
  toggleText: { fontWeight: "600", fontSize: 14 },
});
