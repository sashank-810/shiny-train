import torch
from torch.utils.data import DataLoader, TensorDataset
from transvahan_eta.models.deepr_eta_wrapper import DeeprETAWrapper
from transvahan_eta.models.loss import AsymmetricHuberLoss

def test_overfit_tiny_batch():
    vocab_sizes = [16,16,16]
    model = DeeprETAWrapper(vocab_sizes, d_emb=8, calib_classes=2, hidden=16)
    loss_fn = AsymmetricHuberLoss(delta=60.0, omega=0.6)
    opt = torch.optim.Adam(model.parameters(), lr=0.01)

    B, L = 32, len(vocab_sizes)
    feat_ids_2d = torch.randint(0, 16, (B, L))
    calib = torch.zeros(B, dtype=torch.long)
    reeta = torch.ones(B) * 300.0
    y = reeta + 30.0

    for _ in range(200):
        eta, _, _ = model(feat_ids_2d, calib, reeta)
        loss = loss_fn(eta, y)
        opt.zero_grad()
        loss.backward()
        opt.step()

    assert loss.item() < 5.0
