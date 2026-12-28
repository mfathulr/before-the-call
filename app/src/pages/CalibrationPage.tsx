import { useEffect, useMemo, useState } from "react";
import { EChart } from "../components/EChart";
import { ErrorPanel, KpiCard, LoadingPanel, SectionCard } from "../components/UiPrimitives";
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
    const colors: Record<string, string> = {
      raw: "#64748b",
      sigmoid: "#0f766e",
      isotonic: "#b45309",
    };
    return {
      tooltip: { trigger: "item" },
      legend: { top: 0, textStyle: { fontSize: 11 } },
      grid: { left: 52, right: 20, top: 34, bottom: 38 },
      xAxis: {
        type: "value",
        name: "Mean Predicted Probability",
        min: 0,
        max: 0.65,
        nameLocation: "middle",
        nameGap: 24,
      },
      yAxis: {
        type: "value",
        name: "Observed Rate",
        min: 0,
        max: 0.65,
        splitLine: { lineStyle: { color: "#f1f0eb" } },
      },
      series: [
        {
          name: "Perfect Calibration",
          type: "line",
          showSymbol: false,
          lineStyle: { color: "#94a3b8", type: "dashed", width: 1.2 },
          data: [
            [0, 0],
            [0.65, 0.65],
          ],
        },
        ...["raw", "sigmoid", "isotonic"].map((method) => ({
          name: `${method} (ECE=${comp[method].test_metrics.ece.toFixed(4)})`,
          type: "line",
          symbolSize: method === data.data.selected_calibration_method ? 8 : 6,
          lineStyle: {
            color: colors[method],
            width: method === data.data.selected_calibration_method ? 2.6 : 1.5,
          },
          itemStyle: { color: colors[method] },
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
      legend: { top: 0, textStyle: { fontSize: 11 } },
      grid: { left: 52, right: 24, top: 34, bottom: 32 },
      xAxis: { type: "category", data: runs.map((r) => `Seed ${r.seed}`) },
      yAxis: { type: "value", scale: true, splitLine: { lineStyle: { color: "#f1f0eb" } } },
      series: [
        {
          name: "Test ROC-AUC",
          type: "line",
          symbolSize: 8,
          lineStyle: { color: "#0f766e", width: 2.2 },
          itemStyle: { color: "#0f766e" },
          data: runs.map((r) => r.test_roc_auc),
        },
        {
          name: "Test PR-AUC",
          type: "line",
          symbolSize: 8,
          lineStyle: { color: "#1d4ed8", width: 2.2 },
          itemStyle: { color: "#1d4ed8" },
          data: runs.map((r) => r.test_pr_auc),
        },
      ],
    };
  }, [data]);

  if (error) return <ErrorPanel message={error} />;
  if (!data) return <LoadingPanel />;

  const d = data.data;
  const ci = d.test_bootstrap_ci;
  const selectedBins = d.calibration_comparison[d.selected_calibration_method].calibration_bins;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Selected Calibration"
          value={d.selected_calibration_method.toUpperCase()}
          meta={`Selected via 5-fold validation Log Loss`}
          accent="teal"
        />
        <KpiCard
          label="Test Brier Score (95% CI)"
          value={ci.brier_score.point.toFixed(4)}
          meta={`[${ci.brier_score.ci_low.toFixed(4)}, ${ci.brier_score.ci_high.toFixed(4)}]`}
          accent="blue"
        />
        <KpiCard
          label="Test Log Loss (95% CI)"
          value={ci.log_loss.point.toFixed(4)}
          meta={`[${ci.log_loss.ci_low.toFixed(4)}, ${ci.log_loss.ci_high.toFixed(4)}]`}
        />
        <KpiCard
          label="5-Seed ROC-AUC Stability"
          value={`${d.multi_seed_sensitivity.roc_auc_mean.toFixed(4)}`}
          meta={`SD +/- ${d.multi_seed_sensitivity.roc_auc_std.toFixed(4)} across 5 splits`}
          accent="amber"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard
          title="Reliability Diagram (Test Set)"
          subtitle="Quantile-binned predicted probability vs observed subscription rate"
        >
          <EChart option={calOption} height={310} />
        </SectionCard>

        <SectionCard
          title="Multi-Seed Split Sensitivity"
          subtitle="Test ROC-AUC and PR-AUC across 5 deterministic random seeds"
        >
          <EChart option={seedOption} height={310} />
        </SectionCard>
      </div>

      <SectionCard
        title="Calibration Bucket Table (Selected Method)"
        subtitle="ECE is treated as a supplementary diagnostic alongside Brier Score and Log Loss"
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#e6e4de] text-[#5b6572]">
                <th className="py-2 pr-4 font-semibold">Bucket</th>
                <th className="py-2 pr-4 font-semibold">Probability Range</th>
                <th className="py-2 pr-4 text-right font-semibold">Count</th>
                <th className="py-2 pr-4 text-right font-semibold">Mean Predicted</th>
                <th className="py-2 pr-4 text-right font-semibold">Observed Rate</th>
                <th className="py-2 text-right font-semibold">Gap (Pred - Obs)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f1f0eb]">
              {selectedBins.map((b) => (
                <tr key={b.bin_index} className="hover:bg-[#faf9f6]">
                  <td className="font-mono-num py-2 pr-4">Decile {b.bin_index}</td>
                  <td className="font-mono-num py-2 pr-4 text-[#5b6572]">
                    [{b.prob_min.toFixed(3)}, {b.prob_max.toFixed(3)}]
                  </td>
                  <td className="font-mono-num py-2 pr-4 text-right">{b.count}</td>
                  <td className="font-mono-num py-2 pr-4 text-right">
                    {(b.mean_predicted * 100).toFixed(2)}%
                  </td>
                  <td className="font-mono-num py-2 pr-4 text-right">
                    {(b.observed_rate * 100).toFixed(2)}%
                  </td>
                  <td
                    className={`font-mono-num py-2 text-right ${
                      Math.abs(b.gap) <= 0.02 ? "text-[#0f766e]" : "text-[#b45309]"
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
