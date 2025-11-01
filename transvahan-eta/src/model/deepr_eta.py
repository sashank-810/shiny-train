import math
import torch
import torch.nn as nn
import torch.nn.functional as F

class LinearSelfAttention(nn.Module):
    """Linear transformer block for feature interaction (orderless)."""
    def __init__(self, d_model: int):
        super().__init__()
        self.w_q = nn.Linear(d_model, d_model, bias=False)
        self.w_k = nn.Linear(d_model, d_model, bias=False)
        self.w_v = nn.Linear(d_model, d_model, bias=False)

    @staticmethod
    def phi(x):
        # elu(x) + 1, per linear transformer feature map
        return F.elu(x) + 1.0

    def forward(self, x):          # x: [B, L, d]
        Q = self.w_q(x)            # [B, L, d]
        K = self.w_k(x)            # [B, L, d]
        V = self.w_v(x)            # [B, L, d]
        Qf, Kf = self.phi(Q), self.phi(K)

        # numerator: φ(Q) · sum_j (φ(K_j) ⊗ V_j), denominator: φ(Q) · sum_j φ(K_j)
        KV = torch.einsum('blh,blm->bhm', Kf, V)     # [B, d, d]
        K1 = torch.sum(Kf, dim=1)                   # [B, d]

        num = torch.einsum('blh,bhm->blm', Qf, KV)  # [B, L, d]
        den = torch.einsum('blh,bh->bl', Qf, K1).unsqueeze(-1) + 1e-6  # [B, L, 1]
        out = num / den
        return out + x                               # residual
        

class DeeprETANet(nn.Module):
    """
    Inputs are *already bucketized* token ids per feature.
    Each feature has its own embedding table; we concat to [B, L, d].
    """
    def __init__(self, vocab_sizes, d_emb=16, calib_classes=8, hidden=2048):
        super().__init__()
        self.embs = nn.ModuleList([nn.Embedding(vs, d_emb) for vs in vocab_sizes])
        self.interact = LinearSelfAttention(d_emb)
        # Simple projection after pooling
        self.fc = nn.Sequential(
            nn.Linear(d_emb, hidden),
            nn.ReLU(inplace=True),
            nn.Linear(hidden, 1),
        )
        # Calibration head: per request_type (or composite type)
        self.calib = nn.Embedding(calib_classes, 1)

    def forward(self, feat_ids, calib_id, re_eta):
        # feat_ids: list[LongTensor] per feature, all shape [B] (or a stacked [B, L])
        xs = [emb(fid) for emb, fid in zip(self.embs, feat_ids)]   # list of [B, d_emb]
        X = torch.stack(xs, dim=1)                                 # [B, L, d_emb]
        X = self.interact(X)                                       # [B, L, d_emb]
        Xp = X.mean(dim=1)                                         # [B, d_emb] (pool)
        r = self.fc(Xp).squeeze(-1)                                # [B]
        b = self.calib(calib_id).squeeze(-1)                       # [B]
        # final ETA = RE-ETA + clamp_positive( residual + bias )
        eta = re_eta + torch.relu(r + b)
        return eta, r, b
