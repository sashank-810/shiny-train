#!/usr/bin/env bash
set -e

# Resolve project root (one level up from scripts/)
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

cd "$PROJECT_ROOT"

# Make src/ importable as a top-level package
export PYTHONPATH="$PROJECT_ROOT/src:$PYTHONPATH"

echo "🏃 Training Deepr-ETA model locally..."
python -m transvahan_eta.training.train_cli --config configs/train_local.yaml
