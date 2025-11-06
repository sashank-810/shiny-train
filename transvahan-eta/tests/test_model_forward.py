import torch
from transvahan_eta.features.build_feature_spec import load_model_feature_cfg
from transvahan_eta.models.deepr_eta_wrapper import DeeprETAWrapper

def test_forward_shapes():
    feature_order, vocab_sizes, calib_classes = load_model_feature_cfg()
    model = DeeprETAWrapper(vocab_sizes, d_emb=16, calib_classes=calib_classes, hidden=64)
    B, L = 4, len(vocab_sizes)
    feat_ids_2d = torch.randint(0, 10, (B, L), dtype=torch.long)
    calib = torch.zeros(B, dtype=torch.long)
    reeta = torch.ones(B, dtype=torch.float32) * 300.0
    eta, r, b = model(feat_ids_2d, calib, reeta)
    assert eta.shape == (B,)
    assert (eta > 0).all()
