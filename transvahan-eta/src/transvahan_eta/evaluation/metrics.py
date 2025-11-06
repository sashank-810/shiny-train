# src/transvahan_eta/evaluation/metrics.py

from typing import Dict, Iterable

import numpy as np
import pandas as pd


def mae(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    return float(np.mean(np.abs(y_true - y_pred)))


def rmse(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    return float(np.sqrt(np.mean((y_true - y_pred) ** 2)))


def mape(y_true: np.ndarray, y_pred: np.ndarray, eps: float = 1e-6) -> float:
    denom = np.maximum(np.abs(y_true), eps)
    return float(np.mean(np.abs(y_true - y_pred) / denom) * 100.0)


def percentile_errors(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    percentiles: Iterable[int] = (50, 90, 95),
) -> Dict[int, float]:
    err = np.abs(y_true - y_pred)
    res: Dict[int, float] = {}
    for p in percentiles:
        res[int(p)] = float(np.percentile(err, p))
    return res


def route_level_mae(
    df: pd.DataFrame,
    y_col: str,
    pred_col: str,
) -> Dict[str, float]:
    """
    Compute MAE per route_id.
    """
    results: Dict[str, float] = {}
    for r, grp in df.groupby("route_id"):
        results[str(r)] = float(
            np.mean(np.abs(grp[y_col].values - grp[pred_col].values))
        )
    return results
