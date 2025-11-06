import pandas as pd
from typing import Tuple

def time_based_split(
    df: pd.DataFrame,
    train_frac: float,
    val_frac: float
) -> Tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    df = df.sort_values("timestamp").reset_index(drop=True)
    n = len(df)
    n_train = int(train_frac * n)
    n_val = int(val_frac * n)
    train = df.iloc[:n_train]
    val = df.iloc[n_train:n_train + n_val]
    test = df.iloc[n_train + n_val:]
    return train, val, test
