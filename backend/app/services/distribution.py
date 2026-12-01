from __future__ import annotations

from typing import Any

import numpy as np
from scipy import stats

from ..db import (
    METRIC_COLUMN_MAP,
    build_filtered_cte,
    clean_array,
    format_p_value,
    get_connection,
    get_sample_metadata,
    safe_float,
)
from ..schemas import DistributionRequest


def _summary_stats(arr: np.ndarray, label: str) -> dict[str, Any]:
    n = int(len(arr))
    if n == 0:
        return {"dataset": label, "n": 0}
    q05, q25, q50, q75, q95 = np.percentile(arr, [5, 25, 50, 75, 95])
    return {
        "dataset": label,
        "n": n,
        "mean": safe_float(np.mean(arr), 4),
        "trimmed_mean_5pct": safe_float(stats.trim_mean(arr, 0.05), 4),
        "median": safe_float(q50, 4),
        "std": safe_float(np.std(arr, ddof=1) if n > 1 else 0.0, 4),
        "iqr": safe_float(q75 - q25, 4),
        "mad": safe_float(stats.median_abs_deviation(arr, scale="normal"), 4),
        "skewness": safe_float(stats.skew(arr), 4) if n > 2 else None,
        "kurtosis_excess": safe_float(stats.kurtosis(arr), 4) if n > 3 else None,
        "min": safe_float(np.min(arr), 4),
        "p05": safe_float(q05, 4),
        "q1": safe_float(q25, 4),
        "q3": safe_float(q75, 4),
        "p95": safe_float(q95, 4),
        "max": safe_float(np.max(arr), 4),
    }


def _compute_qq(arr: np.ndarray, n_points: int = 120) -> dict[str, Any]:
    if len(arr) < 10:
        return {"theoretical": [], "sample": [], "slope": None, "intercept": None, "r_squared": None}
    probs = np.linspace(0.005, 0.995, n_points)
    theo = stats.norm.ppf(probs)
    samp = np.quantile(arr, probs)
    res = stats.linregress(theo, samp)
    return {
        "theoretical": [round(float(x), 4) for x in theo],
        "sample": [round(float(x), 4) for x in samp],
        "slope": safe_float(res.slope, 4),
        "intercept": safe_float(res.intercept, 4),
        "r_squared": safe_float(res.rvalue ** 2, 4),
    }


def _normality_tests(arr: np.ndarray, seed: int = 42) -> list[dict[str, Any]]:
    n = len(arr)
    if n < 20:
        return []
    rng = np.random.default_rng(seed)
    # Standardize for KS test against N(0, 1)
    std_val = np.std(arr, ddof=1)
    if std_val <= 0:
        return []
    sub_ks = rng.choice(arr, size=min(n, 20000), replace=False)
    z_ks = (sub_ks - np.mean(sub_ks)) / np.std(sub_ks, ddof=1)
    ks_stat, ks_p = stats.kstest(z_ks, "norm")

    # Shapiro-Wilk (recommended n <= 5000)
    sub_sw = rng.choice(arr, size=min(n, 5000), replace=False)
    sw_stat, sw_p = stats.shapiro(sub_sw)

    # Anderson-Darling
    ad_res = stats.anderson(sub_sw, dist="norm")
    ad_crit_5 = float(ad_res.critical_values[2])  # 5% significance level
    ad_reject = bool(ad_res.statistic > ad_crit_5)

    return [
        {
            "test": "Shapiro-Wilk (n ≤ 5,000 sample)",
            "statistic": safe_float(sw_stat, 4),
            "p_value": safe_float(sw_p, 6),
            "p_formatted": format_p_value(sw_p),
            "normal_at_05": bool(sw_p >= 0.05),
        },
        {
            "test": "Kolmogorov-Smirnov (standardized)",
            "statistic": safe_float(ks_stat, 4),
            "p_value": safe_float(ks_p, 6),
            "p_formatted": format_p_value(ks_p),
            "normal_at_05": bool(ks_p >= 0.05),
        },
        {
            "test": f"Anderson-Darling (5% crit = {ad_crit_5:.3f})",
            "statistic": safe_float(ad_res.statistic, 4),
            "p_value": None,
            "p_formatted": "Reject H₀" if ad_reject else "Fail to reject H₀",
            "normal_at_05": not ad_reject,
        },
    ]


