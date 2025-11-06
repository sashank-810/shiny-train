// transvahan-user/src/screens/MapTab.tsx
import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  ActivityIndicator,
  Alert,
} from "react-native";
import MapView, { Callout, UrlTile } from "react-native-maps";
import * as Location from "expo-location";
import type { LocationObject } from "expo-location";
import { wsConnect } from "../api/ws";
import BusMarker from "../components/BusMarker";
// (MapShuttleMarker kept available if you use it elsewhere)

const ASPECT_RATIO =
  Dimensions.get("window").width / Dimensions.get("window").height;

type LatLng = { latitude: number; longitude: number };

function computeBearing(a: LatLng, b: LatLng): number {
  // If no movement, keep heading 0
  if (
    !a ||
    !b ||
    (a.latitude === b.latitude && a.longitude === b.longitude)
  ) {
    return 0;
  }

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
  const brng = (toDeg(θ) + 360) % 360;
  return brng;
}

export default function MapTab() {
  const [vehicles, setVehicles] = useState<any[]>([]);
  const [location, setLocation] = useState<LocationObject | null>(null);
  const [loading, setLoading] = useState(true);
  const cleanupRef = useRef<(() => void) | null>(null);

  // store last-known position per vehicle for heading calculation
  const prevPositionsRef = useRef<Record<string, LatLng>>({});

  const defaultRegion = {
    latitude: 13.0213,
    longitude: 77.567,
    latitudeDelta: 0.01,
    longitudeDelta: 0.01 * ASPECT_RATIO,
  };

  // 🧭 Request user location
  useEffect(() => {
    (async () => {
      const { status } =
        await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        Alert.alert(
          "Permission denied",
          "Location access is needed to view nearby shuttles."
        );
        setLoading(false);
        return;
      }

      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      setLocation(loc);
      setLoading(false);
    })();
  }, []);

  // 🚐 WebSocket for live shuttle & occupancy updates (USER ROLE)
  useEffect(() => {
    const cleanup = wsConnect((msg) => {
      // Handle live vehicle updates
      if (msg.type === "vehicle" || msg.type === "vehicle_update") {
        const v = msg.data || msg;

        setVehicles((prev) => {
          const idx = prev.findIndex((x) => x.id === v.id);
          if (idx >= 0) {
            const updated = [...prev];
            updated[idx] = { ...updated[idx], ...v };
            return updated;
          }
          return [...prev, v];
        });
      }

      // Handle broadcast alerts for users
      if (msg.type === "alert" || msg.type === "alert_created") {
        console.log("📢 User received alert:", msg.data?.message || msg.message);
        Alert.alert("⚠️ System Alert", msg.data?.message || msg.message);
      }
    }, "user");

    cleanupRef.current =
      typeof cleanup === "function" ? cleanup : null;

    return () => {
      if (cleanupRef.current) cleanupRef.current();
    };
  }, []);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#2563eb" />
        <Text style={{ marginTop: 10 }}>Fetching location...</Text>
      </View>
    );
  }

  const currentRegion = location
    ? {
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01 * ASPECT_RATIO,
      }
    : defaultRegion;

  const getStatusColor = (status?: string) => {
    if (!status) return "#f59e0b";
    const s = status.toLowerCase();
    if (s.includes("run") || s.includes("active")) return "#16a34a";
    if (s.includes("idle") || s.includes("stop")) return "#dc2626";
    return "#f59e0b";
  };

  return (
    <View style={styles.container}>
      <MapView
        style={styles.map}
        mapType="none" // OSM tiles below
        showsUserLocation
        followsUserLocation
        initialRegion={currentRegion}
      >
        {/* ✅ OpenStreetMap tiles */}
        <UrlTile
          urlTemplate="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maximumZ={19}
          flipY={false}
          zIndex={0}
        />

        {vehicles.map((v, idx) => {
          const key = v.id || v.vehicle_id || `marker-${idx}`;
          const lat = v.lat ?? v.location?.lat;
          const lng = v.lng ?? v.location?.lng;

          if (typeof lat !== "number" || typeof lng !== "number")
            return null;

          const color = getStatusColor(v.status);
          const vacant =
            typeof v.occupancy === "number" &&
            typeof v.capacity === "number"
              ? v.capacity - v.occupancy
              : "?";

          const currentPos: LatLng = {
            latitude: lat,
            longitude: lng,
          };
          const prevPos = prevPositionsRef.current[key];
          const heading = prevPos
            ? computeBearing(prevPos, currentPos)
            : 0;
          prevPositionsRef.current[key] = currentPos;

          return (
            <BusMarker
              key={key}
              coordinate={currentPos}
              heading={heading}
            >
              <Callout tooltip>
                <View
                  style={[
                    styles.callout,
                    { borderColor: color, backgroundColor: "#fff" },
                  ]}
                >
                  <Text style={[styles.title, { color }]}>
                    {v.vehicle_id || key}
                  </Text>
                  <Text>Route: {v.route_id ?? "N/A"}</Text>
                  <Text>
                    Vacant: {vacant}/{v.capacity ?? "?"}
                  </Text>
                  <Text>Status: {v.status ?? "Unknown"}</Text>
                </View>
              </Callout>
            </BusMarker>
          );
        })}
      </MapView>

      {/* OSM attribution (required) */}
      <View style={styles.attribution}>
        <Text style={styles.attrText}>
          © OpenStreetMap contributors
        </Text>
      </View>

      {vehicles.length === 0 && (
        <View style={styles.empty}>
          <Text>No shuttles available nearby.</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },
  callout: {
    width: 190,
    padding: 10,
    borderRadius: 10,
    borderWidth: 2,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 4,
  },
  title: { fontWeight: "700", fontSize: 15, marginBottom: 3 },
  empty: {
    position: "absolute",
    top: 12,
    left: 12,
    backgroundColor: "#fff",
    padding: 8,
    borderRadius: 8,
  },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  attribution: {
    position: "absolute",
    right: 8,
    bottom: 8,
    backgroundColor: "rgba(255,255,255,0.9)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  attrText: { fontSize: 10, color: "#111" },
});
