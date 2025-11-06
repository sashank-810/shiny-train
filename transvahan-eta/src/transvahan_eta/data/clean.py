import pandas as pd

def clean_trips(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()

    # drop obviously bad rows
    df = df.dropna(subset=[
        "origin_lat", "origin_lng", "dest_lat", "dest_lng",
        "timestamp", "distance_m", "re_eta_seconds", "ata_seconds"
    ])

    df = df[df["distance_m"] > 10]
    df = df[df["distance_m"] < 50000]  # 50 km upper cap
    df = df[df["re_eta_seconds"] > 0]
    df = df[df["ata_seconds"] > 0]

    # normalize request_type
    df["request_type"] = df["request_type"].fillna("pickup").str.lower()
    df.loc[~df["request_type"].isin(["pickup", "dropoff"]), "request_type"] = "pickup"

    # ensure numeric
    for col in ["origin_lat", "origin_lng", "dest_lat", "dest_lng",
                "timestamp", "distance_m", "re_eta_seconds", "ata_seconds"]:
        df[col] = pd.to_numeric(df[col], errors="coerce")
    df = df.dropna(subset=["timestamp", "distance_m", "re_eta_seconds", "ata_seconds"])

    return df.reset_index(drop=True)