def compute_distribution(req: DistributionRequest) -> dict[str, Any]:
    col = METRIC_COLUMN_MAP[req.metric]
    con = get_connection()
    try:
        meta = get_sample_metadata(con, req, outlier_col=col)
        cte, params = build_filtered_cte(req, outlier_col=col, apply_outliers=True)

        # Fetch Raw (before outlier removal) and Cleaned (after outlier removal)
        raw_arr = clean_array(
            con.execute(f"{cte} SELECT {col} FROM base WHERE {col} IS NOT NULL", params).fetchnumpy()[col]
        )
        clean_arr = clean_array(
            con.execute(f"{cte} SELECT {col} FROM filtered WHERE {col} IS NOT NULL", params).fetchnumpy()[col]
        )

        # Positive values for Log10 transform
        pos_clean = clean_arr[clean_arr > 0]
        log_clean = np.log10(pos_clean) if len(pos_clean) > 0 else np.array([])

        active_arr = log_clean if req.log_scale else clean_arr

        # Histogram + Gaussian KDE
        hist_payload: dict[str, Any] = {
            "bin_centers": [],
            "counts": [],
            "densities": [],
            "kde_x": [],
            "kde_y": [],
        }
        if len(active_arr) >= 5:
            counts, edges = np.histogram(active_arr, bins=req.bins)
            densities, _ = np.histogram(active_arr, bins=edges, density=True)
            centers = (edges[:-1] + edges[1:]) / 2.0
            hist_payload["bin_centers"] = [round(float(x), 4) for x in centers]
            hist_payload["counts"] = [int(c) for c in counts]
            hist_payload["densities"] = [round(float(d), 6) for d in densities]

            # KDE on subsample up to 25k for fast smooth density curve
            rng = np.random.default_rng(42)
            kde_sample = rng.choice(active_arr, size=min(len(active_arr), 25000), replace=False)
            if np.std(kde_sample) > 0:
                kde = stats.gaussian_kde(kde_sample)
                grid = np.linspace(float(edges[0]), float(edges[-1]), 160)
                hist_payload["kde_x"] = [round(float(x), 4) for x in grid]
                hist_payload["kde_y"] = [round(float(y), 6) for y in kde(grid)]

        # Outlier threshold diagnostics on Raw (base) array
        outlier_diagnostics: list[dict[str, Any]] = []
        if len(raw_arr) >= 10:
            q1, q50, q3 = np.percentile(raw_arr, [25, 50, 75])
            iqr = q3 - q1
            p01, p05, p95, p99 = np.percentile(raw_arr, [1, 5, 95, 99])
            mad = stats.median_abs_deviation(raw_arr, scale="normal")
            mod_z = np.abs(raw_arr - q50) / mad if mad > 0 else np.zeros_like(raw_arr)

            methods = [
                ("IQR 1.5× Fence", q1 - 1.5 * iqr, q3 + 1.5 * iqr, int(np.sum((raw_arr < q1 - 1.5 * iqr) | (raw_arr > q3 + 1.5 * iqr)))),
                ("IQR 3.0× Extreme Fence", q1 - 3.0 * iqr, q3 + 3.0 * iqr, int(np.sum((raw_arr < q1 - 3.0 * iqr) | (raw_arr > q3 + 3.0 * iqr)))),
                ("Percentile P1–P99", p01, p99, int(np.sum((raw_arr < p01) | (raw_arr > p99)))),
                ("Percentile P5–P95", p05, p95, int(np.sum((raw_arr < p05) | (raw_arr > p95)))),
                ("Modified Z-Score (|Mz| > 3.5)", q50 - 3.5 * mad, q50 + 3.5 * mad, int(np.sum(mod_z > 3.5))),
            ]
            for name, lo, hi, cnt in methods:
                outlier_diagnostics.append(
                    {
                        "method": name,
                        "lower_bound": safe_float(lo, 4),
                        "upper_bound": safe_float(hi, 4),
                        "flagged_count": cnt,
                        "flagged_pct": round((cnt / len(raw_arr)) * 100.0, 2),
                    }
                )

        # Boxplot summary by harmonized residential subtype / property category
        box_rows = con.execute(
            f"""
            {cte}
            SELECT
                residential_subtype,
                COUNT(*) AS n,
                MIN({col}) AS min_v,
                quantile_cont({col}, 0.05) AS p05,
                quantile_cont({col}, 0.25) AS q1,
                MEDIAN({col}) AS med,
                quantile_cont({col}, 0.75) AS q3,
                quantile_cont({col}, 0.95) AS p95,
                MAX({col}) AS max_v,
                AVG({col}) AS mean_v
            FROM filtered
            WHERE {col} IS NOT NULL
            GROUP BY residential_subtype
            HAVING COUNT(*) >= 25
            ORDER BY n DESC
            LIMIT 8
            """,
            params,
        ).fetchall()

        boxplots = [
            {
                "group": r[0],
                "n": int(r[1]),
                "min": safe_float(r[2], 4),
                "p05": safe_float(r[3], 4),
                "q1": safe_float(r[4], 4),
                "median": safe_float(r[5], 4),
                "q3": safe_float(r[6], 4),
                "p95": safe_float(r[7], 4),
                "max": safe_float(r[8], 4),
                "mean": safe_float(r[9], 4),
            }
            for r in box_rows
        ]

        # Comparison table: Before vs After vs Log10
        comparison_table = [
            _summary_stats(raw_arr, "Raw (Before Outlier Filter)"),
            _summary_stats(clean_arr, f"Cleaned ({req.outlier_method})"),
            _summary_stats(log_clean, "Log10(Cleaned)"),
        ]

        qq_raw = _compute_qq(clean_arr)
        qq_log = _compute_qq(log_clean)
        norm_raw = _normality_tests(clean_arr)
        norm_log = _normality_tests(log_clean)

        skew_raw = comparison_table[1].get("skewness")
        skew_log = comparison_table[2].get("skewness")
        r2_raw = qq_raw.get("r_squared")
        r2_log = qq_log.get("r_squared")

        apa_note = (
            f"The filtered {req.metric.replace('_', ' ')} distribution (n = {len(clean_arr):,}) exhibits "
            f"skewness = {skew_raw if skew_raw is not None else 'N/A'} (Q-Q R² = {r2_raw if r2_raw is not None else 'N/A'}). "
            f"Under log10 transformation, skewness shifts to {skew_log if skew_log is not None else 'N/A'} "
            f"(Q-Q R² = {r2_log if r2_log is not None else 'N/A'}), confirming "
            f"{'strong log-normality improvement suitable for log-linear modeling.' if (r2_log or 0) > (r2_raw or 0) else 'non-Gaussian tail structure favoring robust/non-parametric inference.'}"
        )

        return {
            "metadata": meta,
            "metric": req.metric,
            "log_scale": req.log_scale,
            "histogram": hist_payload,
            "comparison_table": comparison_table,
            "outlier_diagnostics": outlier_diagnostics,
            "qq_raw": qq_raw,
            "qq_log": qq_log,
            "normality_raw": norm_raw,
            "normality_log": norm_log,
            "group_boxplots": boxplots,
            "apa_summary": apa_note,
        }
    finally:
        con.close()
