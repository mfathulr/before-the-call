import { useEffect, useMemo, useState } from "react";
import { EChart } from "../components/EChart";
import {
  ErrorPanel,
  formatPct,
  KpiCard,
  LoadingPanel,
  SectionCard,
} from "../components/UiPrimitives";
import { api } from "../lib/api";
import type { ExperimentName, FairnessResponse } from "../types/api";

const ATTRIBUTES = [
  { id: "age_group", label: "Age Group" },
  { id: "job", label: "Occupation (Job)" },
  { id: "education", label: "Education" },
  { id: "marital", label: "Marital Status" },
];

export function FairnessPage({ experiment }: { experiment: ExperimentName }) {
  const [attr, setAttr] = useState("age_group");
  const [data, setData] = useState<FairnessResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setData(null);
    setError(null);
    api
      .getFairness(experiment)
      .then((res) => active && setData(res))
      .catch((err: Error) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, [experiment]);

  const current = data?.data.subgroups[attr];

  const ratesOption = useMemo(() => {
    if (!current) return {};
    const groups = current.groups;
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: { top: 0, textStyle: { fontSize: 11 } },
      grid: { left: 48, right: 16, top: 34, bottom: 48 },
      xAxis: {
        type: "category",
        data: groups.map((g) => g.group),
        axisLabel: { rotate: groups.length > 6 ? 25 : 0, fontSize: 11 },
      },
      yAxis: { type: "value", max: 1, splitLine: { lineStyle: { color: "#f1f0eb" } } },
      series: [
        {
          name: "Selection Rate",
          type: "bar",
          itemStyle: { color: "#1d4ed8", borderRadius: [3, 3, 0, 0] },
          data: groups.map((g) => g.selection_rate),
        },
        {
          name: "TPR (Recall)",
          type: "bar",
          itemStyle: { color: "#0f766e", borderRadius: [3, 3, 0, 0] },
          data: groups.map((g) => g.tpr),
        },
        {
          name: "FPR",
          type: "bar",
          itemStyle: { color: "#be123c", borderRadius: [3, 3, 0, 0] },
          data: groups.map((g) => g.fpr),
        },
      ],
    };
  }, [current]);

  const calGapOption = useMemo(() => {
    if (!current) return {};
    const sorted = [...current.groups].sort((a, b) => a.calibration_gap - b.calibration_gap);
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      grid: { left: 100, right: 24, top: 18, bottom: 32 },
      xAxis: {
        type: "value",
        name: "Pred - Obs",
        splitLine: { lineStyle: { color: "#f1f0eb" } },
      },
      yAxis: { type: "category", data: sorted.map((g) => g.group), axisLabel: { fontSize: 11 } },
      series: [
        {
          type: "bar",
          barMaxWidth: 20,
          data: sorted.map((g) => ({
            value: g.calibration_gap,
            itemStyle: {
              color: Math.abs(g.calibration_gap) <= 0.03 ? "#0f766e" : "#b45309",
            },
          })),
        },
      ],
    };
  }, [current]);

  if (error) return <ErrorPanel message={error} />;
  if (!data || !current) return <LoadingPanel />;

  const disp = current.disparity_summary;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {ATTRIBUTES.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setAttr(a.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                attr === a.id
                  ? "bg-[#14191f] text-white"
                  : "border border-[#d6d3cb] bg-white text-[#334155] hover:bg-[#f1f0eb]"
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>
        <span className="font-mono-num text-xs text-[#5b6572]">
          Operating threshold: t = {data.data.threshold.toFixed(2)}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Selection Rate Gap (Max - Min)"
          value={formatPct(disp.selection_rate_gap)}
          meta="Across groups with n >= 30"
          accent="blue"
        />
        <KpiCard
          label="TPR Gap (Equal Opportunity Diff)"
          value={formatPct(disp.tpr_gap)}
          meta="Difference in recall across subgroups"
          accent="amber"
        />
        <KpiCard
          label="FPR Gap"
          value={formatPct(disp.fpr_gap)}
          meta="Difference in false positive rates"
        />
        <KpiCard
          label="Max Abs Calibration Gap"
          value={formatPct(disp.max_abs_calibration_gap)}
          meta="Largest |Mean Pred - Observed Rate|"
          accent="teal"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard
          title="Selection Rate, TPR & FPR by Subgroup"
          subtitle="Evaluated on held-out test set"
        >
          <EChart option={ratesOption} height={300} />
        </SectionCard>
        <SectionCard
          title="Subgroup Calibration Gap"
          subtitle="Mean predicted probability minus observed positive rate"
        >
          <EChart option={calGapOption} height={300} />
        </SectionCard>
      </div>

      <SectionCard
        title="Detailed Subgroup Metrics (with 95% Wilson CI on TPR)"
        subtitle="Small subgroups carry wider confidence intervals"
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#e6e4de] text-[#5b6572]">
                <th className="py-2 pr-4 font-semibold">Subgroup</th>
                <th className="py-2 pr-4 text-right font-semibold">Count</th>
                <th className="py-2 pr-4 text-right font-semibold">Observed Rate</th>
                <th className="py-2 pr-4 text-right font-semibold">Mean Pred</th>
                <th className="py-2 pr-4 text-right font-semibold">Selection Rate</th>
                <th className="py-2 pr-4 text-right font-semibold">TPR (95% CI)</th>
                <th className="py-2 pr-4 text-right font-semibold">FPR</th>
                <th className="py-2 text-right font-semibold">Brier</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f1f0eb]">
              {current.groups.map((g) => (
                <tr key={g.group} className="hover:bg-[#faf9f6]">
                  <td className="py-2 pr-4 font-medium text-[#14191f]">{g.group}</td>
                  <td className="font-mono-num py-2 pr-4 text-right">{g.count}</td>
                  <td className="font-mono-num py-2 pr-4 text-right">
                    {formatPct(g.observed_rate, 1)}
                  </td>
                  <td className="font-mono-num py-2 pr-4 text-right">
                    {formatPct(g.mean_predicted_prob, 1)}
                  </td>
                  <td className="font-mono-num py-2 pr-4 text-right">
                    {formatPct(g.selection_rate, 1)}
                  </td>
                  <td className="font-mono-num py-2 pr-4 text-right">
                    {formatPct(g.tpr, 1)} [{formatPct(g.tpr_ci_low, 0)}, {formatPct(g.tpr_ci_high, 0)}]
                  </td>
                  <td className="font-mono-num py-2 pr-4 text-right">{formatPct(g.fpr, 1)}</td>
                  <td className="font-mono-num py-2 text-right">{g.brier_score.toFixed(4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard title="Fairness Limitations & Governance Notes">
        <ul className="list-disc space-y-2 pl-5 text-xs leading-relaxed text-[#475569]">
          {data.limitations.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
      </SectionCard>
    </div>
  );
}
