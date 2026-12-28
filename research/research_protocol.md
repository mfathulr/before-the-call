# Research Protocol: Before the Call (DS01)

## 1. Primary Research Question

> How can calibrated predictive probabilities be translated into cost-aware customer targeting decisions under limited campaign capacity?

### Supporting Research Questions

1. Do nonlinear tree-based models provide a meaningful improvement over Logistic Regression on strict pre-campaign features?
2. Does the model with the strongest ranking performance (ROC-AUC / PR-AUC) also produce the most reliable probability estimates?
3. How do targeting selections and expected outcomes shift as decision thresholds and call capacity limits vary?
4. How sensitive is expected campaign value to assumed contact cost and net subscription value?
5. Is model performance consistent across customer subgroups (age group, job, education, marital status)?
6. How severely do post-contact leakage features (`duration`) distort apparent model performance?

## 2. Dataset & Feature Availability Policy

- **Primary file:** `bank-full.csv` (UCI Machine Learning Repository, Dataset ID 222, CC BY 4.0).
- **Variant consistency:** `bank-additional-full.csv` is intentionally excluded so all experiments share identical observations (45,211 rows) and feature definitions.
- **Decision timestamp rule:** Features are included only if their values are known before the targeting decision is made.
  - `duration` is excluded because call duration is only observed after a call concludes.
  - `campaign` is excluded from primary models because total contacts during the active campaign are not fully known at campaign start.

### Experimental Tracks

| Track | Feature Set | Purpose |
| --- | --- | --- |
| Experiment A | `strict_pre_campaign` (11 features) | Primary benchmark using customer profile, financial profile, and prior campaign history only |
| Experiment B | `pre_contact_context` (14 features) | Adds `contact`, `day`, and `month` assuming planned contact schedule is known at scoring time |
| Leakage Demo | `pre_contact_context` + `duration` | Diagnostic demonstration of metric distortion from post-call leakage (never used for selection) |

## 3. Validation Strategy

Because `bank-full.csv` does not contain unique customer identifiers or full calendar timestamps, a verifiable customer-level temporal split cannot be constructed. The protocol states this limitation transparently rather than claiming a time-based split from `day` and `month`.

- **Holdout partition:** Stratified 70% training, 15% validation, 15% test with fixed random seed (`42`).
- **Model stability:** Repeated stratified cross-validation (5 folds x 3 repeats) on the training set, plus multi-seed sensitivity checks (`[42, 7, 101, 2024, 999]`).
- **Strict isolation rules:**
  1. All preprocessing runs inside `sklearn.pipeline.Pipeline`.
  2. No resampling or encoding is fitted prior to data splitting.
  3. Hyperparameter tuning (Optuna) uses training/CV and validation data only.
  4. Probability calibration (Sigmoid and Isotonic) is fitted on data separate from base estimator fitting.
  5. Operating thresholds are tuned on validation data only.
  6. The 15% test set is reserved strictly for final unbiased evaluation across all candidate models.

## 4. Candidate Models & Evaluation Framework

### Candidate Models
1. Dummy Classifier (naive baseline)
2. Logistic Regression (statistical baseline)
3. Random Forest (bagging ensemble)
4. HistGradientBoosting (gradient boosting benchmark)
5. XGBoost (advanced gradient boosting)
6. CatBoost (categorical gradient boosting)

### Evaluation Dimensions
- **Discrimination:** ROC-AUC, PR-AUC (accuracy is not used as a primary metric due to class imbalance).
- **Classification:** Precision, Recall, F1 at validation-tuned thresholds.
- **Probability quality & calibration:** Brier score, Log Loss, calibration curves, and ECE (treated as a supplementary diagnostic due to binning sensitivity).
- **Operational targeting:** Precision@K, Recall@K, Lift@K.
- **Decision economics:** Expected value, total contact cost, net value under configurable assumptions.
- **Uncertainty & fairness:** Bootstrap 95% confidence intervals and subgroup TPR, FPR, selection rate, and calibration.

## 5. Reproducibility & Integrity Rules

- Every experiment logs its configuration, random seed, dataset checksum, metrics, and artifact paths.
- No metrics or dataset statistics are fabricated or reported from placeholders.
- Predictive associations (including SHAP and permutation importance) are never interpreted as causal effects.
