import { useEffect, useMemo, useState } from "react";
import { EChart } from "../components/EChart";
import {
  ErrorPanel,
  formatEur,
  formatPct,
  LoadingPanel,
  SectionCard,
} from "../components/UiPrimitives";
import { api } from "../lib/api";
import type { CampaignPlan, ExperimentName, SimulationResponse } from "../types/api";

const PRESETS = [
  { label: "Lean pilot (500)", maxCapacity: 500, threshold: 0.3, mode: "top_k_capacity" as const },
  { label: "Standard sprint (1,000)", maxCapacity: 1000, threshold: 0.2, mode: "top_k_capacity" as const },
  { label: "Broad reach (2,500)", maxCapacity: 2500, threshold: 0.12, mode: "top_k_capacity" as const },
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
        name: "Projected net value",
        type: "line",
        showSymbol: false,
        lineStyle: { color: "#0f6b5c", width: 2.2 },
        data: curve.map((p) => p.expected.net_value),
      },
    ];
    if (showBacktest) {
      series.push({
        name: "Historical backtest",
        type: "line",
        showSymbol: false,
        lineStyle: { color: "#64707d", width: 1.6 },
        data: curve.map((p) => p.realized_holdout?.net_value ?? 0),
      });
    }
    return {
      tooltip: { trigger: "axis" },
      legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: "#64707d" } },
      grid: { left: 58, right: 16, top: 32, bottom: 32 },
      xAxis: {
        type: "category",
        name: "Min likelihood",
        axisLine: { lineStyle: { color: "#e5e7eb" } },
        axisLabel: { color: "#64707d", fontSize: 11 },
        data: curve.map((p) => `${Math.round((p.threshold ?? 0) * 100)}%`),
      },
      yAxis: {
        type: "value",
        name: "EUR",
        axisLabel: { color: "#737d8a", fontSize: 11 },
        splitLine: { lineStyle: { color: "#f1f2ef" } },
      },
      series,
    };
  }, [data, showBacktest]);

  const capacityOption = useMemo(() => {
    if (!data) return {};
    const curve = data.capacity_curve;
    const series = [
      {
        name: "Projected net value",
        type: "line",
        symbolSize: 6,
        lineStyle: { color: "#0f6b5c", width: 2.2 },
        itemStyle: { color: "#0f6b5c" },
        data: curve.map((p) => p.expected.net_value),
      },
    ];
    if (showBacktest) {
      series.push({
        name: "Historical backtest",
        type: "line",
        symbolSize: 5,
        lineStyle: { color: "#64707d", width: 1.6 },
        itemStyle: { color: "#64707d" },
        data: curve.map((p) => p.realized_holdout?.net_value ?? 0),
      });
    }
    return {
      tooltip: { trigger: "axis" },
      legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: "#64707d" } },
      grid: { left: 58, right: 16, top: 32, bottom: 32 },
      xAxis: {
        type: "category",
        name: "Calls",
        axisLine: { lineStyle: { color: "#e5e7eb" } },
        axisLabel: { color: "#64707d", fontSize: 11 },
        data: curve.map((p) => String(p.max_capacity ?? p.targeted_count)),
      },
      yAxis: {
        type: "value",
        name: "EUR",
        axisLabel: { color: "#737d8a", fontSize: 11 },
        splitLine: { lineStyle: { color: "#f1f2ef" } },
      },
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
          return `Sign-up value: EUR ${values[vi]}<br/>Call cost: EUR ${costs[ci]}<br/>Top-${plan.maxCapacity.toLocaleString()} net value: <b>EUR ${nv.toLocaleString()}</b>`;
        },
      },
      grid: { left: 68, right: 16, top: 12, bottom: 42 },
      xAxis: {
        type: "category",
        name: "Net value per sign-up (EUR)",
        nameLocation: "middle",
        nameGap: 26,
        axisLabel: { color: "#4b5563", fontSize: 11 },
        data: values.map((v) => `EUR ${v}`),
      },
      yAxis: {
        type: "category",
        name: "Cost / call",
        axisLabel: { color: "#4b5563", fontSize: 11 },
        data: costs.map((c) => `EUR ${c}`),
      },
      visualMap: {
        min: Math.min(...vals),
        max: Math.max(...vals),
        calculable: false,
        show: false,
        inRange: { color: ["#f2f2ef", "#b9dcd5", "#0f6b5c"] },
      },
      series: [
        {
          type: "heatmap",
          data: points,
          label: { show: true, fontSize: 11, color: "#111820" },
        },
      ],
    };
  }, [data, plan.maxCapacity]);

  const STRATEGY_LABELS: Record<string, string> = {
    random_top_k: `Call at random (${plan.maxCapacity.toLocaleString()} calls)`,
    rule_based: "Simple business rule (prior success or high balance without housing loan)",
    model_threshold: `Minimum likelihood cutoff (>= ${Math.round(plan.threshold * 100)}%)`,
    model_top_k: `Top-${plan.maxCapacity.toLocaleString()} priority call list`,
  };

  const agentDaysTopK = Math.ceil(plan.maxCapacity / Math.max(1, plan.callsPerAgentDay));

  return (
    <div className="space-y-6">
      <SectionCard
        title="Campaign planning controls"
        subtitle="Changes stay synced with Call list explorer and CSV export"
        action={
          <div className="flex flex-wrap items-center gap-3">
            {loading && <span className="text-xs text-[#64707d]">Updating...</span>}
            <button
              type="button"
              onClick={onApplyToCallList}
              className="h-9 rounded-lg bg-[#0f6b5c] px-4 text-xs font-medium text-white transition-colors hover:bg-[#0c564a] focus-visible:outline-2 focus-visible:outline-[#0f6b5c]"
            >
              Apply plan to call list
            </button>
          </div>
        }
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[#111820]/[0.08] pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[#737d8a]">Presets:</span>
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
                className={`h-7 rounded-md border px-2.5 text-xs font-medium transition-colors ${
                  plan.maxCapacity === preset.maxCapacity
                    ? "border-[#0f6b5c] bg-[#0f6b5c]/[0.08] text-[#0f6b5c]"
                    : "border-[#111820]/[0.12] bg-white text-[#4b5563] hover:bg-[#f6f6f4]"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#64707d]">
            <input
              type="checkbox"
              checked={showBacktest}
              onChange={(e) => setShowBacktest(e.target.checked)}
              className="accent-[#0f6b5c]"
            />
            Historical backtest
          </label>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-5">
          <div>
            <div className="flex justify-between text-xs font-medium text-[#4b5563]">
              <label htmlFor="threshold-slider">Min likelihood</label>
              <span className="font-mono-num text-[#111820]">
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
              className="mt-2.5 w-full accent-[#0f6b5c]"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs font-medium text-[#4b5563]">
              <label htmlFor="capacity-slider">Call capacity</label>
              <span className="font-mono-num text-[#111820]">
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
              className="mt-2.5 w-full accent-[#0f6b5c]"
            />
          </div>

          <div>
            <label htmlFor="cost-input" className="block text-xs font-medium text-[#4b5563]">
              Cost per call (EUR)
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
              className="font-mono-num mt-1.5 h-9 w-full rounded-lg border border-[#111820]/[0.14] px-3 text-sm focus:border-[#0f6b5c] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="value-input" className="block text-xs font-medium text-[#4b5563]">
              Value per sign-up (EUR)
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
              className="font-mono-num mt-1.5 h-9 w-full rounded-lg border border-[#111820]/[0.14] px-3 text-sm focus:border-[#0f6b5c] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="agent-rate" className="block text-xs font-medium text-[#4b5563]">
              Calls per agent / day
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
              className="font-mono-num mt-1.5 h-9 w-full rounded-lg border border-[#111820]/[0.14] px-3 text-sm focus:border-[#0f6b5c] focus:outline-none"
            />
          </div>
        </div>
      </SectionCard>

      {error && <ErrorPanel message={error} />}
      {!data && !error && <LoadingPanel label="Calculating campaign scenarios..." />}

      {data && (
        <>
          {/* Single hairline-divided summary ledger instead of 4 identical cards */}
          <section className="rounded-xl border border-[#111820]/[0.08] bg-white p-6">
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-[#111820]/[0.08]">
              <div className="lg:pr-6">
                <p className="text-xs text-[#64707d]">
                  Top-{plan.maxCapacity.toLocaleString()} projected net value
                </p>
                <p className="font-mono-num mt-2 text-2xl font-medium text-[#0f6b5c]">
                  {formatEur(data.strategy_comparison.model_top_k.expected.net_value)}
                </p>
                <p className="mt-1 text-xs text-[#737d8a]">
                  {showBacktest
                    ? `Backtest: ${formatEur(data.strategy_comparison.model_top_k.realized_holdout?.net_value ?? 0)}`
                    : `Call budget: ${formatEur(data.strategy_comparison.model_top_k.total_contact_cost)}`}
                </p>
              </div>

              <div className="lg:px-6">
                <p className="text-xs text-[#64707d]">Estimated team workload</p>
                <p className="font-mono-num mt-2 text-2xl font-medium text-[#111820]">
                  {agentDaysTopK} agent-days
                </p>
                <p className="mt-1 text-xs text-[#737d8a]">
                  5 agents for {Math.ceil(agentDaysTopK / 5)} working days
                </p>
              </div>

              <div className="lg:px-6">
                <p className="text-xs text-[#64707d]">Projected sign-ups</p>
                <p className="font-mono-num mt-2 text-2xl font-medium text-[#111820]">
                  {data.strategy_comparison.model_top_k.expected.subscriptions.toFixed(0)}
                </p>
                <p className="mt-1 text-xs text-[#737d8a]">
                  {formatPct(data.strategy_comparison.model_top_k.expected.conversion_rate, 1)}{" "}
                  projected response rate
                </p>
              </div>

              <div className="lg:pl-6">
                <p className="text-xs text-[#64707d]">Break-even response rate</p>
                <p className="font-mono-num mt-2 text-2xl font-medium text-[#111820]">
                  {formatPct(plan.costPerCall / plan.netValuePerSub, 1)}
                </p>
                <p className="mt-1 text-xs text-[#737d8a]">
                  Lowest score in list:{" "}
                  {formatPct(data.strategy_comparison.model_top_k.effective_threshold ?? 0, 1)}
                </p>
              </div>
            </div>
          </section>

          <SectionCard
            title="Compare 4 targeting approaches"
            subtitle="Projected figures come from customer likelihood scores under your current assumptions"
          >
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#111820]/[0.08] text-[#737d8a]">
                    <th className="py-2.5 pr-4 font-medium">Approach</th>
                    <th className="py-2.5 pr-4 text-right font-medium">Calls</th>
                    <th className="py-2.5 pr-4 text-right font-medium">Agent-days</th>
                    <th className="py-2.5 pr-4 text-right font-medium">Call budget</th>
                    <th className="py-2.5 pr-4 text-right font-medium">Projected sign-ups</th>
                    <th className="py-2.5 pr-4 text-right font-medium">Projected net value</th>
                    {showBacktest && (
                      <>
                        <th className="py-2.5 pr-4 text-right font-medium">Backtest sign-ups</th>
                        <th className="py-2.5 text-right font-medium">Backtest net value</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#111820]/[0.06]">
                  {["random_top_k", "rule_based", "model_threshold", "model_top_k"].map((k) => {
                    const s = data.strategy_comparison[k];
                    const days = Math.ceil(s.targeted_count / Math.max(1, plan.callsPerAgentDay));
                    const highlight = k === "model_top_k";
                    return (
                      <tr key={k} className={highlight ? "bg-[#0f6b5c]/[0.04]" : "hover:bg-[#f6f6f4]"}>
                        <td className="py-3 pr-4 font-medium text-[#111820]">
                          {STRATEGY_LABELS[k] ?? s.strategy_label}
                        </td>
                        <td className="font-mono-num py-3 pr-4 text-right text-[#4b5563]">
                          {s.targeted_count.toLocaleString()}
                        </td>
                        <td className="font-mono-num py-3 pr-4 text-right text-[#737d8a]">
                          {days}d
                        </td>
                        <td className="font-mono-num py-3 pr-4 text-right text-[#4b5563]">
                          {formatEur(s.total_contact_cost)}
                        </td>
                        <td className="font-mono-num py-3 pr-4 text-right text-[#111820]">
                          {s.expected.subscriptions.toFixed(0)}
                        </td>
                        <td
                          className={`font-mono-num py-3 pr-4 text-right font-medium ${
                            highlight ? "text-[#0f6b5c]" : "text-[#111820]"
                          }`}
                        >
                          {formatEur(s.expected.net_value)}
                        </td>
                        {showBacktest && (
                          <>
                            <td className="font-mono-num py-3 pr-4 text-right text-[#4b5563]">
                              {s.realized_holdout?.subscriptions ?? "-"}
                            </td>
                            <td className="font-mono-num py-3 text-right font-medium text-[#4b5563]">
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
              title="How does net value respond to call capacity?"
              subtitle="Additional calls yield diminishing returns after high-likelihood customers are reached"
            >
              <EChart option={capacityOption} height={270} />
            </SectionCard>
            <SectionCard
              title="How does net value respond to minimum likelihood?"
              subtitle="Tightening the cutoff reduces cost while leaving moderate-likelihood buyers uncalled"
            >
              <EChart option={thresholdOption} height={270} />
            </SectionCard>
          </div>

          <SectionCard
            title={`Budget and value stress test (Top-${plan.maxCapacity.toLocaleString()} projected net value)`}
            subtitle="Checks whether the call list stays positive if call costs rise or sign-up value drops"
          >
            <EChart option={heatmapOption} height={280} />
          </SectionCard>
        </>
      )}
    </div>
  );
}
