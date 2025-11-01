import numpy as np

def p50(x): return float(np.percentile(x, 50))
def p95(x): return float(np.percentile(x, 95))
