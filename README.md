# Connecticut Real Estate Statistical Analytics Dashboard (2001–2024)

A web-based statistical analytics platform powered by **Python (FastAPI + DuckDB + SciPy + Statsmodels + Scikit-learn)** and **React + TypeScript + Plotly.js**, built with a **Clean Light Academic** theme for both **academic research** and **real estate market intelligence**.

## Quick Start

1. **Conda Environment** (installed on Drive `D:`):
   ```powershell
   conda activate D:\ProgramData\conda_envs\realestate_stats
   ```
2. **Run ETL (already generated at `data/real_estate_clean.parquet`; re-run if CSV changes)**:
   ```powershell
   D:\ProgramData\conda_envs\realestate_stats\python.exe backend\etl.py
   ```
3. **Launch Dashboard (Single Server — FastAPI serves API + built React UI)**:
   Double-click `start_dashboard.bat` or run:
   ```powershell
   D:\ProgramData\conda_envs\realestate_stats\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
   ```
   Then open **http://127.0.0.1:8000**.

4. **Development Mode (Hot-Reload Frontend + Backend)**:
   * Terminal 1 (Backend): `D:\ProgramData\conda_envs\realestate_stats\python.exe -m uvicorn backend.app.main:app --reload --port 8000`
   * Terminal 2 (Frontend): `cd frontend && npm run dev` (opens `http://localhost:5173`)

## Six Statistical Modules
1. **Overview & Data Quality Audit** — Robust KPIs (Median, 5% Trimmed Mean, IQR, MAD), 24-year price/volume trajectory, harmonized property schema, Non-Use code audit.
2. **Distribution & Outlier Lab** — Histogram + Gaussian KDE, Raw vs. Log10 Q-Q plots, Shapiro-Wilk / KS / Anderson-Darling normality tests, before/after outlier sensitivity.
3. **Hypothesis Testing Workbench** — Parametric (Welch's *t*-test, One-Way ANOVA) & Non-Parametric (Mann-Whitney *U*, Kruskal-Wallis *H* + Bonferroni post-hoc), Chi-Square foreclosure independence, Bootstrap 95% CIs, Effect Sizes (Cohen's *d*, Cliff's $\delta$, $\eta^2$), and APA reporting.
4. **Correlation & Regression Studio** — Pearson/Spearman/Kendall heatmaps, OLS / Log-Log Elasticity / Huber Robust / Quantile Regression (P10–P90), Breusch-Pagan heteroscedasticity test, and residual diagnostics.
5. **Time Series & Forecasting** — Monthly STL decomposition, YoY growth & rolling volatility, ADF & KPSS unit-root tests, ACF/PACF correlograms, and Holt-Winters / SARIMA 12–24 month forecasts with 80%/95% prediction intervals.
6. **IAAO Assessment Equity & Municipal Clustering** — Town-level IAAO Ratio Study (COD, PRD, PRB), multivariate PCA + K-Means / Hierarchical clustering of 169 municipalities, and Connecticut spatial map.

## Academic Publication Exports
* Every figure supports **300-DPI PNG (3× scale, 3600×1920 px)** and **Vector SVG** downloads with embedded figure numbers, titles, and methodological footnotes.
* Every table supports **CSV download** and **LaTeX (`booktabs`) copy**.
* Statistical findings include one-click **Copy APA** summaries.
