#!/usr/bin/env python3
"""Validate `docs/data/mmm_summary.json` schema, math invariants, and diagnostic honesty."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
SUMMARY_PATH = ROOT_DIR / "docs" / "data" / "mmm_summary.json"


def check_no_invalid_numbers(obj: Any, path: str = "$") -> None:
    if obj is None:
        raise AssertionError(f"Null value at {path}")
    if isinstance(obj, bool):
        return
    if isinstance(obj, (int, float)):
        if math.isnan(obj) or math.isinf(obj):
            raise AssertionError(f"NaN/Inf value at {path}: {obj}")
        return
    if isinstance(obj, dict):
        for k, v in obj.items():
            check_no_invalid_numbers(v, f"{path}.{k}")
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            check_no_invalid_numbers(v, f"{path}[{i}]")


def hill_response(x: float, p: dict[str, float]) -> float:
    if x <= 0:
        return 0.0
    a_star = x / max(1.0 - p["theta"], 1e-6)
    a_pow = a_star ** p["alpha"]
    g_pow = p["gamma"] ** p["alpha"]
    return p["beta"] * (a_pow / (a_pow + g_pow))


def analytical_mroi(x: float, p: dict[str, float]) -> float:
    denom_t = max(1.0 - p["theta"], 1e-6)
    a_star = x / denom_t
    a_pow = a_star ** p["alpha"]
    g_pow = p["gamma"] ** p["alpha"]
    denom = a_pow + g_pow
    return p["beta"] * (p["alpha"] * g_pow * (a_star ** (p["alpha"] - 1.0))) / (denom * denom) / denom_t


def main() -> None:
    data = json.loads(SUMMARY_PATH.read_text(encoding="utf-8"))
    check_no_invalid_numbers(data)

    # 1. Split & row counts
    series = data["weekly_series"]
    assert len(series) == 208, f"Expected 208 weeks, got {len(series)}"
    n_train = sum(1 for r in series if r["split"] == "train")
    n_test = sum(1 for r in series if r["split"] == "test")
    assert n_train == 182 and n_test == 26, f"Bad split: {n_train}/{n_test}"

    # 2. Weekly decomposition sums to predicted_revenue
    for row in series:
        total_decomp = row["organic_baseline"] + sum(row["contributions"].values())
        assert abs(total_decomp - row["predicted_revenue"]) < 0.05, (
            f"Decomposition mismatch on {row['date']}: {total_decomp} vs {row['predicted_revenue']}"
        )

    # 3. Channels: positivity, CI ordering, analytical mROI vs finite difference, bounds
    channels = data["channels"]
    assert len(channels) == 5, f"Expected 5 channels, got {len(channels)}"
    for ch in channels:
        p = ch["params"]
        assert p["beta"] > 0, f"Non-positive beta on {ch['id']}"
        assert ch["roi_ci_low"] <= ch["avg_roi"] <= ch["roi_ci_high"], (
            f"ROI CI ordering failed for {ch['id']}: {ch['roi_ci_low']} <= {ch['avg_roi']} <= {ch['roi_ci_high']}"
        )
        assert ch["mroi_ci_low"] <= ch["current_mroi"] <= ch["mroi_ci_high"], (
            f"mROI CI ordering failed for {ch['id']}"
        )
        x = ch["avg_weekly_spend"]
        h = max(x * 1e-4, 0.5)
        fd = (hill_response(x + h, p) - hill_response(x - h, p)) / (2.0 * h)
        am = analytical_mroi(x, p)
        assert abs(fd - am) < 1e-4, f"FD mismatch for {ch['id']}: fd={fd}, analytical={am}"
        assert abs(am - ch["current_mroi"]) < 1e-3, (
            f"Exported mROI mismatch for {ch['id']}: {am} vs {ch['current_mroi']}"
        )
        b = ch["bounds"]
        assert b["min_weekly"] - 1e-2 <= ch["optimal_weekly_spend"] <= b["max_weekly"] + 1e-2, (
            f"Optimal spend out of bounds for {ch['id']}"
        )

    # 4. Budget sum & optimization upside
    curr_sum = sum(c["avg_weekly_spend"] for c in channels)
    opt_sum = sum(c["optimal_weekly_spend"] for c in channels)
    assert abs(curr_sum - opt_sum) <= 1.0, f"Budget sum mismatch: {curr_sum} vs {opt_sum}"

    kpis = data["kpis"]
    assert kpis["optimal_weekly_media_revenue"] >= kpis["steady_state_weekly_media_revenue"] - 1e-2, (
        "Optimized steady-state revenue must be >= current steady-state revenue"
    )

    # 5. Truthful diagnostic badges
    diag = data["diagnostics"]
    for key in ("shapiro_wilk", "breusch_pagan", "ljung_box"):
        expected = "pass" if diag[key]["p_value"] > 0.05 else "caution"
        assert diag[key]["status"] == expected, (
            f"Dishonest diagnostic badge for {key}: p={diag[key]['p_value']}, status={diag[key]['status']}"
        )
    dw_expected = "pass" if 1.5 <= diag["durbin_watson"]["statistic"] <= 2.5 else "caution"
    assert diag["durbin_watson"]["status"] == dw_expected, (
        f"Dishonest DW badge: dw={diag['durbin_watson']['statistic']}, status={diag['durbin_watson']['status']}"
    )

    print("ALL VALIDATION CHECKS PASSED:")
    print(f"  - 208 weekly rows ({n_train} train / {n_test} holdout test), zero NaN/null/Inf")
    print(f"  - Decomposition sums verified (< $0.05 tolerance)")
    print(f"  - 5 channels: beta > 0, ROI & mROI 95% CIs ordered, analytical mROI matches FD (< 1e-4)")
    print(f"  - Budget conservation: current=${curr_sum:,.2f} vs optimal=${opt_sum:,.2f}")
    print(f"  - Optimization lift: +{kpis['optimization_upside_pct']:.2f}% (${kpis['optimization_upside_abs']:,.2f}/wk)")
    print(f"  - All 4 diagnostic badges strictly match p-value / DW threshold rules")


if __name__ == "__main__":
    main()
