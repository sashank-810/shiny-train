# src/transvahan_eta/utils/geo_utils.py

import math
import os
from typing import Optional

import requests


def haversine(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
  """
  Great-circle distance between two lat/lon points in meters.
  """
  R = 6371000.0  # meters
  phi1, phi2 = math.radians(lat1), math.radians(lat2)
  dphi = math.radians(lat2 - lat1)
  dlambda = math.radians(lon2 - lon1)

  a = (
      math.sin(dphi / 2.0) ** 2
      + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
  )
  c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
  return R * c


# ---------------------------------------------------------------------------
# OSRM-based road distance
# ---------------------------------------------------------------------------

# If you run your own OSRM, override this via env:
#   export OSRM_BASE_URL=http://your-osrm-host:5000
OSRM_BASE_URL = os.getenv(
  "OSRM_BASE_URL",
  "https://router.project-osrm.org",  # public demo server
)


def _osrm_route_distance_m(
  current_lat: float,
  current_lon: float,
  target_lat: float,
  target_lon: float,
) -> Optional[float]:
  """
  Query an OSRM server for the driving distance (meters) between two points.

  Returns:
      distance in meters, or None on failure.
  """
  if not OSRM_BASE_URL:
    return None

  try:
    # OSRM API uses lon,lat order
    coords = f"{current_lon},{current_lat};{target_lon},{target_lat}"
    url = f"{OSRM_BASE_URL.rstrip('/')}/route/v1/driving/{coords}"
    params = {
      "overview": "false",
      "alternatives": "false",
      "steps": "false",
    }

    resp = requests.get(url, params=params, timeout=4)
    resp.raise_for_status()
    data = resp.json()

    if data.get("code") != "Ok":
      print("⚠️ OSRM routing not OK:", data.get("code"))
      return None

    routes = data.get("routes") or []
    if not routes:
      return None

    distance_m = routes[0].get("distance")
    if distance_m is None:
      return None

    return float(distance_m)
  except Exception as e:
    # Log and fall back to haversine
    print("❌ OSRM error, falling back to haversine:", repr(e))
    return None


def get_remaining_distance_openstreet(
  current_lat: float,
  current_lon: float,
  target_lat: float,
  target_lon: float,
) -> float:
  """
  Remaining distance estimate between current and target positions.

  1. Try road-network distance via OSRM (OpenStreetMap routing).
  2. If that fails for any reason, gracefully fall back to
     straight-line haversine distance so ETA still works.
  """
  # Try OSRM road distance first
  dist_m = _osrm_route_distance_m(
    current_lat, current_lon, target_lat, target_lon
  )
  if dist_m is not None and dist_m > 0:
    return dist_m

  # Fallback: haversine
  return haversine(current_lat, current_lon, target_lat, target_lon)
