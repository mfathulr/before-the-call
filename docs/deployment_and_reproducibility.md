# Reproducibility & Deployment Guide

This guide covers full offline pipeline reproduction from raw UCI data and deployment of the **Backend API on Render** and **Decision Lab UI on Cloudflare Pages**.

---

## 1. Reproducing the Full Data Science Pipeline

All modeling stages run deterministically with fixed random seed `42` defined in `configs/data.yaml` and `configs/training.yaml`.

```bash
# Install all Python dependencies (Python 3.12)
uv sync --python 3.12 --extra dev --extra notebooks --extra modeling --extra api

# Stage 1: Download UCI bank-full.csv, verify SHA-256, validate Pandera schema
uv run python -m src.data.run_phase01

# Stage 2: Compute statistical hypothesis tests and Wilson 95% CIs
uv run python -m src.evaluation.run_phase02

# Stage 3: Run validation-set leakage demonstration (Experiment A vs B vs +duration)
uv run python -m src.features.run_phase03

# Stage 4 & 5: Train 6 candidate models with repeated CV, Optuna tuning, and MLflow logging
uv run python -m src.models.run_benchmark

# Stage 6: Run calibration comparison, unbiased test evaluation, bootstrap CIs, and 5-seed check
uv run python -m src.evaluation.run_phase06

# Stage 7: Compute held-out permutation importance, aggregated SHAP, and subgroup fairness
uv run python -m src.explainability.run_phase07

# Stage 8: Run decision engine simulations and export artifacts/application/ data contract
uv run python -m src.decision.run_phase08

# Run all 49 unit and integration tests
uv run pytest
```

To inspect local MLflow experiments after running Stage 4 & 5:
```bash
uv run mlflow ui --backend-store-uri sqlite:///mlflow.db
```

---

## 2. Deploying Backend API on Render

The repository includes a ready-to-use `render.yaml` Blueprint and minimal runtime dependency file `backend/requirements.txt` (excluding heavy training/notebook packages so builds complete quickly).

1. Sign in to [Render](https://render.com) and select **New -> Blueprint** (or **New -> Web Service** connected to `mfathulr/before-the-call`).
2. If deploying via Blueprint, Render reads `render.yaml` automatically:
   - **Runtime:** Python 3.12
   - **Build Command:** `pip install -r backend/requirements.txt`
   - **Start Command:** `uvicorn backend.main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path:** `/api/health`
3. Note the deployed Render URL, for example:
   `https://before-the-call-api.onrender.com`
4. Verify the health endpoint returns HTTP 200:
   `GET https://before-the-call-api.onrender.com/api/health`

---

## 3. Deploying Decision Lab UI on Cloudflare Pages

1. Sign in to [Cloudflare Dashboard](https://dash.cloudflare.com) -> **Workers & Pages** -> **Create** -> **Pages** -> **Connect to Git**.
2. Select the repository `mfathulr/before-the-call`.
3. Configure build settings:
   - **Root directory:** `app`
   - **Framework preset:** `Vite` (or `None`)
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Add Environment Variable (Production & Preview):
   - `VITE_API_BASE_URL` = `https://before-the-call-api.onrender.com` (replace with your actual Render URL, no trailing slash)
5. Deploy. SPA routing is handled automatically by `app/public/_redirects`.

---

## 4. Final CORS Verification

The FastAPI backend allows `https://*.pages.dev` by default via `allow_origin_regex` in `backend/main.py`. If you attach a custom domain to Cloudflare Pages, add it to the `CORS_ORIGINS` environment variable in Render (comma-separated, no spaces) and redeploy the backend service.
