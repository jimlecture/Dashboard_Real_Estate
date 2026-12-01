from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any

import duckdb
import numpy as np

from .schemas import GlobalFilter

ROOT_DIR = Path(__file__).resolve().parent.parent.parent
DATA_DIR = ROOT_DIR / "data"
PARQUET_PATH = DATA_DIR / "real_estate_clean.parquet"
AUDIT_PATH = DATA_DIR / "etl_audit.json"

METRIC_COLUMN_MAP = {
    "sale_amount": "sale_amount",
    "assessed_value": "assessed_value",
    "sales_ratio": "computed_ratio",
}


def safe_float(val: Any, digits: int | None = None) -> float | None:
    if val is None:
        return None
    try:
        f = float(val)
    except (TypeError, ValueError):
        return None
    if math.isnan(f) or math.isinf(f):
        return None
    return round(f, digits) if digits is not None else f


def format_p_value(p: float | None) -> str:
    if p is None or math.isnan(p) or math.isinf(p):
        return "p = N/A"
    if p < 0.001:
        return "p < .001"
    return f"p = {p:.3f}".replace("0.", ".")


def get_connection() -> duckdb.DuckDBPyConnection:
    if not PARQUET_PATH.exists():
        raise FileNotFoundError(
            f"Parquet file not found at {PARQUET_PATH}. Run `python backend/etl.py` first."
        )
    return duckdb.connect(database=":memory:")


def load_etl_audit() -> dict[str, Any]:
    if AUDIT_PATH.exists():
        return json.loads(AUDIT_PATH.read_text(encoding="utf-8"))
    return {}


def _parquet_sql() -> str:
    # Escape backslashes for DuckDB on Windows
    p = str(PARQUET_PATH).replace("\\", "/")
    return f"read_parquet('{p}')"


def build_filtered_cte(
    flt: GlobalFilter,
    outlier_col: str = "sale_amount",
    apply_outliers: bool = True,
) -> tuple[str, list[Any]]:
    """
    Build parameterized DuckDB CTEs:
      - base: filtered by year, towns, categories, arm's length, valid price
      - filtered: after applying selected outlier treatment on `outlier_col`
    """
    if outlier_col not in ("sale_amount", "assessed_value", "computed_ratio", "sales_ratio"):
        raise ValueError(f"Unsupported outlier column: {outlier_col}")

    where_clauses = ["list_year BETWEEN ? AND ?", "is_valid_town = TRUE"]
    params: list[Any] = [min(flt.year_min, flt.year_max), max(flt.year_min, flt.year_max)]

    if flt.towns:
        placeholders = ", ".join(["?"] * len(flt.towns))
        where_clauses.append(f"town IN ({placeholders})")
        params.extend(flt.towns)

    if flt.property_categories:
        placeholders = ", ".join(["?"] * len(flt.property_categories))
        where_clauses.append(f"property_category IN ({placeholders})")
        params.extend(flt.property_categories)

    if flt.residential_subtypes:
        placeholders = ", ".join(["?"] * len(flt.residential_subtypes))
        where_clauses.append(f"residential_subtype IN ({placeholders})")
        params.extend(flt.residential_subtypes)

    if flt.arms_length_only:
        where_clauses.append("is_arms_length = TRUE")

    if flt.valid_price_only:
        where_clauses.append("is_valid_price = TRUE")
        if outlier_col in ("computed_ratio", "sales_ratio"):
            where_clauses.append(f"{outlier_col} IS NOT NULL AND {outlier_col} > 0")

    where_sql = " AND ".join(where_clauses)

    if not apply_outliers or flt.outlier_method == "none":
        cte = f"""
        WITH base AS (
            SELECT * FROM {_parquet_sql()}
            WHERE {where_sql}
        ),
        filtered AS (
            SELECT * FROM base
        )
        """
        return cte, params

    if flt.outlier_method == "iqr_1_5":
        pred = f"b.{outlier_col} BETWEEN (bd.q1 - 1.5 * (bd.q3 - bd.q1)) AND (bd.q3 + 1.5 * (bd.q3 - bd.q1))"
    elif flt.outlier_method == "iqr_3_0":
        pred = f"b.{outlier_col} BETWEEN (bd.q1 - 3.0 * (bd.q3 - bd.q1)) AND (bd.q3 + 3.0 * (bd.q3 - bd.q1))"
    elif flt.outlier_method == "p1_p99":
        pred = f"b.{outlier_col} BETWEEN bd.p01 AND bd.p99"
    elif flt.outlier_method == "p5_p95":
        pred = f"b.{outlier_col} BETWEEN bd.p05 AND bd.p95"
    else:
        pred = "TRUE"

    cte = f"""
    WITH base AS (
        SELECT * FROM {_parquet_sql()}
        WHERE {where_sql}
    ),
    bounds AS (
        SELECT
            quantile_cont({outlier_col}, 0.01) AS p01,
            quantile_cont({outlier_col}, 0.05) AS p05,
            quantile_cont({outlier_col}, 0.25) AS q1,
            quantile_cont({outlier_col}, 0.75) AS q3,
            quantile_cont({outlier_col}, 0.95) AS p95,
            quantile_cont({outlier_col}, 0.99) AS p99
        FROM base
    ),
    filtered AS (
        SELECT b.*
        FROM base b
        CROSS JOIN bounds bd
        WHERE {pred}
    )
    """
    return cte, params


