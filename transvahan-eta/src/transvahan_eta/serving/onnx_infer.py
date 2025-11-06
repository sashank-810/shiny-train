# src/transvahan_eta/serving/onnx_infer.py

from typing import Any, Dict, List, Optional
from pathlib import Path

import numpy as np
import torch
import yaml

from transvahan_eta.models.deepr_eta import DeeprETAModel


class ETAPredictor:
    """
    Robust ETA predictor using Deepr-ETA (PyTorch).

    - Uses CPU only by default (no CUDA).
    - Ignores actual categorical values at inference and always feeds index 0
      for each categorical feature -> guarantees no 'index out of range' errors.
    - Uses continuous features + baseline from your dataset.
    """

    def __init__(
        self,
        checkpoint_path: str = "models/deepr_eta_best.pt",
        feature_meta_path: str = "models/feature_meta.yaml",
        device: Optional[str] = "cpu",  # default CPU
    ):
        ckpt_path = Path(checkpoint_path)
        meta_path = Path(feature_meta_path)

        if not ckpt_path.exists():
            raise FileNotFoundError(f"Checkpoint not found at {ckpt_path}")
        if not meta_path.exists():
            raise FileNotFoundError(f"Feature metadata not found at {meta_path}")

        # Force CPU unless explicitly overridden
        if device is None:
            device = "cpu"
        self.device = torch.device(device)

        # Load feature metadata
        with open(meta_path, "r") as f:
            meta = yaml.safe_load(f)

        self.cont_cols: List[str] = meta["cont_cols"]
        self.cat_cols: List[str] = meta["cat_cols"]
        cat_cardinalities: Dict[str, int] = meta["cat_cardinalities"]

        # Load checkpoint
        ckpt = torch.load(ckpt_path, map_location=self.device)

        # Baseline column name used during training
        feature_spec = ckpt.get("feature_spec", {})
        self.baseline_col: str = feature_spec.get("baseline_col", "baseline_eta_s")

        # Build model (same shape as during training)
        self.model = DeeprETAModel(
            cat_cardinalities=cat_cardinalities,
            num_continuous=len(self.cont_cols),
            embedding_dim=16,
            hidden_sizes=[256, 128, 64],
            dropout=0.1,
        )
        self.model.load_state_dict(ckpt["state_dict"])
        self.model.to(self.device)
        self.model.eval()

    def _encode_batch(self, records: List[Dict[str, Any]]):
        """
        Turn a list of feature dicts into model tensors.

        Categorical features:
          - we DO NOT use the string values
          - we just send zeros, which always map to a valid embedding row
        """
        n = len(records)
        if n == 0:
            raise ValueError("No records passed for prediction.")

        # Continuous features
        cont_array = np.zeros((n, len(self.cont_cols)), dtype=np.float32)
        baseline = np.zeros(n, dtype=np.float32)

        for i, rec in enumerate(records):
            for j, col in enumerate(self.cont_cols):
                if col not in rec:
                    raise KeyError(f"Missing continuous feature '{col}' in record {i}")
                cont_array[i, j] = float(rec[col])

            if self.baseline_col not in rec:
                raise KeyError(f"Missing baseline field '{self.baseline_col}' in record {i}")
            baseline[i] = float(rec[self.baseline_col])

        # Categorical features → always 0 (valid index)
        if self.cat_cols:
            cat_array = np.zeros((n, len(self.cat_cols)), dtype=np.int64)
        else:
            cat_array = np.zeros((n, 0), dtype=np.int64)

        x_cont_t = torch.from_numpy(cont_array).to(self.device)
        x_cat_t = torch.from_numpy(cat_array).to(self.device)
        baseline_t = torch.from_numpy(baseline).to(self.device)

        return x_cont_t, x_cat_t, baseline_t

    def predict_many(self, records: List[Dict[str, Any]]) -> List[float]:
        x_cont_t, x_cat_t, baseline_t = self._encode_batch(records)
        with torch.no_grad():
            residual = self.model(x_cont_t, x_cat_t)
            eta = baseline_t + residual
        return eta.cpu().numpy().tolist()

    def predict_one(self, record: Dict[str, Any]) -> float:
        return self.predict_many([record])[0]
