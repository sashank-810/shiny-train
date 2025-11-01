import numpy as np
import hashlib

# simple string geohash with resolutions using grid rounding (fast & dependency-free)
def geocode_cell(lat, lng, res_m=600):
    # approximate meters per degree
    lat_m = 111_320.0
    lng_m = 111_320.0 * np.cos(np.radians(lat))
    y = int(np.floor((lat * lat_m) / res_m))
    x = int(np.floor((lng * lng_m) / res_m))
    return f"c{res_m}_{y}_{x}"

def multi_res_cells(lat, lng, resolutions=(600, 1500, 5000)):
    return [geocode_cell(lat, lng, r) for r in resolutions]

def hash_str_to_bucket(s: str, num_buckets: int) -> int:
    h = hashlib.blake2b(s.encode("utf-8"), digest_size=8).digest()
    return int.from_bytes(h, "little") % num_buckets

def hashed_cells(lat, lng, resolutions, num_buckets):
    return [hash_str_to_bucket(c, num_buckets) for c in multi_res_cells(lat, lng, resolutions)]
