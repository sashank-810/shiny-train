# src/transvahan_eta/evaluation/evaluate_cli.py

import argparse
import os
from pathlib import Path
from typing import Dict, List

import numpy as np
import pandas as pd
import torch
import yaml

from transvahan_eta.models.deepr_eta import DeeprETAModel
from transvahan_eta.training.dataset import build_cat_mappings, FeatureSpec
from transvahan_eta.evaluation.metrics import (
    mae,
    rmse,
    mape,
    percentile_errors,
    route_level_mae,
)


def load_model_and_meta(
    ckpt_path: Path,
    feature_meta_path: Path,
    device: torch.device,
) -> Dict:
    with open(feature_meta_path, "r") as f:
        meta = yaml.safe_load(f)

    cont_cols = meta["cont_cols"]
    cat_cols = meta["cat_cols"]
    cat_cardinalities = meta["cat_cardinalities"]

    ckpt = torch.load(ckpt_path, map_location=device)

    model = DeeprETAModel(
        cat_cardinalities=cat_cardinalities,
        num_continuous=len(cont_cols),
        embedding_dim=16,
        hidden_sizes=[256, 128, 64],
        dropout=0.1,
    )
    model.load_state_dict(ckpt["state_dict"])
    model.to(device)
    model.eval()

    return {
        "model": model,
        "cont_cols": cont_cols,
        "cat_cols": cat_cols,
        "cat_cardinalities": cat_cardinalities,
        "ckpt": ckpt,
    }


def main():
    parser = argparse.ArgumentParser(description="Evaluate Deepr-ETA model on test set")
    parser.add_argument(
        "--config",
        type=str,
        default="configs/eval.yaml",
        help="Path to eval config",
    )
    parser.add_argument(
        "--device",
        type=str,
        default="cuda" if torch.cuda.is_available() else "cpu",
    )
    args = parser.parse_args()

    device = torch.device(args.device)

    # Load eval + data config
    with open(args.config, "r") as f:
        eval_cfg = yaml.safe_load(f)

    with open(eval_cfg["data_config"], "r") as f:
        data_cfg_all = yaml.safe_load(f)

    data_cfg = data_cfg_all["data"]
    feat_cfg = data_cfg_all["features"]
    target_cfg = data_cfg_all["target"]

    test_path = data_cfg["test_path"]
    if not os.path.exists(test_path):
        raise FileNotFoundError(f"Test data not found at {test_path}")

    df_test = pd.read_csv(test_path)
    print(f"Using {len(df_test)} rows from {test_path} for evaluation.")

    target_col = target_cfg["column"]
    baseline_col = target_cfg["baseline_column"]
    cont_cols: List[str] = feat_cfg["continuous"]
    cat_cols: List[str] = feat_cfg["categorical"]

    # Load model + feature meta
    ckpt_path = Path(eval_cfg["model"]["checkpoint_path"])
    feature_meta_path = Path("models") / "feature_meta.yaml"
    loaded = load_model_and_meta(ckpt_path, feature_meta_path, device)

    model = loaded["model"]
    cont_cols_meta = loaded["cont_cols"]
    cat_cols_meta = loaded["cat_cols"]
    ckpt = loaded["ckpt"]

    assert cont_cols_meta == cont_cols, "Continuous feature mismatch between train and eval."
    assert cat_cols_meta == cat_cols, "Categorical feature mismatch between train and eval."

    # Use mapping from training
    cat_mappings_ckpt: Dict[str, Dict] = ckpt.get("cat_mappings")
    if cat_mappings_ckpt is None:
        cat_mappings_ckpt = build_cat_mappings(df_test, cat_cols)

    # Build arrays
    cont_array = df_test[cont_cols].astype(np.float32).values
    baseline = df_test[baseline_col].astype(np.float32).values
    y_true = df_test[target_col].astype(np.float32).values

    cat_arrays = []
    for col in cat_cols:
        mapping = cat_mappings_ckpt[col]["to_idx"]
        cat_idx = (
            df_test[col]
            .map(mapping)
            .fillna(0)
            .astype(np.int64)
            .values
        )
        cat_arrays.append(cat_idx)
    if cat_arrays:
        cat_array = np.stack(cat_arrays, axis=1)
    else:
        cat_array = np.zeros((len(df_test), 0), dtype=np.int64)

    x_cont_t = torch.from_numpy(cont_array).to(device)
    x_cat_t = torch.from_numpy(cat_array).to(device)
    baseline_t = torch.from_numpy(baseline).to(device)

    with torch.no_grad():
        residual = model(x_cont_t, x_cat_t)
        y_pred = baseline_t + residual
        y_pred_np = y_pred.cpu().numpy()

    # Baseline metrics
    print("\n📏 Baseline metrics (baseline_eta_s):")
    mae_base = mae(y_true, baseline)
    rmse_base = rmse(y_true, baseline)
    mape_base = mape(y_true, baseline)
    p_err_base = percentile_errors(y_true, baseline)
    print(f"  MAE  = {mae_base:.2f} s")
    print(f"  RMSE = {rmse_base:.2f} s")
    print(f"  MAPE = {mape_base:.2f} %")
    print("  Percentiles:", ", ".join([f"P{p}={v:.2f}" for p, v in p_err_base.items()]))

    # Model metrics
    print("\n🤖 Model metrics:")
    mae_model = mae(y_true, y_pred_np)
    rmse_model = rmse(y_true, y_pred_np)
    mape_model = mape(y_true, y_pred_np)
    p_err_model = percentile_errors(y_true, y_pred_np)
    print(f"  MAE  = {mae_model:.2f} s")
    print(f"  RMSE = {rmse_model:.2f} s")
    print(f"  MAPE = {mape_model:.2f} %")
    print("  Percentiles:", ", ".join([f"P{p}={v:.2f}" for p, v in p_err_model.items()]))

    improvement = mae_base - mae_model
    print(f"\n📈 MAE improvement over baseline = {improvement:.2f} s (positive is good)")

    # Route-level MAE
    df_eval = df_test.copy()
    df_eval["pred_eta_s"] = y_pred_np
    route_mae = route_level_mae(df_eval, y_col=target_col, pred_col="pred_eta_s")
    print("\n🚍 Route-level MAE (seconds) [first 20 routes]:")
    for r, v in list(route_mae.items())[:20]:
        print(f"  route_id={r}: MAE={v:.2f}")

    # Save predictions for plotting
    exp_dir = Path("experiments") / "eta_plots"
    exp_dir.mkdir(parents=True, exist_ok=True)
    preds_path = exp_dir / "predictions.csv"
    df_eval.to_csv(preds_path, index=False)
    print(f"\n💾 Saved predictions to {preds_path}")


if __name__ == "__main__":
    main()
