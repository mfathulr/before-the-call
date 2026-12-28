import { ArrowRight, ShieldCheck, SlidersHorizontal, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { EChart } from "../components/EChart";
import {
  ErrorPanel,
  formatEur,
  formatPct,
  KpiCard,
  LoadingPanel,
  SectionCard,
} from "../components/UiPrimitives";
import { api } from "../lib/api";
import type { ExperimentName, OverviewResponse, PageId } from "../types/api";

export function OverviewPage({
  experiment,
  onNavigate,
}: {
  experiment: ExperimentName;
  onNavigate: (page: PageId) => void;
}) {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setData(null);
    setError(null);
    api
      .getOverview(experiment)
      .then((res) => active && setData(res))
      .catch((err: Error) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, [experiment]);

  const strategyChart = useMemo(() => {
    if (!data) return {};
    const items = [data.random_baseline, data.rule_baseline, data.default_scenario];
    const labels = ["Random (Top 1,000)", "Rule-Based (Capped 1,000)", "Model Top-K (1,000)"];
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: { top: 0, textStyle: { color: "#475569", fontSize: 12 } },
      grid: { left: 56, right: 20, top: 36, bottom: 32 },
      xAxis: { type: "category", data: labels, axisLabel: { color: "#475569", fontSize: 11 } },
      yAxis: {
        type: "value",
        name: "EUR",
        nameTextStyle: { color: "#64748b", fontSize: 11 },
        splitLine: { lineStyle: { color: "#f1f0eb" } },
      },
      series: [
        {
          name: "Expected Net Value (Prospective)",
          type: "bar",
          barMaxWidth: 34,
          itemStyle: { color: "#0f766e", borderRadius: [4, 4, 0, 0] },
          data: items.map((s) => s.expected.net_value),
        },
        {
          name: "Realized Holdout Net Value (Retrospective)",
          type: "bar",
          barMaxWidth: 34,
          itemStyle: { color: "#1d4ed8", borderRadius: [4, 4, 0, 0] },
          data: items.map((s) => s.realized_holdout?.net_value ?? 0),
        },
      ],
    };
  }, [data]);

  if (error) return <ErrorPanel message={error} />;
  if (!data) return <LoadingPanel />;

  const rocCi = data.bootstrap_ci.roc_auc;
  const prCi = data.bootstrap_ci.pr_auc;

  return (
    <div className="space-y-6">
      {/* Real-case Decision Context Brief */}
      <section className="rounded-xl border border-[#e6e4de] bg-white p-5 shadow-[0_1px_2px_rgba(20,25,31,0.04)]">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="max-w-3xl">
            <p className="font-mono-num text-[11px] font-semibold tracking-wider text-[#0f766e] uppercase">
              Campaign Decision Brief
            </p>
            <h3 className="mt-1 text-lg font-semibold tracking-tight text-[#14191f]">
              Who should the telemarketing team call first when outreach capacity is limited?
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
              Instead of calling {data.scored_population.toLocaleString("en-US")} customers at random
              (baseline conversion {formatPct(data.observed_subscription_rate)}), this workspace ranks
              each customer using calibrated pre-call probabilities so campaign leads can size call
              budgets, compare strategies, and export a prioritized call list. Technical reviewers can
              audit model quality, calibration, and subgroup fairness under Model Governance.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigate("simulator")}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f766e] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#115e59]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Simulate Campaign
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate("customers")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#d6d3cb] bg-white px-3.5 py-2 text-xs font-medium text-[#14191f] hover:bg-[#f8f7f4]"
            >
              <Users className="h-3.5 w-3.5" />
              Open Call List
            </button>
            <button
              type="button"
              onClick={() => onNavigate("calibration")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#d6d3cb] bg-white px-3.5 py-2 text-xs font-medium text-[#1d4ed8] hover:bg-[#f8f7f4]"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Audit Governance
            </button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Scored Holdout Population"
          value={data.scored_population.toLocaleString("en-US")}
          meta={`Observed rate: ${formatPct(data.observed_subscription_rate)} (${data.dataset})`}
        />
        <KpiCard
          label="Default Top-1,000 Expected Net Value"
          value={formatEur(data.default_scenario.expected.net_value)}
          meta={`Realized holdout: ${formatEur(data.default_scenario.realized_holdout?.net_value ?? 0)} | Lift ${data.test_metrics.lift_at_1000.toFixed(2)}x`}
          accent="teal"
        />
        <KpiCard
          label="Selected Model (Test ROC-AUC)"
          value={data.test_metrics.roc_auc.toFixed(4)}
          meta={`${data.selected_model} | 95% CI [${rocCi.ci_low.toFixed(3)}, ${rocCi.ci_high.toFixed(3)}]`}
          accent="blue"
        />
        <KpiCard
          label="Probability Reliability"
          value={data.reliability_status}
          meta={`Method: ${data.calibration_method} | Brier ${data.test_metrics.brier_score.toFixed(4)} | ECE ${data.test_metrics.ece.toFixed(4)}`}
          accent="amber"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <SectionCard
          title="Targeting Strategy Value Comparison (K = 1,000)"
          subtitle="Illustrative economic defaults: EUR 5 per call, EUR 100 net value per subscription"
          className="lg:col-span-2"
        >
          <EChart option={strategyChart} height={300} />
        </SectionCard>

        <SectionCard
          title="Model & Decision Snapshot"
          subtitle="Unbiased 15% test split evaluation"
        >
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between border-b border-[#f1f0eb] pb-2">
              <dt className="text-[#5b6572]">Experiment Track</dt>
              <dd className="font-mono-num font-medium text-[#14191f]">
                {experiment === "experiment_b" ? "Pre-Contact Context" : "Strict Pre-Campaign"}
              </dd>
            </div>
            <div className="flex justify-between border-b border-[#f1f0eb] pb-2">
              <dt className="text-[#5b6572]">Test PR-AUC (95% CI)</dt>
              <dd className="font-mono-num font-medium">
                {prCi.point.toFixed(4)} [{prCi.ci_low.toFixed(3)}, {prCi.ci_high.toFixed(3)}]
              </dd>
            </div>
            <div className="flex justify-between border-b border-[#f1f0eb] pb-2">
              <dt className="text-[#5b6572]">Top-1,000 Precision</dt>
              <dd className="font-mono-num font-medium">
                {formatPct(data.test_metrics.precision_at_1000)}
              </dd>
            </div>
            <div className="flex justify-between border-b border-[#f1f0eb] pb-2">
              <dt className="text-[#5b6572]">Top-1,000 Recall</dt>
              <dd className="font-mono-num font-medium">
                {formatPct(data.test_metrics.recall_at_1000)}
              </dd>
            </div>
            <div className="flex justify-between pb-1">
              <dt className="text-[#5b6572]">Expected Subscriptions (Top-1,000)</dt>
              <dd className="font-mono-num font-medium text-[#0f766e]">
                {data.default_scenario.expected.subscriptions.toFixed(1)} (Realized:{" "}
                {data.default_scenario.realized_holdout?.subscriptions})
              </dd>
            </div>
          </dl>

          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs leading-relaxed text-amber-950">
            <span className="font-semibold">Methodological Caveat: </span>
            {data.caveat}
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
