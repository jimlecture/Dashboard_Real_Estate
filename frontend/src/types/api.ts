export type OutlierMethod = "none" | "iqr_1_5" | "iqr_3_0" | "p1_p99" | "p5_p95";
export type MetricName = "sale_amount" | "assessed_value" | "sales_ratio";

export interface GlobalFilter {
  year_min: number;
  year_max: number;
  towns: string[];
  property_categories: string[];
  residential_subtypes: string[];
  arms_length_only: boolean;
  outlier_method: OutlierMethod;
  valid_price_only: boolean;
}

export interface SampleMetadata {
  total_dataset_rows: number;
  base_filtered_rows: number;
  active_rows: number;
  excluded_outliers: number;
  retention_pct: number;
  filter_summary: string;
}

export interface MetaOptions {
  year_min: number;
  year_max: number;
  towns: { town: string; count: number }[];
  property_categories: { value: string; count: number }[];
  residential_subtypes: { value: string; count: number }[];
  audit: Record<string, any>;
}

export interface OverviewResponse {
  metadata: SampleMetadata;
  kpis: {
    active_transactions: number;
    total_volume: number | null;
    mean_sale: number | null;
    trimmed_mean_5pct: number | null;
    median_sale: number | null;
    iqr_sale: number | null;
    mad_sale: number | null;
    std_sale: number | null;
    median_assessed: number | null;
    median_sales_ratio: number | null;
    foreclosure_pct: number | null;
    active_towns: number;
  };
  annual_trend: {
    year: number;
    tx_count: number;
    median_sale: number | null;
    mean_sale: number | null;
    q1_sale: number | null;
    q3_sale: number | null;
    median_ratio: number | null;
    total_volume: number | null;
    yoy_median_pct: number | null;
  }[];
  property_summary: {
    category: string;
    tx_count: number;
    share_pct: number;
    median_sale: number | null;
    mean_sale: number | null;
    iqr_sale: number | null;
    median_ratio: number | null;
  }[];
  non_use_breakdown: {
    category: string;
    count: number;
    share_pct: number;
    median_sale: number | null;
  }[];
  top_towns: {
    town: string;
    tx_count: number;
    median_sale: number | null;
    mean_sale: number | null;
    median_ratio: number | null;
  }[];
  etl_audit: Record<string, any>;
}

export interface DistributionResponse {
  metadata: SampleMetadata;
  metric: MetricName;
  log_scale: boolean;
  histogram: {
    bin_centers: number[];
    counts: number[];
    densities: number[];
    kde_x: number[];
    kde_y: number[];
  };
  comparison_table: Record<string, any>[];
  outlier_diagnostics: {
    method: string;
    lower_bound: number | null;
    upper_bound: number | null;
    flagged_count: number;
    flagged_pct: number;
  }[];
  qq_raw: { theoretical: number[]; sample: number[]; slope: number | null; intercept: number | null; r_squared: number | null };
  qq_log: { theoretical: number[]; sample: number[]; slope: number | null; intercept: number | null; r_squared: number | null };
  normality_raw: { test: string; statistic: number | null; p_value: number | null; p_formatted: string; normal_at_05: boolean }[];
  normality_log: { test: string; statistic: number | null; p_value: number | null; p_formatted: string; normal_at_05: boolean }[];
  group_boxplots: {
    group: string;
    n: number;
    min: number | null;
    p05: number | null;
    q1: number | null;
    median: number | null;
    q3: number | null;
    p95: number | null;
    max: number | null;
    mean: number | null;
  }[];
  apa_summary: string;
}

export interface HypothesisResponse {
  metadata: SampleMetadata;
  error?: string;
  metric?: MetricName;
  group_by?: string;
  alpha?: number;
  groups: {
    group: string;
    n: number;
    mean: number | null;
    mean_ci_low: number | null;
    mean_ci_high: number | null;
    std: number | null;
    median: number | null;
    median_ci_low: number | null;
    median_ci_high: number | null;
    q1: number | null;
    q3: number | null;
    iqr: number | null;
    p05: number | null;
    p95: number | null;
  }[];
  tests: {
    family: string;
    test_name: string;
    statistic: number | null;
    df: number | string | null;
    p_value: number | null;
    p_formatted: string;
    effect_size_name: string;
    effect_size: number | null;
    effect_magnitude: string;
    significant: boolean;
  }[];
  pairwise: {
    group_a: string;
    group_b: string;
    median_diff: number | null;
    p_raw: number | null;
    p_bonferroni: number | null;
    p_formatted: string;
    cliffs_delta: number | null;
    effect_magnitude: string;
    significant: boolean;
  }[];
  chi_square_foreclosure?: {
    test_name: string;
    statistic: number | null;
    df: number;
    p_value: number | null;
    p_formatted: string;
    cramers_v: number | null;
    significant: boolean;
    contingency: {
      group: string;
      foreclosed: number;
      non_foreclosed: number;
      foreclosure_rate_pct: number;
    }[];
  } | null;
  apa_report?: string;
  business_takeaway?: string;
}

