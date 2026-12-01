from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
import statsmodels.api as sm
from sklearn.cluster import AgglomerativeClustering, KMeans
from sklearn.decomposition import PCA
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler

from ..db import (
    build_filtered_cte,
    get_connection,
    get_sample_metadata,
    safe_float,
)
from ..schemas import EquityClusteringRequest


def _compute_iaao_metrics(df_town: pd.DataFrame) -> dict[str, Any]:
    """
    Standard IAAO (International Association of Assessing Officers) Ratio Study metrics:
      - Median Sales Ratio (Assessment Level; CT statutory target ~ 0.70)
      - Weighted Mean Ratio = sum(Assessed) / sum(Sale)
      - COD (Coefficient of Dispersion) = (100 / Median) * mean(|Ratio - Median|)
      - PRD (Price-Related Differential) = Mean(Ratio) / Weighted Mean Ratio
          * PRD > 1.03 indicates vertical regressivity (lower-value homes over-assessed)
          * PRD < 0.98 indicates progressivity
      - PRB (Price-Related Bias): slope of (Ratio - Median)/Median on ln(ProxyValue)/ln(2)
          * Acceptable IAAO band: [-0.05, +0.05]
    """
    ratios = df_town["computed_ratio"].to_numpy(dtype=np.float64)
    sales = df_town["sale_amount"].to_numpy(dtype=np.float64)
    assessed = df_town["assessed_value"].to_numpy(dtype=np.float64)

    # Trim extreme ratio errors (<0.05 or >3.0) per standard IAAO ratio study hygiene
    valid = (ratios >= 0.05) & (ratios <= 3.0) & (sales > 0) & (assessed > 0)
    ratios = ratios[valid]
    sales = sales[valid]
    assessed = assessed[valid]

    n = len(ratios)
    if n < 15:
        return {"n_ratio": n, "median_ratio": None, "weighted_mean": None, "cod": None, "prd": None, "prb": None}

    med = float(np.median(ratios))
    mean_r = float(np.mean(ratios))
    w_mean = float(np.sum(assessed) / np.sum(sales)) if np.sum(sales) > 0 else np.nan
    cod = float((100.0 / med) * np.mean(np.abs(ratios - med))) if med > 0 else np.nan
    prd = float(mean_r / w_mean) if w_mean > 0 else np.nan

    # IAAO PRB calculation
    prb = None
    try:
        proxy_val = 0.5 * sales + 0.5 * (assessed / med)
        mask_p = proxy_val > 0
        if mask_p.sum() >= 15:
            x_prb = np.log(proxy_val[mask_p]) / np.log(2.0)
            y_prb = (ratios[mask_p] - med) / med
            X_c = sm.add_constant(x_prb)
            prb = float(sm.OLS(y_prb, X_c).fit().params[1])
    except Exception:
        prb = None

    return {
        "n_ratio": int(n),
        "median_ratio": safe_float(med, 4),
        "weighted_mean": safe_float(w_mean, 4),
        "cod": safe_float(cod, 2),
        "prd": safe_float(prd, 4),
        "prb": safe_float(prb, 4),
    }


