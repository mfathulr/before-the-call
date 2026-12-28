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
import type { ExperimentName, SimulationResponse } from "../types/api";

export function SimulatorPage({ experiment }: { experiment: ExperimentName }) {
  const [threshold, setThreshold] = useState(0.2);
  const [maxCapacity, setMaxCapacity] = useState(1000);
  const [costPerCall, setCostPerCall] = useState(5);
  const [netValuePerSub, setNetValuePerSub] = useState(100);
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
          cost_per_call: costPerCall,
          net_value_per_subscription: netValuePerSub,
          threshold,
          max_capacity: maxCapacity,
        })
        .then((res) => setData(res))
        .catch((err: Error) => setError(err.message))
        .finally(() => setLoading(false));
    }, 180);
    return () => clearTimeout(timer);
  }, [experiment, threshold, maxCapacity, costPerCall, netValuePerSub]);

  const thresholdOption = useMemo(() => {
    if (!data) return {};
    const curve = data.threshold_curve;
    return {
      tooltip: { trigger: "axis" },
      legend: { top: 0, textStyle: { fontSize: 11 } },
      grid: { left: 60, right: 20, top: 34, bottom: 36 },
      xAxis: {
        type: "category",
        name: "Threshold",
        data: curve.map((p) => (p.threshold ?? 0).toFixed(2)),
      },
      yAxis: { type: "value", name: "EUR", splitLine: { lineStyle: { color: "#f1f0eb" } } },
      series: [
        {
          name: "Expected Net Value",
          type: "line",
          showSymbol: false,
          lineStyle: { color: "#0f766e", width: 2.4 },
          data: curve.map((p) => p.expected.net_value),
        },
        {
          name: "Realized Holdout NV",
          type: "line",
          showSymbol: false,
          lineStyle: { color: "#1d4ed8", type: "dashed", width: 1.8 },
          data: curve.map((p) => p.realized_holdout?.net_value ?? 0),
        },
      ],
    };
  }, [data]);

  const capacityOption = useMemo(() => {
    if (!data) return {};
    const curve = data.capacity_curve;
    return {
      tooltip: { trigger: "axis" },
      legend: { top: 0, textStyle: { fontSize: 11 } },
      grid: { left: 60, right: 20, top: 34, bottom: 36 },
      xAxis: {
        type: "category",
        name: "Calls (K)",
        data: curve.map((p) => String(p.max_capacity ?? p.targeted_count)),
      },
      yAxis: { type: "value", name: "EUR", splitLine: { lineStyle: { color: "#f1f0eb" } } },
      series: [
        {
          name: "Expected Net Value",
          type: "line",
          symbolSize: 6,
          lineStyle: { color: "#0f766e", width: 2.4 },
          itemStyle: { color: "#0f766e" },
          data: curve.map((p) => p.expected.net_value),
        },
        {
          name: "Realized Holdout NV",
          type: "line",
          symbolSize: 6,
          lineStyle: { color: "#1d4ed8", type: "dashed", width: 1.8 },
          itemStyle: { color: "#1d4ed8" },
          data: curve.map((p) => p.realized_holdout?.net_value ?? 0),
        },
      ],
    };
  }, [data]);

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
          return `Value: EUR ${values[vi]}<br/>Cost: EUR ${costs[ci]}<br/>Top-${maxCapacity} Expected NV: <b>EUR ${nv.toLocaleString()}</b>`;
        },
      },
      grid: { left: 68, right: 20, top: 16, bottom: 44 },
      xAxis: {
        type: "category",
        name: "Net Value / Sub (EUR)",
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
  }, [data, maxCapacity]);

  return (
    <div className="space-y-6">
      <SectionCard
        title="Campaign Decision Parameters"
        subtitle="Adjust economic assumptions and operational constraints to recompute expected and realized holdout outcomes live"
        action={
          loading ? (
            <span className="text-xs font-medium text-[#0f766e]">Recalculating...</span>
          ) : null
        }
      >
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="flex justify-between text-xs font-medium text-[#334155]">
              <label htmlFor="threshold-slider">Decision Threshold (t)</label>
              <span className="font-mono-num text-[#0f766e]">{threshold.toFixed(2)}</span>
            </div>
            <input
              id="threshold-slider"
              type="range"
              min={0.05}
              max={0.7}
              step={0.01}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="mt-2 w-full accent-[#0f766e]"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs font-medium text-[#334155]">
              <label htmlFor="capacity-slider">Max Call Capacity (K)</label>
              <span className="font-mono-num text-[#1d4ed8]">{maxCapacity.toLocaleString()}</span>
            </div>
            <input
              id="capacity-slider"
              type="range"
              min={100}
              max={5000}
              step={100}
              value={maxCapacity}
              onChange={(e) => setMaxCapacity(Number(e.target.value))}
              className="mt-2 w-full accent-[#1d4ed8]"
            />
          </div>

          <div>
            <label htmlFor="cost-input" className="block text-xs font-medium text-[#334155]">
              Cost per Call (EUR)
            </label>
            <input
              id="cost-input"
              type="number"
              min={0}
              max={200}
              step={1}
              value={costPerCall}
              onChange={(e) => setCostPerCall(Math.max(0, Number(e.target.value) || 0))}
              className="font-mono-num mt-1.5 w-full rounded-lg border border-[#d6d3cb] px-3 py-1.5 text-sm focus:border-[#0f766e] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="value-input" className="block text-xs font-medium text-[#334155]">
              Net Value per Subscription (EUR)
            </label>
            <input
              id="value-input"
              type="number"
              min={10}
              max={5000}
              step={10}
              value={netValuePerSub}
              onChange={(e) => setNetValuePerSub(Math.max(10, Number(e.target.value) || 10))}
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
              label="Model Top-K Expected Net Value"
              value={formatEur(data.strategy_comparison.model_top_k.expected.net_value)}
              meta={`Realized holdout: ${formatEur(data.strategy_comparison.model_top_k.realized_holdout?.net_value ?? 0)}`}
              accent="teal"
            />
            <KpiCard
              label="Model Threshold Expected Net Value"
              value={formatEur(data.strategy_comparison.model_threshold.expected.net_value)}
              meta={`${data.strategy_comparison.model_threshold.targeted_count.toLocaleString()} calls at p >= ${threshold.toFixed(2)}`}
              accent="blue"
            />
            <KpiCard
              label="Expected Subscriptions (Top-K)"
              value={data.strategy_comparison.model_top_k.expected.subscriptions.toFixed(1)}
              meta={`Expected conv: ${formatPct(data.strategy_comparison.model_top_k.expected.conversion_rate)}`}
            />
            <KpiCard
              label="Theoretical Break-Even (C / V)"
              value={formatPct(costPerCall / netValuePerSub)}
              meta={`Effective Top-K cutoff: ${formatPct(data.strategy_comparison.model_top_k.effective_threshold ?? 0)}`}
              accent="amber"
            />
          </div>

          <SectionCard
            title="4-Strategy Comparison Table"
            subtitle="Prospective expected outcomes (from probabilities) are kept distinct from retrospective holdout outcomes"
          >
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#e6e4de] text-[#5b6572]">
                    <th className="py-2 pr-4 font-semibold">Strategy</th>
                    <th className="py-2 pr-4 text-right font-semibold">Calls</th>
                    <th className="py-2 pr-4 text-right font-semibold">Contact Cost</th>
                    <th className="py-2 pr-4 text-right font-semibold">Expected Subs</th>
                    <th className="py-2 pr-4 text-right font-semibold">Expected Net Value</th>
                    <th className="py-2 pr-4 text-right font-semibold">Realized Subs</th>
                    <th className="py-2 text-right font-semibold">Realized Net Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1f0eb]">
                  {["random_top_k", "rule_based", "model_threshold", "model_top_k"].map((k) => {
                    const s = data.strategy_comparison[k];
                    return (
                      <tr key={k} className="hover:bg-[#faf9f6]">
                        <td className="py-2.5 pr-4 font-medium text-[#14191f]">
                          {s.strategy_label}
                        </td>
                        <td className="font-mono-num py-2.5 pr-4 text-right">
                          {s.targeted_count.toLocaleString()}
                        </td>
                        <td className="font-mono-num py-2.5 pr-4 text-right">
                          {formatEur(s.total_contact_cost)}
                        </td>
                        <td className="font-mono-num py-2.5 pr-4 text-right">
                          {s.expected.subscriptions.toFixed(1)}
                        </td>
                        <td className="font-mono-num py-2.5 pr-4 text-right font-semibold text-[#0f766e]">
                          {formatEur(s.expected.net_value)}
                        </td>
                        <td className="font-mono-num py-2.5 pr-4 text-right">
                          {s.realized_holdout?.subscriptions ?? "-"}
                        </td>
                        <td className="font-mono-num py-2.5 text-right font-semibold text-[#1d4ed8]">
                          {formatEur(s.realized_holdout?.net_value ?? 0)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </SectionCard>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <SectionCard title="Threshold Trade-Off Curve" subtitle="Net value across operating thresholds">
              <EChart option={thresholdOption} height={280} />
            </SectionCard>
            <SectionCard title="Capacity Trade-Off Curve (Top-K)" subtitle="Diminishing marginal returns as outreach volume grows">
              <EChart option={capacityOption} height={280} />
            </SectionCard>
          </div>

          <SectionCard
            title={`Economic Sensitivity Matrix (Top-${maxCapacity.toLocaleString()} Expected Net Value)`}
            subtitle={data.caveat}
          >
            <EChart option={heatmapOption} height={290} />
          </SectionCard>
        </>
      )}
    </div>
  );
}
