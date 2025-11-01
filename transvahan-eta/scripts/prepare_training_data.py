"""
Reads your historical trips export (CSV or Firestore export JSON),
computes buckets & hashed geocells, and writes JSONL with feature ids.
"""
import json, csv, math
from pathlib import Path
from datetime import datetime
from src.featurizer.bucketizers import QuantileBucketizer
from src.featurizer.geohash_hashing import hashed_cells

# CONFIG — tune as needed
RESOLUTIONS = (600, 1500, 5000)         # meters
GEO_BUCKETS = 8192                      # hash buckets per resolution
N_QUANT = 128

def minute_of_week(ts_utc):
    d = datetime.utcfromtimestamp(ts_utc)
    return d.weekday() * 1440 + d.hour * 60 + d.minute

def build_bucketizers(trips):
    # fit quantile bucketizers for continuous features
    dists = [float(t["distance_m"]) for t in trips]
    reeta = [float(t["re_eta_seconds"]) for t in trips]
    mow   = [minute_of_week(int(t["timestamp"])) for t in trips]
    b_dist = QuantileBucketizer(N_QUANT).fit(dists)
    b_re   = QuantileBucketizer(N_QUANT).fit(reeta)
    b_mow  = QuantileBucketizer(N_QUANT).fit(mow)
    return {"distance_m": b_dist, "re_eta_seconds": b_re, "minute_of_week": b_mow}

def as_int(x, default=0):
    try: return int(x)
    except: return default

def load_csv(path):
    rows = []
    with open(path, newline="") as f:
        r = csv.DictReader(f)
        for row in r:
            rows.append(row)
    return rows

def transform(trips, bmap):
    out = []
    for t in trips:
        lat1, lng1 = float(t["origin_lat"]), float(t["origin_lng"])
        lat2, lng2 = float(t["dest_lat"]), float(t["dest_lng"])
        re_eta = float(t["re_eta_seconds"])
        ata    = float(t["ata_seconds"])
        # hashed geocells (multi-res)
        o_cells = hashed_cells(lat1, lng1, RESOLUTIONS, GEO_BUCKETS)
        d_cells = hashed_cells(lat2, lng2, RESOLUTIONS, GEO_BUCKETS)
        od_cells= [ (o_cells[i] * GEO_BUCKETS + d_cells[i]) % (GEO_BUCKETS*2) for i in range(len(RESOLUTIONS))]

        mow = minute_of_week(int(t["timestamp"]))
        row = {
            # ordered feature ids (must match configs/features.yaml)
            "origin_cell_r0": o_cells[0],
            "origin_cell_r1": o_cells[1],
            "origin_cell_r2": o_cells[2],
            "dest_cell_r0": d_cells[0],
            "dest_cell_r1": d_cells[1],
            "dest_cell_r2": d_cells[2],
            "od_cell_r0": od_cells[0],
            "od_cell_r1": od_cells[1],
            "od_cell_r2": od_cells[2],
            "distance_bucket": int(bmap["distance_m"].transform([float(t["distance_m"])])[0]),
            "reeta_bucket": int(bmap["re_eta_seconds"].transform([re_eta])[0]),
            "mow_bucket": int(bmap["minute_of_week"].transform([mow])[0]),

            "calib_type_id": 0 if t.get("request_type","pickup")=="pickup" else 1,
            "re_eta_seconds": re_eta,
            "ata_seconds": ata,
        }
        out.append(row)
    return out

if __name__ == "__main__":
    Path("data").mkdir(exist_ok=True)
    trips = load_csv("data/trips_train.csv")
    bmap = build_bucketizers(trips)
    rows = transform(trips, bmap)
    with open("data/train.jsonl", "w") as f:
        for r in rows:
            f.write(json.dumps(r) + "\n")
    # write a minimal features.yaml
    with open("configs/features.yaml", "w") as f:
        f.write("""ordered_features:
  - origin_cell_r0
  - origin_cell_r1
  - origin_cell_r2
  - dest_cell_r0
  - dest_cell_r1
  - dest_cell_r2
  - od_cell_r0
  - od_cell_r1
  - od_cell_r2
  - distance_bucket
  - reeta_bucket
  - mow_bucket
vocab:
  origin_cell_r0: 8192
  origin_cell_r1: 8192
  origin_cell_r2: 8192
  dest_cell_r0: 8192
  dest_cell_r1: 8192
  dest_cell_r2: 8192
  od_cell_r0: 16384
  od_cell_r1: 16384
  od_cell_r2: 16384
  distance_bucket: 128
  reeta_bucket: 128
  mow_bucket: 128
calibration:
  num_classes: 2
""")
    with open("configs/train.yaml", "w") as f:
        f.write("""d_emb: 16
hidden: 2048
bs: 512
lr: 3e-4
epochs: 5
loss:
  delta: 60.0
  omega: 0.6
""")
    print("✅ Wrote data/train.jsonl + configs/*.yaml")