def compute_equity_and_clustering(req: EquityClusteringRequest) -> dict[str, Any]:
    con = get_connection()
    try:
        meta = get_sample_metadata(con, req, outlier_col="sale_amount")
        cte, params = build_filtered_cte(req, outlier_col="sale_amount", apply_outliers=True)

        # Pull necessary columns for town-level IAAO + clustering + spatial summary
        df = con.execute(
            f"""
            {cte}
            SELECT
                town,
                list_year,
                sale_amount,
                assessed_value,
                computed_ratio,
                is_foreclosure,
                longitude,
                latitude
            FROM filtered
            WHERE town IS NOT NULL AND sale_amount > 0 AND assessed_value > 0
            """,
            params,
        ).df()

        if df.empty:
            return {"metadata": meta, "error": "No valid town records match the current filters."}

        # Compute per-town IAAO metrics + market profile features
        town_records = []
        min_yr = int(df["list_year"].min())
        max_yr = int(df["list_year"].max())
        mid_yr = (min_yr + max_yr) // 2

        for town, g in df.groupby("town"):
            if len(g) < req.min_town_sales:
                continue
            iaao = _compute_iaao_metrics(g)
            if iaao["cod"] is None or iaao["prd"] is None:
                continue

            med_sale = float(g["sale_amount"].median())
            iqr_sale = float(g["sale_amount"].quantile(0.75) - g["sale_amount"].quantile(0.25))
            rel_dispersion = iqr_sale / med_sale if med_sale > 0 else 0.0
            foreclosure_rate = float(g["is_foreclosure"].mean() * 100.0)

            # Price appreciation between early half and late half of selected span
            early = g.loc[g["list_year"] <= mid_yr, "sale_amount"]
            late = g.loc[g["list_year"] > mid_yr, "sale_amount"]
            if len(early) >= 10 and len(late) >= 10 and float(early.median()) > 0:
                growth_pct = float((late.median() - early.median()) / early.median() * 100.0)
            else:
                growth_pct = 0.0

            geo = g.dropna(subset=["longitude", "latitude"])
            lon = float(geo["longitude"].median()) if len(geo) > 0 else None
            lat = float(geo["latitude"].median()) if len(geo) > 0 else None

            cod_ok = iaao["cod"] <= 15.0
            prd_ok = 0.98 <= iaao["prd"] <= 1.03
            prb_ok = (iaao["prb"] is None) or (-0.05 <= iaao["prb"] <= 0.05)

            town_records.append(
                {
                    "town": str(town),
                    "tx_count": int(len(g)),
                    "median_sale": safe_float(med_sale, 2),
                    "log_median_sale": float(np.log10(med_sale)),
                    "price_dispersion": safe_float(rel_dispersion, 3),
                    "growth_pct": safe_float(growth_pct, 2),
                    "foreclosure_rate_pct": safe_float(foreclosure_rate, 2),
                    "median_ratio": iaao["median_ratio"],
                    "weighted_mean": iaao["weighted_mean"],
                    "cod": iaao["cod"],
                    "prd": iaao["prd"],
                    "prb": iaao["prb"],
                    "iaao_compliant": bool(cod_ok and prd_ok and prb_ok),
                    "equity_status": (
                        "IAAO Compliant"
                        if (cod_ok and prd_ok)
                        else ("Regressive (PRD > 1.03)" if iaao["prd"] > 1.03 else "High Dispersion (COD > 15)")
                    ),
                    "longitude": safe_float(lon, 5),
                    "latitude": safe_float(lat, 5),
                }
            )

        if len(town_records) < 4:
            return {
                "metadata": meta,
                "error": f"Only {len(town_records)} towns meet the minimum {req.min_town_sales} sales threshold. Lower `Min Sales per Town` or broaden filters.",
            }

        tdf = pd.DataFrame(town_records)

        # Multivariate Clustering + PCA on 5 standardized town features
        feat_cols = ["log_median_sale", "growth_pct", "price_dispersion", "cod", "prd"]
        feat_labels = ["Log Median Price", "Price Growth (%)", "Price Dispersion (IQR/Med)", "IAAO COD", "IAAO PRD"]
        X_raw = tdf[feat_cols].fillna(tdf[feat_cols].median()).to_numpy(dtype=np.float64)
        scaler = StandardScaler()
        X_scaled = scaler.fit_transform(X_raw)

        k_eff = min(req.n_clusters, len(tdf) - 1)
        if req.clustering_method == "hierarchical":
            clusterer = AgglomerativeClustering(n_clusters=k_eff, linkage="ward")
            labels = clusterer.fit_predict(X_scaled)
        else:
            clusterer = KMeans(n_clusters=k_eff, n_init=20, random_state=42)
            labels = clusterer.fit_predict(X_scaled)

        sil = safe_float(silhouette_score(X_scaled, labels), 4) if k_eff >= 2 else None

        # Relabel clusters ordered by cluster median sale price (Cluster 1 = Highest Tier -> Cluster K = Value Tier)
        tdf["raw_cluster"] = labels
        order = tdf.groupby("raw_cluster")["median_sale"].median().sort_values(ascending=False).index.tolist()
        tier_names = [
            "Tier 1: Premier / High-Value",
            "Tier 2: Upper-Mid Suburban",
            "Tier 3: Core Mid-Market",
            "Tier 4: Value / Emerging",
            "Tier 5: Distressed / Dispersed",
            "Tier 6: Niche Market",
            "Tier 7: Segment G",
            "Tier 8: Segment H",
        ]
        remap = {old_c: idx + 1 for idx, old_c in enumerate(order)}
        tdf["cluster_id"] = tdf["raw_cluster"].map(remap)
        tdf["cluster_label"] = tdf["cluster_id"].apply(lambda c: tier_names[c - 1] if c - 1 < len(tier_names) else f"Cluster {c}")

        # PCA (2D) for Biplot visualization
        pca = PCA(n_components=2, random_state=42)
        coords = pca.fit_transform(X_scaled)
        tdf["pc1"] = [round(float(v), 4) for v in coords[:, 0]]
        tdf["pc2"] = [round(float(v), 4) for v in coords[:, 1]]
        var_explained = [round(float(v * 100.0), 2) for v in pca.explained_variance_ratio_]

        loadings = [
            {
                "feature": feat_labels[i],
                "pc1": safe_float(pca.components_[0, i], 4),
                "pc2": safe_float(pca.components_[1, i], 4),
            }
            for i in range(len(feat_cols))
        ]

        # Cluster Profile Summary Table
        cluster_profiles = []
        for cid in sorted(tdf["cluster_id"].unique()):
            cg = tdf[tdf["cluster_id"] == cid]
            cluster_profiles.append(
                {
                    "cluster_id": int(cid),
                    "cluster_label": str(cg["cluster_label"].iloc[0]),
                    "town_count": int(len(cg)),
                    "median_sale": safe_float(cg["median_sale"].median(), 2),
                    "median_growth_pct": safe_float(cg["growth_pct"].median(), 2),
                    "median_cod": safe_float(cg["cod"].median(), 2),
                    "median_prd": safe_float(cg["prd"].median(), 4),
                    "median_ratio": safe_float(cg["median_ratio"].median(), 4),
                    "iaao_compliant_pct": round(float(cg["iaao_compliant"].mean() * 100.0), 1),
                    "example_towns": ", ".join(cg.sort_values("tx_count", ascending=False)["town"].head(4).tolist()),
                }
            )

        # Statewide IAAO summary
        total_towns_eval = len(tdf)
        compliant_count = int(tdf["iaao_compliant"].sum())
        regressive_count = int((tdf["prd"] > 1.03).sum())
        high_cod_count = int((tdf["cod"] > 15.0).sum())
        med_cod_all = safe_float(tdf["cod"].median(), 2)
        med_prd_all = safe_float(tdf["prd"].median(), 4)

        apa_report = (
            f"Across N = {total_towns_eval} Connecticut municipalities meeting the n ≥ {req.min_town_sales} sales criterion, "
            f"median IAAO COD was {med_cod_all} (benchmark ≤ 15.0) and median PRD was {med_prd_all} (benchmark 0.98–1.03). "
            f"Only {compliant_count} towns ({compliant_count / total_towns_eval * 100:.1f}%) satisfied all IAAO equity criteria; "
            f"{regressive_count} municipalities exhibited vertical regressivity (PRD > 1.03). "
            f"{req.clustering_method.title()} clustering (k = {k_eff}) achieved Silhouette = {sil}, with PC1+PC2 capturing {sum(var_explained):.1f}% of variance."
        )
        business_takeaway = (
            f"{regressive_count} of {total_towns_eval} towns show regressive assessment ratios (PRD > 1.03), indicating "
            f"lower-priced properties carry a proportionally higher tax burden relative to market value. "
            f"PCA clustering cleanly segments municipalities into {k_eff} actionable market tiers for investment benchmarking."
        )

        # Clean output list (drop internal columns)
        out_towns = tdf.drop(columns=["raw_cluster", "log_median_sale"]).sort_values("cod", ascending=True).to_dict(orient="records")

        return {
            "metadata": meta,
            "summary": {
                "towns_evaluated": total_towns_eval,
                "iaao_compliant_towns": compliant_count,
                "iaao_compliant_pct": round(compliant_count / total_towns_eval * 100.0, 1),
                "regressive_towns": regressive_count,
                "high_cod_towns": high_cod_count,
                "median_cod": med_cod_all,
                "median_prd": med_prd_all,
                "silhouette_score": sil,
                "pca_variance_explained": var_explained,
            },
            "pca_loadings": loadings,
            "cluster_profiles": cluster_profiles,
            "towns": out_towns,
            "apa_report": apa_report,
            "business_takeaway": business_takeaway,
        }
    finally:
        con.close()
