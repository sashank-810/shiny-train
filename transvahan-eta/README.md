# TransVahan ETA Lab

Independent ETA modelling lab inspired by Uber's DeeprETA architecture.

## Quickstart

```bash
pip install -r requirements.txt

# 1) Put your raw trips CSV as: data/raw/trips.csv
#    Required columns (min):
#    origin_lat, origin_lng, dest_lat, dest_lng, timestamp,
#    distance_m, re_eta_seconds, ata_seconds, request_type

python scripts/prepare_data.py --config configs/data.yaml

# 2) Train model
PYTHONPATH=src python -m transvahan_eta.training.train_cli \
  --config configs/train_local.yaml \
  --exp-name exp_001_deepreta_baseline

# 3) Evaluate on test set
PYTHONPATH=src python -m transvahan_eta.evaluation.evaluate_cli \
  --config configs/eval.yaml \
  --exp-name exp_001_deepreta_baseline

# 4) Export ONNX & run FastAPI server for manual testing
PYTHONPATH=src python -m transvahan_eta.serving.onnx_infer \
  --export-model models/deepr_eta_exp001.onnx \
  --checkpoint experiments/exp_001_deepreta_baseline/model.pt

uvicorn transvahan_eta.serving.fastapi_app:app --reload --port 8081
