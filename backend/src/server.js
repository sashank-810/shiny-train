// backend/src/server.js
// 🔒 Disable all OpenTelemetry/Observability attempts *before* anything is imported.
process.env.GOOGLE_CLOUD_ENABLE_O11Y_TELEMETRY = "0";
process.env.OTEL_SDK_DISABLED = "true";
process.env.GCLOUD_DIAGNOSTICS_DISABLED = "true";
process.env.GOOGLE_CLOUD_LOGGING_ENABLE_TELEMETRY = "0";
process.env.GOOGLE_CLOUD_TRACE_ENABLE_TELEMETRY = "0";
process.env.GOOGLE_CLOUD_PROFILER_ENABLE = "0";

// Optional: also disable tracing at Node diag channel level
// (most libs respect the envs above, but this is extra safety)
process.env.NODE_OPTIONS = [
  process.env.NODE_OPTIONS || "",
  "--disable-proto=throw",
].join(" ").trim();

// Load .env early (but after flags above just in case your .env doesn’t override them)
import "dotenv/config";

// ✅ Now import your actual app (this will import firebase-admin/firestore)
import "./index.js";
