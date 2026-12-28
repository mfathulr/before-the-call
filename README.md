# Before the Call (DS01)

**Predicting interest. Prioritizing conversations.**

Before the Call is a research-driven predictive decision system built on the UCI Bank Marketing dataset (`bank-full.csv`). Instead of stopping at a classification leaderboard, this project connects statistical learning, probability calibration, responsible modeling, and cost-sensitive decision optimization under limited campaign capacity.

## Why This Project Exists

A model with high ROC-AUC does not automatically tell a marketing team who to call. Before any call is placed, teams still face operational decisions:

- Which customers should be contacted first when outreach capacity is limited?
- Are the predicted probabilities reliable enough to support expected-value estimates?
- How sensitive is campaign value to contact cost, subscription value, and decision thresholds?
- Does model performance remain consistent across customer subgroups?

## Core Deliverables

1. **Research & Reproducible ML Pipeline (`src/`, `notebooks/`, `research/`):** Leakage-safe feature engineering, statistical analysis, 6-model benchmark, probability calibration, SHAP and permutation explainability, subgroup fairness checks, and decision simulation.
2. **Backend Decision API (`backend/`):** FastAPI service prepared for deployment on Render, serving analytical artifacts, dynamic campaign simulations, and customer explorer queries.
3. **Interactive Decision Lab (`app/`):** React + Vite + TypeScript + Tailwind CSS + Apache ECharts web application prepared for deployment on Cloudflare Pages.

## Dataset Attribution

- **Dataset:** UCI Bank Marketing (`bank-full.csv`, 45,211 observations, 16 input features)
- **Source:** [UCI Machine Learning Repository (Dataset ID 222)](https://archive.ics.uci.edu/dataset/222/bank+marketing)
- **Reference:** Moro, S., Cortez, P., & Rita, P. (2014). *A data-driven approach to predict the success of bank telemarketing*. Decision Support Systems, 62, 22-31.
- **License:** CC BY 4.0

## Repository Layout (Current Foundation)

```text
before-the-call/
├── configs/                 # Project, dataset, feature policy, and evaluation configs
├── docs/                    # Technical documentation and data dictionary
├── research/                # Project charter and research protocol
├── src/                     # Modular Python data science package
├── tests/                   # Automated unit and integration tests
├── pyproject.toml           # Python project metadata and dependencies
├── .env.example             # Environment variable template
└── LICENSE                  # MIT License
```

Additional folders (`data/`, `notebooks/`, `artifacts/`, `reports/`, `backend/`, `app/`) are built progressively phase by phase.

## Local Setup (Phase 00)

```bash
# Create Python 3.12 virtual environment and install base + dev dependencies
uv sync --python 3.12 --extra dev

# Run unit tests
uv run pytest
```

## License

This project is licensed under the MIT License. See [LICENSE](./LICENSE) for details.
