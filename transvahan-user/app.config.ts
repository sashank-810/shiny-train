import "dotenv/config";

export default ({ config }: any) => ({
  ...config,
  name: "Transvahan User",
  slug: "transvahan-user",

  // 🔹 iOS Google Maps key for react-native-maps
  ios: {
    ...(config.ios || {}),
    config: {
      ...(config.ios?.config || {}),
      googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY,
    },
  },

  // 🔹 Android Google Maps key for react-native-maps
  android: {
    ...(config.android || {}),
    config: {
      ...(config.android?.config || {}),
      googleMaps: {
        ...(config.android?.config?.googleMaps || {}),
        apiKey: process.env.GOOGLE_MAPS_API_KEY,
      },
    },
  },

  // 🔹 Stuff available at runtime via Constants.expoConfig.extra
  extra: {
    ...(config.extra || {}),
    API_BASE_URL: process.env.API_BASE_URL,
    WS_URL: process.env.WS_URL,
    USE_MOCK: process.env.USE_MOCK === "true",
    GOOGLE_MAPS_API_KEY: process.env.GOOGLE_MAPS_API_KEY,
  },
});
