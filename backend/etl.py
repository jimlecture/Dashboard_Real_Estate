"""
One-time ETL script to clean, harmonize, and convert
Real_Estate_Sales_2001-2024_GL.csv (159 MB) into data/real_estate_clean.parquet.

Run with:
    python backend/etl.py
"""

from __future__ import annotations

import json
import re
import time
from pathlib import Path

import numpy as np
import pandas as pd

ROOT_DIR = Path(__file__).resolve().parent.parent
RAW_CSV = ROOT_DIR / "Real_Estate_Sales_2001-2024_GL.csv"
DATA_DIR = ROOT_DIR / "data"
OUT_PARQUET = DATA_DIR / "real_estate_clean.parquet"
OUT_AUDIT = DATA_DIR / "etl_audit.json"

# Official Connecticut OPM Non-Use Code standardization map
CT_NON_USE_CODES: dict[int, str] = {
    1: "01 - Family",
    2: "02 - Love and Affection",
    3: "03 - Intercorporation",
    4: "04 - Correcting Deed",
    5: "05 - Convenience",
    6: "06 - Portion of Property",
    7: "07 - Change in Property",
    8: "08 - Part Interest",
    9: "09 - Tax",
    10: "10 - A Will",
    11: "11 - Court Order",
    12: "12 - Non-Profit Organization",
    13: "13 - Bankruptcy",
    14: "14 - Foreclosure",
    15: "15 - Government Agency",
    16: "16 - Charitable",
    17: "17 - Two Towns",
    18: "18 - In Lieu of Foreclosure",
    19: "19 - Easement",
    20: "20 - Cemeteries",
    21: "21 - Right of Way",
    22: "22 - Lease",
    23: "23 - Zoning",
    24: "24 - Plottage",
    25: "25 - Other",
    26: "26 - Rehabilitation",
    27: "27 - Auction",
    28: "28 - Use Assessment",
    29: "29 - Solar / Conservation",
    30: "30 - Mobile Home",
}

RESIDENTIAL_SUBTYPES = {
    "Single Family",
    "Condo",
    "Two Family",
    "Three Family",
    "Four Family",
}

MACRO_NON_RES = {
    "Commercial",
    "Vacant Land",
    "Industrial",
    "Apartments",
    "Public Utility",
}


def parse_currency_series(s: pd.Series) -> pd.Series:
    cleaned = (
        s.astype(str)
        .str.strip()
        .str.replace("$", "", regex=False)
        .str.replace(",", "", regex=False)
    )
    return pd.to_numeric(cleaned, errors="coerce")


def standardize_non_use(series: pd.Series) -> tuple[pd.Series, pd.Series, pd.Series]:
    raw = series.fillna("").astype(str).str.strip()
    is_arms_length = raw == ""

    # Extract leading digits (e.g., "07 - Change in Property" -> 7, "14" -> 14)
    code_nums = pd.to_numeric(raw.str.extract(r"^0*(\d+)")[0], errors="coerce")
    is_foreclosure = code_nums == 14

    labels = pd.Series("Valid (Arm's-Length)", index=series.index, dtype="object")
    non_empty_mask = ~is_arms_length

    mapped = code_nums[non_empty_mask].map(CT_NON_USE_CODES)
    fallback = raw[non_empty_mask]
    labels.loc[non_empty_mask] = mapped.fillna(fallback)
    return labels, is_arms_length, is_foreclosure


def parse_dates_with_repair(series: pd.Series) -> tuple[pd.Series, pd.Series]:
    raw = series.fillna("").astype(str).str.strip()
    # Detect obvious 4-digit year typos: MM/DD/0023 -> MM/DD/2023
    typo_mask = raw.str.match(r"^\d{2}/\d{2}/00(2[0-9])$")
    repaired = raw.str.replace(r"^(\d{2}/\d{2}/)00(2[0-9])$", r"\g<1>20\2", regex=True)
    dt = pd.to_datetime(repaired, format="%m/%d/%Y", errors="coerce")
    return dt, typo_mask


def parse_wkt_points(series: pd.Series) -> tuple[pd.Series, pd.Series, pd.Series]:
    raw = series.fillna("").astype(str).str.strip()
    extracted = raw.str.extract(r"POINT\s*\(\s*([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s*\)")
    lon = pd.to_numeric(extracted[0], errors="coerce")
    lat = pd.to_numeric(extracted[1], errors="coerce")
    # Sanity bounds for Connecticut (~ lon -74 to -71, lat 40.8 to 42.2)
    valid_geo = lon.between(-74.0, -71.0) & lat.between(40.8, 42.2)
    lon = lon.where(valid_geo, np.nan)
    lat = lat.where(valid_geo, np.nan)
    return lon, lat, valid_geo


