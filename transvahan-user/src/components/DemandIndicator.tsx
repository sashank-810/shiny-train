import React from "react";
import { View, Text } from "react-native";

export default function DemandIndicator({ high }: { high: boolean }) {
  return (
    <View
      style={{
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 14,
        backgroundColor: high ? "#16a34a" : "#ef4444",
        alignSelf: "flex-start",
      }}
    >
      <Text style={{ color: "#fff", fontWeight: "800" }}>{high ? "✅ High demand" : "❌ Low demand"}</Text>
    </View>
  );
}
