import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity } from "react-native";
import MapView, { Marker, Polyline } from "react-native-maps";
import { apiClient as client, http } from "../api/client";

export default function RouteDetailScreen({ route }: any) {
  const { routeData, color } = route.params;

  const [stopsTo, setStopsTo] = useState<any[]>([]);
  const [stopsFro, setStopsFro] = useState<any[]>([]);
  const [direction, setDirection] = useState<"to" | "fro">("to");
  const [vehicle, setVehicle] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // 🔹 Load stops for selected route
  useEffect(() => {
    (async () => {
      try {
        // ✅ This matches your backend route path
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
          .sort((a: any, b: any) => (a.sequence ?? 0) - (b.sequence ?? 0));

        const froStops = routeStops
          .filter((s: any) => s.direction === "fro")
          .sort((a: any, b: any) => (a.sequence ?? 0) - (b.sequence ?? 0));

        console.log(`✅ Found ${toStops.length} to-stops and ${froStops.length} fro-stops`);

        setStopsTo(toStops);
        setStopsFro(froStops);
      } catch (err) {
        console.warn("Error loading stops:", err);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // 🔹 Subscribe to live vehicle updates
  useEffect(() => {
    let disconnect: any;
    (async () => {
      disconnect = await client.subscribeVehicles((msg: any) => {
        if (msg.type === "vehicle") {
          const v = msg.data;
          if (
            String(v.route_id).trim().toLowerCase() ===
            String(routeData.id).trim().toLowerCase()
          ) {
            setVehicle(v);
          }
        }
      });
    })();
    return () => {
      if (disconnect) disconnect();
    };
  }, []);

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

  return (
    <View style={styles.container}>
      <View style={[styles.headerBar, { backgroundColor: color + "22" }]}>
        <Text style={[styles.header, { color }]}>{routeData.name} Line</Text>
      </View>

      {/* Direction Toggle */}
      <View style={styles.toggleRow}>
        <TouchableOpacity
          style={[styles.toggleBtn, direction === "to" && { backgroundColor: color }]}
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
          style={[styles.toggleBtn, direction === "fro" && { backgroundColor: color }]}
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
        <Polyline
          coordinates={validStops.map((s) => ({
            latitude: s.lat,
            longitude: s.lon,
          }))}
          strokeWidth={6}
          strokeColor={color}
        />

        {validStops.map((s, i) => (
          <Marker
            key={`${s.stop_name}_${i}`}
            coordinate={{ latitude: s.lat, longitude: s.lon }}
            title={s.stop_name}
            pinColor={color}
          />
        ))}

        {vehicle && vehicle.lat && vehicle.lng && (
          <Marker
            coordinate={{ latitude: vehicle.lat, longitude: vehicle.lng }}
            title={`Bus ${vehicle.vehicle_id}`}
            description={`Occupancy: ${vehicle.occupancy}/${vehicle.capacity}`}
            pinColor={"#000"}
          />
        )}
      </MapView>

      {/* Info card */}
      <View style={styles.card}>
        <Text style={styles.info}>
          🚌 <Text style={{ fontWeight: "700" }}>Direction:</Text>{" "}
          {start.stop_name} → {end.stop_name}
        </Text>
        <Text style={styles.info}>
          Status: {vehicle?.status === "active" ? "🟢 Running" : "🔴 Inactive"}
        </Text>
        <Text style={styles.info}>
          Occupancy: {vehicle ? `${vehicle.occupancy} / ${vehicle.capacity}` : "N/A"}
        </Text>
        <Text style={styles.info}>
          Last updated:{" "}
          {vehicle?.updated_at
            ? new Date(vehicle.updated_at).toLocaleTimeString()
            : "few seconds ago"}
        </Text>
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
