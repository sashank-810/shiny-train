import React, { useEffect, useState } from "react";
import { View, Text, Alert, StyleSheet } from "react-native";
import MapView, { Marker, Polyline, UrlTile } from "react-native-maps";
import Constants from "expo-constants";
import axios from "axios";
import { useAuth } from "../auth/authContext";

const API = Constants.expoConfig?.extra?.API_BASE_URL;

export default function RouteMapScreen({ route }: any) {
  const { vehicle } = route.params;
  const { token } = useAuth();

  const [region, setRegion] = useState({
    latitude: vehicle.lat || 12.9716,
    longitude: vehicle.lng || 77.5946,
    latitudeDelta: 0.05,
    longitudeDelta: 0.05,
  });
  const [stops, setStops] = useState<any[]>([]);

  useEffect(() => {
    async function fetchRoute() {
      try {
        const { data } = await axios.get(`${API}/routes/${vehicle.route_id}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const allStops =
          data?.directions?.to?.concat(data?.directions?.fro || []) ||
          data?.stops ||
          [];
        setStops(allStops);
      } catch (err: any) {
        Alert.alert("❌ Route fetch failed", err?.response?.data?.error || "Error");
      }
    }
    fetchRoute();
  }, [vehicle.route_id]);

  // Normalize to { latitude, longitude }
  const toCoord = (s: any) => {
    const lat = s?.lat ?? s?.location?.lat ?? s?.location?.latitude;
    const lng = s?.lng ?? s?.lon ?? s?.location?.lng ?? s?.location?.longitude;
    return (typeof lat === "number" && typeof lng === "number")
      ? { latitude: lat, longitude: lng }
      : null;
  };

  const polyCoords = stops
    .map(toCoord)
    .filter(Boolean) as { latitude: number; longitude: number }[];

  return (
    <View style={{ flex: 1 }}>
      <MapView style={{ flex: 1 }} region={region} mapType="none">
        {/* ✅ OpenStreetMap tiles */}
        <UrlTile
          urlTemplate="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maximumZ={19}
          flipY={false}
          zIndex={0}
        />

        {typeof vehicle.lat === "number" && typeof vehicle.lng === "number" && (
          <Marker
            coordinate={{ latitude: vehicle.lat, longitude: vehicle.lng }}
            title={`Shuttle ${vehicle.vehicle_id}`}
            description={`Vacant: ${vehicle.vacant}/${vehicle.capacity}`}
          />
        )}

        {stops.length > 0 &&
          stops.map((s, idx) => {
            const c = toCoord(s);
            if (!c) return null;
            return (
              <Marker
                key={idx}
                coordinate={c}
                title={`Stop: ${s.name || s.stop_name || idx + 1}`}
              />
            );
          })}

        {polyCoords.length > 1 && (
          <Polyline coordinates={polyCoords} strokeColor="#2563eb" strokeWidth={3} />
        )}
      </MapView>

      {/* OSM attribution (required) */}
      <View style={styles.attribution}>
        <Text style={styles.attrText}>© OpenStreetMap contributors</Text>
      </View>

      <View style={{ padding: 12 }}>
        <Text style={{ fontWeight: "700" }}>Route Info</Text>
        <Text>Route ID: {vehicle.route_id}</Text>
        <Text>Status: {vehicle.status}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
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
