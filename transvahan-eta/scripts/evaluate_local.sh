#!/usr/bin/env bash
set -e

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_ROOT"

echo "📊 Evaluating Deepr-ETA model on test set..."
python -m transvahan_eta.evaluation.evaluate_cli --config configs/eval.yaml
