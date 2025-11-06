from math import cos, radians
import hashlib
import numpy as np

def geocode_cell(lat: float, lng: float, res_m: int) -> str:
    lat_m = 111_320.0
    lng_m = 111_320.0 * cos(radians(lat))
    y = int((lat * lat_m) // res_m)
    x = int((lng * lng_m) // res_m)
    return f"c{res_m}_{y}_{x}"

def hash_str_to_bucket(s: str, num_buckets: int) -> int:
    h = hashlib.blake2b(s.encode("utf-8"), digest_size=8).digest()
    return int.from_bytes(h, "little") % num_buckets

def hashed_cells(lat: float, lng: float, resolutions, num_buckets: int):
    return [hash_str_to_bucket(geocode_cell(lat, lng, r), num_buckets) for r in resolutions]

def minute_of_week(ts_utc: int) -> int:
    import datetime as dt
    d = dt.datetime.utcfromtimestamp(int(ts_utc))
    return d.weekday() * 1440 + d.hour * 60 + d.minute

def uniform_bucket(x: float, n_bins: int, lo: float, hi: float) -> int:
    if hi <= lo:
        return 0
    v = max(lo, min(hi, x))
    pos = (v - lo) / (hi - lo)
    idx = int(pos * n_bins)
    return max(0, min(n_bins - 1, idx))
