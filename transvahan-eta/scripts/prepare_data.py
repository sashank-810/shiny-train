# scripts/prepare_data.py

"""
Split the full prepared dataset into train / val / test CSVs.

Inputs:
  - configs/data.yaml
    Expected structure (any of these forms works):

    Minimal (current style in transvahan-eta):
      data:
        train_path: "data/processed/train.csv"
        val_path:   "data/processed/val.csv"
        test_path:  "data/processed/test.csv"
        random_seed: 42
      # full_csv, val_ratio, test_ratio will use defaults:
      #   full_csv  = "data/processed/trips_train.csv"
      #   val_ratio = 0.1
      #   test_ratio = 0.1

    OR more explicit:
      data:
        full_csv:   "data/processed/trips_train.csv"
        train_csv:  "data/processed/train.csv"
        val_csv:    "data/processed/val.csv"
        test_csv:   "data/processed/test.csv"
        val_ratio:  0.1
        test_ratio: 0.1
        random_seed: 42

  - data/processed/trips_train.csv  (full dataset; path can be overridden via full_csv)

Outputs:
  - data/processed/train.csv
  - data/processed/val.csv
  - data/processed/test.csv
"""

from pathlib import Path

import pandas as pd
import yaml
from sklearn.model_selection import train_test_split


PROJECT_ROOT = Path(__file__).resolve().parents[1]


def load_data_config() -> dict:
    cfg_path = PROJECT_ROOT / "configs" / "data.yaml"
    if not cfg_path.exists():
        raise FileNotFoundError(f"Config not found at {cfg_path}")
    with open(cfg_path, "r") as f:
        cfg = yaml.safe_load(f)

    data_cfg = cfg.get("data", {}) or {}

    # Paths: support both old-style keys (train_csv) and new-style (train_path)
    full_csv = data_cfg.get("full_csv", "data/processed/trips_train.csv")

    train_csv = data_cfg.get(
        "train_csv",
        data_cfg.get("train_path", "data/processed/train.csv"),
    )
    val_csv = data_cfg.get(
        "val_csv",
        data_cfg.get("val_path", "data/processed/val.csv"),
    )
    test_csv = data_cfg.get(
        "test_csv",
        data_cfg.get("test_path", "data/processed/test.csv"),
    )

    # Split ratios
    val_ratio = float(data_cfg.get("val_ratio", 0.1))
    test_ratio = float(data_cfg.get("test_ratio", 0.1))

    # Seed
    random_seed = int(data_cfg.get("random_seed", 42))

    return {
        "full_csv": full_csv,
        "train_csv": train_csv,
        "val_csv": val_csv,
        "test_csv": test_csv,
        "val_ratio": val_ratio,
        "test_ratio": test_ratio,
        "random_seed": random_seed,
    }


def main():
    cfg = load_data_config()

    full_csv = PROJECT_ROOT / cfg["full_csv"]
    train_csv = PROJECT_ROOT / cfg["train_csv"]
    val_csv = PROJECT_ROOT / cfg["val_csv"]
    test_csv = PROJECT_ROOT / cfg["test_csv"]

    val_ratio = float(cfg["val_ratio"])
    test_ratio = float(cfg["test_ratio"])
    seed = int(cfg["random_seed"])

    if not full_csv.exists():
        raise FileNotFoundError(f"Full dataset not found at {full_csv}")

    print(f"📂 Loading full dataset from {full_csv} ...")
    df = pd.read_csv(full_csv)
    print(f"✅ Loaded {len(df)} rows")

    # 1) Split off test set
    df_trainval, df_test = train_test_split(
        df,
        test_size=test_ratio,
        random_state=seed,
        shuffle=True,
    )

    # 2) Split train/val from remaining
    if val_ratio > 0:
        rel_val = val_ratio / (1.0 - test_ratio)
    else:
        rel_val = 0.0

    if rel_val > 0:
        df_train, df_val = train_test_split(
            df_trainval,
            test_size=rel_val,
            random_state=seed,
            shuffle=True,
        )
    else:
        df_train, df_val = df_trainval, df_trainval.iloc[0:0]

    print(
        f"🔀 Split sizes: "
        f"train={len(df_train)}, val={len(df_val)}, test={len(df_test)} "
        f"(total={len(df)})"
    )

    out_dir = train_csv.parent
    out_dir.mkdir(parents=True, exist_ok=True)

    print(f"💾 Saving train set to {train_csv}")
    df_train.to_csv(train_csv, index=False)

    print(f"💾 Saving val set to {val_csv}")
    df_val.to_csv(val_csv, index=False)

    print(f"💾 Saving test set to {test_csv}")
    df_test.to_csv(test_csv, index=False)

    print("✅ Done splitting dataset.")


if __name__ == "__main__":
    main()
