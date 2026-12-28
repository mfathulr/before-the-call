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
      grid: { left: 48, right: 16, top: 18, bottom: 36 },
      xAxis: {
        type: "value",
        name: "FPR",
        min: 0,
        max: 1,
        nameLocation: "middle",
        nameGap: 24,
        axisLine: { lineStyle: { color: "#e5e7eb" } },
        axisLabel: { color: "#737d8a", fontSize: 11 },
      },
      yAxis: {
        type: "value",
        name: "TPR",
        min: 0,
        max: 1,
        axisLabel: { color: "#737d8a", fontSize: 11 },
        splitLine: { lineStyle: { color: "#f1f2ef" } },
      },
      series: [
        {
          name: "Selected model",
          type: "line",
          showSymbol: false,
          lineStyle: { color: "#0f6b5c", width: 2.2 },
          areaStyle: { color: "rgba(15, 107, 92, 0.07)" },
          data: data.roc_curve,
        },
        {
          name: "Random baseline",
          type: "line",
          showSymbol: false,
          lineStyle: { color: "#9ca3af", type: "dashed", width: 1.2 },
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
      grid: { left: 48, right: 16, top: 18, bottom: 36 },
      xAxis: {
        type: "value",
        name: "Recall",
        min: 0,
        max: 1,
        nameLocation: "middle",
        nameGap: 24,
        axisLine: { lineStyle: { color: "#e5e7eb" } },
        axisLabel: { color: "#737d8a", fontSize: 11 },
      },
      yAxis: {
        type: "value",
        name: "Precision",
        min: 0,
        max: 1,
        axisLabel: { color: "#737d8a", fontSize: 11 },
        splitLine: { lineStyle: { color: "#f1f2ef" } },
      },
      series: [
        {
          name: "Selected model",
          type: "line",
          showSymbol: false,
          lineStyle: { color: "#0f6b5c", width: 2.2 },
          areaStyle: { color: "rgba(15, 107, 92, 0.07)" },
          data: data.pr_curve,
        },
        {
          name: "Positive rate baseline",
          type: "line",
          showSymbol: false,
          lineStyle: { color: "#9ca3af", type: "dashed", width: 1.2 },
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
      legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: "#64707d" } },
      grid: { left: 54, right: 16, top: 32, bottom: 30 },
      xAxis: {
        type: "category",
        axisLine: { lineStyle: { color: "#e5e7eb" } },
        axisLabel: { color: "#737d8a", fontSize: 11 },
        data: trials.map((t) => `#${t.trial_number}`),
      },
      yAxis: {
        type: "value",
        scale: true,
        name: "Val ROC-AUC",
        axisLabel: { color: "#737d8a", fontSize: 11 },
        splitLine: { lineStyle: { color: "#f1f2ef" } },
      },
      series: [
        {
          name: "Trial value",
          type: "scatter",
          symbolSize: 8,
          itemStyle: { color: "#737d8a" },
          data: trials.map((t) => t.value),
        },
        {
          name: "Best so far",
          type: "line",
          step: "end",
          lineStyle: { color: "#0f6b5c", width: 2.2 },
          itemStyle: { color: "#0f6b5c" },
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
      grid: { left: 110, right: 20, top: 12, bottom: 26 },
      xAxis: {
        type: "value",
        max: 1,
        axisLabel: { color: "#737d8a", fontSize: 11 },
        splitLine: { lineStyle: { color: "#f1f2ef" } },
      },
      yAxis: {
        type: "category",
        data: entries.map(([k]) => k),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: "#4b5563", fontSize: 11 },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 18,
          itemStyle: { color: "#0f6b5c", borderRadius: [0, 3, 3, 0] },
          data: entries.map(([, v]) => v),
        },
      ],
    };
  }, [data]);

  if (error) return <ErrorPanel message={error} />;
  if (!data) return <LoadingPanel label="Loading model benchmark..." />;

  const sortedCandidates = [...data.candidates].sort(
    (a, b) => b.validation.roc_auc - a.validation.roc_auc
  );
  const cm = data.test_error_analysis.confusion_matrix;

  return (
    <div className="space-y-6">
      <SectionCard
        title="Candidate model benchmark (validation set and repeated stratified CV)"
        subtitle={`${data.split_policy} | ${data.cv_policy}`}
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#111820]/[0.08] text-[#737d8a]">
                <th className="py-2.5 pr-4 font-medium">Model</th>
                <th className="py-2.5 pr-4 font-medium">Role</th>
                <th className="py-2.5 pr-4 text-right font-medium">CV ROC-AUC</th>
                <th className="py-2.5 pr-4 text-right font-medium">Val ROC-AUC</th>
                <th className="py-2.5 pr-4 text-right font-medium">Val PR-AUC</th>
                <th className="py-2.5 pr-4 text-right font-medium">Val Brier</th>
                <th className="py-2.5 pr-4 text-right font-medium">Val Log Loss</th>
                <th className="py-2.5 text-right font-medium">Lift@1000</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#111820]/[0.06]">
              {sortedCandidates.map((row) => {
                const isWinner = row.model_key === data.selected_candidate.model_key;
                return (
                  <tr
                    key={row.model_key}
                    className={isWinner ? "bg-[#0f6b5c]/[0.05] font-medium" : "hover:bg-[#f6f6f4]"}
                  >
                    <td className="py-2.5 pr-4 text-[#111820]">
                      {row.display_name}
                      {isWinner && (
                        <span className="ml-2 text-[11px] font-semibold text-[#0f6b5c]">
                          Selected
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 text-[#64707d]">{row.role}</td>
                    <td className="font-mono-num py-2.5 pr-4 text-right text-[#4b5563]">
                      {row.cv.cv_roc_auc_mean.toFixed(4)} +/- {row.cv.cv_roc_auc_std.toFixed(4)}
                    </td>
                    <td className="font-mono-num py-2.5 pr-4 text-right text-[#111820]">
                      {row.validation.roc_auc.toFixed(4)}
                    </td>
                    <td className="font-mono-num py-2.5 pr-4 text-right text-[#111820]">
                      {row.validation.pr_auc.toFixed(4)}
                    </td>
                    <td className="font-mono-num py-2.5 pr-4 text-right text-[#4b5563]">
                      {row.validation.brier_score.toFixed(4)}
                    </td>
                    <td className="font-mono-num py-2.5 pr-4 text-right text-[#4b5563]">
                      {row.validation.log_loss.toFixed(4)}
                    </td>
                    <td className="font-mono-num py-2.5 text-right text-[#0f6b5c]">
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
        <SectionCard title="ROC curve (holdout test set)" subtitle="Selected calibrated model">
          <EChart option={rocOption} height={280} />
        </SectionCard>
        <SectionCard
          title="Precision-recall curve (holdout test set)"
          subtitle={`Baseline positive rate: ${formatPct(data.baseline_positive_rate)}`}
        >
          <EChart option={prOption} height={280} />
        </SectionCard>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <SectionCard
          title="Optuna hyperparameter optimization history"
          subtitle={`Model: ${data.optuna.model_key ?? "catboost"} | Best Val ROC-AUC: ${data.optuna.best_value?.toFixed(4) ?? "n/a"}`}
          className="lg:col-span-2"
        >
          <EChart option={optunaOption} height={240} />
        </SectionCard>
        <SectionCard
          title="Optuna parameter importance"
          subtitle="Relative contribution to validation ROC-AUC"
        >
          <EChart option={paramImpOption} height={240} />
        </SectionCard>
      </div>

      <SectionCard
        title={`Test set confusion matrix (validation-tuned threshold t = ${data.test_error_analysis.threshold})`}
        subtitle={`Precision ${formatPct(data.test_error_analysis.precision)} | Recall ${formatPct(data.test_error_analysis.recall)} | F1 ${data.test_error_analysis.f1.toFixed(3)}`}
      >
        <div className="grid max-w-lg grid-cols-2 divide-x divide-y divide-[#111820]/[0.08] overflow-hidden rounded-lg border border-[#111820]/[0.08] text-center">
          <div className="bg-[#f6f6f4]/70 p-4">
            <p className="text-xs text-[#64707d]">True negative (TN)</p>
            <p className="font-mono-num mt-1 text-xl font-medium text-[#111820]">
              {cm.tn.toLocaleString()}
            </p>
          </div>
          <div className="bg-white p-4">
            <p className="text-xs text-[#64707d]">False positive (FP)</p>
            <p className="font-mono-num mt-1 text-xl font-medium text-[#111820]">
              {cm.fp.toLocaleString()}
            </p>
          </div>
          <div className="bg-white p-4">
            <p className="text-xs text-[#64707d]">False negative (FN)</p>
            <p className="font-mono-num mt-1 text-xl font-medium text-[#b91c1c]">
              {cm.fn.toLocaleString()}
            </p>
          </div>
          <div className="bg-[#0f6b5c]/[0.06] p-4">
            <p className="text-xs text-[#0f6b5c]">True positive (TP)</p>
            <p className="font-mono-num mt-1 text-xl font-medium text-[#0f6b5c]">
              {cm.tp.toLocaleString()}
            </p>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
