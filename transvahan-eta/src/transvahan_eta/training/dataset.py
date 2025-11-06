# src/transvahan_eta/training/dataset.py

from dataclasses import dataclass
from typing import Dict, List

import numpy as np
import pandas as pd
import torch
from torch.utils.data import Dataset


@dataclass
class FeatureSpec:
    cont_cols: List[str]
    cat_cols: List[str]
    target_col: str
    baseline_col: str


def build_cat_mappings(df: pd.DataFrame, cat_cols: List[str]) -> Dict[str, Dict]:
    """
    Build mapping dicts for each categorical column:
    {col_name: {"to_idx": {value: idx}, "cardinality": int}}
    """
    mappings: Dict[str, Dict] = {}
    for col in cat_cols:
        uniques = df[col].astype("category").cat.categories.tolist()
        to_idx = {v: i for i, v in enumerate(uniques)}
        mappings[col] = {"to_idx": to_idx, "cardinality": len(uniques)}
    return mappings


class ETADataset(Dataset):
    """
    Tabular ETA dataset:

    Returns dict with:
      x_cont:   continuous features
      x_cat:    categorical features (indices)
      baseline: baseline_eta_s
      y:        actual_eta_s
    """

    def __init__(
        self,
        df: pd.DataFrame,
        spec: FeatureSpec,
        cat_mappings: Dict[str, Dict],
    ):
        self.df = df.reset_index(drop=True)
        self.spec = spec
        self.cat_mappings = cat_mappings

        self._cont = self.df[spec.cont_cols].astype(np.float32).values
        self._baseline = self.df[spec.baseline_col].astype(np.float32).values
        self._target = self.df[spec.target_col].astype(np.float32).values

        cat_arrays = []
        for col in spec.cat_cols:
            mapping = cat_mappings[col]["to_idx"]
            cat_idx = (
                self.df[col]
                .map(mapping)
                .fillna(0)
                .astype(np.int64)
                .values
            )
            cat_arrays.append(cat_idx)
        if cat_arrays:
            self._cat = np.stack(cat_arrays, axis=1)
        else:
            self._cat = np.zeros((len(self.df), 0), dtype=np.int64)

    def __len__(self) -> int:
        return len(self.df)

    def __getitem__(self, idx: int):
        x_cont = torch.from_numpy(self._cont[idx])
        x_cat = (
            torch.from_numpy(self._cat[idx])
            if self._cat.shape[1] > 0
            else torch.zeros(0, dtype=torch.long)
        )
        baseline = torch.tensor(self._baseline[idx], dtype=torch.float32)
        y = torch.tensor(self._target[idx], dtype=torch.float32)
        return {
            "x_cont": x_cont,
            "x_cat": x_cat,
            "baseline": baseline,
            "y": y,
        }
