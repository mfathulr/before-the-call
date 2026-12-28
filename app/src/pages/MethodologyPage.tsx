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
      grid: { left: 95, right: 20, top: 14, bottom: 28 },
      xAxis: { type: "value", name: "ROC-AUC Drop", splitLine: { lineStyle: { color: "#f1f0eb" } } },
      yAxis: { type: "category", data: items.map((i) => i.feature), axisLabel: { fontSize: 11 } },
      series: [
        {
          type: "bar",
          barMaxWidth: 18,
          itemStyle: { color: "#0f766e", borderRadius: [0, 3, 3, 0] },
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
      grid: { left: 95, right: 20, top: 14, bottom: 28 },
      xAxis: { type: "value", name: "Mean |SHAP|", splitLine: { lineStyle: { color: "#f1f0eb" } } },
      yAxis: { type: "category", data: items.map((i) => i.feature), axisLabel: { fontSize: 11 } },
      series: [
        {
          type: "bar",
          barMaxWidth: 18,
          itemStyle: { color: "#1d4ed8", borderRadius: [0, 3, 3, 0] },
          data: items.map((i) => i.mean_abs_shap),
        },
      ],
    };
  }, [data]);

  if (error) return <ErrorPanel message={error} />;
  if (!data) return <LoadingPanel />;

  const fp = data.feature_policy;
  const strictAll = [...fp.strict_pre_campaign.numerical, ...fp.strict_pre_campaign.categorical];
  const condAll = [
    ...fp.conditional_pre_contact_extra.numerical,
    ...fp.conditional_pre_contact_extra.categorical,
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard title="Dataset Provenance & Split Protocol">
          <dl className="space-y-2.5 text-xs">
            <div className="flex justify-between border-b border-[#f1f0eb] pb-2">
              <dt className="text-[#5b6572]">Dataset</dt>
              <dd className="font-medium">
                {String(data.dataset.name)} ({String(data.dataset.variant)})
              </dd>
            </div>
            <div className="flex justify-between border-b border-[#f1f0eb] pb-2">
              <dt className="text-[#5b6572]">License</dt>
              <dd className="font-mono-num font-medium">{String(data.dataset.license)}</dd>
            </div>
            <div className="flex justify-between border-b border-[#f1f0eb] pb-2">
              <dt className="text-[#5b6572]">Dimensions</dt>
              <dd className="font-mono-num font-medium">
                {Number(data.dataset.expected_rows).toLocaleString()} rows x{" "}
                {String(data.dataset.expected_columns)} columns
              </dd>
            </div>
            <div className="flex justify-between border-b border-[#f1f0eb] pb-2">
              <dt className="text-[#5b6572]">Partitioning</dt>
              <dd className="font-mono-num font-medium">
                Stratified 70% Train / 15% Validation / 15% Test (Seed {String(data.split.random_seed)})
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#5b6572]">Source</dt>
              <dd>
                <a
                  href={String(data.dataset.source_url)}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-[#0f766e] underline"
                >
                  UCI Machine Learning Repository (ID 222)
                </a>
              </dd>
            </div>
          </dl>
        </SectionCard>

        <SectionCard title="Feature Availability Policy (Decision Timestamp)">
          <div className="space-y-3 text-xs">
            <div>
              <p className="font-semibold text-[#0f766e]">
                Strict Pre-Campaign ({strictAll.length} features - Experiment A)
              </p>
              <p className="font-mono-num mt-1 text-[#475569]">{strictAll.join(", ")}</p>
            </div>
            <div>
              <p className="font-semibold text-[#1d4ed8]">
                Conditional Pre-Contact (+{condAll.length} features - Experiment B)
              </p>
              <p className="font-mono-num mt-1 text-[#475569]">{condAll.join(", ")}</p>
            </div>
            <div>
              <p className="font-semibold text-[#be123c]">
                Excluded Leakage ({fp.excluded_leakage.length} features - Blocked by unit tests)
              </p>
              <p className="font-mono-num mt-1 text-[#475569]">
                {fp.excluded_leakage.join(", ")} (post-call / in-flight campaign counts)
              </p>
            </div>
          </div>
        </SectionCard>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard
          title="Held-Out Permutation Importance (Top 10)"
          subtitle="ROC-AUC drop on 15% test set when each feature is permuted"
        >
          <EChart option={permOption} height={290} />
        </SectionCard>
        <SectionCard
          title="Global Mean(|SHAP|) (Top 10)"
          subtitle={data.explainability.methodological_note}
        >
          <EChart option={shapOption} height={290} />
        </SectionCard>
      </div>

      <SectionCard title="Explicit Research Limitations">
        <ul className="list-disc space-y-2 pl-5 text-xs leading-relaxed text-[#475569]">
          {data.limitations.map((lim, idx) => (
            <li key={idx}>{lim}</li>
          ))}
        </ul>
      </SectionCard>
    </div>
  );
}
