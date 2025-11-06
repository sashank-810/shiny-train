# scripts/smoke_infer.py

"""
Quick smoke test for ETA prediction.

Usage:
  # 1) Random sample from test.csv:
  python scripts/smoke_infer.py

  # 2) Custom features:
  python scripts/smoke_infer.py \
    --route_id R1 \
    --stop_id R1_S5 \
    --hour_bin 9 \
    --dow 1 \
    --remaining_distance_m 1200 \
    --speed_mps 6.0 \
    --delta_t_from_start_s 300 \
    --baseline_eta_s 220
"""

import argparse
from pathlib import Path

import pandas as pd

from transvahan_eta.serving.onnx_infer import ETAPredictor


PROJECT_ROOT = Path(__file__).resolve().parents[1]
TEST_PATH = PROJECT_ROOT / "data" / "processed" / "test.csv"


def parse_args():
    p = argparse.ArgumentParser()
    p.add_argument("--route_id", type=str, default=None)
    p.add_argument("--stop_id", type=str, default=None)
    p.add_argument("--hour_bin", type=int, default=None)
    p.add_argument("--dow", type=int, default=None)
    p.add_argument("--remaining_distance_m", type=float, default=None)
    p.add_argument("--speed_mps", type=float, default=None)
    p.add_argument("--delta_t_from_start_s", type=float, default=None)
    p.add_argument("--baseline_eta_s", type=float, default=None)
    return p.parse_args()


def main():
    args = parse_args()

    predictor = ETAPredictor()

    if not TEST_PATH.exists():
        raise FileNotFoundError(
            f"{TEST_PATH} not found. Make sure you have data/processed/test.csv"
        )

    df_test = pd.read_csv(TEST_PATH)

    # If anything is missing, sample an example row from test set
    if any(
        getattr(args, name) is None
        for name in [
            "route_id",
            "stop_id",
            "hour_bin",
            "dow",
            "remaining_distance_m",
            "speed_mps",
            "delta_t_from_start_s",
            "baseline_eta_s",
        ]
    ):
        row = df_test.sample(1, random_state=0).iloc[0]
        rec = {
            "route_id": row["route_id"],
            "stop_id": row["stop_id"],
            "hour_bin": int(row["hour_bin"]),
            "dow": int(row["dow"]),
            "remaining_distance_m": float(row["remaining_distance_m"]),
            "speed_mps": float(row["speed_mps"]),
            "delta_t_from_start_s": float(row["delta_t_from_start_s"]),
            "baseline_eta_s": float(row["baseline_eta_s"]),
        }
        print("ℹ️ Using sample from test.csv:")
        print(rec)
        y_true = float(row["actual_eta_s"])
    else:
        rec = {
            "route_id": args.route_id,
            "stop_id": args.stop_id,
            "hour_bin": args.hour_bin,
            "dow": args.dow,
            "remaining_distance_m": args.remaining_distance_m,
            "speed_mps": args.speed_mps,
            "delta_t_from_start_s": args.delta_t_from_start_s,
            "baseline_eta_s": args.baseline_eta_s,
        }
        print("ℹ️ Using CLI-provided input:")
        print(rec)
        y_true = None

    eta_s = predictor.predict_one(rec)
    eta_min = eta_s / 60.0
    residual = eta_s - rec["baseline_eta_s"]

    print("\n✅ Prediction:")
    print(f"  Predicted ETA : {eta_s:.2f} s ({eta_min:.2f} min)")
    print(f"  Baseline ETA  : {rec['baseline_eta_s']:.2f} s")
    print(f"  Residual      : {residual:.2f} s")
    if y_true is not None:
        print(f"  True ETA      : {y_true:.2f} s")
        print(f"  Abs error     : {abs(eta_s - y_true):.2f} s")


if __name__ == "__main__":
    main()
