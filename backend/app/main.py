from __future__ import annotations

from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .db import PARQUET_PATH, get_filter_options
from .schemas import (
    DistributionRequest,
    EquityClusteringRequest,
    GlobalFilter,
    HypothesisRequest,
    RegressionRequest,
    TimeSeriesRequest,
)
from .services.distribution import compute_distribution
from .services.equity_clustering import compute_equity_and_clustering
from .services.hypothesis import compute_hypothesis
from .services.overview import compute_overview
from .services.regression import compute_regression
from .services.timeseries import compute_timeseries

app = FastAPI(
    title="Connecticut Real Estate Statistical Analytics API",
    description="Python statistical engine (DuckDB + SciPy + Statsmodels + Scikit-learn) for CT Real Estate Sales 2001–2024.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "parquet_ready": PARQUET_PATH.exists(),
    }


@app.get("/api/meta")
def metadata() -> dict[str, Any]:
    try:
        return get_filter_options()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/overview")
def api_overview(req: GlobalFilter) -> dict[str, Any]:
    try:
        return compute_overview(req)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/distribution")
def api_distribution(req: DistributionRequest) -> dict[str, Any]:
    try:
        return compute_distribution(req)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/hypothesis")
def api_hypothesis(req: HypothesisRequest) -> dict[str, Any]:
    try:
        return compute_hypothesis(req)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/regression")
def api_regression(req: RegressionRequest) -> dict[str, Any]:
    try:
        return compute_regression(req)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/timeseries")
def api_timeseries(req: TimeSeriesRequest) -> dict[str, Any]:
    try:
        return compute_timeseries(req)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/equity-clustering")
def api_equity_clustering(req: EquityClusteringRequest) -> dict[str, Any]:
    try:
        return compute_equity_and_clustering(req)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


# Serve built React frontend if present (for single-server production run)
FRONTEND_DIST = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="frontend")
