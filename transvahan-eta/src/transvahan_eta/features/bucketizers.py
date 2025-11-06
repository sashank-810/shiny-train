import numpy as np

class QuantileBucketizer:
    def __init__(self, n_bins: int = 128):
        self.n_bins = n_bins
        self.edges = None

    def fit(self, x):
        x = np.asarray(x, dtype=float)
        x = x[~np.isnan(x)]
        qs = np.linspace(0, 1, self.n_bins + 1)
        edges = np.quantile(x, qs)
        self.edges = np.maximum.accumulate(edges)  # enforce monotonic
        return self

    def transform(self, x):
        if self.edges is None:
            raise RuntimeError("Bucketizer not fit.")
        x = np.asarray(x, dtype=float)
        idx = np.digitize(x, self.edges[1:-1], right=True)
        idx = np.clip(idx, 0, self.n_bins - 1)
        return idx.astype(int)

    def fit_transform(self, x):
        self.fit(x)
        return self.transform(x)
