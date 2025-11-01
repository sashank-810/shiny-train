import yaml
from pathlib import Path

def load_feature_cfg(path="configs/features.yaml"):
    with open(path, "r") as f:
        return yaml.safe_load(f)

def build_vocab_sizes(feature_cfg):
    sizes = []
    for f in feature_cfg["ordered_features"]:
        sizes.append(int(feature_cfg["vocab"][f]))
    return sizes, int(feature_cfg["calibration"]["num_classes"])
