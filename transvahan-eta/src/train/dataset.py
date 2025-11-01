import torch
from torch.utils.data import Dataset

class EtaDataset(Dataset):
    def __init__(self, rows, feature_order):
        self.rows = rows
        self.feature_order = feature_order

    def __len__(self): return len(self.rows)

    def __getitem__(self, i):
        r = self.rows[i]
        feat_ids = [torch.tensor(int(r[f]), dtype=torch.long) for f in self.feature_order]
        calib_id = torch.tensor(int(r["calib_type_id"]), dtype=torch.long)
        re_eta = torch.tensor(float(r["re_eta_seconds"]), dtype=torch.float32)
        label  = torch.tensor(float(r["ata_seconds"]), dtype=torch.float32)
        return feat_ids, calib_id, re_eta, label
