from __future__ import annotations

from itertools import combinations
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
from ..schemas import HypothesisRequest


def _bootstrap_median_ci(arr: np.ndarray, n_boot: int = 400, alpha: float = 0.05, seed: int = 42) -> tuple[float | None, float | None]:
    if len(arr) < 5:
        return None, None
    rng = np.random.default_rng(seed)
    # Subsample up to 15,000 for speed while maintaining tight bootstrap accuracy
    base = rng.choice(arr, size=min(len(arr), 15000), replace=False)
    idx = rng.integers(0, len(base), size=(n_boot, len(base)))
    meds = np.median(base[idx], axis=1)
    lo, hi = np.percentile(meds, [alpha / 2 * 100, (1 - alpha / 2) * 100])
    return safe_float(lo, 4), safe_float(hi, 4)


def _cohens_d(a: np.ndarray, b: np.ndarray) -> float | None:
    if len(a) < 2 or len(b) < 2:
        return None
    var_a = np.var(a, ddof=1)
    var_b = np.var(b, ddof=1)
    pooled_sd = np.sqrt(((len(a) - 1) * var_a + (len(b) - 1) * var_b) / (len(a) + len(b) - 2))
    if pooled_sd == 0:
        return 0.0
    return safe_float((np.mean(a) - np.mean(b)) / pooled_sd, 4)


def _cliffs_delta(a: np.ndarray, b: np.ndarray, u_stat: float) -> float | None:
    # Exact relationship between Mann-Whitney U and Cliff's delta: delta = 2U/(n1*n2) - 1
    denom = float(len(a)) * float(len(b))
    if denom <= 0:
        return None
    return safe_float((2.0 * u_stat / denom) - 1.0, 4)


def _interpret_effect(val: float | None, kind: str) -> str:
    if val is None:
        return "N/A"
    av = abs(val)
    if kind == "d":
        if av < 0.2:
            return "Negligible"
        if av < 0.5:
            return "Small"
        if av < 0.8:
            return "Medium"
        return "Large"
    if kind == "delta":
        if av < 0.147:
            return "Negligible"
        if av < 0.33:
            return "Small"
        if av < 0.474:
            return "Medium"
        return "Large"
    if kind == "eta2":
        if av < 0.01:
            return "Negligible"
        if av < 0.06:
            return "Small"
        if av < 0.14:
            return "Medium"
        return "Large"
    return "N/A"


