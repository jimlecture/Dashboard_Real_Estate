from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field


OutlierMethod = Literal["none", "iqr_1_5", "iqr_3_0", "p1_p99", "p5_p95"]
MetricName = Literal["sale_amount", "assessed_value", "sales_ratio"]


class GlobalFilter(BaseModel):
    year_min: int = Field(default=2001, ge=2001, le=2024)
    year_max: int = Field(default=2024, ge=2001, le=2024)
    towns: list[str] = Field(default_factory=list)
    property_categories: list[str] = Field(default_factory=list)
    residential_subtypes: list[str] = Field(default_factory=list)
    arms_length_only: bool = True
    outlier_method: OutlierMethod = "p1_p99"
    valid_price_only: bool = True


class SampleMetadata(BaseModel):
    total_dataset_rows: int
    base_filtered_rows: int
    active_rows: int
    excluded_outliers: int
    retention_pct: float
    filter_summary: str


class DistributionRequest(GlobalFilter):
    metric: MetricName = "sale_amount"
    bins: int = Field(default=45, ge=10, le=120)
    log_scale: bool = False


class HypothesisRequest(GlobalFilter):
    metric: MetricName = "sale_amount"
    group_by: Literal["town", "property_category", "residential_subtype", "time_regime"] = "time_regime"
    selected_groups: list[str] = Field(default_factory=list)
    # Used when group_by == "time_regime"
    regime_a_label: str = "Pre-COVID (2017-2019)"
    regime_a_start: int = Field(default=2017, ge=2001, le=2024)
    regime_a_end: int = Field(default=2019, ge=2001, le=2024)
    regime_b_label: str = "Post-COVID (2020-2024)"
    regime_b_start: int = Field(default=2020, ge=2001, le=2024)
    regime_b_end: int = Field(default=2024, ge=2001, le=2024)
    alpha: float = Field(default=0.05, gt=0.001, lt=0.2)


class RegressionRequest(GlobalFilter):
    model_type: Literal["ols", "log_log", "huber", "quantile"] = "log_log"
    include_year_control: bool = True
    include_property_controls: bool = True
    sample_limit: int = Field(default=50000, ge=2000, le=150000)


class TimeSeriesRequest(GlobalFilter):
    metric: Literal["median_sale", "mean_sale", "volume", "median_ratio"] = "median_sale"
    forecast_horizon: int = Field(default=18, ge=6, le=36)
    forecast_model: Literal["holt_winters", "sarima"] = "holt_winters"


class EquityClusteringRequest(GlobalFilter):
    min_town_sales: int = Field(default=100, ge=20, le=2000)
    n_clusters: int = Field(default=4, ge=2, le=8)
    clustering_method: Literal["kmeans", "hierarchical"] = "kmeans"
