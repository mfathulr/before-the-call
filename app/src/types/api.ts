export type ExperimentName = "experiment_a" | "experiment_b";
export type TargetingMode = "threshold" | "top_k_capacity";
export type UserRole = "campaign_manager" | "telemarketing_lead" | "ds_dev";

export interface CampaignPlan {
  mode: TargetingMode;
  threshold: number;
  maxCapacity: number;
  costPerCall: number;
  netValuePerSub: number;
  callsPerAgentDay: number;
}

export interface PriorityTierSummary {
  tier: string;
  rule: string;
  count: number;
  share: number;
  avg_likelihood: number;
  expected_subscriptions: number;
}

export type PageId =
  | "overview"
  | "models"
  | "calibration"
  | "simulator"
  | "customers"
  | "fairness"
  | "methodology";

export interface BootstrapCI {
  point: number;
  ci_low: number;
  ci_high: number;
}

export interface StrategyOutcome {
  strategy_label?: string;
  rule_definition?: string;
  mode?: string;
  threshold?: number;
  max_capacity?: number;
  effective_threshold?: number;
  population_size: number;
  targeted_count: number;
  targeted_share: number;
  cost_per_call: number;
  net_value_per_subscription: number;
  break_even_probability: number;
  total_contact_cost: number;
  expected: {
    subscriptions: number;
    conversion_rate: number;
    gross_value: number;
    net_value: number;
  };
  realized_holdout?: {
    subscriptions: number;
    conversion_rate: number;
    recall: number;
    lift: number;
    gross_value: number;
    net_value: number;
  };
}

export interface OverviewResponse {
  experiment: ExperimentName;
  dataset: string;
  split: string;
  scored_population: number;
  observed_subscription_rate: number;
  selected_model: string;
  calibration_method: string;
  test_metrics: Record<string, number>;
  bootstrap_ci: Record<string, BootstrapCI>;
  default_scenario: StrategyOutcome;
  random_baseline: StrategyOutcome;
  rule_baseline: StrategyOutcome;
  tier_summary: PriorityTierSummary[];
  reliability_status: string;
  caveat: string;
}

export interface CandidateRow {
  experiment: string;
  model_key: string;
  display_name: string;
  role: string;
  tuned: boolean;
  cv: {
    cv_roc_auc_mean: number;
    cv_roc_auc_std: number;
    cv_pr_auc_mean: number;
    cv_pr_auc_std: number;
    cv_brier_mean: number;
    cv_log_loss_mean: number;
  };
  validation: Record<string, number>;
}

export interface OptunaTrial {
  trial_number: number;
  value: number | null;
  state: string;
  params: Record<string, number | string>;
}

export interface ModelsResponse {
  experiment: ExperimentName;
  split_policy: string;
  cv_policy: string;
  selected_candidate: CandidateRow;
  candidates: CandidateRow[];
  optuna: {
    model_key?: string;
    best_value?: number;
    best_params?: Record<string, number | string>;
    param_importances?: Record<string, number>;
    trials?: OptunaTrial[];
  };
  test_error_analysis: {
    threshold: number;
    confusion_matrix: { tn: number; fp: number; fn: number; tp: number };
    precision: number;
    recall: number;
    f1: number;
    profiles: Record<string, Record<string, number>>;
  };
  roc_curve: [number, number][];
  pr_curve: [number, number][];
  baseline_positive_rate: number;
}

export interface CalibrationBin {
  bin_index: number;
  prob_min: number;
  prob_max: number;
  count: number;
  mean_predicted: number;
  observed_rate: number;
  gap: number;
}