export interface RegressionResponse {
  metadata: SampleMetadata;
  error?: string;
  model_type: string;
  n_modeled: number;
  x_label: string;
  y_label: string;
  correlation_matrix: { var_x: string; var_y: string; pearson: number | null; spearman: number | null; kendall: number | null }[];
  fit_summary: {
    r_squared: number | null;
    adj_r_squared: number | null;
    rmse: number | null;
    mae: number | null;
    f_statistic: number | null;
    f_p_formatted: string;
    aic: number | null;
    breusch_pagan_lm: number | null;
    breusch_pagan_p: number | null;
    breusch_pagan_p_formatted: string;
  };
  coefficients: {
    term: string;
    coef: number | null;
    std_err: number | null;
    t_or_z: number | null;
    p_value: number | null;
    p_formatted: string;
    ci_low: number | null;
    ci_high: number | null;
  }[];
  quantile_slopes: {
    quantile: string;
    tau: number;
    slope: number | null;
    ci_low: number | null;
    ci_high: number | null;
    pseudo_r2: number | null;
  }[];
  scatter: { x: number[]; y: number[]; line_x: number[]; line_y: number[] };
  diagnostics: {
    fitted: number[];
    residuals: number[];
    sqrt_abs_std_resid: number[];
    qq_theoretical: number[];
    qq_sample: number[];
  };
  apa_report: string;
  business_takeaway: string;
}

export interface TimeSeriesResponse {
  metadata: SampleMetadata;
  error?: string;
  metric: string;
  model_label: string;
  backtest_mape: number | null;
  series: {
    dates: string[];
    observed: (number | null)[];
    trend: (number | null)[];
    seasonal: (number | null)[];
    residual: (number | null)[];
    yoy_pct: (number | null)[];
    rolling_vol_pct: (number | null)[];
  };
  stationarity_tests: {
    test: string;
    null_hypothesis: string;
    statistic: number | null;
    p_value: number | null;
    p_formatted: string;
    conclusion: string;
  }[];
  autocorrelation: {
    lags: number[];
    acf: (number | null)[];
    pacf: (number | null)[];
    ci_bound: number | null;
  };
  forecast: {
    dates: string[];
    mean: (number | null)[];
    lo80: (number | null)[];
    hi80: (number | null)[];
    lo95: (number | null)[];
    hi95: (number | null)[];
  };
  regimes: {
    regime: string;
    months: number;
    mean: number | null;
    median: number | null;
    min: number | null;
    max: number | null;
    ann_volatility_pct: number | null;
  }[];
  apa_report: string;
  business_takeaway: string;
}

export interface EquityClusteringResponse {
  metadata: SampleMetadata;
  error?: string;
  summary: {
    towns_evaluated: number;
    iaao_compliant_towns: number;
    iaao_compliant_pct: number;
    regressive_towns: number;
    high_cod_towns: number;
    median_cod: number | null;
    median_prd: number | null;
    silhouette_score: number | null;
    pca_variance_explained: number[];
  };
  pca_loadings: { feature: string; pc1: number | null; pc2: number | null }[];
  cluster_profiles: {
    cluster_id: number;
    cluster_label: string;
    town_count: number;
    median_sale: number | null;
    median_growth_pct: number | null;
    median_cod: number | null;
    median_prd: number | null;
    median_ratio: number | null;
    iaao_compliant_pct: number;
    example_towns: string;
  }[];
  towns: {
    town: string;
    tx_count: number;
    median_sale: number | null;
    price_dispersion: number | null;
    growth_pct: number | null;
    foreclosure_rate_pct: number | null;
    median_ratio: number | null;
    weighted_mean: number | null;
    cod: number | null;
    prd: number | null;
    prb: number | null;
    iaao_compliant: boolean;
    equity_status: string;
    longitude: number | null;
    latitude: number | null;
    cluster_id: number;
    cluster_label: string;
    pc1: number;
    pc2: number;
  }[];
  apa_report: string;
  business_takeaway: string;
}
