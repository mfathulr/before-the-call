# Before the Call (DS01)

**Predicting interest. Prioritizing conversations.**

Before the Call is an end-to-end **Predictive Decision System** built on the UCI Bank Marketing dataset (`bank-full.csv`, 45,211 observations). Instead of stopping at a classification leaderboard, the project connects leakage-safe statistical learning, probability calibration, subgroup fairness auditing, and cost-sensitive campaign targeting under finite call capacity.

## Key Results (Unbiased 15% Holdout Test Set, n = 6,782)

| Track | Selected Model & Calibration | Test ROC-AUC (95% CI) | Test PR-AUC | Test Brier | Test ECE | Top-1,000 Expected Net Value* | Top-1,000 Realized Holdout* |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Experiment A** (Strict Pre-Campaign, 11 features) | CatBoost (Optuna) + Raw | `0.7397` `[0.7185, 0.7600]` | `0.3896` | `0.0868` | `0.0095` | `EUR 29,087` | `EUR 32,300` |
| **Experiment B** (Pre-Contact Context, 14 features) | CatBoost (Optuna) + Sigmoid | `0.7958` `[0.7757, 0.8149]` | `0.4631` | `0.0804` | `0.0065` | `EUR 38,436` | `EUR 39,200` |
| **Random Baseline** (Top-1,000 random calls) | Uniform random selection | `0.5000` | `0.1171` | `0.1034` | n/a | `EUR 6,728` | `EUR 8,300` |

*\*Illustrative planning assumptions: EUR 5 per outbound call, EUR 100 net value per subscription, K = 1,000 calls. Expected net value measures predictive targeting return under historical data, not guaranteed causal uplift.*

### Data Leakage Demonstration (Validation Set, Logistic Regression)
- Strict Pre-Campaign (11 features, excludes `duration` and `campaign`): Validation ROC-AUC `0.7332`
- Pre-Contact Context (14 features, adds `contact`, `day`, `month`): Validation ROC-AUC `0.7738`
- Diagnostic Leakage Demo (+ post-call `duration`): Validation ROC-AUC artificially inflates to `0.9066` (+`0.1328`)

Automated unit tests (`tests/unit/test_leakage.py`) enforce that `duration` and `campaign` cannot enter primary modeling pipelines.

---

## System Architecture

```text
UCI Bank Marketing (bank-full.csv, CC BY 4.0)
  -> Python ML & Decision Pipeline (src/, configs/, notebooks/)
       -> Structured Analytical Data Contract (artifacts/metrics/, artifacts/application/)
            -> FastAPI Backend (backend/, Render-ready via render.yaml)
                 -> Decision Lab Web App (app/, React + TypeScript + Tailwind + ECharts, Cloudflare Pages-ready)
```

### Decision Lab Role Views
The web application includes a top-right **View Profile** switcher separating business workflows from technical governance:
- **Business User:** `Campaign Overview` (asymmetric decision brief + operational Priority Tiers), `Campaign Simulator` (synced budget, call capacity, workload agent-days, 4-strategy comparison, stress test heatmap), and `Call List Explorer` (prioritized call sheet, deterministic Pre-Call Brief talking cues, CSV export with `priority_tier`).
- **Data Scientist / Dev:** Full access to the business workspace plus `Model Performance` (6-model benchmark, ROC/PR curves, Optuna optimization history & parameter importance), `Probability Reliability` (calibration curves, bootstrap CIs, 5-seed sensitivity), `Responsible Modeling` (subgroup fairness & Wilson CIs), and `Research & Methodology`.

---

## Analytical Notebooks

All 8 notebooks are executed end-to-end with natural Indonesian analyst commentary (mixing DuckDB SQL, Pandas, and Matplotlib/Seaborn):

