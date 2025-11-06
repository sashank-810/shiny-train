from pathlib import Path
import json
import pandas as pd
from .bucketizers import QuantileBucketizer
from .geohash_hashing import hashed_cells, minute_of_week, uniform_bucket
from ..config.load_config import load_yaml

def build_bucketizers(df: pd.DataFrame, n_bins: int):
    b_dist = QuantileBucketizer(n_bins).fit(df["distance_m"].values)
    b_re   = QuantileBucketizer(n_bins).fit(df["re_eta_seconds"].values)
    mow    = df["timestamp"].map(minute_of_week).values
    b_mow  = QuantileBucketizer(n_bins).fit(mow)
    return {"distance_m": b_dist, "re_eta_seconds": b_re, "minute_of_week": b_mow}

def featurize_split(df: pd.DataFrame, cfg_data: dict, split_name: str, out_dir: Path):
    out_dir.mkdir(parents=True, exist_ok=True)
    res = cfg_data["features"]["geo_resolutions_m"]
    geo_buckets = cfg_data["features"]["geo_buckets"]
    od_buckets  = cfg_data["features"]["od_buckets"]
    n_bins      = cfg_data["features"]["n_quantile_buckets"]

    # fit bucketizers on TRAIN only; for val/test we reuse (caller must pass same bucketizers)
    if split_name == "train":
        bmap = build_bucketizers(df, n_bins)
    else:
        # should be passed in via cfg_data["bucketizers"]; here we fallback to uniform ranges
        bmap = None

    rows = []
    for _, row in df.iterrows():
        lat1, lng1 = float(row["origin_lat"]), float(row["origin_lng"])
        lat2, lng2 = float(row["dest_lat"]), float(row["dest_lng"])
        re_eta = float(row["re_eta_seconds"])
        ata    = float(row["ata_seconds"])

        o_cells = hashed_cells(lat1, lng1, res, geo_buckets)
        d_cells = hashed_cells(lat2, lng2, res, geo_buckets)
        od_cells= [ (o_cells[i] * geo_buckets + d_cells[i]) % od_buckets for i in range(len(res))]

        mow = minute_of_week(int(row["timestamp"]))

        if bmap is not None:
            dist_b = int(bmap["distance_m"].transform([row["distance_m"]])[0])
            re_b   = int(bmap["re_eta_seconds"].transform([re_eta])[0])
            mow_b  = int(bmap["minute_of_week"].transform([mow])[0])
        else:
            # fallback uniform if needed
            dist_b = uniform_bucket(row["distance_m"], n_bins, 0.0, 50000.0)
            re_b   = uniform_bucket(re_eta, n_bins, 0.0, 7200.0)
            mow_b  = uniform_bucket(mow, n_bins, 0.0, 10080.0)

        calib_type_id = 0 if row["request_type"] == "pickup" else 1

        rec = {
            "origin_cell_r0": o_cells[0],
            "origin_cell_r1": o_cells[1],
            "origin_cell_r2": o_cells[2],
            "dest_cell_r0": d_cells[0],
            "dest_cell_r1": d_cells[1],
            "dest_cell_r2": d_cells[2],
            "od_cell_r0": od_cells[0],
            "od_cell_r1": od_cells[1],
            "od_cell_r2": od_cells[2],
            "distance_bucket": dist_b,
            "reeta_bucket": re_b,
            "mow_bucket": mow_b,
            "calib_type_id": calib_type_id,
            "re_eta_seconds": re_eta,
            "ata_seconds": ata,
        }
        rows.append(rec)

    out_path = out_dir / f"{split_name}.jsonl"
    with out_path.open("w") as f:
        for r in rows:
            f.write(json.dumps(r) + "\n")
    return out_path
