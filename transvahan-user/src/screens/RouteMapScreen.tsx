// transvahan-user/src/screens/RouteMapScreen.tsx
import React, { useEffect, useState } from "react";
import { View, Text, Alert, StyleSheet } from "react-native";
import MapView, {
  Marker,
  Polyline,
  PROVIDER_GOOGLE,
  Region,
} from "react-native-maps";
import Constants from "expo-constants";
import axios from "axios";
import { useAuth } from "../auth/authContext";

const API = Constants.expoConfig?.extra?.API_BASE_URL;

export default function RouteMapScreen({ route }: any) {
  const { vehicle } = route.params;
  const { token } = useAuth();

  const [region, setRegion] = useState<Region>({
    latitude: vehicle.lat || 12.9716,
    longitude: vehicle.lng || 77.5946,
    latitudeDelta: 0.05,
    longitudeDelta: 0.05,
  });

  const [stops, setStops] = useState<any[]>([]);
  const [shapePoints, setShapePoints] = useState<
    { lat: number; lon: number }[]
  >([]);

  // Fetch route stops (for markers)
  useEffect(() => {
    async function fetchRoute() {
      try {
        const { data } = await axios.get(
          `${API}/routes/${vehicle.route_id}`,
          {
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        const allStops =
          data?.directions?.to?.concat(data?.directions?.fro || []) ||
          data?.stops ||
          [];
        setStops(allStops);
      } catch (err: any) {
        console.error(
          "Route fetch failed:",
          err?.response?.data || err
        );
        Alert.alert(
          "❌ Route fetch failed",
          err?.response?.data?.error || "Error"
        );
      }
    }
    fetchRoute();
  }, [vehicle.route_id, token]);

  // Fetch Google-road-following shape for this route + vehicle.direction
  useEffect(() => {
    async function fetchShape() {
      try {
        const dir =
          typeof vehicle.direction === "string" &&
          (vehicle.direction.toLowerCase() === "fro" ||
            vehicle.direction.toLowerCase() === "to")
            ? vehicle.direction.toLowerCase()
            : "to";

        const { data } = await axios.get(
          `${API}/routes/${vehicle.route_id}/shape`,
          {
            // force=1 to overwrite old non-Google shapes in cache
            params: { direction: dir, force: "1" },
            headers: { Authorization: `Bearer ${token}` },
          }
        );

        if (data && Array.isArray(data.points)) {
          const clean = data.points.filter(
            (p: any) =>
              typeof p.lat === "number" &&
              typeof p.lon === "number"
          );
          setShapePoints(clean);

          // Optional: adjust map region to fit the route
          if (clean.length > 1) {
            const lats = clean.map((p: any) => p.lat);
            const lons = clean.map((p: any) => p.lon);
            const minLat = Math.min(...lats);
            const maxLat = Math.max(...lats);
            const minLon = Math.min(...lons);
            const maxLon = Math.max(...lons);

            const midLat = (minLat + maxLat) / 2;
            const midLon = (minLon + maxLon) / 2;

            const latDelta = (maxLat - minLat) * 1.4 || 0.02;
            const lonDelta = (maxLon - minLon) * 1.4 || 0.02;

            setRegion((prev) => ({
              latitude: midLat,
              longitude: midLon,
              latitudeDelta: latDelta || prev.latitudeDelta,
              longitudeDelta: lonDelta || prev.longitudeDelta,
            }));
          }
        } else {
          setShapePoints([]);
        }
      } catch (err: any) {
        console.error(
          "Route shape fetch failed:",
          err?.response?.data || err
        );
        setShapePoints([]);
      }
    }
    fetchShape();
  }, [vehicle.route_id, vehicle.direction, token]);

  // Normalize stop => { latitude, longitude }
  const toCoord = (s: any) => {
    const lat = s?.lat ?? s?.location?.lat ?? s?.location?.latitude;
    const lng = s?.lng ?? s?.lon ?? s?.location?.lng ?? s?.location?.longitude;
    return typeof lat === "number" && typeof lng === "number"
      ? { latitude: lat, longitude: lng }
      : null;
  };

  const polyCoords =
    shapePoints.length > 1
      ? shapePoints.map((p) => ({
          latitude: p.lat,
          longitude: p.lon,
        }))
      : [];

  return (
    <View style={{ flex: 1 }}>
      <MapView
        style={{ flex: 1 }}
        provider={PROVIDER_GOOGLE}
        region={region}
        onRegionChangeComplete={setRegion}
      >
        {/* Live vehicle marker */}
        {typeof vehicle.lat === "number" &&
          typeof vehicle.lng === "number" && (
            <Marker
              coordinate={{
                latitude: vehicle.lat,
                longitude: vehicle.lng,
              }}
              title={`Shuttle ${vehicle.vehicle_id}`}
              description={`Vacant: ${vehicle.vacant}/${vehicle.capacity}`}
            />
          )}

        {/* Stop markers (for context) */}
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

        {/* Road-following polyline ONLY if shape exists */}
        {polyCoords.length > 1 && (
          <Polyline
            coordinates={polyCoords}
            strokeColor="#2563eb"
            strokeWidth={4}
          />
        )}
      </MapView>

      <View style={{ padding: 12 }}>
        <Text style={{ fontWeight: "700" }}>Route Info</Text>
        <Text>Route ID: {vehicle.route_id}</Text>
        <Text>Status: {vehicle.status}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({});
