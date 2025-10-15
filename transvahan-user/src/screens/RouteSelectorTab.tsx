// src/screens/RouteSelectorTab.tsx
import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, FlatList, ActivityIndicator } from "react-native";
import { apiClient as client } from "../api/client";
import { useNavigation } from "@react-navigation/native";

// Define route colors
const ROUTE_COLORS: Record<string, string> = {
  Red: "#ef4444",
  Green: "#22c55e",
  Blue: "#3b82f6",
  Orange: "#f97316",
  Purple: "#a855f7",
};

export default function RouteSelectorTab() {
  const [routes, setRoutes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const navigation = useNavigation();

  useEffect(() => {
    (async () => {
      try {
        const data = await client.getRoutes();
        console.log("📡 Routes fetched:", data);
        setRoutes(data || []);
      } catch (err) {
        console.warn("Error loading routes:", err);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const renderRoute = ({ item }: any) => {
    // Handle both legacy and new fields
    const name = item.route_name || item.name || item.line || item.id;
    const colorKey = Object.keys(ROUTE_COLORS).find((key) =>
      name.toLowerCase().includes(key.toLowerCase())
    );
    const color = colorKey ? ROUTE_COLORS[colorKey] : "#6b7280";

    return (
      <View style={[styles.card, { borderLeftColor: color }]}>
        <Text style={[styles.title, { color }]}>{name} Line</Text>
        <Text style={styles.info}>
          {item.start && item.end
            ? `${item.start} → ${item.end}`
            : "Stops not defined"}
        </Text>
        <Text style={styles.subinfo}>
          To: {item.to_count ?? 0} stops | Fro: {item.fro_count ?? 0} stops
        </Text>
        <TouchableOpacity
          style={[styles.button, { backgroundColor: color }]}
          onPress={() =>
            navigation.navigate("RouteDetail", {
              routeData: { id: item.id, name },
              color,
            })
          }
        >
          <Text style={{ color: "#fff", fontWeight: "600" }}>View Direction</Text>
        </TouchableOpacity>
      </View>
    );
  };

  if (loading)
    return (
      <View style={styles.loading}>
        <ActivityIndicator color="#2563eb" size="large" />
        <Text>Loading routes...</Text>
      </View>
    );

  if (!routes.length)
    return (
      <View style={styles.loading}>
        <Text>No routes found.</Text>
      </View>
    );

  return (
    <View style={styles.container}>
      <Text style={styles.header}>🚍 Select a Transvahan Route</Text>
      <FlatList
        data={routes}
        keyExtractor={(r) => r.id || r.route_id}
        renderItem={renderRoute}
        contentContainerStyle={{ paddingBottom: 30 }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f9fafb", padding: 12 },
  header: {
    fontSize: 22,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 10,
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    borderLeftWidth: 6,
    shadowColor: "#000",
    shadowOpacity: 0.1,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 4,
  },
  title: { fontSize: 18, fontWeight: "700" },
  info: { color: "#4b5563", marginVertical: 4 },
  subinfo: { color: "#6b7280", fontSize: 13 },
  button: {
    marginTop: 8,
    borderRadius: 6,
    paddingVertical: 8,
    alignItems: "center",
  },
  loading: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
});
