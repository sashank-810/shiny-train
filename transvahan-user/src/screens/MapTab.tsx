// transvahan-user/src/screens/MapTab.tsx
import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  ActivityIndicator,
  Animated,
  Easing,
  Image,
} from "react-native";
import MapView, {
  PROVIDER_GOOGLE,
  MarkerAnimated,
  AnimatedRegion,
} from "react-native-maps";
import * as Location from "expo-location";
import type { LocationObject } from "expo-location";
import { wsConnect } from "../api/ws";

const ASPECT_RATIO =
  Dimensions.get("window").width / Dimensions.get("window").height;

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

  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

type AnimatedBus = {
  id: string;
  region: AnimatedRegion;
  heading: Animated.Value;
  capacity: number;
  occupancy: number;
  status: string;
  route_id: string;
};

export default function MapTab() {
  const [vehicles, setVehicles] = useState<Record<string, AnimatedBus>>({});
  const [loading, setLoading] = useState(true);
  const [userLoc, setUserLoc] = useState<LocationObject | null>(null);

  // 🧭 Get user location once
  useEffect(() => {
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") {
        alert("Location permission is required to show nearby shuttles");
        setLoading(false);
        return;
      }

      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Highest,
      });
      setUserLoc(loc);
      setLoading(false);
    })();
  }, []);

  // 🚐 Subscribe to WebSocket live vehicles
  useEffect(() => {
    const disconnect = wsConnect((msg) => {
      if (msg.type !== "vehicle") return;
      const v = msg.data;
      if (
        typeof v.lat !== "number" ||
        typeof v.lng !== "number" ||
        !v.vehicle_id
      )
        return;

      setVehicles((prev) => {
        const id = v.vehicle_id || v.id;
        const old = prev[id];
        const nextCoord = {
          latitude: v.lat,
          longitude: v.lng,
        };

        // First time we see this shuttle
        if (!old) {
          const region = new AnimatedRegion({
            latitude: v.lat,
            longitude: v.lng,
            latitudeDelta: 0.001,
            longitudeDelta: 0.001 * ASPECT_RATIO,
          });
          return {
            ...prev,
            [id]: {
              id,
              region,
              heading: new Animated.Value(0),
              capacity: v.capacity ?? 4,
              occupancy: v.occupancy ?? 0,
              status: v.status ?? "idle",
              route_id: v.route_id ?? "unknown",
            },
          };
        }

        // Animate smooth move of the marker
        old.region
          .timing({
            latitude: nextCoord.latitude,
            longitude: nextCoord.longitude,
            duration: 400, // snappy yet smooth
            easing: Easing.linear,
            useNativeDriver: false,
          })
          .start();

        // Animate rotation (heading) based on movement direction
        const oldPos = old.region.__getValue();
        const newHeading = computeBearing(
          { latitude: oldPos.latitude, longitude: oldPos.longitude },
          nextCoord
        );
        Animated.timing(old.heading, {
          toValue: newHeading,
          duration: 300,
          easing: Easing.linear,
          useNativeDriver: false,
        }).start();

        return {
          ...prev,
          [id]: {
            ...old,
            capacity: v.capacity ?? old.capacity,
            occupancy: v.occupancy ?? old.occupancy,
            status: v.status ?? old.status,
            route_id: v.route_id ?? old.route_id,
          },
        };
      });
    });

    return () => disconnect();
  }, []);

  const initialRegion = userLoc
    ? {
        latitude: userLoc.coords.latitude,
        longitude: userLoc.coords.longitude,
        latitudeDelta: 0.015,
        longitudeDelta: 0.015 * ASPECT_RATIO,
      }
    : {
        latitude: 13.0213,
        longitude: 77.567,
        latitudeDelta: 0.015,
        longitudeDelta: 0.015 * ASPECT_RATIO,
      };

  if (loading)
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#2563eb" size="large" />
        <Text>Fetching location…</Text>
      </View>
    );

  const vehiclesArr = Object.values(vehicles);

  return (
    <View style={styles.container}>
      <MapView
        style={StyleSheet.absoluteFillObject}
        provider={PROVIDER_GOOGLE}
        initialRegion={initialRegion}
        showsUserLocation
        followsUserLocation
      >
        {vehiclesArr.map((v) => (
          <MarkerAnimated
            key={v.id}
            coordinate={v.region}
            anchor={{ x: 0.5, y: 0.5 }}
            flat
            rotation={v.heading.__getValue()}
          >
            <Animated.View
              style={{
                transform: [
                  {
                    rotate: v.heading.interpolate({
                      inputRange: [0, 360],
                      outputRange: ["0deg", "360deg"],
                    }),
                  },
                ],
              }}
            >
              <Image
                source={require("../assets/driver-arrow.png")}
                style={{ width: 40, height: 40 }}
                resizeMode="contain"
              />
            </Animated.View>
          </MarkerAnimated>
        ))}
      </MapView>

      {vehiclesArr.length === 0 && (
        <View style={styles.overlay}>
          <Text>No active shuttles yet.</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  overlay: {
    position: "absolute",
    bottom: 20,
    left: 0,
    right: 0,
    alignItems: "center",
  },
});
