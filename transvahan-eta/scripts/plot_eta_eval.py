# scripts/plot_eta_eval.py

"""
Generate ETA evaluation plots from predictions.csv:

  - abs_error_hist_model vs baseline
  - pred_vs_true scatter
  - error_vs_distance scatter

Outputs PNGs to experiments/eta_plots/.
"""

from pathlib import Path

import pandas as pd

from transvahan_eta.evaluation.plots import (
    plot_abs_error_histograms,
    plot_pred_vs_true_scatter,
    plot_error_vs_distance_scatter,
)


PROJECT_ROOT = Path(__file__).resolve().parents[1]
EXP_DIR = PROJECT_ROOT / "experiments" / "eta_plots"
PRED_PATH = EXP_DIR / "predictions.csv"


def main():
    if not PRED_PATH.exists():
        raise FileNotFoundError(
            f"{PRED_PATH} not found. Run evaluate_local.sh first to generate predictions."
        )

    df = pd.read_csv(PRED_PATH)
    print(f"Loaded {len(df)} rows from {PRED_PATH}")

    # These helper functions should exist in evaluation/plots.py; if not, you can adapt names.
    plot_abs_error_histograms(df, out_dir=EXP_DIR)
    plot_pred_vs_true_scatter(df, out_dir=EXP_DIR)
    plot_error_vs_distance_scatter(df, out_dir=EXP_DIR)

    print(f"✅ Plots saved to {EXP_DIR}")


if __name__ == "__main__":
    main()
