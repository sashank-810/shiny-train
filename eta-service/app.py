from fastapi import FastAPI
from pydantic import BaseModel, Field
import onnxruntime as ort
import numpy as np
from typing import List
from math import cos, radians

# --- mirrors feature choices from features.yaml and prepare_training_data.py ---
RESOLUTIONS = (600, 1500, 5000)
GEO_BUCKETS = 8192
OD_BUCKETS  = 16384
N_QUANT     = 128

def geocode_cell(lat, lng, res_m):
    lat_m = 111320.0
    lng_m = 111320.0 * cos(radians(lat))
    y = int((lat * lat_m) // res_m)
    x = int((lng * lng_m) // res_m)
    return f"c{res_m}_{y}_{x}"

import hashlib
def hash_str_to_bucket(s: str, num_buckets: int) -> int:
    h = hashlib.blake2b(s.encode("utf-8"), digest_size=8).digest()
    return int.from_bytes(h, "little") % num_buckets

def hashed_cells(lat, lng, resolutions, num_buckets):
    return [hash_str_to_bucket(geocode_cell(lat,lng,r), num_buckets) for r in resolutions]

def minute_of_week(ts_utc):
    import datetime as dt
    d = dt.datetime.utcfromtimestamp(int(ts_utc))
    return d.weekday() * 1440 + d.hour * 60 + d.minute

def bucketize_scalar(x, n_bins=N_QUANT, lo=None, hi=None):
    # simple uniform fallback bucketization (production should sync quantile edges)
    lo = lo if lo is not None else 0.0
    hi = hi if hi is not None else max(1.0, x)
    if hi == lo: return 0
    b = int((x - lo) / (hi - lo) * n_bins)
    return max(0, min(n_bins - 1, b))

class ETARequest(BaseModel):
    origin_lat: float
    origin_lng: float
    dest_lat: float
    dest_lng: float
    timestamp: int = Field(description="UTC seconds")
    request_type: str = "pickup"   # pickup|dropoff
    distance_m: float
    re_eta_seconds: float

class ETAResponse(BaseModel):
    eta_seconds: float
    residual_seconds: float
    re_eta_seconds: float
    calib_bias_seconds: float

app = FastAPI(title="TransVahan ETA Service")

# Load ONNX
sess = ort.InferenceSession("model/deepr_eta.onnx",
                            providers=["CPUExecutionProvider"])

def build_feature_vector(req: ETARequest):
    # hashed geocells
    o_cells = hashed_cells(req.origin_lat, req.origin_lng, RESOLUTIONS, GEO_BUCKETS)
    d_cells = hashed_cells(req.dest_lat, req.dest_lng, RESOLUTIONS, GEO_BUCKETS)
    od_cells= [ (o_cells[i] * GEO_BUCKETS + d_cells[i]) % (OD_BUCKETS) for i in range(len(RESOLUTIONS))]

    # simple uniform buckets (ensure alignment with training in production)
    mow  = minute_of_week(req.timestamp)
    dist_b = bucketize_scalar(req.distance_m)
    re_b   = bucketize_scalar(req.re_eta_seconds)
    mow_b  = bucketize_scalar(mow, lo=0, hi=10080)

    feats = [
        o_cells[0], o_cells[1], o_cells[2],
        d_cells[0], d_cells[1], d_cells[2],
        od_cells[0], od_cells[1], od_cells[2],
        dist_b, re_b, mow_b
    ]
    calib_type_id = 0 if req.request_type == "pickup" else 1
    return feats, calib_type_id

@app.post("/eta", response_model=ETAResponse)
def eta(req: ETARequest):
    feats, calib_id = build_feature_vector(req)
    # ONNX expects a tuple-like input; we pack as three inputs:
    # NOTE: we export with input_names ["feat_ids","calib_id","re_eta"]
    # We'll pass feat_ids as an array of shape [L] (we'll let ONNX handle dynamically)
    feat_ids = np.array(feats, dtype=np.int64).reshape(1, -1)  # [1, L]
    calib = np.array([calib_id], dtype=np.int64)               # [1]
    reeta = np.array([req.re_eta_seconds], dtype=np.float32)   # [1]

    # Many-Input ONNX from custom tracing: to simplify, we exported the model taking a tuple
    # We'll pack to match exporter: provide three named inputs
    outs = sess.run(output_names=None, input_feed={
        "feat_ids": feat_ids,   # Depending on trace, you may need sequence inputs; this works with our traced wrapper
        "calib_id": calib,
        "re_eta": reeta
    })
    eta, residual, bias = outs[0].item(), outs[1].item(), outs[2].item()
    return ETAResponse(
        eta_seconds=float(eta),
        residual_seconds=float(residual),
        re_eta_seconds=float(req.re_eta_seconds),
        calib_bias_seconds=float(bias),
    )
