from pathlib import Path
from ..config.load_config import load_yaml

def load_model_feature_cfg(path: str | Path = "configs/model_deepr.yaml"):
    cfg = load_yaml(path)
    ordered = cfg["ordered_features"]
    vocab_sizes = [int(cfg["vocab"][f]) for f in ordered]
    calib_classes = int(cfg["calibration"]["num_classes"])
    return ordered, vocab_sizes, calib_classes
