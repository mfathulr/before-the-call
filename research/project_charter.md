# Project Charter: Before the Call (DS01)

## 1. Project Identity

- **Project Name:** Before the Call
- **Project Code:** DS01
- **Repository:** `before-the-call`
- **Domain:** Banking / Direct Customer Marketing
- **Category:** End-to-End Supervised Machine Learning & Decision Science

## 2. Problem Statement

Direct telemarketing campaigns in retail banking operate under strict operational constraints: agent call capacity is finite, every outbound call incurs a direct cost, and positive subscription rates are imbalanced (around 11.7% in `bank-full.csv`).

Traditional modeling workflows often optimize ranking metrics such as ROC-AUC without verifying whether predicted probabilities are well calibrated, whether post-contact features leak target information, or how probability scores translate into concrete targeting lists under cost and capacity limits.

## 3. Core Objectives

1. Build a leakage-safe, reproducible predictive modeling pipeline using only information available prior to placing a call.
2. Evaluate probability reliability through calibration analysis, proper scoring rules (Brier score, log loss), uncertainty intervals, and error analysis.
3. Assess model explainability and subgroup fairness across key demographic and socioeconomic attributes.
4. Translate calibrated probabilities into actionable campaign targeting decisions under threshold, cost, and capacity constraints.
5. Deliver an interactive Decision Lab web application backed by a lightweight API so stakeholders can explore trade-offs dynamically.

## 4. Scope & Explicit Non-Goals

### In Scope
- Historical offline modeling and evaluation on UCI Bank Marketing (`bank-full.csv`).
- Transparent comparison of strict pre-campaign features, conditional pre-contact features, and a diagnostic leakage demonstration.
- Interactive client/API-driven scenario simulation (threshold, Top-K capacity, cost per call, net value per subscription).
- Clear separation between expected predictive outcomes and realized holdout outcomes.

### Out of Scope (Non-Goals)
- Real-time production CRM or marketing automation platform.
- Live model drift monitoring, alerting, or streaming inference infrastructure.
- Causal uplift claims or incremental ROI measurement. Because the dataset lacks a randomized treatment-control design, this project evaluates predictive targeting and expected decision value only, not causal marketing lift.

## 5. Project Milestones

Each stage concludes with a review checkpoint before moving forward:

| Stage | Milestone |
| --- | --- |
| Foundation | Research design, governance, and repository foundation approved |
| Data Quality | Dataset acquired, integrity verified, and schema validated |
| Exploratory & Statistical Analysis | Exploratory and statistical analysis completed with documented findings |
| Feature Engineering | Leakage-safe feature pipeline built and verified by automated tests |
| Baseline Modeling | Baseline models reproducible and logged in MLflow |
| Model Benchmark | Advanced model benchmark completed on validation splits |
| Calibration & Reliability | Probability calibration, uncertainty, and error analysis completed |
| Explainability & Fairness | Explainability and subgroup fairness assessment completed |
| Decision Optimization | Decision optimization engine validated and analytical artifacts exported |
| Application & Release | Backend (Render-ready) and Decision Lab UI (Cloudflare-ready) verified on localhost and approved for release |
