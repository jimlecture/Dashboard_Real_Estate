from __future__ import annotations

import json
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from app.main import (  # noqa: E402
    api_distribution,
    api_equity_clustering,
    api_hypothesis,
    api_overview,
    api_regression,
    api_timeseries,
    health,
    metadata,
)
from app.schemas import (  # noqa: E402
    DistributionRequest,
    EquityClusteringRequest,
    GlobalFilter,
    HypothesisRequest,
    RegressionRequest,
    TimeSeriesRequest,
)


def test_health_and_meta():
    body = health()
    assert body["status"] == "ok"
    assert body["parquet_ready"] is True

    meta = metadata()
    assert meta["year_min"] == 2001
    assert meta["year_max"] == 2024
    assert len(meta["towns"]) == 169


def test_overview():
    t0 = time.perf_counter()
    d = api_overview(GlobalFilter(year_min=2001, year_max=2024, arms_length_only=True, outlier_method="p1_p99"))
    elapsed = time.perf_counter() - t0
    print(f"\n  [overview] {elapsed:.2f}s, active_rows={d['metadata']['active_rows']:,}")
    assert d["metadata"]["active_rows"] > 500_000
    assert len(d["annual_trend"]) == 24
    assert d["kpis"]["median_sale"] > 100_000
    json.dumps(d, allow_nan=False)


def test_distribution():
    t0 = time.perf_counter()
    d = api_distribution(DistributionRequest(metric="sale_amount", bins=40, log_scale=False, outlier_method="p1_p99"))
    elapsed = time.perf_counter() - t0
    print(f"\n  [distribution] {elapsed:.2f}s")
    assert len(d["histogram"]["bin_centers"]) == 40
    assert len(d["comparison_table"]) == 3
    assert len(d["outlier_diagnostics"]) == 5
    assert len(d["qq_raw"]["theoretical"]) > 50
    json.dumps(d, allow_nan=False)


def test_hypothesis_two_group_and_multi_group():
    t0 = time.perf_counter()
    d2 = api_hypothesis(
        HypothesisRequest(
            metric="sale_amount",
            group_by="time_regime",
            regime_a_label="Pre-COVID (2017-2019)",
            regime_a_start=2017,
            regime_a_end=2019,
            regime_b_label="Post-COVID (2020-2024)",
            regime_b_start=2020,
            regime_b_end=2024,
        )
    )
    print(f"\n  [hypothesis 2-group] {time.perf_counter() - t0:.2f}s")
    assert len(d2["groups"]) == 2
    assert len(d2["tests"]) >= 2
    assert "Mann-Whitney" in d2["apa_report"]
    json.dumps(d2, allow_nan=False)

    t1 = time.perf_counter()
    dm = api_hypothesis(
        HypothesisRequest(
            metric="sale_amount",
            group_by="residential_subtype",
            selected_groups=["Single Family", "Condo", "Two Family"],
        )
    )
    print(f"  [hypothesis multi-group] {time.perf_counter() - t1:.2f}s")
    assert len(dm["groups"]) == 3
    assert len(dm["pairwise"]) == 3
    json.dumps(dm, allow_nan=False)


def test_regression_models():
    for mtype in ("log_log", "ols", "huber", "quantile"):
        t0 = time.perf_counter()
        d = api_regression(
            RegressionRequest(
                model_type=mtype,
                year_min=2018,
                year_max=2024,
                sample_limit=8000,
            )
        )
        print(f"\n  [regression:{mtype}] {time.perf_counter() - t0:.2f}s, R2={d['fit_summary']['r_squared']}")
        assert len(d["coefficients"]) >= 2
        assert len(d["correlation_matrix"]) == 16
        if mtype == "quantile":
            assert len(d["quantile_slopes"]) == 5
        json.dumps(d, allow_nan=False)


def test_timeseries_forecast():
    t0 = time.perf_counter()
    d = api_timeseries(TimeSeriesRequest(metric="median_sale", forecast_horizon=12, forecast_model="holt_winters"))
    print(f"\n  [timeseries:holt_winters] {time.perf_counter() - t0:.2f}s, MAPE={d['backtest_mape']}%")
    assert len(d["series"]["dates"]) >= 100
    assert len(d["forecast"]["dates"]) == 12
    assert len(d["stationarity_tests"]) == 3
    json.dumps(d, allow_nan=False)


def test_equity_and_clustering():
    t0 = time.perf_counter()
    d = api_equity_clustering(
        EquityClusteringRequest(
            year_min=2015, year_max=2024, min_town_sales=100, n_clusters=4, clustering_method="kmeans"
        )
    )
    print(
        f"\n  [equity_clustering] {time.perf_counter() - t0:.2f}s, "
        f"towns={d['summary']['towns_evaluated']}, sil={d['summary']['silhouette_score']}"
    )
    assert d["summary"]["towns_evaluated"] >= 50
    assert len(d["cluster_profiles"]) == 4
    assert len(d["pca_loadings"]) == 5
    json.dumps(d, allow_nan=False)
