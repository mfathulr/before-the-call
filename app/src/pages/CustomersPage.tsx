import { Download, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { EChart } from "../components/EChart";
import {
  ErrorPanel,
  formatEur,
  formatPct,
  LoadingPanel,
} from "../components/UiPrimitives";
import { api } from "../lib/api";
import type {
  CampaignPlan,
  CustomerRow,
  CustomersResponse,
  ExperimentName,
  TargetingMode,
} from "../types/api";

const HUMAN_FEATURE_LABELS: Record<string, string> = {
  poutcome: "Past campaign result",
  pdays_history: "Recent contact history",
  balance: "Account balance",
  contact: "Contact channel",
  housing: "Housing loan",
  loan: "Personal loan",
  month: "Campaign month",
  day: "Day of month",
  age: "Age profile",
  job: "Occupation",
  education: "Education level",
  marital: "Marital status",
  previous: "Prior contacts count",
  default: "Credit default status",
};

function buildPreCallBrief(row: CustomerRow): string[] {
  const cues: string[] = [];

  if (row.poutcome === "success") {
    cues.push(
      "Returning subscriber: reference their positive experience with a previous term deposit and offer a streamlined renewal or top-up."
    );
  } else if (row.poutcome === "failure") {
    cues.push(
      "Declined in a past campaign: keep the pitch concise and lead with what is different (flexible tenure or updated rates)."
    );
  }

  if (row.housing === "no" && row.balance >= 1000) {
    cues.push(
      `Healthy liquidity profile (no housing loan, balance EUR ${row.balance.toLocaleString()}): emphasize fixed-term interest yields over idle cash.`
    );
  } else if (row.balance < 0 || (row.housing === "yes" && row.loan === "yes")) {
    cues.push(
      "Tighter cash-flow indicators (active loan obligations or negative balance): avoid pushing large lock-in commitments."
    );
  }

  if (row.age >= 60 || row.job === "retired") {
    cues.push(
      "Senior / retired segment: highlight capital protection, predictable fixed returns, and straightforward maturity terms."
    );
  } else if (row.job === "student" || row.age <= 29) {
    cues.push(
      "Younger saver profile: emphasize low entry thresholds and goal-based short-term deposit options."
    );
  }

  if (cues.length === 0) {
    cues.push(
      `Standard ${row.job} profile (${row.age}y, balance EUR ${row.balance.toLocaleString()}): open by checking short-term savings goals before quoting deposit rates.`
    );
  }

  return cues.slice(0, 3);
}

function tierSignalColor(tier: string): string {
  if (tier.startsWith("Tier 1")) return "#0f6b5c";
  if (tier.startsWith("Tier 2")) return "#5b9a8e";
  return "#cfd4d1";
}

export function CustomersPage({
  experiment,
  plan,
  onUpdatePlan,
  tierFilter,
  onChangeTierFilter,
  onOpenSimulator,
}: {
  experiment: ExperimentName;
  plan: CampaignPlan;
  onUpdatePlan: (next: CampaignPlan) => void;
  tierFilter: string;
  onChangeTierFilter: (tier: string) => void;
  onOpenSimulator: () => void;
}) {
  const [search, setSearch] = useState("");
  const [job, setJob] = useState("all");
  const [ageGroup, setAgeGroup] = useState("all");
  const [housing, setHousing] = useState("all");
  const [poutcome, setPoutcome] = useState("all");
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [sortBy, setSortBy] = useState<"priority_rank" | "prob_calibrated" | "balance" | "age">(
    "priority_rank"
  );
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<CustomersResponse | null>(null);
  const [selectedRow, setSelectedRow] = useState<CustomerRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [
    experiment,
    plan.mode,
    plan.threshold,
    plan.maxCapacity,
    search,
    job,
    ageGroup,
    housing,
    poutcome,
    tierFilter,
    selectedOnly,
  ]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setError(null);
      api
        .getCustomers({
          experiment,
          mode: plan.mode,
          threshold: plan.threshold,
          max_capacity: plan.maxCapacity,
          search,
          job,
          age_group: ageGroup,
          housing,
          poutcome,
          tier: tierFilter,
          selected_only: selectedOnly,
          sort_by: sortBy,
          sort_dir: sortDir,
          page,
          page_size: 20,
        })
        .then((res) => {
          setData(res);
          if (res.items.length > 0) {
            setSelectedRow((prev) =>
              prev && res.items.some((r) => r.synthetic_row_id === prev.synthetic_row_id)
                ? prev
                : res.items[0]
            );
          } else {
            setSelectedRow(null);
          }
        })
        .catch((err: Error) => setError(err.message));
    }, 150);
    return () => clearTimeout(timer);
  }, [
    experiment,
    plan.mode,
    plan.threshold,
    plan.maxCapacity,
    search,
    job,
    ageGroup,
    housing,
    poutcome,
    tierFilter,
    selectedOnly,
    sortBy,
    sortDir,
    page,
  ]);

  const localReasonOption = useMemo(() => {
    if (!selectedRow) return {};
    const drivers = [...selectedRow.top_drivers].reverse();
    return {
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params: Array<{ name: string; value: number }>) => {
          const item = params[0];
          const effect = item.value >= 0 ? "Raises likelihood" : "Lowers likelihood";
          return `${item.name}<br/>${effect} (${item.value >= 0 ? "+" : ""}${item.value.toFixed(2)})`;
        },
      },
      grid: { left: 132, right: 16, top: 8, bottom: 24 },
      xAxis: {
        type: "value",
        axisLabel: { color: "#737d8a", fontSize: 10 },
        splitLine: { lineStyle: { color: "#f1f2ef" } },
      },
      yAxis: {
        type: "category",
        data: drivers.map((d) => HUMAN_FEATURE_LABELS[d.feature] ?? d.feature),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: "#4b5563", fontSize: 11 },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 16,
          data: drivers.map((d) => ({
            value: d.shap_value,
            itemStyle: {
              color: d.shap_value >= 0 ? "#0f6b5c" : "#b91c1c",
              borderRadius: d.shap_value >= 0 ? [0, 3, 3, 0] : [3, 0, 0, 3],
            },
          })),
        },
      ],
    };
  }, [selectedRow]);

  const exportUrl = api.getCustomersExportUrl({
    experiment,
    mode: plan.mode,
    threshold: plan.threshold,
    max_capacity: plan.maxCapacity,
    search,
    job,
    age_group: ageGroup,
    housing,
    poutcome,
    tier: tierFilter,
    selected_only: selectedOnly,
  });

  const activeCalls =
    plan.mode === "top_k_capacity" ? plan.maxCapacity : (data?.selected_in_filter ?? 0);
  const estBudget = activeCalls * plan.costPerCall;
  const estDays = Math.ceil(activeCalls / Math.max(1, plan.callsPerAgentDay));

  return (
    <div className="space-y-5">
      {/* Quiet Active Plan Bar + Filter Controls in 1 flat surface */}
      <section className="rounded-xl border border-[#111820]/[0.08] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#111820]/[0.08] pb-4">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
            <span className="font-semibold text-[#111820]">
              Active plan:{" "}
              <span className="font-mono-num text-[#0f6b5c]">
                {plan.mode === "top_k_capacity"
                  ? `Top ${plan.maxCapacity.toLocaleString()} calls`
                  : `Likelihood >= ${Math.round(plan.threshold * 100)}%`}
              </span>
            </span>
            <span className="font-mono-num text-[#64707d]">
              Budget {formatEur(estBudget)}
            </span>
            <span className="font-mono-num text-[#64707d]">
              ~{estDays} agent-days
            </span>
            <button
              type="button"
              onClick={onOpenSimulator}
              className="font-medium text-[#4b5563] underline-offset-4 hover:text-[#111820] hover:underline"
            >
              Adjust in simulator
            </button>
          </div>

          <a
            href={exportUrl}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0f6b5c] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#0c564a]"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.6} />
            Export call list (CSV)
          </a>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search
              className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-[#737d8a]"
              strokeWidth={1.6}
            />
            <input
              type="text"
              placeholder="Search ID, occupation, education"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 w-full rounded-lg border border-[#111820]/[0.14] pr-3 pl-8 text-xs focus:border-[#0f6b5c] focus:outline-none"
            />
          </div>

          <select
            value={plan.mode}
            onChange={(e) =>
              onUpdatePlan({ ...plan, mode: e.target.value as TargetingMode })
            }
            className="h-9 rounded-lg border border-[#111820]/[0.14] bg-white px-2.5 text-xs text-[#111820]"
          >
            <option value="top_k_capacity">Rule: Top-K call list</option>
            <option value="threshold">Rule: Min likelihood</option>
          </select>

          {plan.mode === "top_k_capacity" ? (
            <input
              type="number"
              min={50}
              max={6782}
              step={50}
              value={plan.maxCapacity}
              onChange={(e) =>
                onUpdatePlan({
                  ...plan,
                  maxCapacity: Math.max(1, Number(e.target.value) || 1000),
                })
              }
              className="font-mono-num h-9 rounded-lg border border-[#111820]/[0.14] px-2.5 text-xs"
              aria-label="Call capacity"
            />
          ) : (
            <input
              type="number"
              min={0.05}
              max={0.95}
              step={0.05}
              value={plan.threshold}
              onChange={(e) =>
                onUpdatePlan({
                  ...plan,
                  threshold: Math.min(0.99, Math.max(0.01, Number(e.target.value) || 0.2)),
                })
              }
              className="font-mono-num h-9 rounded-lg border border-[#111820]/[0.14] px-2.5 text-xs"
              aria-label="Minimum likelihood"
            />
          )}

          <select
            value={tierFilter}
            onChange={(e) => onChangeTierFilter(e.target.value)}
            className="h-9 rounded-lg border border-[#111820]/[0.14] bg-white px-2.5 text-xs text-[#111820]"
          >
            <option value="all">All priority tiers</option>
            <option value="Tier 1: High">Tier 1: High (&gt;= 45%)</option>
            <option value="Tier 2: Warm">Tier 2: Warm (20% to 44%)</option>
            <option value="Tier 3: Low">Tier 3: Low (&lt; 20%)</option>
          </select>

          <select
            value={job}
            onChange={(e) => setJob(e.target.value)}
            className="h-9 rounded-lg border border-[#111820]/[0.14] bg-white px-2.5 text-xs text-[#111820]"
          >
            <option value="all">All occupations</option>
            {(data?.filter_options.jobs ?? []).map((j) => (
              <option key={j} value={j}>
                {j}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
          <select
            value={ageGroup}
            onChange={(e) => setAgeGroup(e.target.value)}
            className="h-8 rounded-lg border border-[#111820]/[0.14] bg-white px-2.5 text-xs"
          >
            <option value="all">All age groups</option>
            {(data?.filter_options.age_groups ?? []).map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          <select
            value={housing}
            onChange={(e) => setHousing(e.target.value)}
            className="h-8 rounded-lg border border-[#111820]/[0.14] bg-white px-2.5 text-xs"
          >
            <option value="all">Housing loan: all</option>
            <option value="no">Housing loan: no</option>
            <option value="yes">Housing loan: yes</option>
          </select>

          <select
            value={poutcome}
            onChange={(e) => setPoutcome(e.target.value)}
            className="h-8 rounded-lg border border-[#111820]/[0.14] bg-white px-2.5 text-xs"
          >
            <option value="all">Past campaign: all</option>
            {(data?.filter_options.poutcomes ?? []).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [sb, sd] = e.target.value.split(":") as [
                "priority_rank" | "prob_calibrated" | "balance" | "age",
                "asc" | "desc",
              ];
              setSortBy(sb);
              setSortDir(sd);
            }}
            className="h-8 rounded-lg border border-[#111820]/[0.14] bg-white px-2.5 text-xs"
          >
            <option value="priority_rank:asc">Sort: highest priority</option>
            <option value="prob_calibrated:asc">Sort: lowest likelihood</option>
            <option value="balance:desc">Sort: highest balance</option>
            <option value="age:desc">Sort: oldest age</option>
          </select>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[#4b5563]">
            <input
              type="checkbox"
              checked={selectedOnly}
              onChange={(e) => setSelectedOnly(e.target.checked)}
              className="accent-[#0f6b5c]"
            />
            Recommended calls only
          </label>

          {data && (
            <span className="ml-auto font-mono-num text-[#737d8a]">
              {data.total.toLocaleString()} matching ({data.selected_in_filter.toLocaleString()} to call)
            </span>
          )}
        </div>
      </section>

      {error && <ErrorPanel message={error} />}
      {!data && !error && <LoadingPanel label="Loading prioritized call list..." />}

      {data && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Table: 8 columns */}
          <section className="rounded-xl border border-[#111820]/[0.08] bg-white p-5 lg:col-span-8">
            <div className="mb-3 flex items-baseline justify-between">
              <h3 className="text-sm font-semibold text-[#111820]">Prioritized call sheet</h3>
              <p className="text-xs text-[#737d8a]">Click any row for pre-call brief</p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#111820]/[0.08] text-[#737d8a]">
                    <th className="py-2.5 pr-3 font-medium">Rank</th>
                    <th className="py-2.5 pr-3 font-medium">Reference ID</th>
                    <th className="py-2.5 pr-3 font-medium">Tier</th>
                    <th className="py-2.5 pr-3 text-right font-medium">Likelihood</th>
                    <th className="py-2.5 pr-3 font-medium">Action</th>
                    <th className="py-2.5 pr-3 font-medium">Profile</th>
                    <th className="py-2.5 text-right font-medium">Balance (EUR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#111820]/[0.06]">
                  {data.items.map((row) => {
                    const active = selectedRow?.synthetic_row_id === row.synthetic_row_id;
                    return (
                      <tr
                        key={row.synthetic_row_id}
                        onClick={() => setSelectedRow(row)}
                        className={`cursor-pointer transition-colors ${
                          active ? "bg-[#0f6b5c]/[0.06]" : "hover:bg-[#f6f6f4]"
                        }`}
                      >
                        <td className="font-mono-num py-2.5 pr-3 text-[#737d8a]">
                          #{row.priority_rank}
                        </td>
                        <td className="font-mono-num py-2.5 pr-3 font-medium text-[#111820]">
                          {row.synthetic_row_id}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className="inline-flex items-center gap-2 text-[#4b5563]">
                            <span
                              className="h-3.5 w-1 rounded-full"
                              style={{ backgroundColor: tierSignalColor(row.priority_tier) }}
                            />
                            {row.priority_tier}
                          </span>
                        </td>
                        <td className="font-mono-num py-2.5 pr-3 text-right font-medium text-[#0f6b5c]">
                          {formatPct(row.prob_calibrated, 1)}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`text-xs font-medium ${
                              row.selected ? "text-[#0f6b5c]" : "text-[#737d8a]"
                            }`}
                          >
                            {row.selected ? "Call" : "Skip"}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3 text-[#4b5563]">
                          {row.age}y, {row.job}
                        </td>
                        <td className="font-mono-num py-2.5 text-right text-[#111820]">
                          {row.balance.toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-[#111820]/[0.08] pt-3 text-xs">
              <span className="font-mono-num text-[#737d8a]">
                Page {data.page} of {data.total_pages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-7 rounded-md border border-[#111820]/[0.14] px-2.5 font-medium text-[#111820] disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= data.total_pages}
                  onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
                  className="h-7 rounded-md border border-[#111820]/[0.14] px-2.5 font-medium text-[#111820] disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </section>

          {/* Flattened Pre-Call Brief Panel: 4 columns, hairline-separated, no nested boxes */}
          <aside className="rounded-xl border border-[#111820]/[0.08] bg-white p-5 lg:col-span-4">
            {selectedRow ? (
              <div className="divide-y divide-[#111820]/[0.08]">
                <div className="pb-4">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-num text-sm font-semibold text-[#111820]">
                      {selectedRow.synthetic_row_id}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4b5563]">
                      <span
                        className="h-3 w-1 rounded-full"
                        style={{ backgroundColor: tierSignalColor(selectedRow.priority_tier) }}
                      />
                      {selectedRow.priority_tier}
                    </span>
                  </div>

                  <div className="mt-3 flex items-baseline justify-between">
                    <div>
                      <p className="text-xs text-[#737d8a]">Sign-up likelihood</p>
                      <p className="font-mono-num mt-0.5 text-2xl font-medium text-[#0f6b5c]">
                        {formatPct(selectedRow.prob_calibrated, 1)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-[#737d8a]">Priority rank</p>
                      <p className="font-mono-num mt-0.5 text-base font-medium text-[#111820]">
                        #{selectedRow.priority_rank}
                      </p>
                    </div>
                  </div>

                  <dl className="mt-4 grid grid-cols-2 gap-y-2 text-xs">
                    <div>
                      <dt className="text-[#737d8a]">Past campaign</dt>
                      <dd className="font-medium capitalize text-[#111820]">
                        {selectedRow.poutcome}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#737d8a]">Housing / loan</dt>
                      <dd className="font-medium text-[#111820]">
                        {selectedRow.housing} / {selectedRow.loan}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#737d8a]">Account balance</dt>
                      <dd className="font-mono-num font-medium text-[#111820]">
                        EUR {selectedRow.balance.toLocaleString()}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#737d8a]">Channel / month</dt>
                      <dd className="font-medium text-[#111820]">
                        {selectedRow.contact} / {selectedRow.month}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="py-4">
                  <p className="text-xs font-semibold text-[#111820]">Suggested call angle</p>
                  <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-[#4b5563]">
                    {buildPreCallBrief(selectedRow).map((cue, idx) => (
                      <li key={idx}>{cue}</li>
                    ))}
                  </ul>
                </div>

                <div className="pt-4">
                  <p className="mb-1 text-xs font-semibold text-[#111820]">
                    Main factors behind this score
                  </p>
                  <EChart option={localReasonOption} height={195} />
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#737d8a]">
                No customers match the active filters. Widen the tier or search filter to inspect a
                pre-call brief.
              </p>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
