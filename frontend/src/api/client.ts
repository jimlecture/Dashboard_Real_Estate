import type {
  DistributionResponse,
  EquityClusteringResponse,
  GlobalFilter,
  HypothesisResponse,
  MetaOptions,
  OverviewResponse,
  RegressionResponse,
  TimeSeriesResponse,
} from "../types/api";

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const err = await res.json();
      detail = err.detail || JSON.stringify(err);
    } catch {
      // ignore
    }
    throw new Error(`API Error (${res.status}): ${detail}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getMeta: () => requestJson<MetaOptions>("/api/meta"),
  getOverview: (body: GlobalFilter) =>
    requestJson<OverviewResponse>("/api/overview", { method: "POST", body: JSON.stringify(body) }),
  getDistribution: (body: GlobalFilter & { metric: string; bins: number; log_scale: boolean }) =>
    requestJson<DistributionResponse>("/api/distribution", { method: "POST", body: JSON.stringify(body) }),
  getHypothesis: (body: Record<string, unknown>) =>
    requestJson<HypothesisResponse>("/api/hypothesis", { method: "POST", body: JSON.stringify(body) }),
  getRegression: (body: Record<string, unknown>) =>
    requestJson<RegressionResponse>("/api/regression", { method: "POST", body: JSON.stringify(body) }),
  getTimeSeries: (body: Record<string, unknown>) =>
    requestJson<TimeSeriesResponse>("/api/timeseries", { method: "POST", body: JSON.stringify(body) }),
  getEquityClustering: (body: Record<string, unknown>) =>
    requestJson<EquityClusteringResponse>("/api/equity-clustering", { method: "POST", body: JSON.stringify(body) }),
};
