from pathlib import Path
import pandas as pd

REQUIRED_COLUMNS = [
    "origin_lat", "origin_lng",
    "dest_lat", "dest_lng",
    "timestamp",
    "distance_m",
    "re_eta_seconds",
    "ata_seconds",
    "request_type",
]

def load_raw_csv(path: str | Path) -> pd.DataFrame:
    path = Path(path)
    df = pd.read_csv(path)
    missing = [c for c in REQUIRED_COLUMNS if c not in df.columns]
    if missing:
        raise ValueError(f"Missing required columns in {path}: {missing}")
    return df
