"""Time-split ML training, evaluation, and artifact persistence for NGO food demand forecasting."""

from __future__ import annotations

import json
import math
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, Tuple

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.metrics import mean_absolute_error, root_mean_squared_error
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

from app.ml.dataset import (
    ALL_FEATURE_COLUMNS,
    CATEGORICAL_FEATURE_COLUMNS,
    NUMERIC_FEATURE_COLUMNS,
    TARGET_COLUMN,
    build_supervised_dataset,
    generate_synthetic_dev_panel,
)

ARTIFACTS_DIR = Path(__file__).resolve().parent / "artifacts"
MODEL_ARTIFACT_PATH = ARTIFACTS_DIR / "demand_forecaster.joblib"
METRICS_ARTIFACT_PATH = ARTIFACTS_DIR / "model_metrics.json"


def _build_preprocessor() -> ColumnTransformer:
    return ColumnTransformer(
        transformers=[
            ("num", "passthrough", NUMERIC_FEATURE_COLUMNS),
            (
                "cat",
                OneHotEncoder(handle_unknown="ignore", sparse_output=False),
                CATEGORICAL_FEATURE_COLUMNS,
            ),
        ],
        remainder="drop",
    )


def predict_historical_average_baseline(frame: pd.DataFrame) -> np.ndarray:
    """Predict next-7d demand from the trailing 7-day distributed baseline (fallback 30d rate * 7)."""
    trailing_7d = frame["dist_sum_7d_kg"].to_numpy(dtype=float)
    mean_30d_weekly = frame["dist_mean_daily_30d_kg"].to_numpy(dtype=float) * 7.0
    baseline = np.where(trailing_7d > 0.0, trailing_7d, mean_30d_weekly)
    return np.maximum(0.0, baseline)


