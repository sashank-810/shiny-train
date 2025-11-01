import numpy as np

class QuantileBucketizer:
    def __init__(self, n_bins=128, eps=1e-9):
        self.n_bins = n_bins
        self.eps = eps
        self.edges = None

    def fit(self, x):
        x = np.asarray(x, dtype=float)
        x = x[~np.isnan(x)]
        qs = np.linspace(0, 1, self.n_bins + 1)
        self.edges = np.quantile(x, qs)
        # de-dup edges (monotonic enforce)
        self.edges = np.maximum.accumulate(self.edges)
        return self

    def transform(self, x):
        x = np.asarray(x, dtype=float)
        if self.edges is None:
            raise RuntimeError("Bucketizer not fit.")
        # np.digitize returns in [1..len(edges)], clip to [0..n_bins-1]
        idx = np.digitize(x, self.edges[1:-1], right=True)
        return np.clip(idx, 0, self.n_bins - 1).astype(np.int64)

    def fit_transform(self, x):
        return self.fit(x).transform(x)
