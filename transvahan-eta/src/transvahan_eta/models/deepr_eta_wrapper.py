import torch
import torch.nn as nn
from .deepr_eta import DeeprETANet

class DeeprETAWrapper(nn.Module):
    """
    Wraps DeeprETANet to accept:
    - feat_ids_2d: [B, L] int64
    - calib_id:    [B]   int64
    - re_eta:      [B]   float32
    """
    def __init__(self, vocab_sizes, d_emb=16, calib_classes=2, hidden=2048):
        super().__init__()
        self.L = len(vocab_sizes)
        self.core = DeeprETANet(vocab_sizes, d_emb=d_emb,
                                calib_classes=calib_classes, hidden=hidden)

    def forward(self, feat_ids_2d, calib_id, re_eta):
        feat_list = [feat_ids_2d[:, i] for i in range(feat_ids_2d.size(1))]
        eta, r, b = self.core(feat_list, calib_id, re_eta)
        return eta, r, b
