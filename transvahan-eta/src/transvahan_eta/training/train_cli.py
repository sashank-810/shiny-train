# src/transvahan_eta/training/train_cli.py

import argparse
import os
from pathlib import Path
from typing import Dict, List

import numpy as np
import pandas as pd
import torch
import yaml
from torch.utils.data import DataLoader

from transvahan_eta.training.dataset import ETADataset, FeatureSpec, build_cat_mappings
from transvahan_eta.training.trainer import Trainer
from transvahan_eta.models.deepr_eta import DeeprETAModel


def main():
    parser = argparse.ArgumentParser(description="Train Deepr-ETA ETA model")
    parser.add_argument(
        "--config",
        type=str,
        default="configs/train_local.yaml",
        help="Path to YAML config",
    )
    parser.add_argument(
        "--device",
        type=str,
        default="cuda" if torch.cuda.is_available() else "cpu",
    )
    args = parser.parse_args()

    with open(args.config, "r") as f:
        cfg = yaml.safe_load(f)

    # Load data config
    data_cfg_path = cfg["data_config"]
    with open(data_cfg_path, "r") as f:
        data_cfg_all = yaml.safe_load(f)

    data_cfg = data_cfg_all["data"]
    feat_cfg = data_cfg_all["features"]
    target_cfg = data_cfg_all["target"]

    train_csv = data_cfg["train_csv"]
    val_csv = data_cfg["val_csv"]

    if not os.path.exists(train_csv):
        raise FileNotFoundError(
            f"{train_csv} not found. Run scripts/prepare_data.py to create splits."
        )
    if not os.path.exists(val_csv):
        raise FileNotFoundError(
            f"{val_csv} not found. Run scripts/prepare_data.py to create splits."
        )

    seed = data_cfg.get("random_seed", 42)
    np.random.seed(seed)
    torch.manual_seed(seed)

    df_train = pd.read_csv(train_csv)
    df_val = pd.read_csv(val_csv)

    print(f"📊 Using train={len(df_train)}, val={len(df_val)} rows for training.")

    cont_cols: List[str] = feat_cfg["continuous"]
    cat_cols: List[str] = feat_cfg["categorical"]
    target_col = target_cfg["column"]
    baseline_col = target_cfg["baseline_column"]

    spec = FeatureSpec(
        cont_cols=cont_cols,
        cat_cols=cat_cols,
        target_col=target_col,
        baseline_col=baseline_col,
    )

    # Build categorical mappings on train set only
    cat_mappings = build_cat_mappings(df_train, cat_cols)

    # Save feature meta for eval/serving
    Path("models").mkdir(exist_ok=True)
    mapping_path = Path("models") / "feature_meta.yaml"
    with open(mapping_path, "w") as f:
        yaml.safe_dump(
            {
                "cont_cols": cont_cols,
                "cat_cols": cat_cols,
                "cat_cardinalities": {
                    col: m["cardinality"] for col, m in cat_mappings.items()
                },
            },
            f,
        )
    print(f"📁 Saved feature metadata to {mapping_path}")

    # Datasets & loaders
    train_ds = ETADataset(df_train, spec, cat_mappings)
    val_ds = ETADataset(df_val, spec, cat_mappings)

    train_loader = DataLoader(
        train_ds,
        batch_size=cfg["training"]["batch_size"],
        shuffle=True,
        num_workers=cfg["training"].get("num_workers", 0),
    )
    val_loader = DataLoader(
        val_ds,
        batch_size=cfg["training"]["batch_size"],
        shuffle=False,
        num_workers=cfg["training"].get("num_workers", 0),
    )

    cat_cardinalities: Dict[str, int] = {
        col: m["cardinality"] for col, m in cat_mappings.items()
    }
    num_cont = len(cont_cols)

    model_cfg = cfg["model"]
    model = DeeprETAModel(
        cat_cardinalities=cat_cardinalities,
        num_continuous=num_cont,
        embedding_dim=model_cfg["embedding_dim"],
        hidden_sizes=model_cfg["hidden_sizes"],
        dropout=model_cfg["dropout"],
    )

    train_cfg = cfg["training"]

    trainer = Trainer(
        model=model,
        train_loader=train_loader,
        val_loader=val_loader,
        huber_delta=float(train_cfg["huber_delta"]),
        under_weight=float(train_cfg["under_weight"]),
        lr=float(train_cfg["lr"]),
        weight_decay=float(train_cfg["weight_decay"]),
        device=args.device,
        early_stopping_patience=int(train_cfg.get("early_stopping_patience", 3)),
    )

    result = trainer.train_epochs(num_epochs=train_cfg["num_epochs"])
    best_state = result["best_state_dict"]

    ckpt_path = cfg["output"]["checkpoint_path"]
    if best_state is not None:
        torch.save(
            {
                "state_dict": best_state,
                "cat_mappings": cat_mappings,
                "feature_spec": {
                    "cont_cols": cont_cols,
                    "cat_cols": cat_cols,
                    "target_col": target_col,
                    "baseline_col": baseline_col,
                },
            },
            ckpt_path,
        )
        print(f"✅ Saved best model to {ckpt_path}")
    else:
        print("⚠️ Training finished but no best_state found (unexpected).")


if __name__ == "__main__":
    main()