def build_filter_summary(flt: GlobalFilter) -> str:
    parts = [f"Years {flt.year_min}–{flt.year_max}"]
    parts.append(f"{len(flt.towns)} towns" if flt.towns else "All 169 CT towns")
    if flt.property_categories:
        parts.append(", ".join(flt.property_categories))
    if flt.residential_subtypes:
        parts.append(", ".join(flt.residential_subtypes))
    parts.append("Arm's-Length Only" if flt.arms_length_only else "Incl. Non-Use Sales")
    outlier_labels = {
        "none": "No Outlier Trimming",
        "iqr_1_5": "IQR 1.5× Trimmed",
        "iqr_3_0": "IQR 3.0× Trimmed",
        "p1_p99": "P1–P99 Trimmed",
        "p5_p95": "P5–P95 Trimmed",
    }
    parts.append(outlier_labels[flt.outlier_method])
    return " · ".join(parts)


def get_sample_metadata(
    con: duckdb.DuckDBPyConnection,
    flt: GlobalFilter,
    outlier_col: str = "sale_amount",
) -> dict[str, Any]:
    audit = load_etl_audit()
    total_rows = int(audit.get("total_rows", 1188997))
    cte, params = build_filtered_cte(flt, outlier_col=outlier_col, apply_outliers=True)
    row = con.execute(
        f"""
        {cte}
        SELECT
            (SELECT COUNT(*) FROM base) AS base_n,
            (SELECT COUNT(*) FROM filtered) AS active_n
        """,
        params,
    ).fetchone()
    base_n = int(row[0]) if row else 0
    active_n = int(row[1]) if row else 0
    excluded = max(0, base_n - active_n)
    retention = round((active_n / total_rows * 100.0), 2) if total_rows > 0 else 0.0
    return {
        "total_dataset_rows": total_rows,
        "base_filtered_rows": base_n,
        "active_rows": active_n,
        "excluded_outliers": excluded,
        "retention_pct": retention,
        "filter_summary": build_filter_summary(flt),
    }


def get_filter_options() -> dict[str, Any]:
    con = get_connection()
    try:
        towns = [
            {"town": r[0], "count": int(r[1])}
            for r in con.execute(
                f"""
                SELECT town, COUNT(*) AS cnt
                FROM {_parquet_sql()}
                WHERE is_valid_town = TRUE
                GROUP BY town
                ORDER BY town ASC
                """
            ).fetchall()
        ]
        categories = [
            {"value": r[0], "count": int(r[1])}
            for r in con.execute(
                f"""
                SELECT property_category, COUNT(*) AS cnt
                FROM {_parquet_sql()}
                GROUP BY property_category
                ORDER BY cnt DESC
                """
            ).fetchall()
        ]
        subtypes = [
            {"value": r[0], "count": int(r[1])}
            for r in con.execute(
                f"""
                SELECT residential_subtype, COUNT(*) AS cnt
                FROM {_parquet_sql()}
                WHERE residential_subtype IN ('Single Family', 'Condo', 'Two Family', 'Three Family', 'Four Family')
                GROUP BY residential_subtype
                ORDER BY cnt DESC
                """
            ).fetchall()
        ]
        audit = load_etl_audit()
        return {
            "year_min": int(audit.get("list_year_min", 2001)),
            "year_max": int(audit.get("list_year_max", 2024)),
            "towns": towns,
            "property_categories": categories,
            "residential_subtypes": subtypes,
            "audit": audit,
        }
    finally:
        con.close()


def clean_array(values: np.ndarray) -> np.ndarray:
    arr = np.asarray(values, dtype=np.float64)
    return arr[np.isfinite(arr)]
