import os, yaml, json, random
import numpy as np
from pathlib import Path
from .dataset import EtaDataset
from .trainer import train_loop
from ..featurizer.build_feature_spec import load_feature_cfg, build_vocab_sizes
from ..model.export import export_onnx

# expects prepared parquet/jsonl with bucketized feature ids
# (produced by scripts/prepare_training_data.py)
def load_rows(path, limit=None):
    rows = []
    with open(path, "r") as f:
        for line in f:
            rows.append(json.loads(line))
    if limit: rows = rows[:limit]
    return rows

def main():
    cfg_train = yaml.safe_load(open("configs/train.yaml"))
    fcfg = load_feature_cfg("configs/features.yaml")
    feature_order = fcfg["ordered_features"]
    vocab_sizes, calib_classes = build_vocab_sizes(fcfg)

    rows = load_rows("data/train.jsonl")
    random.shuffle(rows)
    split = int(0.9 * len(rows))
    train_rows, val_rows = rows[:split], rows[split:]
    train_ds = EtaDataset(train_rows, feature_order)
    val_ds   = EtaDataset(val_rows, feature_order)

    model = train_loop(train_ds, val_ds, vocab_sizes, calib_classes, cfg_train)
    # Dummy sample for export (B=1)
    import torch
    feat_ids = [torch.zeros(1, dtype=torch.long) for _ in feature_order]
    calib_id = torch.zeros(1, dtype=torch.long)
    re_eta   = torch.zeros(1, dtype=torch.float32)
    sample = (feat_ids, calib_id, re_eta)
    Path("outputs/exports").mkdir(parents=True, exist_ok=True)
    export_onnx(model, sample, "outputs/exports/deepr_eta.onnx")

if __name__ == "__main__":
    main()
