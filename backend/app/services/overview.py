from __future__ import annotations

from typing import Any

import numpy as np
from scipy import stats

from ..db import (
    _parquet_sql,
    build_filtered_cte,
    clean_array,
    get_connection,
    get_sample_metadata,
    load_etl_audit,
    safe_float,
)
from ..schemas import GlobalFilter


def compute_overview(flt: GlobalFilter) -> dict[str, Any]:
    con = get_connection()
    try:
        meta = get_sample_metadata(con, flt, outlier_col="sale_amount")
        cte, params = build_filtered_cte(flt, outlier_col="sale_amount", apply_outliers=True)

        # 1. Core KPI summary
        kpi_row = con.execute(
            f"""
            {cte}
            SELECT
                COUNT(*) AS n,
                SUM(sale_amount) AS total_volume,
                AVG(sale_amount) AS mean_sale,
                MEDIAN(sale_amount) AS median_sale,
                quantile_cont(sale_amount, 0.25) AS q1_sale,
                quantile_cont(sale_amount, 0.75) AS q3_sale,
                STDDEV_SAMP(sale_amount) AS std_sale,
                MEDIAN(assessed_value) AS median_assessed,
                MEDIAN(computed_ratio) AS median_ratio,
                AVG(CASE WHEN is_foreclosure THEN 1.0 ELSE 0.0 END) * 100.0 AS foreclosure_pct,
                COUNT(DISTINCT town) AS active_towns
            FROM filtered
            """,
            params,
        ).fetchone()

        # Compute 5% trimmed mean and MAD on sale_amount via sampled/exact array (fast up to 1.2M floats in numpy)
        sale_vals = clean_array(
            con.execute(f"{cte} SELECT sale_amount FROM filtered", params).fetchnumpy()["sale_amount"]
        )
        if len(sale_vals) > 0:
            trimmed_mean = float(stats.trim_mean(sale_vals, 0.05))
            mad = float(stats.median_abs_deviation(sale_vals, scale="normal"))
        else:
            trimmed_mean = None
            mad = None

        q1 = safe_float(kpi_row[4])
        q3 = safe_float(kpi_row[5])
        iqr = (q3 - q1) if (q1 is not None and q3 is not None) else None

        kpis = {
            "active_transactions": int(kpi_row[0] or 0),
            "total_volume": safe_float(kpi_row[1], 2),
            "mean_sale": safe_float(kpi_row[2], 2),
            "trimmed_mean_5pct": safe_float(trimmed_mean, 2),
            "median_sale": safe_float(kpi_row[3], 2),
            "iqr_sale": safe_float(iqr, 2),
            "mad_sale": safe_float(mad, 2),
            "std_sale": safe_float(kpi_row[6], 2),
            "median_assessed": safe_float(kpi_row[7], 2),
            "median_sales_ratio": safe_float(kpi_row[8], 4),
            "foreclosure_pct": safe_float(kpi_row[9], 2),
            "active_towns": int(kpi_row[10] or 0),
        }

        # 2. Annual 24-year trend (Median, Mean, Q1, Q3, Volume, Median Ratio)
        annual_rows = con.execute(
            f"""
            {cte}
            SELECT
                list_year,
                COUNT(*) AS tx_count,
                MEDIAN(sale_amount) AS median_sale,
                AVG(sale_amount) AS mean_sale,
                quantile_cont(sale_amount, 0.25) AS q1_sale,
                quantile_cont(sale_amount, 0.75) AS q3_sale,
                MEDIAN(computed_ratio) AS median_ratio,
                SUM(sale_amount) AS total_volume
            FROM filtered
            GROUP BY list_year
            ORDER BY list_year ASC
            """,
            params,
        ).fetchall()

        annual_trend = []
        prev_med = None
        for r in annual_rows:
            med = safe_float(r[2], 2)
            yoy = (
                round(((med - prev_med) / prev_med) * 100.0, 2)
                if (med is not None and prev_med is not None and prev_med > 0)
                else None
            )
            annual_trend.append(
                {
                    "year": int(r[0]),
                    "tx_count": int(r[1]),
                    "median_sale": med,
                    "mean_sale": safe_float(r[3], 2),
                    "q1_sale": safe_float(r[4], 2),
                    "q3_sale": safe_float(r[5], 2),
                    "median_ratio": safe_float(r[6], 4),
                    "total_volume": safe_float(r[7], 2),
                    "yoy_median_pct": yoy,
                }
            )
            prev_med = med

        # 3. Property Category breakdown by List Year (shows schema evolution transparently)
        cat_rows = con.execute(
            f"""
            {cte}
            SELECT
                property_category,
                COUNT(*) AS tx_count,
                MEDIAN(sale_amount) AS median_sale,
                AVG(sale_amount) AS mean_sale,
                quantile_cont(sale_amount, 0.25) AS q1_sale,
                quantile_cont(sale_amount, 0.75) AS q3_sale,
                MEDIAN(computed_ratio) AS median_ratio
            FROM filtered
            GROUP BY property_category
            ORDER BY tx_count DESC
            """,
            params,
        ).fetchall()

        property_summary = [
            {
                "category": r[0],
                "tx_count": int(r[1]),
                "share_pct": round((int(r[1]) / max(1, meta["active_rows"])) * 100.0, 2),
                "median_sale": safe_float(r[2], 2),
                "mean_sale": safe_float(r[3], 2),
                "iqr_sale": safe_float((r[5] - r[4]) if (r[4] is not None and r[5] is not None) else None, 2),
                "median_ratio": safe_float(r[6], 4),
            }
            for r in cat_rows
        ]

        # 4. Data Quality & Non-Use Breakdown (always from raw/base scope for transparency)
        nu_rows = con.execute(
            f"""
            SELECT
                non_use_category,
                COUNT(*) AS cnt,
                MEDIAN(sale_amount) AS median_sale
            FROM {_parquet_sql()}
            WHERE list_year BETWEEN ? AND ?
            GROUP BY non_use_category
            ORDER BY cnt DESC
            LIMIT 10
            """,
            [min(flt.year_min, flt.year_max), max(flt.year_min, flt.year_max)],
        ).fetchall()

        total_in_years = con.execute(
            f"SELECT COUNT(*) FROM {_parquet_sql()} WHERE list_year BETWEEN ? AND ?",
            [min(flt.year_min, flt.year_max), max(flt.year_min, flt.year_max)],
        ).fetchone()[0]

        non_use_breakdown = [
            {
                "category": r[0],
                "count": int(r[1]),
                "share_pct": round((int(r[1]) / max(1, int(total_in_years))) * 100.0, 2),
                "median_sale": safe_float(r[2], 2),
            }
            for r in nu_rows
        ]

        # 5. Top 12 Towns by Median Sale Price (with at least 30 sales)
        top_towns_rows = con.execute(
            f"""
            {cte}
            SELECT
                town,
                COUNT(*) AS tx_count,
                MEDIAN(sale_amount) AS median_sale,
                AVG(sale_amount) AS mean_sale,
                MEDIAN(computed_ratio) AS median_ratio
            FROM filtered
            GROUP BY town
            HAVING COUNT(*) >= 30
            ORDER BY median_sale DESC
            LIMIT 12
            """,
            params,
        ).fetchall()

        top_towns = [
            {
                "town": r[0],
                "tx_count": int(r[1]),
                "median_sale": safe_float(r[2], 2),
                "mean_sale": safe_float(r[3], 2),
                "median_ratio": safe_float(r[4], 4),
            }
            for r in top_towns_rows
        ]

        return {
            "metadata": meta,
            "kpis": kpis,
            "annual_trend": annual_trend,
            "property_summary": property_summary,
            "non_use_breakdown": non_use_breakdown,
            "top_towns": top_towns,
            "etl_audit": load_etl_audit(),
        }
    finally:
        con.close()
