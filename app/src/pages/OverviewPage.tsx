import { ArrowRight, ShieldCheck, SlidersHorizontal, Users } from "lucide-react";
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
    const labels = ["Calling at Random", "Simple Business Rule", "Prioritized Call List"];
    const series = [
      {
        name: "Projected Net Value",
        type: "bar",
        barMaxWidth: 38,
        itemStyle: { color: "#0f766e", borderRadius: [4, 4, 0, 0] },
        data: items.map((s) => s.expected.net_value),
      },
    ];
    if (showBacktest) {
      series.push({
        name: "Historical Backtest Value",
        type: "bar",
        barMaxWidth: 38,
        itemStyle: { color: "#1d4ed8", borderRadius: [4, 4, 0, 0] },
        data: items.map((s) => s.realized_holdout?.net_value ?? 0),
      });
    }
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: { top: 0, textStyle: { color: "#475569", fontSize: 12 } },
      grid: { left: 60, right: 20, top: 36, bottom: 32 },
      xAxis: { type: "category", data: labels, axisLabel: { color: "#475569", fontSize: 11 } },
      yAxis: {
        type: "value",
        name: "EUR",
        nameTextStyle: { color: "#64748b", fontSize: 11 },
        splitLine: { lineStyle: { color: "#f1f0eb" } },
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

  return (
    <div className="space-y-6">
      {/* Real-case Business Decision Brief */}
      <section className="rounded-xl border border-[#e6e4de] bg-white p-5 shadow-[0_1px_2px_rgba(20,25,31,0.04)]">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="max-w-3xl">
            <p className="font-mono-num text-[11px] font-semibold tracking-wider text-[#0f766e] uppercase">
              Campaign Decision Brief
            </p>
            <h3 className="mt-1 text-lg font-semibold tracking-tight text-[#14191f]">
              Who should the telemarketing team call first when call capacity is limited?
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
              Out of {data.scored_population.toLocaleString("en-US")} eligible customers, only about{" "}
              {formatPct(data.observed_subscription_rate, 1)} typically subscribe to a term deposit.
              This workspace ranks every customer by pre-call sign-up likelihood, groups them into
              actionable priority tiers, lets you simulate team capacity and budget, and exports a
              ready-to-use call list with pre-call talking cues.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {role !== "telemarketing_lead" && (
              <button
                type="button"
                onClick={() => onNavigate("simulator")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f766e] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#115e59]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Simulate Budget & Capacity
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelectTier("all")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium ${
                role === "telemarketing_lead"
                  ? "bg-[#0f766e] text-white hover:bg-[#115e59]"
                  : "border border-[#d6d3cb] bg-white text-[#14191f] hover:bg-[#f8f7f4]"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Open Call List
            </button>
            {role === "ds_dev" && (
              <button
                type="button"
                onClick={() => onNavigate("calibration")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#d6d3cb] bg-white px-3.5 py-2 text-xs font-medium text-[#1d4ed8] hover:bg-[#f8f7f4]"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                View Technical Audit
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Eligible Customer Pool"
          value={data.scored_population.toLocaleString("en-US")}
          meta={`Typical response rate: ${formatPct(data.observed_subscription_rate, 1)}`}
        />
        <KpiCard
          label="Projected Sign-Ups (Top 1,000)"
          value={topK.expected.subscriptions.toFixed(0)}
          meta={`${formatPct(topK.expected.conversion_rate, 1)} projected response (${data.test_metrics.lift_at_1000.toFixed(1)}x vs random)`}
          accent="teal"
        />
        <KpiCard
          label="Projected Campaign Net Value"
          value={formatEur(topK.expected.net_value)}
          meta={`+${formatEur(extraValueVsRandom)} above calling at random`}
          accent="blue"
        />
        <KpiCard
          label="Active Plan Workload"
          value={`${estAgentDays} agent-days`}
          meta={`${plan.maxCapacity.toLocaleString()} calls at ${plan.callsPerAgentDay} calls/agent/day`}
          accent="amber"
        />
      </div>

      {/* Priority Tiers Breakdown */}
      <SectionCard
        title="Customer Pool by Operational Priority Tier"
        subtitle="Click any tier to open the pre-filtered Call List for agent assignment"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {data.tier_summary.map((t) => {
            const tone = t.tier.startsWith("Tier 1")
              ? "border-teal-200 bg-teal-50/40 hover:border-teal-400"
              : t.tier.startsWith("Tier 2")
                ? "border-blue-200 bg-blue-50/40 hover:border-blue-400"
                : "border-[#e6e4de] bg-[#faf9f6] hover:border-slate-400";
            const badge = t.tier.startsWith("Tier 1")
              ? "bg-teal-100 text-teal-900"
              : t.tier.startsWith("Tier 2")
                ? "bg-blue-100 text-blue-900"
                : "bg-slate-200 text-slate-700";
            return (
              <button
                key={t.tier}
                type="button"
                onClick={() => onSelectTier(t.tier)}
                className={`rounded-xl border p-4 text-left transition-colors ${tone}`}
              >
                <div className="flex items-center justify-between">
                  <span className={`rounded px-2 py-0.5 text-[11px] font-semibold ${badge}`}>
                    {t.tier}
                  </span>
                  <span className="font-mono-num text-xs text-[#5b6572]">
                    {formatPct(t.share, 1)} of pool
                  </span>
                </div>
                <p className="font-mono-num mt-2.5 text-2xl font-semibold text-[#14191f]">
                  {t.count.toLocaleString()} customers
                </p>
                <p className="mt-1 text-xs text-[#475569]">{t.rule}</p>
                <p className="font-mono-num mt-2 text-xs font-medium text-[#0f766e]">
                  Avg likelihood {formatPct(t.avg_likelihood, 1)} (~{t.expected_subscriptions.toFixed(0)} projected sign-ups)
                </p>
              </button>
            );
          })}
        </div>
      </SectionCard>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <SectionCard
          title="Campaign Return by Targeting Approach (1,000 Calls)"
          subtitle="Default assumptions: EUR 5 per call, EUR 100 net value per sign-up"
          action={
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#475569]">
              <input
                type="checkbox"
                checked={showBacktest}
                onChange={(e) => setShowBacktest(e.target.checked)}
                className="accent-[#1d4ed8]"
              />
              Show Historical Backtest
            </label>
          }
          className="lg:col-span-2"
        >
          <EChart option={strategyChart} height={290} />
        </SectionCard>

        <SectionCard
          title="Recommended Plan Summary"
          subtitle="Based on calling the top 1,000 ranked customers"
        >
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between border-b border-[#f1f0eb] pb-2">
              <dt className="text-[#5b6572]">Scoring Mode</dt>
              <dd className="font-medium text-[#14191f]">
                {experiment === "experiment_b" ? "With Contact Schedule" : "Customer Profile Only"}
              </dd>
            </div>
            <div className="flex justify-between border-b border-[#f1f0eb] pb-2">
              <dt className="text-[#5b6572]">Call Volume</dt>
              <dd className="font-mono-num font-medium">
                {topK.targeted_count.toLocaleString()} ({formatPct(topK.targeted_share, 1)} of pool)
              </dd>
            </div>
            <div className="flex justify-between border-b border-[#f1f0eb] pb-2">
              <dt className="text-[#5b6572]">Estimated Call Budget</dt>
              <dd className="font-mono-num font-medium">{formatEur(topK.total_contact_cost)}</dd>
            </div>
            <div className="flex justify-between border-b border-[#f1f0eb] pb-2">
              <dt className="text-[#5b6572]">Buyers Captured</dt>
              <dd className="font-mono-num font-medium text-[#0f766e]">
                {formatPct(data.test_metrics.recall_at_1000, 1)} of all sign-ups
              </dd>
            </div>
            {showBacktest && (
              <div className="flex justify-between pb-1">
                <dt className="text-[#5b6572]">Historical Backtest Value</dt>
                <dd className="font-mono-num font-medium text-[#1d4ed8]">
                  {formatEur(topK.realized_holdout?.net_value ?? 0)} (
                  {topK.realized_holdout?.subscriptions} sign-ups)
                </dd>
              </div>
            )}
          </dl>

          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs leading-relaxed text-amber-950">
            <span className="font-semibold">Planning Note: </span>
            Unit cost and sign-up value are editable in the Campaign Simulator. Figures reflect
            expected targeting return from historical data, not guaranteed causal uplift.
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
