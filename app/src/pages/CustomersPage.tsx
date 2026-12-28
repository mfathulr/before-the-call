import { Download, Search, SlidersHorizontal } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { EChart } from "../components/EChart";
import {
  ErrorPanel,
  formatEur,
  formatPct,
  LoadingPanel,
  SectionCard,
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
  poutcome: "Past Campaign Result",
  pdays_history: "Recent Contact History",
  balance: "Account Balance",
  contact: "Contact Channel",
  housing: "Housing Loan",
  loan: "Personal Loan",
  month: "Campaign Month",
  day: "Day of Month",
  age: "Age Profile",
  job: "Occupation",
  education: "Education Level",
  marital: "Marital Status",
  previous: "Prior Contacts Count",
  default: "Credit Default Status",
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

function tierBadgeClass(tier: string): string {
  if (tier.startsWith("Tier 1")) return "bg-teal-100 text-teal-900";
  if (tier.startsWith("Tier 2")) return "bg-blue-100 text-blue-900";
  return "bg-slate-100 text-slate-600";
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
      grid: { left: 132, right: 16, top: 12, bottom: 26 },
      xAxis: {
        type: "value",
        name: "Score Impact",
        nameTextStyle: { fontSize: 10 },
        splitLine: { lineStyle: { color: "#f1f0eb" } },
      },
      yAxis: {
        type: "category",
        data: drivers.map((d) => HUMAN_FEATURE_LABELS[d.feature] ?? d.feature),
        axisLabel: { fontSize: 11 },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 18,
          data: drivers.map((d) => ({
            value: d.shap_value,
            itemStyle: {
              color: d.shap_value >= 0 ? "#0f766e" : "#be123c",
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

  const estBudget =
    plan.mode === "top_k_capacity" ? plan.maxCapacity * plan.costPerCall : (data?.selected_in_filter ?? 0) * plan.costPerCall;
  const estDays = Math.ceil(
    (plan.mode === "top_k_capacity" ? plan.maxCapacity : data?.selected_in_filter ?? 0) /
      Math.max(1, plan.callsPerAgentDay)
  );

  return (
    <div className="space-y-6">
      {/* Synced Active Plan Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/60 px-4 py-3 text-xs text-teal-950">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-semibold">Active Campaign Plan:</span>
          <span className="font-mono-num">
            {plan.mode === "top_k_capacity"
              ? `Top ${plan.maxCapacity.toLocaleString()} calls`
              : `Likelihood >= ${Math.round(plan.threshold * 100)}%`}
          </span>
          <span className="font-mono-num">Est. Budget: {formatEur(estBudget)}</span>
          <span className="font-mono-num">Workload: ~{estDays} agent-days</span>
        </div>
        <button
          type="button"
          onClick={onOpenSimulator}
          className="inline-flex items-center gap-1 font-medium text-[#0f766e] underline hover:text-[#115e59]"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Adjust in Simulator
        </button>
      </div>

      <SectionCard
        title="Filter & Build Your Call List"
        subtitle="Browse ranked customers, filter by operational tier, and export your call list to CSV (includes priority_tier column)"
        action={
          <a
            href={exportUrl}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f766e] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#115e59]"
          >
            <Download className="h-3.5 w-3.5" />
            Export Call List (CSV)
          </a>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[#64748b]" />
            <input
              type="text"
              placeholder="Search reference ID, occupation, education..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-[#d6d3cb] py-1.5 pr-3 pl-8 text-xs focus:border-[#0f766e] focus:outline-none"
            />
          </div>

          <select
            value={plan.mode}
            onChange={(e) =>
              onUpdatePlan({ ...plan, mode: e.target.value as TargetingMode })
            }
            className="rounded-lg border border-[#d6d3cb] bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="top_k_capacity">Selection: Top-K Call List</option>
            <option value="threshold">Selection: Min Likelihood</option>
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
              className="font-mono-num rounded-lg border border-[#d6d3cb] px-2.5 py-1.5 text-xs"
              aria-label="Call Capacity"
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
              className="font-mono-num rounded-lg border border-[#d6d3cb] px-2.5 py-1.5 text-xs"
              aria-label="Minimum Likelihood"
            />
          )}

          <select
            value={tierFilter}
            onChange={(e) => onChangeTierFilter(e.target.value)}
            className="rounded-lg border border-[#d6d3cb] bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Priority Tiers</option>
            <option value="Tier 1: High">Tier 1: High (&gt;= 45%)</option>
            <option value="Tier 2: Warm">Tier 2: Warm (20%-44%)</option>
            <option value="Tier 3: Low">Tier 3: Low (&lt; 20%)</option>
          </select>

          <select
            value={job}
            onChange={(e) => setJob(e.target.value)}
            className="rounded-lg border border-[#d6d3cb] bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Occupations</option>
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
            className="rounded-lg border border-[#d6d3cb] bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Age Groups</option>
            {(data?.filter_options.age_groups ?? []).map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          <select
            value={housing}
            onChange={(e) => setHousing(e.target.value)}
            className="rounded-lg border border-[#d6d3cb] bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="all">Housing Loan: All</option>
            <option value="no">Housing Loan: No</option>
            <option value="yes">Housing Loan: Yes</option>
          </select>

          <select
            value={poutcome}
            onChange={(e) => setPoutcome(e.target.value)}
            className="rounded-lg border border-[#d6d3cb] bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="all">Past Campaign: All</option>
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
            className="rounded-lg border border-[#d6d3cb] bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="priority_rank:asc">Sort: Highest Priority First</option>
            <option value="prob_calibrated:asc">Sort: Lowest Likelihood First</option>
            <option value="balance:desc">Sort: Highest Balance First</option>
            <option value="age:desc">Sort: Oldest Age First</option>
          </select>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[#334155]">
            <input
              type="checkbox"
              checked={selectedOnly}
              onChange={(e) => setSelectedOnly(e.target.checked)}
              className="accent-[#0f766e]"
            />
            Show recommended calls only
          </label>

          {data && (
            <span className="ml-auto font-mono-num text-[#5b6572]">
              {data.total.toLocaleString()} matching ({data.selected_in_filter.toLocaleString()} to call)
            </span>
          )}
        </div>
      </SectionCard>

      {error && <ErrorPanel message={error} />}
      {!data && !error && <LoadingPanel label="Loading prioritized call list..." />}

      {data && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <SectionCard
            title="Prioritized Call List"
            subtitle="Click any row to view pre-call talking cues and score factors"
            className="lg:col-span-2"
          >
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#e6e4de] text-[#5b6572]">
                    <th className="py-2 pr-3 font-semibold">Priority</th>
                    <th className="py-2 pr-3 font-semibold">Reference ID</th>
                    <th className="py-2 pr-3 font-semibold">Tier</th>
                    <th className="py-2 pr-3 text-right font-semibold">Likelihood</th>
                    <th className="py-2 pr-3 font-semibold">Action</th>
                    <th className="py-2 pr-3 font-semibold">Customer Profile</th>
                    <th className="py-2 text-right font-semibold">Balance (EUR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1f0eb]">
                  {data.items.map((row) => {
                    const active = selectedRow?.synthetic_row_id === row.synthetic_row_id;
                    return (
                      <tr
                        key={row.synthetic_row_id}
                        onClick={() => setSelectedRow(row)}
                        className={`cursor-pointer transition-colors ${
                          active ? "bg-[#0f766e]/10" : "hover:bg-[#faf9f6]"
                        }`}
                      >
                        <td className="font-mono-num py-2 pr-3 text-[#5b6572]">
                          #{row.priority_rank}
                        </td>
                        <td className="font-mono-num py-2 pr-3 font-medium text-[#14191f]">
                          {row.synthetic_row_id}
                        </td>
                        <td className="py-2 pr-3">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${tierBadgeClass(row.priority_tier)}`}
                          >
                            {row.priority_tier}
                          </span>
                        </td>
                        <td className="font-mono-num py-2 pr-3 text-right font-semibold text-[#0f766e]">
                          {formatPct(row.prob_calibrated, 1)}
                        </td>
                        <td className="py-2 pr-3">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              row.selected
                                ? "bg-teal-100 text-teal-900"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {row.selected ? "Call" : "Skip"}
                          </span>
                        </td>
                        <td className="py-2 pr-3 text-[#334155]">
                          {row.age}y, {row.job}
                        </td>
                        <td className="font-mono-num py-2 text-right">
                          {row.balance.toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-[#f1f0eb] pt-3 text-xs">
              <span className="font-mono-num text-[#5b6572]">
                Page {data.page} of {data.total_pages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-[#d6d3cb] px-2.5 py-1 font-medium disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= data.total_pages}
                  onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
                  className="rounded border border-[#d6d3cb] px-2.5 py-1 font-medium disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title="Pre-Call Brief: Why This Customer?"
            subtitle={
              selectedRow
                ? `${selectedRow.synthetic_row_id} | ${selectedRow.priority_tier}`
                : "Select a customer row"
            }
          >
            {selectedRow ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2.5 rounded-lg bg-[#f8f7f4] p-3 text-xs">
                  <div>
                    <p className="text-[#5b6572]">Sign-Up Likelihood</p>
                    <p className="font-mono-num mt-0.5 text-base font-semibold text-[#0f766e]">
                      {formatPct(selectedRow.prob_calibrated, 1)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#5b6572]">Past Campaign</p>
                    <p className="mt-0.5 text-sm font-semibold capitalize text-[#14191f]">
                      {selectedRow.poutcome}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#5b6572]">Housing / Personal Loan</p>
                    <p className="mt-0.5 font-medium">
                      {selectedRow.housing} / {selectedRow.loan}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#5b6572]">Channel / Month</p>
                    <p className="mt-0.5 font-medium">
                      {selectedRow.contact} / {selectedRow.month}
                    </p>
                  </div>
                </div>

                <div className="rounded-lg border border-teal-200 bg-teal-50/40 p-3">
                  <p className="text-xs font-semibold text-teal-950">Suggested Call Angle</p>
                  <ul className="mt-1.5 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-[#334155]">
                    {buildPreCallBrief(selectedRow).map((cue, idx) => (
                      <li key={idx}>{cue}</li>
                    ))}
                  </ul>
                </div>

                <div>
                  <p className="mb-1 text-xs font-semibold text-[#334155]">
                    Main Factors Behind This Score
                  </p>
                  <EChart option={localReasonOption} height={210} />
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#64748b]">No matching customer rows.</p>
            )}
          </SectionCard>
        </div>
      )}
    </div>
  );
}
