import { useEffect, useMemo, useState } from "react";
import { EChart } from "../components/EChart";
import { ErrorPanel, formatPct, LoadingPanel, SectionCard } from "../components/UiPrimitives";
import { api } from "../lib/api";
import type { ExperimentName, FairnessResponse } from "../types/api";

const ATTRIBUTES = [
  { id: "age_group", label: "Age group" },
  { id: "job", label: "Occupation" },
  { id: "education", label: "Education" },
  { id: "marital", label: "Marital status" },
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
      legend: { top: 0, right: 0, textStyle: { fontSize: 11, color: "#64707d" } },
      grid: { left: 48, right: 16, top: 34, bottom: 48 },
      xAxis: {
        type: "category",
        data: groups.map((g) => g.group),
        axisLine: { lineStyle: { color: "#e5e7eb" } },
        axisLabel: { rotate: groups.length > 6 ? 25 : 0, color: "#4b5563", fontSize: 11 },
      },
      yAxis: {
        type: "value",
        max: 1,
        axisLabel: { color: "#737d8a", fontSize: 11 },
        splitLine: { lineStyle: { color: "#f1f2ef" } },
      },
      series: [
        {
          name: "Selection rate",
          type: "bar",
          itemStyle: { color: "#4b5563", borderRadius: [3, 3, 0, 0] },
          data: groups.map((g) => g.selection_rate),
        },
        {
          name: "TPR (Recall)",
          type: "bar",
          itemStyle: { color: "#0f6b5c", borderRadius: [3, 3, 0, 0] },
          data: groups.map((g) => g.tpr),
        },
        {
          name: "FPR",
          type: "bar",
          itemStyle: { color: "#b91c1c", borderRadius: [3, 3, 0, 0] },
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
      grid: { left: 100, right: 20, top: 14, bottom: 32 },
      xAxis: {
        type: "value",
        name: "Pred - Obs",
        axisLabel: { color: "#737d8a", fontSize: 11 },
        splitLine: { lineStyle: { color: "#f1f2ef" } },
      },
      yAxis: {
        type: "category",
        data: sorted.map((g) => g.group),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: "#4b5563", fontSize: 11 },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 18,
          data: sorted.map((g) => ({
            value: g.calibration_gap,
            itemStyle: {
              color: Math.abs(g.calibration_gap) <= 0.03 ? "#0f6b5c" : "#b45309",
            },
          })),
        },
      ],
    };
  }, [current]);

  if (error) return <ErrorPanel message={error} />;
  if (!data || !current) return <LoadingPanel label="Loading subgroup fairness audit..." />;

  const disp = current.disparity_summary;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-[#111820]/[0.1] bg-white p-0.5 text-xs">
          {ATTRIBUTES.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setAttr(a.id)}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                attr === a.id
                  ? "bg-[#0f6b5c] text-white"
                  : "text-[#4b5563] hover:text-[#111820]"
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>
        <span className="font-mono-num text-xs text-[#737d8a]">
          Operating threshold: t = {data.data.threshold.toFixed(2)}
        </span>
      </div>

      {/* Hairline-divided disparity ledger */}
      <section className="rounded-xl border border-[#111820]/[0.08] bg-white p-6">
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-[#111820]/[0.08]">
          <div className="lg:pr-6">
            <p className="text-xs text-[#64707d]">Selection rate gap (max - min)</p>
            <p className="font-mono-num mt-2 text-2xl font-medium text-[#111820]">
              {formatPct(disp.selection_rate_gap)}
            </p>
            <p className="mt-1 text-xs text-[#737d8a]">Groups with n &gt;= 30</p>
          </div>
          <div className="lg:px-6">
            <p className="text-xs text-[#64707d]">TPR gap (equal opportunity diff)</p>
            <p className="font-mono-num mt-2 text-2xl font-medium text-[#111820]">
              {formatPct(disp.tpr_gap)}
            </p>
            <p className="mt-1 text-xs text-[#737d8a]">Recall spread across subgroups</p>
          </div>
          <div className="lg:px-6">
            <p className="text-xs text-[#64707d]">FPR gap</p>
            <p className="font-mono-num mt-2 text-2xl font-medium text-[#111820]">
              {formatPct(disp.fpr_gap)}
            </p>
            <p className="mt-1 text-xs text-[#737d8a]">False positive rate spread</p>
          </div>
          <div className="lg:pl-6">
            <p className="text-xs text-[#64707d]">Max abs calibration gap</p>
            <p className="font-mono-num mt-2 text-2xl font-medium text-[#0f6b5c]">
              {formatPct(disp.max_abs_calibration_gap)}
            </p>
            <p className="mt-1 text-xs text-[#737d8a]">Largest |Mean pred - Observed|</p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard
          title="Selection rate, TPR and FPR by subgroup"
          subtitle="Evaluated on held-out test set"
        >
          <EChart option={ratesOption} height={290} />
        </SectionCard>
        <SectionCard
          title="Subgroup calibration gap"
          subtitle="Mean predicted probability minus observed positive rate"
        >
          <EChart option={calGapOption} height={290} />
        </SectionCard>
      </div>

      <SectionCard
        title="Detailed subgroup metrics (with 95% Wilson CI on TPR)"
        subtitle="Small subgroups carry wider confidence intervals"
      >
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#111820]/[0.08] text-[#737d8a]">
                <th className="py-2.5 pr-4 font-medium">Subgroup</th>
                <th className="py-2.5 pr-4 text-right font-medium">Count</th>
                <th className="py-2.5 pr-4 text-right font-medium">Observed rate</th>
                <th className="py-2.5 pr-4 text-right font-medium">Mean pred</th>
                <th className="py-2.5 pr-4 text-right font-medium">Selection rate</th>
                <th className="py-2.5 pr-4 text-right font-medium">TPR (95% CI)</th>
                <th className="py-2.5 pr-4 text-right font-medium">FPR</th>
                <th className="py-2.5 text-right font-medium">Brier</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#111820]/[0.06]">
              {current.groups.map((g) => (
                <tr key={g.group} className="hover:bg-[#f6f6f4]">
                  <td className="py-2.5 pr-4 font-medium text-[#111820]">{g.group}</td>
                  <td className="font-mono-num py-2.5 pr-4 text-right text-[#4b5563]">
                    {g.count}
                  </td>
                  <td className="font-mono-num py-2.5 pr-4 text-right text-[#111820]">
                    {formatPct(g.observed_rate, 1)}
                  </td>
                  <td className="font-mono-num py-2.5 pr-4 text-right text-[#111820]">
                    {formatPct(g.mean_predicted_prob, 1)}
                  </td>
                  <td className="font-mono-num py-2.5 pr-4 text-right text-[#4b5563]">
                    {formatPct(g.selection_rate, 1)}
                  </td>
                  <td className="font-mono-num py-2.5 pr-4 text-right text-[#0f6b5c]">
                    {formatPct(g.tpr, 1)} [{formatPct(g.tpr_ci_low, 0)}, {formatPct(g.tpr_ci_high, 0)}]
                  </td>
                  <td className="font-mono-num py-2.5 pr-4 text-right text-[#4b5563]">
                    {formatPct(g.fpr, 1)}
                  </td>
                  <td className="font-mono-num py-2.5 text-right text-[#4b5563]">
                    {g.brier_score.toFixed(4)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard title="Fairness limitations and governance notes">
        <ul className="list-disc space-y-2 pl-5 text-xs leading-relaxed text-[#4b5563]">
          {data.limitations.map((item, idx) => (
            <li key={idx}>{item}</li>
          ))}
        </ul>
      </SectionCard>
    </div>
  );
}
