import { useEffect, useMemo, useState } from "react";
import { EChart } from "../components/EChart";
import {
  ErrorPanel,
  formatEur,
  formatPct,
  LoadingPanel,
} from "../components/UiPrimitives";
import { api } from "../lib/api";
import type { CampaignPlan, ExperimentName, OverviewResponse, PageId, UserRole } from "../types/api";

export function OverviewPage({
  experiment,
  plan,
  role,
  onNavigate,
  onSelectTier,
}: {
  experiment: ExperimentName;
  plan: CampaignPlan;
  role: UserRole;
  onNavigate: (page: PageId) => void;
  onSelectTier: (tier: string) => void;
}) {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [showBacktest, setShowBacktest] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setData(null);
    setError(null);
    api
      .getOverview(experiment)
      .then((res) => active && setData(res))
      .catch((err: Error) => active && setError(err.message));
    return () => {
      active = false;
    };
  }, [experiment]);

  const strategyChart = useMemo(() => {
    if (!data) return {};
    const items = [data.random_baseline, data.rule_baseline, data.default_scenario];
    const labels = ["Random calls", "Simple rule", "Prioritized list"];
    const projectedBars = items.map((s, idx) => ({
      value: s.expected.net_value,
      itemStyle: {
        color: idx === 2 ? "#0f6b5c" : "#cfd4d1",
        borderRadius: [4, 4, 0, 0],
      },
    }));

    const series: Array<Record<string, unknown>> = [
      {
        name: "Projected net value",
        type: "bar",
        barMaxWidth: 44,
        data: projectedBars,
      },
    ];
    if (showBacktest) {
      series.push({
        name: "Historical backtest",
        type: "bar",
        barMaxWidth: 44,
        itemStyle: { color: "#4b5563", borderRadius: [4, 4, 0, 0] },
        data: items.map((s) => s.realized_holdout?.net_value ?? 0),
      });
    }
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: showBacktest
        ? { top: 0, right: 0, textStyle: { color: "#64707d", fontSize: 11 } }
        : { show: false },
      grid: { left: 56, right: 16, top: showBacktest ? 32 : 16, bottom: 28 },
      xAxis: {
        type: "category",
        data: labels,
        axisLine: { lineStyle: { color: "#e5e7eb" } },
        axisTick: { show: false },
        axisLabel: { color: "#4b5563", fontSize: 12 },
      },
      yAxis: {
        type: "value",
        name: "EUR",
        nameTextStyle: { color: "#737d8a", fontSize: 11 },
        axisLabel: { color: "#737d8a", fontSize: 11 },
        splitLine: { lineStyle: { color: "#f1f2ef" } },
      },
      series,
    };
  }, [data, showBacktest]);

  if (error) return <ErrorPanel message={error} />;
  if (!data) return <LoadingPanel />;

  const topK = data.default_scenario;
  const randomBaseline = data.random_baseline;
  const extraValueVsRandom = topK.expected.net_value - randomBaseline.expected.net_value;
  const estAgentDays = Math.ceil(plan.maxCapacity / Math.max(1, plan.callsPerAgentDay));

  const tierBarColors = ["#0f6b5c", "#5b9a8e", "#d5d8d5"];

  return (
    <div className="space-y-6">
      {/* Asymmetric Decision Hero: 1 cohesive surface, 1 main chart, 1 accent */}
      <section className="rounded-xl border border-[#111820]/[0.08] bg-white p-6">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-5">
            <p className="text-xs font-medium text-[#64707d]">
              Recommended plan for 1,000 outbound calls
            </p>
            <p className="font-mono-num mt-2 text-4xl font-medium tracking-tight text-[#0f6b5c]">
              {formatEur(topK.expected.net_value)}
            </p>
            <p className="mt-1.5 text-sm text-[#4b5563]">
              Projected net value after {formatEur(topK.total_contact_cost)} call cost,{" "}
              <span className="font-mono-num font-medium text-[#111820]">
                +{formatEur(extraValueVsRandom)}
              </span>{" "}
              above calling at random.
            </p>

            <div className="mt-6 grid grid-cols-3 gap-4 border-t border-[#111820]/[0.08] pt-5">
              <div>
                <p className="text-xs text-[#737d8a]">Projected sign-ups</p>
                <p className="font-mono-num mt-1 text-lg font-medium text-[#111820]">
                  {topK.expected.subscriptions.toFixed(0)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#737d8a]">Response lift</p>
                <p className="font-mono-num mt-1 text-lg font-medium text-[#111820]">
                  {data.test_metrics.lift_at_1000.toFixed(1)}x
                </p>
              </div>
              <div>
                <p className="text-xs text-[#737d8a]">Buyers captured</p>
                <p className="font-mono-num mt-1 text-lg font-medium text-[#111820]">
                  {formatPct(data.test_metrics.recall_at_1000, 1)}
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              {role !== "telemarketing_lead" && (
                <button
                  type="button"
                  onClick={() => onNavigate("simulator")}
                  className="h-9 rounded-lg bg-[#0f6b5c] px-4 text-xs font-medium text-white transition-colors hover:bg-[#0c564a] focus-visible:outline-2 focus-visible:outline-[#0f6b5c]"
                >
                  Simulate budget & capacity
                </button>
              )}
              <button
                type="button"
                onClick={() => onSelectTier("all")}
                className={`h-9 rounded-lg px-4 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#0f6b5c] ${
                  role === "telemarketing_lead"
                    ? "bg-[#0f6b5c] text-white hover:bg-[#0c564a]"
                    : "border border-[#111820]/[0.14] bg-white text-[#111820] hover:bg-[#f6f6f4]"
                }`}
              >
                Open call list
              </button>
              {role === "ds_dev" && (
                <button
                  type="button"
                  onClick={() => onNavigate("calibration")}
                  className="text-xs font-medium text-[#64707d] underline-offset-4 hover:text-[#111820] hover:underline"
                >
                  Audit calibration
                </button>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 lg:border-l lg:border-[#111820]/[0.08] lg:pl-8">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#111820]">
                  How much value does prioritization add over 1,000 calls?
                </h3>
                <p className="text-xs text-[#737d8a]">
                  Assumes EUR 5 per call and EUR 100 net value per sign-up
                </p>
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
            <EChart option={strategyChart} height={260} />
          </div>
        </div>
      </section>

      {/* Priority Tiers: 1 proportion bar + 3 flat ledger rows (no nested boxes) */}
      <section className="rounded-xl border border-[#111820]/[0.08] bg-white p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-[15px] font-semibold tracking-tight text-[#111820]">
              Customer pool by priority tier
            </h3>
            <p className="mt-0.5 text-xs text-[#64707d]">
              Select a tier to open the pre-filtered call list for agent assignment
            </p>
          </div>
          <p className="font-mono-num text-xs text-[#737d8a]">
            {data.scored_population.toLocaleString("en-US")} eligible customers (baseline{" "}
            {formatPct(data.observed_subscription_rate, 1)})
          </p>
        </div>

        {/* Stacked proportion bar */}
        <div className="mt-5 flex h-2.5 w-full overflow-hidden rounded-full bg-[#f2f2ef]">
          {data.tier_summary.map((t, idx) => (
            <div
              key={t.tier}
              style={{
                width: `${Math.max(2, t.share * 100)}%`,
                backgroundColor: tierBarColors[idx] ?? "#d5d8d5",
              }}
              title={`${t.tier}: ${t.count.toLocaleString()} (${formatPct(t.share, 1)})`}
            />
          ))}
        </div>

        <div className="mt-5 divide-y divide-[#111820]/[0.08] border-t border-[#111820]/[0.08]">
          {data.tier_summary.map((t, idx) => (
            <button
              key={t.tier}
              type="button"
              onClick={() => onSelectTier(t.tier)}
              className="group flex w-full flex-wrap items-center justify-between gap-4 py-3.5 text-left transition-colors hover:bg-[#f6f6f4]/70 focus-visible:outline-2 focus-visible:outline-[#0f6b5c]"
            >
              <div className="flex items-center gap-3">
                <span
                  className="h-8 w-1 rounded-full"
                  style={{ backgroundColor: tierBarColors[idx] ?? "#d5d8d5" }}
                />
                <div>
                  <p className="text-sm font-medium text-[#111820]">{t.tier}</p>
                  <p className="text-xs text-[#737d8a]">{t.rule}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-6 text-right">
                <div>
                  <p className="font-mono-num text-sm font-medium text-[#111820]">
                    {t.count.toLocaleString()}
                  </p>
                  <p className="font-mono-num text-[11px] text-[#737d8a]">
                    {formatPct(t.share, 1)} of pool
                  </p>
                </div>
                <div>
                  <p className="font-mono-num text-sm font-medium text-[#0f6b5c]">
                    {formatPct(t.avg_likelihood, 1)}
                  </p>
                  <p className="text-[11px] text-[#737d8a]">Avg likelihood</p>
                </div>
                <div className="w-24">
                  <p className="font-mono-num text-sm font-medium text-[#111820]">
                    {t.expected_subscriptions.toFixed(0)} sign-ups
                  </p>
                  <p className="text-[11px] text-[#737d8a]">Projected</p>
                </div>
                <span className="text-xs font-medium text-[#737d8a] transition-colors group-hover:text-[#0f6b5c]">
                  Open list
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Quiet Operational Ledger Footer */}
      <section className="rounded-xl border border-[#111820]/[0.08] bg-white px-6 py-4">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <div>
            <p className="text-xs text-[#737d8a]">Active plan workload</p>
            <p className="font-mono-num mt-1 text-sm font-medium text-[#111820]">
              {estAgentDays} agent-days
            </p>
          </div>
          <div>
            <p className="text-xs text-[#737d8a]">Active call budget</p>
            <p className="font-mono-num mt-1 text-sm font-medium text-[#111820]">
              {formatEur(plan.maxCapacity * plan.costPerCall)}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#737d8a]">Scoring mode</p>
            <p className="mt-1 text-sm font-medium text-[#111820]">
              {experiment === "experiment_b" ? "With contact schedule" : "Customer profile only"}
            </p>
          </div>
          <div>
            <p className="text-xs text-[#737d8a]">Backtest check (Top 1,000)</p>
            <p className="font-mono-num mt-1 text-sm font-medium text-[#111820]">
              {formatEur(topK.realized_holdout?.net_value ?? 0)} observed
            </p>
          </div>
        </div>
        <p className="mt-3 border-t border-[#111820]/[0.08] pt-3 text-xs text-[#737d8a]">
          Unit cost and sign-up value are adjustable planning assumptions. Projections measure
          historical targeting priority, not guaranteed causal uplift.
        </p>
      </section>
    </div>
  );
}
