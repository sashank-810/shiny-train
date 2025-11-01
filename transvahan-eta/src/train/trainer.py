import torch, numpy as np
from torch.utils.data import DataLoader
from ..model.deepr_eta import DeeprETANet
from ..model.loss import AsymmetricHuberLoss

def train_loop(train_ds, val_ds, vocab_sizes, calib_classes, cfg):
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = DeeprETANet(vocab_sizes, d_emb=cfg["d_emb"], calib_classes=calib_classes,
                        hidden=cfg["hidden"]).to(device)
    loss_fn = AsymmetricHuberLoss(delta=cfg["loss"]["delta"], omega=cfg["loss"]["omega"])
    opt = torch.optim.AdamW(model.parameters(), lr=cfg["lr"])
    tr = DataLoader(train_ds, batch_size=cfg["bs"], shuffle=True, num_workers=2)
    va = DataLoader(val_ds, batch_size=cfg["bs"], shuffle=False, num_workers=2)

    def epoch(split):
        dl = tr if split=="train" else va
        model.train(split=="train")
        tot_loss, n, abs_errs = 0.0, 0, []
        for feat_ids, calib_id, re_eta, y in dl:
            feat_ids = [t.to(device) for t in feat_ids]
            calib_id, re_eta, y = calib_id.to(device), re_eta.to(device), y.to(device)
            with torch.set_grad_enabled(split=="train"):
                y_hat, _, _ = model(feat_ids, calib_id, re_eta)
                loss = loss_fn(y_hat, y)
                if split=="train":
                    opt.zero_grad(); loss.backward(); opt.step()
            bs = y.size(0)
            tot_loss += loss.item() * bs
            abs_errs.append(torch.abs(y_hat - y).detach().cpu().numpy())
            n += bs
        abs_errs = np.concatenate(abs_errs) if len(abs_errs) else np.array([0.0])
        return tot_loss/n, float(abs_errs.mean())

    for ep in range(cfg["epochs"]):
        tr_loss, tr_mae = epoch("train")
        va_loss, va_mae = epoch("val")
        print(f"epoch {ep:02d} | train loss {tr_loss:.3f} mae {tr_mae:.2f} | "
              f"val loss {va_loss:.3f} mae {va_mae:.2f}")
    return model
