import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  Dimensions,
} from "react-native";
import MapView, { Marker, Polyline } from "react-native-maps";
import { apiClient as client, http } from "../api/client";

const { height } = Dimensions.get("window");

export default function PlannerTab() {
  const [origin, setOrigin] = useState("13.0169,77.5635");
  const [dest, setDest] = useState("13.0274,77.5714");
  const [results, setResults] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [nearby, setNearby] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [region, setRegion] = useState({
    latitude: 13.0205,
    longitude: 77.5655,
    latitudeDelta: 0.012,
    longitudeDelta: 0.012,
  });

  // Safely parse coordinates
  function parseCoord(s: string) {
    const [lat, lon] = s.split(",").map((x) => Number(x.trim()));
    return { lat, lon };
  }

  // Validate coordinate numbers
  const validCoord = (c: any) =>
    c && typeof c.lat === "number" && typeof c.lon === "number" && !isNaN(c.lat) && !isNaN(c.lon);

  const fetchNearbyStops = async (coordStr: string) => {
    try {
      const { lat, lon } = parseCoord(coordStr);
      const { data } = await http.get(`/stops/nearby?lat=${lat}&lon=${lon}&radius=150`);
      setNearby(data.stops || []);
      setError(null);
    } catch {
      setError("Failed to fetch nearby stops");
    }
  };

  const planRoute = async () => {
    try {
      setLoading(true);
      const o = origin.trim();
      const d = dest.trim();
      const { lat: fromLat, lon: fromLon } = parseCoord(o);
      const { lat: toLat, lon: toLon } = parseCoord(d);
      const { data } = await http.get(
        `/planner/plan?fromLat=${fromLat}&fromLon=${fromLon}&toLat=${toLat}&toLon=${toLon}`
      );
      setResults(data);
      setRegion({
        latitude: (fromLat + toLat) / 2,
        longitude: (fromLon + toLon) / 2,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      });
    } catch (err) {
      console.warn("Planner error:", err);
      setError("Unable to find route.");
    } finally {
      setLoading(false);
    }
  };

  // Colors per line
  const routeColors: any = {
    Red: "#ef4444",
    Green: "#22c55e",
    Blue: "#3b82f6",
    Orange: "#f97316",
    Purple: "#a855f7",
  };

  // Build sequential coordinates for map
  const buildCoords = () => {
    if (!results?.steps) return [];
    const lines: any = [];

    results.steps.forEach((step: any) => {
      if (step.type === "ride" && validCoord(step.from) && validCoord(step.to)) {
        lines.push({
          type: "ride",
          color: routeColors[step.route_name] || "#6b7280",
          coords: [
            { latitude: step.from.lat, longitude: step.from.lon },
            { latitude: step.to.lat, longitude: step.to.lon },
          ],
        });
      } else if (step.type === "walk" && validCoord(step.to)) {
        lines.push({
          type: "walk",
          color: "#000",
          coords: [{ latitude: step.to.lat, longitude: step.to.lon }],
        });
      }
    });
    return lines;
  };

  const lines = buildCoords();

  return (
    <View style={styles.container}>
      <Text style={styles.header}>🧭 Campus Trip Planner</Text>

      <TextInput
        style={styles.input}
        value={origin}
        onChangeText={(t) => {
          setOrigin(t);
          fetchNearbyStops(t);
        }}
        placeholder="Origin lat,lng"
      />

      <FlatList
        data={nearby}
        horizontal
        keyExtractor={(item, idx) => `${item.stop_name}_${item.route_id}_${idx}`} // ✅ unique key
        renderItem={({ item }) => (
          <View style={styles.nearChip}>
            <Text style={{ fontSize: 12 }}>
              {item.stop_name} ({item.route_name}) • {Math.round(item.distance)} m
            </Text>
          </View>
        )}
      />

      <TextInput
        style={styles.input}
        value={dest}
        onChangeText={(t) => {
          setDest(t);
          fetchNearbyStops(t);
        }}
        placeholder="Destination lat,lng"
      />

      <TouchableOpacity style={styles.btn} onPress={planRoute}>
        <Text style={{ color: "#fff", fontWeight: "600" }}>Find Route</Text>
      </TouchableOpacity>

      {loading && <ActivityIndicator color="#2563eb" size="large" style={{ marginTop: 12 }} />}
      {error && <Text style={styles.errorText}>{error}</Text>}

      <MapView style={styles.map} region={region}>
        {/* origin / dest markers */}
        {(() => {
          const o = parseCoord(origin);
          const d = parseCoord(dest);
          const valid = (x: number) => typeof x === "number" && !isNaN(x);
          return (
            <>
              {valid(o.lat) && valid(o.lon) && (
                <Marker
                  coordinate={{ latitude: o.lat, longitude: o.lon }}
                  title="Origin"
                  pinColor="#000"
                />
              )}
              {valid(d.lat) && valid(d.lon) && (
                <Marker
                  coordinate={{ latitude: d.lat, longitude: d.lon }}
                  title="Destination"
                  pinColor="#000"
                />
              )}
            </>
          );
        })()}

        {/* Draw walking (dotted black) and Transvahan (colored solid) paths */}
        {lines.map((line: any, i: number) => (
          <Polyline
            key={`poly_${i}`}
            coordinates={line.coords}
            strokeWidth={line.type === "walk" ? 3 : 5}
            lineDashPattern={line.type === "walk" ? [6, 4] : undefined}
            strokeColor={line.color}
          />
        ))}

        {/* Stop markers in matching route color */}
        {results?.steps
          ?.filter(
            (s: any) =>
              s.type === "ride" &&
              typeof s.from?.lat === "number" &&
              typeof s.from?.lon === "number"
          )
          .map((s: any, i: number) => (
            <Marker
              key={`stop_${i}_${s.from.stop_name}_${s.route_id || i}`}
              coordinate={{ latitude: s.from.lat, longitude: s.from.lon }}
              pinColor={routeColors[s.route_name] || "#6b7280"}
              title={`${s.from.stop_name} (${s.route_name})`}
            />
          ))}
      </MapView>

      {results && (
        <View style={styles.card}>
          <Text style={{ fontWeight: "700", marginBottom: 4 }}>Itinerary</Text>
          {results.steps.map((s: any, idx: number) => {
            if (s.type === "walk")
              return (
                <Text key={idx}>
                  🚶 Walk {Math.round(s.distance)} m → {s.to.stop_name || "destination"}
                </Text>
              );
            if (s.type === "ride")
              return (
                <Text key={idx}>
                  🚌 Take {s.route_name} Line from {s.from.stop_name} → {s.to.stop_name}
                </Text>
              );
            if (s.type === "transfer")
              return (
                <Text key={idx}>
                  🔁 Transfer between {s.between[0].stop_name} ↔ {s.between[1].stop_name}
                </Text>
              );
            return null;
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f9fafb" },
  header: { fontSize: 20, fontWeight: "700", margin: 10, textAlign: "center" },
  input: {
    borderWidth: 1,
    borderColor: "#ccc",
    marginHorizontal: 12,
    padding: 8,
    borderRadius: 8,
    backgroundColor: "#fff",
    marginBottom: 6,
  },
  btn: {
    backgroundColor: "#2563eb",
    padding: 10,
    borderRadius: 8,
    alignItems: "center",
    marginHorizontal: 12,
    marginBottom: 8,
  },
  map: {
    width: "100%",
    height: height * 0.45,
    marginBottom: 8,
  },
  card: {
    backgroundColor: "#fff",
    padding: 12,
    borderRadius: 10,
    marginHorizontal: 12,
    marginBottom: 16,
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
  },
  nearChip: {
    backgroundColor: "#e0e7ff",
    padding: 6,
    borderRadius: 6,
    marginHorizontal: 4,
    marginBottom: 6,
  },
  errorText: {
    color: "red",
    textAlign: "center",
    marginVertical: 10,
  },
});