def run_etl() -> None:
    t0 = time.perf_counter()
    if not RAW_CSV.exists():
        raise FileNotFoundError(f"Raw CSV not found at {RAW_CSV}")

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    print(f"[ETL] Reading {RAW_CSV.name} ...")

    df = pd.read_csv(RAW_CSV, dtype=str, low_memory=False)
    total_rows = len(df)
    print(f"[ETL] Loaded {total_rows:,} rows x {df.shape[1]} columns in {time.perf_counter() - t0:.1f}s")

    # Missing counts on raw columns for audit
    raw_missing = {
        col: int(df[col].isna().sum() + (df[col].fillna("").str.strip() == "").sum() - df[col].isna().sum())
        for col in df.columns
    }

    out = pd.DataFrame(index=df.index)
    out["serial_number"] = df["Serial Number"].fillna("").str.strip()
    out["list_year"] = pd.to_numeric(df["List Year"], errors="coerce").astype("Int32")

    dt, date_repaired = parse_dates_with_repair(df["Date Recorded"])
    out["date_recorded"] = dt
    out["date_was_repaired"] = date_repaired
    out["sale_year"] = dt.dt.year.astype("Int32")
    out["sale_month"] = dt.dt.month.astype("Int32")
    out["year_month"] = dt.dt.strftime("%Y-%m").where(dt.notna(), None)

    town = df["Town"].fillna("").str.strip()
    out["town"] = town
    out["is_valid_town"] = (town != "") & (~town.str.contains("Unknown", case=False, na=False))
    out["address"] = df["Address"].fillna("").str.strip()

    out["assessed_value"] = parse_currency_series(df["Assessed Value"]).astype("float64")
    out["sale_amount"] = parse_currency_series(df["Sale Amount"]).astype("float64")
    out["sales_ratio"] = parse_currency_series(df["Sales Ratio"]).astype("float64")

    # Recomputed sales ratio where sale_amount > 0
    out["computed_ratio"] = np.where(
        out["sale_amount"] > 0,
        out["assessed_value"] / out["sale_amount"],
        np.nan,
    )
    out["is_valid_price"] = (out["sale_amount"] > 0) & (out["assessed_value"] > 0)

    # Harmonize Property Type & Residential Type across 2001-2005 / 2006-2019 / 2020-2024
    pt_raw = df["Property Type"].fillna("").str.strip()
    rt_raw = df["Residential Type"].fillna("").str.strip()
    out["property_type_raw"] = pt_raw
    out["residential_type_raw"] = rt_raw

    prop_cat = np.where(
        pt_raw.isin(RESIDENTIAL_SUBTYPES) | (pt_raw == "Residential") | (rt_raw != ""),
        "Residential",
        np.where(pt_raw.isin(MACRO_NON_RES), pt_raw, "Unclassified"),
    )
    out["property_category"] = prop_cat

    res_sub = np.where(
        rt_raw != "",
        rt_raw,
        np.where(
            pt_raw.isin(RESIDENTIAL_SUBTYPES),
            pt_raw,
            np.where(out["property_category"] == "Residential", "Residential (Other)", out["property_category"]),
        ),
    )
    out["residential_subtype"] = res_sub

    # Non Use Code standardization
    out["non_use_code_raw"] = df["Non Use Code"].fillna("").str.strip()
    nu_cat, is_arms, is_fore = standardize_non_use(df["Non Use Code"])
    out["non_use_category"] = nu_cat
    out["is_arms_length"] = is_arms
    out["is_foreclosure"] = is_fore

    out["has_assessor_remarks"] = df["Assessor Remarks"].fillna("").str.strip() != ""
    out["has_opm_remarks"] = df["OPM remarks"].fillna("").str.strip() != ""

    lon, lat, has_loc = parse_wkt_points(df["Location"])
    out["longitude"] = lon.astype("float64")
    out["latitude"] = lat.astype("float64")
    out["has_location"] = has_loc

    # Write compressed Parquet
    print(f"[ETL] Writing {OUT_PARQUET} ...")
    out.to_parquet(OUT_PARQUET, engine="pyarrow", compression="zstd", index=False)

    parquet_mb = OUT_PARQUET.stat().st_size / (1024 * 1024)
    raw_mb = RAW_CSV.stat().st_size / (1024 * 1024)

    audit = {
        "source_file": RAW_CSV.name,
        "raw_size_mb": round(raw_mb, 2),
        "parquet_size_mb": round(parquet_mb, 2),
        "compression_ratio": round(raw_mb / parquet_mb, 2),
        "total_rows": total_rows,
        "valid_towns": int(out.loc[out["is_valid_town"], "town"].nunique()),
        "list_year_min": int(out["list_year"].min()),
        "list_year_max": int(out["list_year"].max()),
        "arms_length_rows": int(out["is_arms_length"].sum()),
        "arms_length_pct": round(float(out["is_arms_length"].mean() * 100), 2),
        "foreclosure_rows": int(out["is_foreclosure"].sum()),
        "zero_sale_rows": int((out["sale_amount"] == 0).sum()),
        "zero_assessed_rows": int((out["assessed_value"] == 0).sum()),
        "date_repaired_rows": int(out["date_was_repaired"].sum()),
        "date_missing_rows": int(out["date_recorded"].isna().sum()),
        "geocoded_rows": int(out["has_location"].sum()),
        "geocoded_pct": round(float(out["has_location"].mean() * 100), 2),
        "raw_missing_counts": raw_missing,
    }
    OUT_AUDIT.write_text(json.dumps(audit, indent=2), encoding="utf-8")

    elapsed = time.perf_counter() - t0
    print(
        f"[ETL] Done in {elapsed:.1f}s! "
        f"{raw_mb:.1f} MB CSV -> {parquet_mb:.1f} MB Parquet ({audit['compression_ratio']}x smaller)."
    )
    print(json.dumps(audit, indent=2))


if __name__ == "__main__":
    run_etl()