export interface CalibrationResponse {
  experiment: ExperimentName;
  test_set_size: number;
  test_positive_rate: number;
  bootstrap_iterations: number;
  confidence_level: number;
  data: {
    selected_base_model: string;
    selected_calibration_method: string;
    validation_calibration_selection: Record<string, Record<string, number>>;
    calibration_comparison: Record<
      string,
      {
        test_metrics: Record<string, number>;
        calibration_bins: CalibrationBin[];
      }
    >;
    logistic_regression_test_baseline: Record<string, number>;
    test_bootstrap_ci: Record<string, BootstrapCI>;
    error_analysis: ModelsResponse["test_error_analysis"];
    multi_seed_sensitivity: {
      runs: Array<{
        seed: number;
        test_roc_auc: number;
        test_pr_auc: number;
        test_brier_score: number;
      }>;
      roc_auc_mean: number;
      roc_auc_std: number;
      pr_auc_mean: number;
      pr_auc_std: number;
      brier_mean: number;
      brier_std: number;
    };
  };
}

export interface SimulationRequest {
  experiment: ExperimentName;
  cost_per_call: number;
  net_value_per_subscription: number;
  threshold: number;
  max_capacity: number;
}

export interface SimulationResponse {
  experiment: ExperimentName;
  parameters: SimulationRequest;
  strategy_comparison: Record<string, StrategyOutcome>;
  threshold_curve: StrategyOutcome[];
  capacity_curve: StrategyOutcome[];
  sensitivity_grid: Array<{
    cost_per_call: number;
    net_value_per_subscription: number;
    break_even_threshold: number;
    top_k_expected_net_value: number;
    top_k_realized_net_value: number | null;
    optimal_threshold_targeted_count: number;
    optimal_threshold_expected_net_value: number;
  }>;
  caveat: string;
}

export interface LocalDriver {
  feature: string;
  shap_value: number;
  direction: "increases_propensity" | "decreases_propensity";
}

export interface CustomerRow {
  synthetic_row_id: string;
  priority_rank: number;
  priority_tier: string;
  prob_calibrated: number;
  prob_raw: number;
  selected: boolean;
  actual_target: number;
  age: number;
  age_group: string;
  job: string;
  marital: string;
  education: string;
  balance: number;
  housing: string;
  loan: string;
  contact: string;
  month: string;
  poutcome: string;
  top_drivers: LocalDriver[];
}

export interface CustomersResponse {
  experiment: ExperimentName;
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  selected_in_filter: number;
  filter_options: {
    jobs: string[];
    age_groups: string[];
    housing: string[];
    poutcomes: string[];
    tiers?: string[];
  };
  items: CustomerRow[];
}

export interface FairnessGroupRow {
  group: string;
  count: number;
  positives: number;
  observed_rate: number;
  mean_predicted_prob: number;
  calibration_gap: number;
  selection_rate: number;
  tpr: number;
  tpr_ci_low: number;
  tpr_ci_high: number;
  fpr: number;
  precision: number;
  brier_score: number;
}

export interface FairnessResponse {
  experiment: ExperimentName;
  limitations: string[];
  data: {
    threshold: number;
    subgroups: Record<
      string,
      {
        groups: FairnessGroupRow[];
        disparity_summary: {
          selection_rate_gap: number;
          tpr_gap: number;
          fpr_gap: number;
          max_abs_calibration_gap: number;
        };
      }
    >;
  };
}

export interface MethodologyResponse {
  project: Record<string, string | number>;
  dataset: Record<string, string | number>;
  split: Record<string, string | number | number[]>;
  feature_policy: {
    target: string;
    excluded_leakage: string[];
    strict_pre_campaign: { numerical: string[]; categorical: string[] };
    conditional_pre_contact_extra: { numerical: string[]; categorical: string[] };
  };
  experiments_config: Record<string, { name: string; description: string }>;
  manifest: Record<string, unknown>;
  explainability: {
    methodological_note: string;
    data: {
      permutation_importance: Array<{
        feature: string;
        importance_mean: number;
        importance_std: number;
      }>;
      global_shap: Array<{
        feature: string;
        mean_abs_shap: number;
        mean_signed_shap: number;
      }>;
    };
  };
  limitations: string[];
}
