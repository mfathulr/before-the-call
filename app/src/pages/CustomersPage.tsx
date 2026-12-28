import { Download, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { EChart } from "../components/EChart";
import { ErrorPanel, formatPct, LoadingPanel, SectionCard } from "../components/UiPrimitives";
import { api } from "../lib/api";
import type {
  CustomerRow,
  CustomersResponse,
  ExperimentName,
  TargetingMode,
} from "../types/api";

export function CustomersPage({ experiment }: { experiment: ExperimentName }) {
  const [mode, setMode] = useState<TargetingMode>("top_k_capacity");
  const [threshold, setThreshold] = useState(0.2);
  const [maxCapacity, setMaxCapacity] = useState(1000);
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
  }, [experiment, mode, threshold, maxCapacity, search, job, ageGroup, housing, poutcome, selectedOnly]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setError(null);
      api
        .getCustomers({
          experiment,
          mode,
          threshold,
          max_capacity: maxCapacity,
          search,
          job,
          age_group: ageGroup,
          housing,
          poutcome,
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
    mode,
    threshold,
    maxCapacity,
    search,
    job,
    ageGroup,
    housing,
    poutcome,
    selectedOnly,
    sortBy,
    sortDir,
    page,
  ]);

  const localShapOption = useMemo(() => {
    if (!selectedRow) return {};
    const drivers = [...selectedRow.top_drivers].reverse();
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      grid: { left: 95, right: 20, top: 14, bottom: 28 },
      xAxis: { type: "value", name: "SHAP", splitLine: { lineStyle: { color: "#f1f0eb" } } },
      yAxis: { type: "category", data: drivers.map((d) => d.feature), axisLabel: { fontSize: 11 } },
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
    mode,
    threshold,
    max_capacity: maxCapacity,
    search,
    job,
    age_group: ageGroup,
    housing,
    poutcome,
    selected_only: selectedOnly,
  });

  return (
    <div className="space-y-6">
      <SectionCard
        title="Customer Explorer Filters"
        subtitle="Synthetic row IDs are deterministic holdout identifiers, not operational customer identities"
        action={
          <a
            href={exportUrl}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f766e] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#115e59]"
          >
            <Download className="h-3.5 w-3.5" />
            Export Filtered CSV
          </a>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[#64748b]" />
            <input
              type="text"
              placeholder="Search synthetic ID, job, education..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-[#d6d3cb] py-1.5 pr-3 pl-8 text-xs focus:border-[#0f766e] focus:outline-none"
            />
          </div>

          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as TargetingMode)}
            className="rounded-lg border border-[#d6d3cb] bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="top_k_capacity">Rule: Top-K Capacity</option>
            <option value="threshold">Rule: Threshold (p &gt;= t)</option>
          </select>

          {mode === "top_k_capacity" ? (
            <input
              type="number"
              min={50}
              max={6782}
              step={50}
              value={maxCapacity}
              onChange={(e) => setMaxCapacity(Math.max(1, Number(e.target.value) || 1000))}
              className="font-mono-num rounded-lg border border-[#d6d3cb] px-2.5 py-1.5 text-xs"
              aria-label="Max Capacity"
            />
          ) : (
            <input
              type="number"
              min={0.05}
              max={0.95}
              step={0.05}
              value={threshold}
              onChange={(e) => setThreshold(Math.min(0.99, Math.max(0.01, Number(e.target.value) || 0.2)))}
              className="font-mono-num rounded-lg border border-[#d6d3cb] px-2.5 py-1.5 text-xs"
              aria-label="Threshold"
            />
          )}

          <select
            value={job}
            onChange={(e) => setJob(e.target.value)}
            className="rounded-lg border border-[#d6d3cb] bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Jobs</option>
            {(data?.filter_options.jobs ?? []).map((j) => (
              <option key={j} value={j}>
                {j}
              </option>
            ))}
          </select>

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
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
          <select
            value={housing}
            onChange={(e) => setHousing(e.target.value)}
            className="rounded-lg border border-[#d6d3cb] bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="all">Housing: All</option>
            <option value="no">Housing: No</option>
            <option value="yes">Housing: Yes</option>
          </select>

          <select
            value={poutcome}
            onChange={(e) => setPoutcome(e.target.value)}
            className="rounded-lg border border-[#d6d3cb] bg-white px-2.5 py-1.5 text-xs"
          >
            <option value="all">Prior Outcome: All</option>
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
            <option value="priority_rank:asc">Sort: Highest Priority</option>
            <option value="prob_calibrated:asc">Sort: Lowest Probability</option>
            <option value="balance:desc">Sort: Highest Balance</option>
            <option value="age:desc">Sort: Oldest Age</option>
          </select>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[#334155]">
            <input
              type="checkbox"
              checked={selectedOnly}
              onChange={(e) => setSelectedOnly(e.target.checked)}
              className="accent-[#0f766e]"
            />
            Selected targets only
          </label>

          {data && (
            <span className="ml-auto font-mono-num text-[#5b6572]">
              Matching: {data.total.toLocaleString()} | Selected: {data.selected_in_filter.toLocaleString()}
            </span>
          )}
        </div>
      </SectionCard>

      {error && <ErrorPanel message={error} />}
      {!data && !error && <LoadingPanel label="Loading scored customer records..." />}

      {data && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <SectionCard
            title="Scored Holdout Records"
            subtitle="Click any row to inspect local SHAP drivers"
            className="lg:col-span-2"
          >
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#e6e4de] text-[#5b6572]">
                    <th className="py-2 pr-3 font-semibold">Rank</th>
                    <th className="py-2 pr-3 font-semibold">Synthetic ID</th>
                    <th className="py-2 pr-3 text-right font-semibold">Cal. Prob</th>
                    <th className="py-2 pr-3 font-semibold">Decision</th>
                    <th className="py-2 pr-3 font-semibold">Age / Job</th>
                    <th className="py-2 pr-3 text-right font-semibold">Balance</th>
                    <th className="py-2 font-semibold">Prior</th>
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
                            {row.selected ? "Target" : "Skip"}
                          </span>
                        </td>
                        <td className="py-2 pr-3 text-[#334155]">
                          {row.age}y, {row.job}
                        </td>
                        <td className="font-mono-num py-2 pr-3 text-right">
                          {row.balance.toLocaleString()}
                        </td>
                        <td className="py-2 text-[#5b6572]">{row.poutcome}</td>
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
            title="Local Prediction Explanation"
            subtitle={
              selectedRow
                ? `${selectedRow.synthetic_row_id} | Rank #${selectedRow.priority_rank}`
                : "Select a customer row"
            }
          >
            {selectedRow ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2.5 rounded-lg bg-[#f8f7f4] p-3 text-xs">
                  <div>
                    <p className="text-[#5b6572]">Calibrated Prob.</p>
                    <p className="font-mono-num mt-0.5 text-base font-semibold text-[#0f766e]">
                      {formatPct(selectedRow.prob_calibrated, 2)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#5b6572]">Holdout Outcome</p>
                    <p className="font-mono-num mt-0.5 text-base font-semibold">
                      {selectedRow.actual_target === 1 ? "Subscribed (yes)" : "No (no)"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#5b6572]">Housing / Loan</p>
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

                <div>
                  <p className="mb-1 text-xs font-semibold text-[#334155]">
                    Top 5 Local SHAP Drivers (Log-Odds)
                  </p>
                  <EChart option={localShapOption} height={220} />
                </div>

                <p className="text-[11px] leading-relaxed text-[#64748b]">
                  Positive bars push predicted propensity upward; negative bars pull it downward.
                  Local SHAP reflects model association, not causal outreach lift.
                </p>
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