1. `notebooks/01_data_quality.ipynb` (UCI provenance, Pandera schema validation, DuckDB SQL checks, sentinel `pdays = -1`)
2. `notebooks/02_exploratory_analysis.ipynb` (U-shaped age propensity, financial profile, prior campaign outcomes, seasonality)
3. `notebooks/03_statistical_analysis.ipynb` (Wilson 95% CIs, Pearson chi-square + Cramer's V, Mann-Whitney U + rank-biserial)
4. `notebooks/04_feature_engineering.ipynb` (`BankFeatureEngineer`, stratified 70/15/15 split, post-call leakage demonstration)
5. `notebooks/05_model_benchmark.ipynb` (6 candidate models, 5x3 repeated stratified CV, Optuna tuning, MLflow logging)
6. `notebooks/06_model_reliability.ipynb` (Raw vs Sigmoid vs Isotonic calibration, bootstrap 95% CIs, 5-seed sensitivity, error analysis)
7. `notebooks/07_explainability.ipynb` (Held-out permutation importance, aggregated raw-feature SHAP, subgroup fairness audit)
8. `notebooks/08_decision_analysis.ipynb` (Threshold & Top-K capacity curves, 4-strategy comparison, 2D economic sensitivity)

---

## Repository Structure

```text
before-the-call/
├── app/                     # React + Vite + TypeScript + Tailwind + Apache ECharts UI (Cloudflare Pages)
├── artifacts/
│   ├── application/         # Manifest and scored holdout customer Parquets with local SHAP drivers
│   ├── explanations/        # Global permutation importance and SHAP summaries
│   └── metrics/             # Benchmark, Optuna, reliability, fairness, and decision JSONs
├── backend/                 # FastAPI Decision Lab API (Render)
├── configs/                 # YAML configs for project, data, features, training, and evaluation
├── data/                    # Reproducible data acquisition instructions (raw files gitignored)
├── docs/                    # Data dictionary and deployment/reproducibility guide
├── notebooks/               # 8 executed end-to-end analytical notebooks
├── research/                # Project charter and research protocol
├── src/                     # Modular Python package (data, features, models, evaluation, explainability, decision)
├── tests/                   # 49 unit and FastAPI integration tests
├── pyproject.toml           # Python 3.12+ project dependencies (managed via uv)
├── render.yaml              # Render Blueprint for backend API deployment
└── LICENSE                  # MIT License
```

---

## Local Setup & Quickstart

### 1. Python Environment & Verification
```bash
uv sync --python 3.12 --extra dev --extra notebooks --extra modeling --extra api
uv run ruff check src backend tests
uv run pytest
```

### 2. Run Locally (Backend + Frontend)
Terminal 1 (FastAPI Backend at `http://127.0.0.1:8000`):
```bash
uv run uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Terminal 2 (React Decision Lab UI at `http://127.0.0.1:5173`):
```bash
cd app
npm install
npm run dev
```

For full pipeline reproduction from raw UCI data and step-by-step **Render (Backend)** + **Cloudflare Pages (Frontend)** deployment instructions, see [docs/deployment_and_reproducibility.md](./docs/deployment_and_reproducibility.md).

---

## Dataset Attribution & Methodological Limitations

- **Dataset:** UCI Bank Marketing (`bank-full.csv`), Dataset ID 222, licensed under **CC BY 4.0**.
- **Reference:** Moro, S., Cortez, P., & Rita, P. (2014). *A data-driven approach to predict the success of bank telemarketing*. Decision Support Systems, 62, 22-31.
- **Limitations:**
  1. `bank-full.csv` does not include unique customer IDs or full calendar timestamps; validation therefore uses stratified holdout splits and multi-seed sensitivity rather than a customer-level temporal split.
  2. Expected net value uses illustrative economic assumptions and evaluates predictive targeting priority rather than causal incremental marketing lift (no randomized treatment-control design).
  3. Historical patterns reflect a Portuguese retail bank campaign (2008 to 2010) and require recalibration before operational deployment.

## License

This project is licensed under the MIT License. See [LICENSE](./LICENSE) for details.
