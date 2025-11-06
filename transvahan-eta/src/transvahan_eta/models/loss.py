# src/transvahan_eta/models/loss.py

import torch
import torch.nn as nn


class AsymmetricHuberLoss(nn.Module):
    """
    Asymmetric Huber loss for ETA:

    - Standard Huber around 0 with threshold delta.
    - Underprediction (pred < target) is weighted more (under_weight),
      because being late is worse than being early.
    """

    def __init__(self, delta: float = 60.0, under_weight: float = 2.0):
        super().__init__()
        self.delta = delta
        self.under_weight = under_weight

    def forward(self, pred: torch.Tensor, target: torch.Tensor) -> torch.Tensor:
        error = pred - target
        abs_error = torch.abs(error)

        delta_tensor = torch.tensor(self.delta, device=error.device)
        quadratic = torch.minimum(abs_error, delta_tensor)
        linear = abs_error - quadratic

        huber = 0.5 * quadratic**2 + self.delta * linear

        weights = torch.ones_like(error)
        weights[error < 0] = self.under_weight  # heavier penalty for underprediction

        loss = (weights * huber).mean()
        return loss
