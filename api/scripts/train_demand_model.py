"""CLI script to train and benchmark EcoShare AI Stage 8 demand forecasting models."""

import json
import sys
from pathlib import Path

API_DIR = Path(__file__).resolve().parents[1]
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from app.ml.trainer import train_and_evaluate_models  # noqa: E402


if __name__ == "__main__":
    summary = train_and_evaluate_models(num_ngos=12, num_days=365, save_artifacts=True)
    print(json.dumps(summary, indent=2))
