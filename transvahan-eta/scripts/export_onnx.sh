#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Model ONNX is written during main.py; this is a placeholder if you want separate export step.
echo "ONNX at outputs/exports/deepr_eta.onnx"
