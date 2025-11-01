const fetch = (...args) => import('node-fetch').then(({default: fetch}) => fetch(...args));

const ETA_BASE = process.env.ETA_SERVICE_URL || "http://localhost:8081";

async function getETA(payload) {
  const res = await fetch(`${ETA_BASE}/eta`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload)
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`ETA service error ${res.status}: ${txt}`);
    }
  return await res.json();
}

module.exports = { getETA };
