import { ArrowRight } from "lucide-react";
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
import type { CampaignPlan, ExperimentName, SimulationResponse } from "../types/api";

const PRESETS = [
  { label: "Lean Pilot (500 calls)", maxCapacity: 500, threshold: 0.3, mode: "top_k_capacity" as const },
  { label: "Standard Sprint (1,000 calls)", maxCapacity: 1000, threshold: 0.2, mode: "top_k_capacity" as const },
  { label: "Broad Reach (2,500 calls)", maxCapacity: 2500, threshold: 0.12, mode: "top_k_capacity" as const },
];

export function SimulatorPage({
  experiment,
  plan,
  onUpdatePlan,
  onApplyToCallList,
}: {
  experiment: ExperimentName;
  plan: CampaignPlan;
  onUpdatePlan: (next: CampaignPlan) => void;
  onApplyToCallList: () => void;
}) {
  const [showBacktest, setShowBacktest] = useState(false);
  const [data, setData] = useState<SimulationResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      api
        .simulate({
          experiment,
          cost_per_call: plan.costPerCall,
          net_value_per_subscription: plan.netValuePerSub,
          threshold: plan.threshold,
          max_capacity: plan.maxCapacity,
        })
        .then((res) => setData(res))
        .catch((err: Error) => setError(err.message))
        .finally(() => setLoading(false));
    }, 180);
    return () => clearTimeout(timer);
  }, [experiment, plan.costPerCall, plan.netValuePerSub, plan.threshold, plan.maxCapacity]);

  const thresholdOption = useMemo(() => {
    if (!data) return {};
    const curve = data.threshold_curve;
    const series = [
      {
        name: "Projected Net Value",
        type: "line",
        showSymbol: false,
        lineStyle: { color: "#0f766e", width: 2.4 },
        data: curve.map((p) => p.expected.net_value),
      },
    ];
    if (showBacktest) {
      series.push({
        name: "Historical Backtest Value",
        type: "line",
        showSymbol: false,
        lineStyle: { color: "#1d4ed8", width: 1.8 },
        data: curve.map((p) => p.realized_holdout?.net_value ?? 0),
      });
    }
    return {
      tooltip: { trigger: "axis" },
      legend: { top: 0, textStyle: { fontSize: 11 } },
      grid: { left: 60, right: 20, top: 34, bottom: 36 },
      xAxis: {
        type: "category",
        name: "Min Likelihood",
        data: curve.map((p) => `${Math.round((p.threshold ?? 0) * 100)}%`),
      },
      yAxis: { type: "value", name: "EUR", splitLine: { lineStyle: { color: "#f1f0eb" } } },
      series,
    };
  }, [data, showBacktest]);

  const capacityOption = useMemo(() => {
    if (!data) return {};
    const curve = data.capacity_curve;
    const series = [
      {
        name: "Projected Net Value",
        type: "line",
        symbolSize: 6,
        lineStyle: { color: "#0f766e", width: 2.4 },
        itemStyle: { color: "#0f766e" },
        data: curve.map((p) => p.expected.net_value),
      },
    ];
    if (showBacktest) {
      series.push({
        name: "Historical Backtest Value",
        type: "line",
        symbolSize: 6,
        lineStyle: { color: "#1d4ed8", width: 1.8 },
        itemStyle: { color: "#1d4ed8" },
        data: curve.map((p) => p.realized_holdout?.net_value ?? 0),
      });
    }
    return {
      tooltip: { trigger: "axis" },
      legend: { top: 0, textStyle: { fontSize: 11 } },
      grid: { left: 60, right: 20, top: 34, bottom: 36 },
      xAxis: {
        type: "category",
        name: "Calls",
        data: curve.map((p) => String(p.max_capacity ?? p.targeted_count)),
      },
      yAxis: { type: "value", name: "EUR", splitLine: { lineStyle: { color: "#f1f0eb" } } },
      series,
    };
  }, [data, showBacktest]);

  const heatmapOption = useMemo(() => {
    if (!data) return {};
    const grid = data.sensitivity_grid;
    const values = Array.from(new Set(grid.map((g) => g.net_value_per_subscription))).sort(
      (a, b) => a - b
    );
    const costs = Array.from(new Set(grid.map((g) => g.cost_per_call))).sort((a, b) => a - b);
    const points = grid.map((g) => [
      values.indexOf(g.net_value_per_subscription),
      costs.indexOf(g.cost_per_call),
      Math.round(g.top_k_expected_net_value),
    ]);
    const vals = points.map((p) => p[2]);
    return {
      tooltip: {
        position: "top",
        formatter: (params: { value: [number, number, number] }) => {
          const [vi, ci, nv] = params.value;
          return `Sign-Up Value: EUR ${values[vi]}<br/>Call Cost: EUR ${costs[ci]}<br/>Top-${plan.maxCapacity.toLocaleString()} Projected Net Value: <b>EUR ${nv.toLocaleString()}</b>`;
        },
      },
      grid: { left: 68, right: 20, top: 16, bottom: 44 },
      xAxis: {
        type: "category",
        name: "Net Value per Sign-Up (EUR)",
        nameLocation: "middle",
        nameGap: 26,
        data: values.map((v) => `EUR ${v}`),
      },
      yAxis: {
        type: "category",
        name: "Cost / Call",
        data: costs.map((c) => `EUR ${c}`),
      },
      visualMap: {
        min: Math.min(...vals),
        max: Math.max(...vals),
        calculable: false,
        show: false,
        inRange: { color: ["#fef3c7", "#99f6e4", "#0f766e"] },
      },
      series: [
        {
          type: "heatmap",
          data: points,
          label: { show: true, fontSize: 11, color: "#14191f" },
        },
      ],
    };
  }, [data, plan.maxCapacity]);

  const STRATEGY_LABELS: Record<string, string> = {
    random_top_k: `Call at Random (${plan.maxCapacity.toLocaleString()} calls)`,
    rule_based: "Simple Business Rule (Prior Success or No Housing Loan + High Balance)",
    model_threshold: `Minimum Likelihood Cutoff (>= ${Math.round(plan.threshold * 100)}%)`,
    model_top_k: `Top-${plan.maxCapacity.toLocaleString()} Priority Call List`,
  };

  const agentDaysTopK = Math.ceil(plan.maxCapacity / Math.max(1, plan.callsPerAgentDay));

  return (
    <div className="space-y-6">
      <SectionCard
        title="Campaign Planning Controls"
        subtitle="Changes here stay synced with your Call List Explorer and CSV export"
        action={
          <div className="flex flex-wrap items-center gap-2">
            {loading && <span className="text-xs font-medium text-[#0f766e]">Updating...</span>}
            <button
              type="button"
              onClick={onApplyToCallList}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f766e] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#115e59]"
            >
              Apply Plan to Call List
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        }
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#f1f0eb] pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[#5b6572]">Quick Presets:</span>
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() =>
                  onUpdatePlan({
                    ...plan,
                    mode: preset.mode,
                    maxCapacity: preset.maxCapacity,
                    threshold: preset.threshold,
                  })
                }
                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                  plan.maxCapacity === preset.maxCapacity
                    ? "border-[#0f766e] bg-[#0f766e]/10 text-[#0f766e]"
                    : "border-[#d6d3cb] bg-white text-[#334155] hover:bg-[#f8f7f4]"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#475569]">
            <input
              type="checkbox"
              checked={showBacktest}
              onChange={(e) => setShowBacktest(e.target.checked)}
              className="accent-[#1d4ed8]"
            />
            Show Historical Backtest
          </label>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-5">
          <div>
            <div className="flex justify-between text-xs font-medium text-[#334155]">
              <label htmlFor="threshold-slider">Min Likelihood</label>
              <span className="font-mono-num text-[#0f766e]">
                {Math.round(plan.threshold * 100)}%
              </span>
            </div>
            <input
              id="threshold-slider"
              type="range"
              min={0.05}
              max={0.7}
              step={0.01}
              value={plan.threshold}
              onChange={(e) => onUpdatePlan({ ...plan, threshold: Number(e.target.value) })}
              className="mt-2 w-full accent-[#0f766e]"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs font-medium text-[#334155]">
              <label htmlFor="capacity-slider">Call Capacity</label>
              <span className="font-mono-num text-[#1d4ed8]">
                {plan.maxCapacity.toLocaleString()}
              </span>
            </div>
            <input
              id="capacity-slider"
              type="range"
              min={100}
              max={5000}
              step={100}
              value={plan.maxCapacity}
              onChange={(e) => onUpdatePlan({ ...plan, maxCapacity: Number(e.target.value) })}
              className="mt-2 w-full accent-[#1d4ed8]"
            />
          </div>

          <div>
            <label htmlFor="cost-input" className="block text-xs font-medium text-[#334155]">
              Cost / Call (EUR)
            </label>
            <input
              id="cost-input"
              type="number"
              min={0}
              max={200}
              step={1}
              value={plan.costPerCall}
              onChange={(e) =>
                onUpdatePlan({ ...plan, costPerCall: Math.max(0, Number(e.target.value) || 0) })
              }
              className="font-mono-num mt-1.5 w-full rounded-lg border border-[#d6d3cb] px-3 py-1.5 text-sm focus:border-[#0f766e] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="value-input" className="block text-xs font-medium text-[#334155]">
              Value / Sign-Up (EUR)
            </label>
            <input
              id="value-input"
              type="number"
              min={10}
              max={5000}
              step={10}
              value={plan.netValuePerSub}
              onChange={(e) =>
                onUpdatePlan({
                  ...plan,
                  netValuePerSub: Math.max(10, Number(e.target.value) || 10),
                })
              }
              className="font-mono-num mt-1.5 w-full rounded-lg border border-[#d6d3cb] px-3 py-1.5 text-sm focus:border-[#0f766e] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="agent-rate" className="block text-xs font-medium text-[#334155]">
              Calls / Agent / Day
            </label>
            <input
              id="agent-rate"
              type="number"
              min={5}
              max={200}
              step={5}
              value={plan.callsPerAgentDay}
              onChange={(e) =>
                onUpdatePlan({
                  ...plan,
                  callsPerAgentDay: Math.max(5, Number(e.target.value) || 40),
                })
              }
              className="font-mono-num mt-1.5 w-full rounded-lg border border-[#d6d3cb] px-3 py-1.5 text-sm focus:border-[#0f766e] focus:outline-none"
            />
          </div>
        </div>
      </SectionCard>

      {error && <ErrorPanel message={error} />}
      {!data && !error && <LoadingPanel label="Running campaign simulation..." />}

      {data && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label={`Top-${plan.maxCapacity.toLocaleString()} Projected Net Value`}
              value={formatEur(data.strategy_comparison.model_top_k.expected.net_value)}
              meta={
                showBacktest
                  ? `Historical backtest: ${formatEur(data.strategy_comparison.model_top_k.realized_holdout?.net_value ?? 0)}`
                  : `Call budget: ${formatEur(data.strategy_comparison.model_top_k.total_contact_cost)}`
              }
              accent="teal"
            />
            <KpiCard
              label="Estimated Team Workload"
              value={`${agentDaysTopK} agent-days`}
              meta={`e.g. 5 agents x ${Math.ceil(agentDaysTopK / 5)} working days`}
              accent="blue"
            />
            <KpiCard
              label="Projected Sign-Ups (Top List)"
              value={data.strategy_comparison.model_top_k.expected.subscriptions.toFixed(0)}
              meta={`${formatPct(data.strategy_comparison.model_top_k.expected.conversion_rate, 1)} projected response rate`}
            />
            <KpiCard
              label="Break-Even Response Rate"
              value={formatPct(plan.costPerCall / plan.netValuePerSub, 1)}
              meta={`Lowest score in Top-${plan.maxCapacity.toLocaleString()}: ${formatPct(data.strategy_comparison.model_top_k.effective_threshold ?? 0, 1)}`}
              accent="amber"
            />
          </div>

          <SectionCard
            title="Compare 4 Targeting Approaches"
            subtitle="Compare prioritized lists against calling at random or using a simple static rule"
          >
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#e6e4de] text-[#5b6572]">
                    <th className="py-2 pr-4 font-semibold">Approach</th>
                    <th className="py-2 pr-4 text-right font-semibold">Calls</th>
                    <th className="py-2 pr-4 text-right font-semibold">Agent-Days</th>
                    <th className="py-2 pr-4 text-right font-semibold">Call Budget</th>
                    <th className="py-2 pr-4 text-right font-semibold">Projected Sign-Ups</th>
                    <th className="py-2 pr-4 text-right font-semibold">Projected Net Value</th>
                    {showBacktest && (
                      <>
                        <th className="py-2 pr-4 text-right font-semibold">Backtest Sign-Ups</th>
                        <th className="py-2 text-right font-semibold">Backtest Net Value</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1f0eb]">
                  {["random_top_k", "rule_based", "model_threshold", "model_top_k"].map((k) => {
                    const s = data.strategy_comparison[k];
                    const days = Math.ceil(s.targeted_count / Math.max(1, plan.callsPerAgentDay));
                    return (
                      <tr key={k} className="hover:bg-[#faf9f6]">
                        <td className="py-2.5 pr-4 font-medium text-[#14191f]">
                          {STRATEGY_LABELS[k] ?? s.strategy_label}
                        </td>
                        <td className="font-mono-num py-2.5 pr-4 text-right">
                          {s.targeted_count.toLocaleString()}
                        </td>
                        <td className="font-mono-num py-2.5 pr-4 text-right text-[#5b6572]">
                          {days}d
                        </td>
                        <td className="font-mono-num py-2.5 pr-4 text-right">
                          {formatEur(s.total_contact_cost)}
                        </td>
                        <td className="font-mono-num py-2.5 pr-4 text-right">
                          {s.expected.subscriptions.toFixed(0)}
                        </td>
                        <td className="font-mono-num py-2.5 pr-4 text-right font-semibold text-[#0f766e]">
                          {formatEur(s.expected.net_value)}
                        </td>
                        {showBacktest && (
                          <>
                            <td className="font-mono-num py-2.5 pr-4 text-right">
                              {s.realized_holdout?.subscriptions ?? "-"}
                            </td>
                            <td className="font-mono-num py-2.5 text-right font-semibold text-[#1d4ed8]">
                              {formatEur(s.realized_holdout?.net_value ?? 0)}
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </SectionCard>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <SectionCard
              title="Net Value by Minimum Likelihood Cutoff"
              subtitle="How campaign return changes as you tighten or relax who qualifies for a call"
            >
              <EChart option={thresholdOption} height={280} />
            </SectionCard>
            <SectionCard
              title="Net Value by Team Call Capacity"
              subtitle="Additional calls yield diminishing returns once the highest-potential customers are contacted"
            >
              <EChart option={capacityOption} height={280} />
            </SectionCard>
          </div>

          <SectionCard
            title={`Budget & Value Stress Test (Top-${plan.maxCapacity.toLocaleString()} Projected Net Value)`}
            subtitle="Check whether the call list stays profitable if call costs rise or sign-up value drops"
          >
            <EChart option={heatmapOption} height={290} />
          </SectionCard>
        </>
      )}
    </div>
  );
}
