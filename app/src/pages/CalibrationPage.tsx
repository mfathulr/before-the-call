import { useEffect, useMemo, useState } from "react";
import { EChart } from "../components/EChart";
import { ErrorPanel, LoadingPanel, SectionCard } from "../components/UiPrimitives";
import { api } from "../lib/api";
import type { CalibrationResponse, ExperimentName } from "../types/api";

export function CalibrationPage({ experiment }: { experiment: ExperimentName }) {
  const [data, setData] = useState<CalibrationResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setData(null);
    setError(null);
    api
      .getCalibration(experiment)
      .then((res) => active && setData(res))
      .catch((err: Error) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, [experiment]);

  const calOption = useMemo(() => {
    if (!data) return {};
    const comp = data.data.calibration_comparison;
    const selected = data.data.selected_calibration_method;
    const colors: Record<string, string> = {
      raw: "#737d8a",
      sigmoid: "#0f6b5c",
      isotonic: "#b45309",
    };
    return {
      tooltip: { trigger: "item" },
      legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: "#64707d" } },
      grid: { left: 52, right: 16, top: 34, bottom: 38 },
      xAxis: {
        type: "value",
        name: "Mean predicted probability",
        min: 0,
        max: 0.65,
        nameLocation: "middle",
        nameGap: 24,
        axisLine: { lineStyle: { color: "#e5e7eb" } },
        axisLabel: { color: "#737d8a", fontSize: 11 },
      },
      yAxis: {
        type: "value",
        name: "Observed rate",
        min: 0,
        max: 0.65,
        axisLabel: { color: "#737d8a", fontSize: 11 },
        splitLine: { lineStyle: { color: "#f1f2ef" } },
      },
      series: [
        {
          name: "Perfect calibration",
          type: "line",
          showSymbol: false,
          lineStyle: { color: "#9ca3af", type: "dashed", width: 1.2 },
          data: [
            [0, 0],
            [0.65, 0.65],
          ],
        },
        ...["raw", "sigmoid", "isotonic"].map((method) => ({
          name: `${method} (ECE=${comp[method].test_metrics.ece.toFixed(4)})`,
          type: "line",
          symbolSize: method === selected ? 8 : 5,
          lineStyle: {
            color: method === selected ? "#0f6b5c" : colors[method],
            width: method === selected ? 2.4 : 1.4,
          },
          itemStyle: { color: method === selected ? "#0f6b5c" : colors[method] },
          data: comp[method].calibration_bins
            .filter((b) => b.count > 0)
            .map((b) => [b.mean_predicted, b.observed_rate]),
        })),
      ],
    };
  }, [data]);

  const seedOption = useMemo(() => {
    if (!data) return {};
    const runs = data.data.multi_seed_sensitivity.runs;
    return {
      tooltip: { trigger: "axis" },
      legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: "#64707d" } },
      grid: { left: 52, right: 16, top: 34, bottom: 32 },
      xAxis: {
        type: "category",
        axisLine: { lineStyle: { color: "#e5e7eb" } },
        axisLabel: { color: "#737d8a", fontSize: 11 },
        data: runs.map((r) => `Seed ${r.seed}`),
      },
      yAxis: {
        type: "value",
        scale: true,
        axisLabel: { color: "#737d8a", fontSize: 11 },
        splitLine: { lineStyle: { color: "#f1f2ef" } },
      },
      series: [
        {
          name: "Test ROC-AUC",
          type: "line",
          symbolSize: 7,
          lineStyle: { color: "#0f6b5c", width: 2.2 },
          itemStyle: { color: "#0f6b5c" },
          data: runs.map((r) => r.test_roc_auc),
        },
        {
          name: "Test PR-AUC",
          type: "line",
          symbolSize: 7,
          lineStyle: { color: "#64707d", width: 1.8 },
          itemStyle: { color: "#64707d" },
          data: runs.map((r) => r.test_pr_auc),
        },
      ],
    };
  }, [data]);

  if (error) return <ErrorPanel message={error} />;
  if (!data) return <LoadingPanel label="Loading reliability diagnostics..." />;

  const d = data.data;
  const ci = d.test_bootstrap_ci;
  const selectedBins = d.calibration_comparison[d.selected_calibration_method].calibration_bins;

  return (
    <div className="space-y-6">
      {/* Hairline-divided reliability ledger */}
      <section className="rounded-xl border border-[#111820]/[0.08] bg-white p-6">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-[#111820]/[0.08]">
          <div className="lg:pr-6">
            <p className="text-xs text-[#64707d]">Selected calibration</p>
            <p className="font-mono-num mt-2 text-2xl font-medium capitalize text-[#0f6b5c]">
              {d.selected_calibration_method}
            </p>
            <p className="mt-1 text-xs text-[#737d8a]">Chosen via 5-fold validation Log Loss</p>
          </div>
          <div className="lg:px-6">
            <p className="text-xs text-[#64707d]">Test Brier score (95% CI)</p>
            <p className="font-mono-num mt-2 text-2xl font-medium text-[#111820]">
              {ci.brier_score.point.toFixed(4)}
            </p>
            <p className="font-mono-num mt-1 text-xs text-[#737d8a]">
              [{ci.brier_score.ci_low.toFixed(4)}, {ci.brier_score.ci_high.toFixed(4)}]
            </p>
          </div>
          <div className="lg:px-6">
            <p className="text-xs text-[#64707d]">Test Log Loss (95% CI)</p>
            <p className="font-mono-num mt-2 text-2xl font-medium text-[#111820]">
              {ci.log_loss.point.toFixed(4)}
            </p>
            <p className="font-mono-num mt-1 text-xs text-[#737d8a]">
              [{ci.log_loss.ci_low.toFixed(4)}, {ci.log_loss.ci_high.toFixed(4)}]
            </p>
          </div>
          <div className="lg:pl-6">
            <p className="text-xs text-[#64707d]">5-seed ROC-AUC stability</p>
            <p className="font-mono-num mt-2 text-2xl font-medium text-[#111820]">
              {d.multi_seed_sensitivity.roc_auc_mean.toFixed(4)}
            </p>
            <p className="font-mono-num mt-1 text-xs text-[#737d8a]">
              SD +/- {d.multi_seed_sensitivity.roc_auc_std.toFixed(4)} across 5 splits
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard
          title="Reliability diagram (test set)"
          subtitle="Quantile-binned predicted probability vs observed subscription rate"
        >
          <EChart option={calOption} height={300} />
        </SectionCard>

        <SectionCard
          title="Multi-seed split sensitivity"
          subtitle="Test ROC-AUC and PR-AUC across 5 deterministic random seeds"
        >
          <EChart option={seedOption} height={300} />
        </SectionCard>
      </div>

      <SectionCard
        title="Calibration bucket table (selected method)"
        subtitle="ECE is treated as a supplementary diagnostic alongside Brier score and Log Loss"
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#111820]/[0.08] text-[#737d8a]">
                <th className="py-2.5 pr-4 font-medium">Bucket</th>
                <th className="py-2.5 pr-4 font-medium">Probability range</th>
                <th className="py-2.5 pr-4 text-right font-medium">Count</th>
                <th className="py-2.5 pr-4 text-right font-medium">Mean predicted</th>
                <th className="py-2.5 pr-4 text-right font-medium">Observed rate</th>
                <th className="py-2.5 text-right font-medium">Gap (pred - obs)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#111820]/[0.06]">
              {selectedBins.map((b) => (
                <tr key={b.bin_index} className="hover:bg-[#f6f6f4]">
                  <td className="font-mono-num py-2.5 pr-4 text-[#111820]">Decile {b.bin_index}</td>
                  <td className="font-mono-num py-2.5 pr-4 text-[#64707d]">
                    [{b.prob_min.toFixed(3)}, {b.prob_max.toFixed(3)}]
                  </td>
                  <td className="font-mono-num py-2.5 pr-4 text-right text-[#4b5563]">
                    {b.count}
                  </td>
                  <td className="font-mono-num py-2.5 pr-4 text-right text-[#111820]">
                    {(b.mean_predicted * 100).toFixed(2)}%
                  </td>
                  <td className="font-mono-num py-2.5 pr-4 text-right text-[#111820]">
                    {(b.observed_rate * 100).toFixed(2)}%
                  </td>
                  <td
                    className={`font-mono-num py-2.5 text-right ${
                      Math.abs(b.gap) <= 0.02 ? "text-[#0f6b5c]" : "text-[#b45309]"
                    }`}
                  >
                    {b.gap >= 0 ? "+" : ""}
                    {(b.gap * 100).toFixed(2)} pp
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