def chronological_purged_split(
    supervised_df: pd.DataFrame,
    *,
    train_frac: float = 0.70,
    val_frac: float = 0.15,
    purge_days: int = 7,
) -> Tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Split rows strictly chronologically with a purge gap >= forecast horizon to prevent target overlap leakage."""
    unique_dates = sorted(supervised_df["date"].unique())
    n_dates = len(unique_dates)
    min_required = 2 * purge_days + 15
    if n_dates < min_required:
        raise ValueError(
            f"Insufficient unique snapshot dates ({n_dates}) for chronological purged split (need >= {min_required})."
        )

    usable = n_dates - 2 * purge_days
    n_train = max(10, int(usable * train_frac))
    n_val = max(3, int(usable * val_frac))

    train_end_idx = n_train - 1
    val_start_idx = train_end_idx + purge_days
    val_end_idx = min(n_dates - purge_days - 3, val_start_idx + n_val - 1)
    test_start_idx = val_end_idx + purge_days

    train_max_date = unique_dates[train_end_idx]
    val_min_date = unique_dates[val_start_idx]
    val_max_date = unique_dates[val_end_idx]
    test_min_date = unique_dates[test_start_idx]

    train_df = supervised_df[supervised_df["date"] <= train_max_date].copy()
    val_df = supervised_df[(supervised_df["date"] >= val_min_date) & (supervised_df["date"] <= val_max_date)].copy()
    test_df = supervised_df[supervised_df["date"] >= test_min_date].copy()

    return train_df, val_df, test_df


def _evaluate_predictions(y_true: np.ndarray, y_pred: np.ndarray) -> Dict[str, float]:
    clipped_pred = np.maximum(0.0, y_pred)
    errors = clipped_pred - y_true
    abs_errors = np.abs(errors)
    mae = float(mean_absolute_error(y_true, clipped_pred))
    rmse = float(root_mean_squared_error(y_true, clipped_pred))
    return {
        "mae": round(mae, 4),
        "rmse": round(rmse, 4),
        "median_abs_error": round(float(np.median(abs_errors)), 4),
        "p90_abs_error": round(float(np.percentile(abs_errors, 90)), 4),
        "mean_bias": round(float(np.mean(errors)), 4),
    }


def train_and_evaluate_models(
    *,
    num_ngos: int = 12,
    num_days: int = 365,
    save_artifacts: bool = True,
) -> Dict[str, Any]:
    """Generate synthetic dev dataset, train baseline + RF + GBR with time splits, evaluate, and persist winner."""
    raw_panel = generate_synthetic_dev_panel(num_ngos=num_ngos, num_days=num_days)
    supervised_df = build_supervised_dataset(raw_panel, min_history_days=30, horizon_days=7)

    train_df, val_df, test_df = chronological_purged_split(supervised_df, purge_days=7)

    X_train = train_df[ALL_FEATURE_COLUMNS]
    y_train = train_df[TARGET_COLUMN].to_numpy(dtype=float)

    X_val = val_df[ALL_FEATURE_COLUMNS]
    y_val = val_df[TARGET_COLUMN].to_numpy(dtype=float)

    X_test = test_df[ALL_FEATURE_COLUMNS]
    y_test = test_df[TARGET_COLUMN].to_numpy(dtype=float)

    # 1. Historical Average Baseline
    baseline_val_metrics = _evaluate_predictions(y_val, predict_historical_average_baseline(X_val))
    baseline_test_metrics = _evaluate_predictions(y_test, predict_historical_average_baseline(X_test))

    # 2. Random Forest Regressor
    rf_pipeline = Pipeline(
        steps=[
            ("prep", _build_preprocessor()),
            (
                "model",
                RandomForestRegressor(
                    n_estimators=120,
                    max_depth=12,
                    min_samples_leaf=4,
                    random_state=42,
                    n_jobs=-1,
                ),
            ),
        ]
    )
    rf_pipeline.fit(X_train, y_train)
    rf_val_metrics = _evaluate_predictions(y_val, rf_pipeline.predict(X_val))
    rf_test_metrics = _evaluate_predictions(y_test, rf_pipeline.predict(X_test))

    # 3. Gradient Boosting Regressor
    gbr_pipeline = Pipeline(
        steps=[
            ("prep", _build_preprocessor()),
            (
                "model",
                GradientBoostingRegressor(
                    n_estimators=180,
                    learning_rate=0.05,
                    max_depth=4,
                    subsample=0.85,
                    min_samples_leaf=5,
                    random_state=42,
                ),
            ),
        ]
    )
    gbr_pipeline.fit(X_train, y_train)
    gbr_val_metrics = _evaluate_predictions(y_val, gbr_pipeline.predict(X_val))
    gbr_test_metrics = _evaluate_predictions(y_test, gbr_pipeline.predict(X_test))

    candidates = [
        ("RandomForestRegressor", rf_pipeline, rf_val_metrics, rf_test_metrics),
        ("GradientBoostingRegressor", gbr_pipeline, gbr_val_metrics, gbr_test_metrics),
    ]
    # Select best ML model strictly by validation RMSE
    selected_name, selected_pipeline, selected_val, selected_test = min(
        candidates, key=lambda item: item[2]["rmse"]
    )

    mae_improvement = (
        ((baseline_test_metrics["mae"] - selected_test["mae"]) / baseline_test_metrics["mae"]) * 100.0
        if baseline_test_metrics["mae"] > 0
        else 0.0
    )
    rmse_improvement = (
        ((baseline_test_metrics["rmse"] - selected_test["rmse"]) / baseline_test_metrics["rmse"]) * 100.0
        if baseline_test_metrics["rmse"] > 0
        else 0.0
    )

    metrics_payload: Dict[str, Any] = {
        "model_version": "stage8_demand_v1",
        "selected_model": selected_name,
        "selection_criterion": "Lowest validation RMSE on chronologically split purged holdout window",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset": {
            "source": "synthetic_dev_v1",
            "is_synthetic_training_data": True,
            "disclosure": (
                "Trained and evaluated on a clearly labelled synthetic multi-NGO panel (synthetic_dev_v1) "
                "because live MongoDB Atlas currently contains 1 active redistribution day."
            ),
            "raw_daily_rows": int(len(raw_panel)),
            "supervised_rows": int(len(supervised_df)),
            "num_synthetic_ngos": int(num_ngos),
            "num_days": int(num_days),
            "target": TARGET_COLUMN,
            "target_description": "Next 7 days distributed food demand per NGO and food category (kg equivalent).",
            "features_count": len(ALL_FEATURE_COLUMNS),
            "features": ALL_FEATURE_COLUMNS,
        },
        "splits": {
            "strategy": "Chronological split with 7-day purge gap between train/val and val/test",
            "train": {
                "rows": int(len(train_df)),
                "start_date": str(train_df["date"].min()),
                "end_date": str(train_df["date"].max()),
            },
            "validation": {
                "rows": int(len(val_df)),
                "start_date": str(val_df["date"].min()),
                "end_date": str(val_df["date"].max()),
            },
            "test": {
                "rows": int(len(test_df)),
                "start_date": str(test_df["date"].min()),
                "end_date": str(test_df["date"].max()),
            },
        },
        "benchmarks": {
            "HistoricalAverageBaseline": {
                "validation": baseline_val_metrics,
                "test": baseline_test_metrics,
            },
            "RandomForestRegressor": {
                "validation": rf_val_metrics,
                "test": rf_test_metrics,
            },
            "GradientBoostingRegressor": {
                "validation": gbr_val_metrics,
                "test": gbr_test_metrics,
            },
        },
        "selected_model_test_metrics": {
            "mae_kg_per_7d": selected_test["mae"],
            "rmse_kg_per_7d": selected_test["rmse"],
            "median_abs_error_kg": selected_test["median_abs_error"],
            "p90_abs_error_kg": selected_test["p90_abs_error"],
            "mean_bias_kg": selected_test["mean_bias"],
            "baseline_mae_kg_per_7d": baseline_test_metrics["mae"],
            "baseline_rmse_kg_per_7d": baseline_test_metrics["rmse"],
            "mae_improvement_vs_baseline_pct": round(mae_improvement, 2),
            "rmse_improvement_vs_baseline_pct": round(rmse_improvement, 2),
        },
        "limitations": [
            "Model parameters were learned on synthetic seasonal/NGO demand patterns until sufficient multi-week MongoDB distribution history accumulates.",
            "Cold-start NGOs without prior MongoDB distributions or configured daily capacity fall back to capacity/category priors.",
            "Quantities across MEALS, TRAYS, BOXES, LITERS, and KG are normalized via approximate kg conversion factors.",
        ],
    }

    if save_artifacts:
        ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
        joblib.dump(selected_pipeline, MODEL_ARTIFACT_PATH, compress=3)
        METRICS_ARTIFACT_PATH.write_text(json.dumps(metrics_payload, indent=2), encoding="utf-8")
        metrics_payload["artifact_size_bytes"] = MODEL_ARTIFACT_PATH.stat().st_size

    return metrics_payload
