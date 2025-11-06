# src/transvahan_eta/training/trainer.py

from typing import Dict, Tuple

import torch
from torch.utils.data import DataLoader
from tqdm import tqdm

from transvahan_eta.models.deepr_eta import DeeprETAModel
from transvahan_eta.models.loss import AsymmetricHuberLoss


def mae(pred: torch.Tensor, target: torch.Tensor) -> float:
    return torch.mean(torch.abs(pred - target)).item()


def rmse(pred: torch.Tensor, target: torch.Tensor) -> float:
    return torch.sqrt(torch.mean((pred - target) ** 2)).item()


class Trainer:
    def __init__(
        self,
        model: DeeprETAModel,
        train_loader: DataLoader,
        val_loader: DataLoader,
        huber_delta: float,
        under_weight: float,
        lr: float,
        weight_decay: float,
        device: str = "cpu",
        early_stopping_patience: int = 3,
    ):
        self.device = torch.device(device)
        self.model = model.to(self.device)
        self.train_loader = train_loader
        self.val_loader = val_loader

        self.criterion = AsymmetricHuberLoss(delta=huber_delta, under_weight=under_weight)
        self.optimizer = torch.optim.Adam(
            self.model.parameters(), lr=lr, weight_decay=weight_decay
        )
        self.early_stopping_patience = early_stopping_patience

    def _step_batch(self, batch: Dict[str, torch.Tensor], train: bool) -> Tuple[float, float, float]:
        self.model.train(mode=train)

        x_cont = batch["x_cont"].to(self.device)
        x_cat = batch["x_cat"].to(self.device)
        baseline = batch["baseline"].to(self.device)
        y = batch["y"].to(self.device)

        residual = self.model(x_cont, x_cat)
        pred_eta = baseline + residual

        loss = self.criterion(pred_eta, y)
        if train:
            self.optimizer.zero_grad()
            loss.backward()
            self.optimizer.step()

        batch_mae = mae(pred_eta.detach(), y)
        batch_rmse = rmse(pred_eta.detach(), y)
        return loss.item(), batch_mae, batch_rmse

    def train_epochs(self, num_epochs: int) -> Dict[str, float]:
        best_val_loss = float("inf")
        best_state = None
        patience_counter = 0

        for epoch in range(1, num_epochs + 1):
            # Train
            train_losses, train_maes, train_rmses = [], [], []
            for batch in tqdm(self.train_loader, desc=f"Epoch {epoch} [train]"):
                loss, b_mae, b_rmse = self._step_batch(batch, train=True)
                train_losses.append(loss)
                train_maes.append(b_mae)
                train_rmses.append(b_rmse)

            # Val
            val_losses, val_maes, val_rmses = [], [], []
            with torch.no_grad():
                for batch in tqdm(self.val_loader, desc=f"Epoch {epoch} [val]"):
                    loss, b_mae, b_rmse = self._step_batch(batch, train=False)
                    val_losses.append(loss)
                    val_maes.append(b_mae)
                    val_rmses.append(b_rmse)

            train_loss = sum(train_losses) / len(train_losses)
            train_mae = sum(train_maes) / len(train_maes)
            train_rmse = sum(train_rmses) / len(train_rmses)

            val_loss = sum(val_losses) / len(val_losses)
            val_mae_ = sum(val_maes) / len(val_maes)
            val_rmse_ = sum(val_rmses) / len(val_rmses)

            print(
                f"[Epoch {epoch}] "
                f"train_loss={train_loss:.4f} val_loss={val_loss:.4f} "
                f"train_mae={train_mae:.2f} val_mae={val_mae_:.2f} "
                f"train_rmse={train_rmse:.2f} val_rmse={val_rmse_:.2f}"
            )

            if val_loss < best_val_loss:
                best_val_loss = val_loss
                best_state = self.model.state_dict()
                patience_counter = 0
            else:
                patience_counter += 1
                if patience_counter >= self.early_stopping_patience:
                    print("⏸ Early stopping triggered.")
                    break

        return {
            "best_val_loss": best_val_loss,
            "best_state_dict": best_state,
        }
