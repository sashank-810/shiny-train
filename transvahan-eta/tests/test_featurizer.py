from pathlib import Path
import pandas as pd
from transvahan_eta.features.featurize import featurize_split
from transvahan_eta.config.load_config import load_yaml

def test_featurize_smoke(tmp_path):
    cfg = load_yaml("configs/data.yaml")
    df = pd.DataFrame({
        "origin_lat":[17.5], "origin_lng":[78.5],
        "dest_lat":[17.6], "dest_lng":[78.6],
        "timestamp":[1_700_000_000],
        "distance_m":[2500.0],
        "re_eta_seconds":[400.0],
        "ata_seconds":[390.0],
        "request_type":["pickup"],
    })
    out_dir = tmp_path / "processed"
    featurize_split(df, cfg, "train", out_dir)
    assert (out_dir / "train.jsonl").exists()
