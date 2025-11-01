// backend/src/server.js
process.env.GOOGLE_CLOUD_ENABLE_O11Y_TELEMETRY = "0";
process.env.OTEL_SDK_DISABLED = "true";
process.env.GCLOUD_DIAGNOSTICS_DISABLED = "true";
process.env.GOOGLE_CLOUD_LOGGING_ENABLE_TELEMETRY = "0";
process.env.GOOGLE_CLOUD_TRACE_ENABLE_TELEMETRY = "0";
process.env.GOOGLE_CLOUD_PROFILER_ENABLE = "0";

process.env.NODE_OPTIONS = [
  process.env.NODE_OPTIONS || "",
  "--disable-proto=throw",
].join(" ").trim();

import "dotenv/config";
import "./index.js";