def compute_hypothesis(req: HypothesisRequest) -> dict[str, Any]:
    col = METRIC_COLUMN_MAP[req.metric]
    con = get_connection()
    try:
        meta = get_sample_metadata(con, req, outlier_col=col)
        cte, params = build_filtered_cte(req, outlier_col=col, apply_outliers=True)

        groups_data: dict[str, np.ndarray] = {}
        foreclosure_counts: dict[str, tuple[int, int]] = {}  # (foreclosed, non_foreclosed)

        if req.group_by == "time_regime":
            # Pull two custom year regimes from filtered cohort (ignore narrow year filter if needed? Better: apply within filtered)
            a_lo, a_hi = min(req.regime_a_start, req.regime_a_end), max(req.regime_a_start, req.regime_a_end)
            b_lo, b_hi = min(req.regime_b_start, req.regime_b_end), max(req.regime_b_start, req.regime_b_end)
            for label, lo, hi in [(req.regime_a_label, a_lo, a_hi), (req.regime_b_label, b_lo, b_hi)]:
                res = con.execute(
                    f"""
                    {cte}
                    SELECT {col}, is_foreclosure
                    FROM filtered
                    WHERE list_year BETWEEN ? AND ? AND {col} IS NOT NULL
                    """,
                    [*params, lo, hi],
                ).fetchnumpy()
                arr = clean_array(res[col])
                groups_data[label] = arr
                fc = int(np.sum(res["is_foreclosure"]))
                foreclosure_counts[label] = (fc, max(0, len(arr) - fc))
        else:
            group_col = req.group_by
            selected = list(req.selected_groups)
            if len(selected) < 2:
                # Default to top 4 most populated groups
                top_rows = con.execute(
                    f"""
                    {cte}
                    SELECT {group_col}, COUNT(*) AS cnt
                    FROM filtered
                    WHERE {col} IS NOT NULL AND {group_col} IS NOT NULL
                    GROUP BY {group_col}
                    HAVING COUNT(*) >= 20
                    ORDER BY cnt DESC
                    LIMIT 4
                    """,
                    params,
                ).fetchall()
                selected = [r[0] for r in top_rows]

            selected = selected[:6]  # Cap at 6 groups for clean interpretability
            for g in selected:
                res = con.execute(
                    f"""
                    {cte}
                    SELECT {col}, is_foreclosure
                    FROM filtered
                    WHERE {group_col} = ? AND {col} IS NOT NULL
                    """,
                    [*params, g],
                ).fetchnumpy()
                arr = clean_array(res[col])
                if len(arr) >= 5:
                    groups_data[g] = arr
                    fc = int(np.sum(res["is_foreclosure"]))
                    foreclosure_counts[g] = (fc, max(0, len(arr) - fc))

        valid_labels = [k for k, v in groups_data.items() if len(v) >= 5]
        if len(valid_labels) < 2:
            return {
                "metadata": meta,
                "error": "At least 2 groups with ≥ 5 observations are required. Broaden your filters or adjust group selection.",
                "groups": [],
                "tests": [],
                "pairwise": [],
            }

        # Group descriptive statistics + Bootstrap 95% CI for median + Boxplot quantiles
        group_summaries = []
        for lbl in valid_labels:
            arr = groups_data[lbl]
            q05, q25, q50, q75, q95 = np.percentile(arr, [5, 25, 50, 75, 95])
            ci_lo, ci_hi = _bootstrap_median_ci(arr, alpha=req.alpha)
            mean_val = float(np.mean(arr))
            se_mean = float(np.std(arr, ddof=1) / np.sqrt(len(arr)))
            t_crit = float(stats.t.ppf(1 - req.alpha / 2, df=len(arr) - 1))
            group_summaries.append(
                {
                    "group": lbl,
                    "n": int(len(arr)),
                    "mean": safe_float(mean_val, 4),
                    "mean_ci_low": safe_float(mean_val - t_crit * se_mean, 4),
                    "mean_ci_high": safe_float(mean_val + t_crit * se_mean, 4),
                    "std": safe_float(np.std(arr, ddof=1), 4),
                    "median": safe_float(q50, 4),
                    "median_ci_low": ci_lo,
                    "median_ci_high": ci_hi,
                    "q1": safe_float(q25, 4),
                    "q3": safe_float(q75, 4),
                    "iqr": safe_float(q75 - q25, 4),
                    "p05": safe_float(q05, 4),
                    "p95": safe_float(q95, 4),
                }
            )

        arrays = [groups_data[lbl] for lbl in valid_labels]
        tests_output: list[dict[str, Any]] = []
        pairwise_output: list[dict[str, Any]] = []

        if len(valid_labels) == 2:
            a, b = arrays[0], arrays[1]
            # 1. Welch's t-test
            t_stat, t_p = stats.ttest_ind(a, b, equal_var=False)
            # Welch-Satterthwaite df
            va, vb = np.var(a, ddof=1), np.var(b, ddof=1)
            na, nb = len(a), len(b)
            df_w = ((va / na + vb / nb) ** 2) / (((va / na) ** 2) / (na - 1) + ((vb / nb) ** 2) / (nb - 1)) if (va > 0 or vb > 0) else (na + nb - 2)
            d_val = _cohens_d(a, b)
            tests_output.append(
                {
                    "family": "Parametric",
                    "test_name": "Welch's Independent t-test",
                    "statistic": safe_float(t_stat, 4),
                    "df": safe_float(df_w, 1),
                    "p_value": safe_float(t_p, 6),
                    "p_formatted": format_p_value(t_p),
                    "effect_size_name": "Cohen's d",
                    "effect_size": d_val,
                    "effect_magnitude": _interpret_effect(d_val, "d"),
                    "significant": bool(t_p < req.alpha),
                }
            )

            # 2. Mann-Whitney U test (non-parametric)
            u_stat, u_p = stats.mannwhitneyu(a, b, alternative="two-sided")
            delta = _cliffs_delta(a, b, float(u_stat))
            tests_output.append(
                {
                    "family": "Non-Parametric",
                    "test_name": "Mann-Whitney U Test",
                    "statistic": safe_float(u_stat, 1),
                    "df": None,
                    "p_value": safe_float(u_p, 6),
                    "p_formatted": format_p_value(u_p),
                    "effect_size_name": "Cliff's δ",
                    "effect_size": delta,
                    "effect_magnitude": _interpret_effect(delta, "delta"),
                    "significant": bool(u_p < req.alpha),
                }
            )

            # 3. Levene's test for equality of variances
            lev_stat, lev_p = stats.levene(a, b, center="median")
            tests_output.append(
                {
                    "family": "Variance Homogeneity",
                    "test_name": "Brown-Forsythe (Levene Median) Test",
                    "statistic": safe_float(lev_stat, 4),
                    "df": float(na + nb - 2),
                    "p_value": safe_float(lev_p, 6),
                    "p_formatted": format_p_value(lev_p),
                    "effect_size_name": "SD Ratio",
                    "effect_size": safe_float(np.std(a, ddof=1) / max(1e-9, np.std(b, ddof=1)), 3),
                    "effect_magnitude": "Heteroscedastic" if lev_p < req.alpha else "Homoscedastic",
                    "significant": bool(lev_p < req.alpha),
                }
            )

            med_a, med_b = float(np.median(a)), float(np.median(b))
            pct_diff = ((med_b - med_a) / med_a * 100.0) if med_a != 0 else 0.0
            apa_report = (
                f"A Mann-Whitney U test indicated that {req.metric.replace('_', ' ')} differed "
                f"{'significantly' if u_p < req.alpha else 'non-significantly'} between {valid_labels[0]} "
                f"(Mdn = {med_a:,.2f}, n = {na:,}) and {valid_labels[1]} (Mdn = {med_b:,.2f}, n = {nb:,}), "
                f"U = {u_stat:,.0f}, {format_p_value(u_p)}, Cliff's δ = {delta} ({_interpret_effect(delta, 'delta')} effect). "
                f"Welch's t-test corroborated this result, t({df_w:,.1f}) = {t_stat:.2f}, {format_p_value(t_p)}, Cohen's d = {d_val}."
            )
            business_takeaway = (
                f"{valid_labels[1]} shows a median {req.metric.replace('_', ' ')} that is {abs(pct_diff):.1f}% "
                f"{'higher' if pct_diff >= 0 else 'lower'} than {valid_labels[0]} "
                f"({med_b:,.2f} vs {med_a:,.2f}), with a {_interpret_effect(delta, 'delta').lower()} practical magnitude."
            )
        else:
            # Multi-group (3..6 groups)
            # 1. One-Way ANOVA
            f_stat, f_p = stats.f_oneway(*arrays)
            k = len(arrays)
            n_tot = sum(len(x) for x in arrays)
            grand_mean = float(np.concatenate(arrays).mean())
            ss_between = sum(len(x) * (x.mean() - grand_mean) ** 2 for x in arrays)
            ss_total = sum(np.sum((x - grand_mean) ** 2) for x in arrays)
            eta2 = safe_float(ss_between / ss_total, 4) if ss_total > 0 else 0.0
            tests_output.append(
                {
                    "family": "Parametric",
                    "test_name": "One-Way ANOVA (F-test)",
                    "statistic": safe_float(f_stat, 4),
                    "df": f"{k - 1}, {n_tot - k}",
                    "p_value": safe_float(f_p, 6),
                    "p_formatted": format_p_value(f_p),
                    "effect_size_name": "Eta-squared (η²)",
                    "effect_size": eta2,
                    "effect_magnitude": _interpret_effect(eta2, "eta2"),
                    "significant": bool(f_p < req.alpha),
                }
            )

            # 2. Kruskal-Wallis H test
            h_stat, h_p = stats.kruskal(*arrays)
            eps2 = safe_float((h_stat - k + 1) / max(1, n_tot - k), 4)
            tests_output.append(
                {
                    "family": "Non-Parametric",
                    "test_name": "Kruskal-Wallis H Test",
                    "statistic": safe_float(h_stat, 4),
                    "df": float(k - 1),
                    "p_value": safe_float(h_p, 6),
                    "p_formatted": format_p_value(h_p),
                    "effect_size_name": "Epsilon-squared (ε²)",
                    "effect_size": eps2,
                    "effect_magnitude": _interpret_effect(eps2, "eta2"),
                    "significant": bool(h_p < req.alpha),
                }
            )

            # 3. Pairwise Post-hoc (Mann-Whitney U with Bonferroni correction + Cliff's delta)
            pairs = list(combinations(range(k), 2))
            m_pairs = len(pairs)
            for i, j in pairs:
                u_s, u_p = stats.mannwhitneyu(arrays[i], arrays[j], alternative="two-sided")
                p_adj = min(1.0, float(u_p) * m_pairs)
                dl = _cliffs_delta(arrays[i], arrays[j], float(u_s))
                pairwise_output.append(
                    {
                        "group_a": valid_labels[i],
                        "group_b": valid_labels[j],
                        "median_diff": safe_float(float(np.median(arrays[i]) - np.median(arrays[j])), 4),
                        "p_raw": safe_float(u_p, 6),
                        "p_bonferroni": safe_float(p_adj, 6),
                        "p_formatted": format_p_value(p_adj),
                        "cliffs_delta": dl,
                        "effect_magnitude": _interpret_effect(dl, "delta"),
                        "significant": bool(p_adj < req.alpha),
                    }
                )

            ranked = sorted(group_summaries, key=lambda x: x["median"] or 0, reverse=True)
            apa_report = (
                f"A Kruskal-Wallis test revealed a {'statistically significant' if h_p < req.alpha else 'non-significant'} "
                f"difference in {req.metric.replace('_', ' ')} across the {k} groups (N = {n_tot:,}), "
                f"H({k - 1}) = {h_stat:.2f}, {format_p_value(h_p)}, ε² = {eps2} ({_interpret_effect(eps2, 'eta2')} effect). "
                f"Parametric One-Way ANOVA yielded F({k - 1}, {n_tot - k:,}) = {f_stat:.2f}, {format_p_value(f_p)}, η² = {eta2}."
            )
            business_takeaway = (
                f"Among the {k} compared segments, {ranked[0]['group']} leads with a median of {ranked[0]['median']:,.2f}, "
                f"while {ranked[-1]['group']} sits lowest at {ranked[-1]['median']:,.2f}. "
                f"Overall group membership explains approximately {(eta2 or 0) * 100:.1f}% of price variance."
            )

        # Optional Chi-Square Test on Foreclosure Incidence across groups (only if non-zero foreclosures exist)
        chi_table = [[foreclosure_counts[g][0], foreclosure_counts[g][1]] for g in valid_labels]
        chi_arr = np.array(chi_table)
        chi_result = None
        if chi_arr[:, 0].sum() >= 5 and chi_arr[:, 1].sum() >= 5:
            chi2, chi_p, chi_df, _ = stats.chi2_contingency(chi_arr)
            n_chi = float(chi_arr.sum())
            cramers_v = float(np.sqrt(chi2 / (n_chi * (min(chi_arr.shape) - 1)))) if n_chi > 0 else 0.0
            chi_result = {
                "test_name": "Chi-Square Test (Foreclosure Incidence × Group)",
                "statistic": safe_float(chi2, 4),
                "df": int(chi_df),
                "p_value": safe_float(chi_p, 6),
                "p_formatted": format_p_value(chi_p),
                "cramers_v": safe_float(cramers_v, 4),
                "significant": bool(chi_p < req.alpha),
                "contingency": [
                    {
                        "group": g,
                        "foreclosed": foreclosure_counts[g][0],
                        "non_foreclosed": foreclosure_counts[g][1],
                        "foreclosure_rate_pct": round(
                            foreclosure_counts[g][0] / max(1, sum(foreclosure_counts[g])) * 100.0, 2
                        ),
                    }
                    for g in valid_labels
                ],
            }

        return {
            "metadata": meta,
            "metric": req.metric,
            "group_by": req.group_by,
            "alpha": req.alpha,
            "groups": group_summaries,
            "tests": tests_output,
            "pairwise": pairwise_output,
            "chi_square_foreclosure": chi_result,
            "apa_report": apa_report,
            "business_takeaway": business_takeaway,
        }
    finally:
        con.close()
