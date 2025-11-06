# src/transvahan_eta/models/deepr_eta.py

from typing import Dict, List

import torch
import torch.nn as nn


class DeeprETAModel(nn.Module):
    """
    Deepr-ETA style model (simplified):

    - Embeds categorical features: route_id, stop_id, hour_bin, dow, ...
    - Concatenates embeddings with continuous features.
    - Predicts a residual Δ over the routing baseline ETA.

    Final ETA = baseline_eta_s + residual.
    """

    def __init__(
        self,
        cat_cardinalities: Dict[str, int],
        num_continuous: int,
        embedding_dim: int = 16,
        hidden_sizes: List[int] = None,
        dropout: float = 0.1,
    ):
        super().__init__()
        if hidden_sizes is None:
            hidden_sizes = [256, 128, 64]

        self.cat_feature_names = list(cat_cardinalities.keys())

        # Embedding tables for each categorical feature
        self.embeddings = nn.ModuleDict(
            {
                name: nn.Embedding(num_embeddings=card, embedding_dim=embedding_dim)
                for name, card in cat_cardinalities.items()
            }
        )

        total_emb_dim = len(cat_cardinalities) * embedding_dim
        in_dim = num_continuous + total_emb_dim

        layers: List[nn.Module] = []
        prev_dim = in_dim
        for h in hidden_sizes:
            layers.append(nn.Linear(prev_dim, h))
            layers.append(nn.ReLU())
            layers.append(nn.Dropout(dropout))
            prev_dim = h
        layers.append(nn.Linear(prev_dim, 1))  # residual output

        self.net = nn.Sequential(*layers)

    def forward(self, x_cont: torch.Tensor, x_cat: torch.Tensor) -> torch.Tensor:
        """
        x_cont: [B, C_cont]
        x_cat:  [B, C_cat] (int indices)
        returns: residual [B]
        """
        embedded = []
        for idx, name in enumerate(self.cat_feature_names):
            col = x_cat[:, idx]  # [B]
            emb = self.embeddings[name](col)  # [B, emb_dim]
            embedded.append(emb)

        if embedded:
            x_emb = torch.cat(embedded, dim=1)
            x = torch.cat([x_cont, x_emb], dim=1)
        else:
            x = x_cont

        residual = self.net(x).squeeze(-1)  # [B]
        return residual
