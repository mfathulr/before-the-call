import { useEffect, useMemo, useState } from "react";
import { EChart } from "../components/EChart";
import { ErrorPanel, formatPct, LoadingPanel, SectionCard } from "../components/UiPrimitives";
import { api } from "../lib/api";
import type { ExperimentName, ModelsResponse } from "../types/api";

export function ModelsPage({ experiment }: { experiment: ExperimentName }) {
  const [data, setData] = useState<ModelsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setData(null);
    setError(null);
    api
      .getModels(experiment)
      .then((res) => active && setData(res))
      .catch((err: Error) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, [experiment]);

  const rocOption = useMemo(() => {
    if (!data) return {};
    return {
      tooltip: { trigger: "axis" },
      grid: { left: 48, right: 20, top: 20, bottom: 38 },
      xAxis: { type: "value", name: "FPR", min: 0, max: 1, nameLocation: "middle", nameGap: 24 },
      yAxis: { type: "value", name: "TPR", min: 0, max: 1, splitLine: { lineStyle: { color: "#f1f0eb" } } },
      series: [
        {
          name: "Selected Model",
          type: "line",
          showSymbol: false,
          lineStyle: { color: "#0f766e", width: 2.5 },
          areaStyle: { color: "rgba(15, 118, 110, 0.08)" },
          data: data.roc_curve,
        },
        {
          name: "Random Baseline",
          type: "line",
          showSymbol: false,
          lineStyle: { color: "#94a3b8", type: "dashed", width: 1.2 },
          data: [
            [0, 0],
            [1, 1],
          ],
        },
      ],
    };
  }, [data]);

  const prOption = useMemo(() => {
    if (!data) return {};
    return {
      tooltip: { trigger: "axis" },
      grid: { left: 48, right: 20, top: 20, bottom: 38 },
      xAxis: { type: "value", name: "Recall", min: 0, max: 1, nameLocation: "middle", nameGap: 24 },
      yAxis: { type: "value", name: "Precision", min: 0, max: 1, splitLine: { lineStyle: { color: "#f1f0eb" } } },
      series: [
        {
          name: "Selected Model",
          type: "line",
          showSymbol: false,
          lineStyle: { color: "#1d4ed8", width: 2.5 },
          areaStyle: { color: "rgba(29, 78, 216, 0.08)" },
          data: data.pr_curve,
        },
        {
          name: "Positive Rate Baseline",
          type: "line",
          showSymbol: false,
          lineStyle: { color: "#94a3b8", type: "dashed", width: 1.2 },
          data: [
            [0, data.baseline_positive_rate],
            [1, data.baseline_positive_rate],
          ],
        },
      ],
    };
  }, [data]);

  const optunaOption = useMemo(() => {
    if (!data?.optuna?.trials?.length) return {};
    const trials = data.optuna.trials;
    let bestSoFar = -Infinity;
    const bestSeries = trials.map((t) => {
      if (t.value !== null && t.value > bestSoFar) bestSoFar = t.value;
      return bestSoFar;
    });
    return {
      tooltip: { trigger: "axis" },
      legend: { top: 0, textStyle: { fontSize: 11, color: "#475569" } },
      grid: { left: 54, right: 20, top: 34, bottom: 32 },
      xAxis: {
        type: "category",
        name: "Trial",
        data: trials.map((t) => `#${t.trial_number}`),
      },
      yAxis: {
        type: "value",
        scale: true,
        name: "Val ROC-AUC",
        splitLine: { lineStyle: { color: "#f1f0eb" } },
      },
      series: [
        {
          name: "Trial Value",
          type: "scatter",
          symbolSize: 9,
          itemStyle: { color: "#64748b" },
          data: trials.map((t) => t.value),
        },
        {
          name: "Best So Far",
          type: "line",
          step: "end",
          lineStyle: { color: "#0f766e", width: 2.2 },
          itemStyle: { color: "#0f766e" },
          data: bestSeries,
        },
      ],
    };
  }, [data]);

  const paramImpOption = useMemo(() => {
    if (!data?.optuna?.param_importances) return {};
    const entries = Object.entries(data.optuna.param_importances).sort((a, b) => a[1] - b[1]);
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      grid: { left: 115, right: 24, top: 16, bottom: 28 },
      xAxis: { type: "value", max: 1, splitLine: { lineStyle: { color: "#f1f0eb" } } },
      yAxis: { type: "category", data: entries.map(([k]) => k), axisLabel: { fontSize: 11 } },
      series: [
        {
          type: "bar",
          barMaxWidth: 20,
          itemStyle: { color: "#b45309", borderRadius: [0, 4, 4, 0] },
          data: entries.map(([, v]) => v),
        },
      ],
    };
  }, [data]);

  if (error) return <ErrorPanel message={error} />;
  if (!data) return <LoadingPanel />;

  const sortedCandidates = [...data.candidates].sort(
    (a, b) => b.validation.roc_auc - a.validation.roc_auc
  );
  const cm = data.test_error_analysis.confusion_matrix;

  return (
    <div className="space-y-6">
      <SectionCard
        title="Candidate Model Benchmark (Validation Set & Repeated Stratified CV)"
        subtitle={`${data.split_policy} | ${data.cv_policy}`}
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#e6e4de] text-[#5b6572]">
                <th className="py-2.5 pr-4 font-semibold">Model</th>
                <th className="py-2.5 pr-4 font-semibold">Role</th>
                <th className="py-2.5 pr-4 text-right font-semibold">CV ROC-AUC</th>
                <th className="py-2.5 pr-4 text-right font-semibold">Val ROC-AUC</th>
                <th className="py-2.5 pr-4 text-right font-semibold">Val PR-AUC</th>
                <th className="py-2.5 pr-4 text-right font-semibold">Val Brier</th>
                <th className="py-2.5 pr-4 text-right font-semibold">Val Log Loss</th>
                <th className="py-2.5 text-right font-semibold">Lift@1000</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f1f0eb]">
              {sortedCandidates.map((row) => {
                const isWinner = row.model_key === data.selected_candidate.model_key;
                return (
                  <tr
                    key={row.model_key}
                    className={isWinner ? "bg-[#0f766e]/5 font-medium" : "hover:bg-[#faf9f6]"}
                  >
                    <td className="py-2.5 pr-4 text-[#14191f]">
                      {row.display_name}
                      {isWinner && (
                        <span className="ml-2 rounded bg-[#0f766e] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          Selected
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 text-[#5b6572]">{row.role}</td>
                    <td className="font-mono-num py-2.5 pr-4 text-right">
                      {row.cv.cv_roc_auc_mean.toFixed(4)} +/- {row.cv.cv_roc_auc_std.toFixed(4)}
                    </td>
                    <td className="font-mono-num py-2.5 pr-4 text-right">
                      {row.validation.roc_auc.toFixed(4)}
                    </td>
                    <td className="font-mono-num py-2.5 pr-4 text-right">
                      {row.validation.pr_auc.toFixed(4)}
                    </td>
                    <td className="font-mono-num py-2.5 pr-4 text-right">
                      {row.validation.brier_score.toFixed(4)}
                    </td>
                    <td className="font-mono-num py-2.5 pr-4 text-right">
                      {row.validation.log_loss.toFixed(4)}
                    </td>
                    <td className="font-mono-num py-2.5 text-right text-[#0f766e]">
                      {row.validation.lift_at_1000.toFixed(2)}x
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard title="ROC Curve (Holdout Test Set)" subtitle="Selected calibrated model">
          <EChart option={rocOption} height={290} />
        </SectionCard>
        <SectionCard
          title="Precision-Recall Curve (Holdout Test Set)"
          subtitle={`Baseline positive rate: ${formatPct(data.baseline_positive_rate)}`}
        >
          <EChart option={prOption} height={290} />
        </SectionCard>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <SectionCard
          title="Optuna Hyperparameter Optimization History"
          subtitle={`Model: ${data.optuna.model_key ?? "catboost"} | Best Val ROC-AUC: ${data.optuna.best_value?.toFixed(4) ?? "n/a"}`}
          className="lg:col-span-2"
        >
          <EChart option={optunaOption} height={250} />
        </SectionCard>
        <SectionCard
          title="Optuna Parameter Importance"
          subtitle="Relative contribution to validation ROC-AUC"
        >
          <EChart option={paramImpOption} height={250} />
        </SectionCard>
      </div>

      <SectionCard
        title={`Test Set Confusion Matrix (Validation-Tuned Threshold t = ${data.test_error_analysis.threshold})`}
        subtitle={`Precision ${formatPct(data.test_error_analysis.precision)} | Recall ${formatPct(data.test_error_analysis.recall)} | F1 ${data.test_error_analysis.f1.toFixed(3)}`}
      >
        <div className="grid max-w-md grid-cols-2 gap-3 text-center">
          <div className="rounded-lg border border-[#e6e4de] bg-[#f8f7f4] p-4">
            <p className="text-xs text-[#5b6572]">True Negative (TN)</p>
            <p className="font-mono-num mt-1 text-xl font-semibold">{cm.tn.toLocaleString()}</p>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4">
            <p className="text-xs text-amber-900">False Positive (FP)</p>
            <p className="font-mono-num mt-1 text-xl font-semibold text-amber-950">
              {cm.fp.toLocaleString()}
            </p>
          </div>
          <div className="rounded-lg border border-rose-200 bg-rose-50/70 p-4">
            <p className="text-xs text-rose-900">False Negative (FN)</p>
            <p className="font-mono-num mt-1 text-xl font-semibold text-rose-950">
              {cm.fn.toLocaleString()}
            </p>
          </div>
          <div className="rounded-lg border border-teal-200 bg-teal-50/70 p-4">
            <p className="text-xs text-teal-900">True Positive (TP)</p>
            <p className="font-mono-num mt-1 text-xl font-semibold text-teal-950">
              {cm.tp.toLocaleString()}
            </p>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
