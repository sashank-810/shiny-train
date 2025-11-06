# src/transvahan_eta/utils/geo_utils.py

import math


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


def get_remaining_distance_openstreet(
    current_lat: float,
    current_lon: float,
    target_lat: float,
    target_lon: float,
) -> float:
    """
    For now, approximate remaining distance using the haversine distance.
    This is stable and cannot fail due to network/API issues.

    Later, you can replace this with a call to your OpenStreet routing backend
    if you want full road-network distance.
    """
    return haversine(current_lat, current_lon, target_lat, target_lon)
