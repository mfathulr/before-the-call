import { useEffect, useMemo, useState } from "react";
import { EChart } from "../components/EChart";
import { ErrorPanel, LoadingPanel, SectionCard } from "../components/UiPrimitives";
import { api } from "../lib/api";
import type { ExperimentName, MethodologyResponse } from "../types/api";

export function MethodologyPage({ experiment }: { experiment: ExperimentName }) {
  const [data, setData] = useState<MethodologyResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setData(null);
    setError(null);
    api
      .getMethodology(experiment)
      .then((res) => active && setData(res))
      .catch((err: Error) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, [experiment]);

  const permOption = useMemo(() => {
    if (!data) return {};
    const items = [...data.explainability.data.permutation_importance].slice(0, 10).reverse();
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      grid: { left: 95, right: 16, top: 12, bottom: 28 },
      xAxis: {
        type: "value",
        name: "ROC-AUC drop",
        axisLabel: { color: "#737d8a", fontSize: 11 },
        splitLine: { lineStyle: { color: "#f1f2ef" } },
      },
      yAxis: {
        type: "category",
        data: items.map((i) => i.feature),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: "#4b5563", fontSize: 11 },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 18,
          itemStyle: { color: "#0f6b5c", borderRadius: [0, 3, 3, 0] },
          data: items.map((i) => i.importance_mean),
        },
      ],
    };
  }, [data]);

  const shapOption = useMemo(() => {
    if (!data) return {};
    const items = [...data.explainability.data.global_shap].slice(0, 10).reverse();
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      grid: { left: 95, right: 16, top: 12, bottom: 28 },
      xAxis: {
        type: "value",
        name: "Mean |SHAP|",
        axisLabel: { color: "#737d8a", fontSize: 11 },
        splitLine: { lineStyle: { color: "#f1f2ef" } },
      },
      yAxis: {
        type: "category",
        data: items.map((i) => i.feature),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: "#4b5563", fontSize: 11 },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 18,
          itemStyle: { color: "#4b5563", borderRadius: [0, 3, 3, 0] },
          data: items.map((i) => i.mean_abs_shap),
        },
      ],
    };
  }, [data]);

  if (error) return <ErrorPanel message={error} />;
  if (!data) return <LoadingPanel label="Loading methodology documentation..." />;

  const fp = data.feature_policy;
  const strictAll = [...fp.strict_pre_campaign.numerical, ...fp.strict_pre_campaign.categorical];
  const condAll = [
    ...fp.conditional_pre_contact_extra.numerical,
    ...fp.conditional_pre_contact_extra.categorical,
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard title="Dataset provenance and split protocol">
          <dl className="divide-y divide-[#111820]/[0.06] text-xs">
            <div className="flex justify-between py-2.5">
              <dt className="text-[#64707d]">Dataset</dt>
              <dd className="font-medium text-[#111820]">
                {String(data.dataset.name)} ({String(data.dataset.variant)})
              </dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-[#64707d]">License</dt>
              <dd className="font-mono-num font-medium text-[#111820]">
                {String(data.dataset.license)}
              </dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-[#64707d]">Dimensions</dt>
              <dd className="font-mono-num font-medium text-[#111820]">
                {Number(data.dataset.expected_rows).toLocaleString()} rows x{" "}
                {String(data.dataset.expected_columns)} columns
              </dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-[#64707d]">Partitioning</dt>
              <dd className="font-mono-num font-medium text-[#111820]">
                Stratified 70% train / 15% validation / 15% test (seed {String(data.split.random_seed)})
              </dd>
            </div>
            <div className="flex justify-between py-2.5">
              <dt className="text-[#64707d]">Source</dt>
              <dd>
                <a
                  href={String(data.dataset.source_url)}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-[#0f6b5c] underline underline-offset-2"
                >
                  UCI Machine Learning Repository (ID 222)
                </a>
              </dd>
            </div>
          </dl>
        </SectionCard>

        <SectionCard title="Feature availability policy (decision timestamp)">
          <div className="divide-y divide-[#111820]/[0.06] text-xs">
            <div className="pb-3">
              <p className="font-semibold text-[#0f6b5c]">
                Strict pre-campaign ({strictAll.length} features, Experiment A)
              </p>
              <p className="font-mono-num mt-1 text-[#4b5563]">{strictAll.join(", ")}</p>
            </div>
            <div className="py-3">
              <p className="font-semibold text-[#111820]">
                Conditional pre-contact (+{condAll.length} features, Experiment B)
              </p>
              <p className="font-mono-num mt-1 text-[#4b5563]">{condAll.join(", ")}</p>
            </div>
            <div className="pt-3">
              <p className="font-semibold text-[#b91c1c]">
                Excluded leakage ({fp.excluded_leakage.length} features, blocked by unit tests)
              </p>
              <p className="font-mono-num mt-1 text-[#4b5563]">
                {fp.excluded_leakage.join(", ")} (post-call / in-flight campaign counts)
              </p>
            </div>
          </div>
        </SectionCard>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard
          title="Held-out permutation importance (top 10)"
          subtitle="ROC-AUC drop on 15% test set when each feature is permuted"
        >
          <EChart option={permOption} height={280} />
        </SectionCard>
        <SectionCard
          title="Global mean(|SHAP|) (top 10)"
          subtitle={data.explainability.methodological_note}
        >
          <EChart option={shapOption} height={280} />
        </SectionCard>
      </div>

      <SectionCard title="Explicit research limitations">
        <ul className="list-disc space-y-2 pl-5 text-xs leading-relaxed text-[#4b5563]">
          {data.limitations.map((lim, idx) => (
            <li key={idx}>{lim}</li>
          ))}
        </ul>
      </SectionCard>
    </div>
  );
}
