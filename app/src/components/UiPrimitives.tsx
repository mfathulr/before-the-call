import type { ReactNode } from "react";

export function SectionCard({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-xl border border-[#e6e4de] bg-white p-5 shadow-[0_1px_2px_rgba(20,25,31,0.04)] ${className}`}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-[#14191f]">
            {title}
          </h2>
          {subtitle && (
            <p className="mt-0.5 text-xs text-[#5b6572]">{subtitle}</p>
          )}
        </div>
        {action && <div>{action}</div>}
      </div>
      {children}
    </section>
  );
}

export function KpiCard({
  label,
  value,
  meta,
  accent = "default",
}: {
  label: string;
  value: string;
  meta?: string;
  accent?: "default" | "teal" | "blue" | "amber";
}) {
  const accentBorder = {
    default: "border-t-[#cbd5e1]",
    teal: "border-t-[#0f766e]",
    blue: "border-t-[#1d4ed8]",
    amber: "border-t-[#b45309]",
  }[accent];

  return (
    <div
      className={`rounded-xl border border-[#e6e4de] border-t-2 ${accentBorder} bg-white p-4 shadow-[0_1px_2px_rgba(20,25,31,0.03)]`}
    >
      <p className="text-xs font-medium text-[#5b6572]">{label}</p>
      <p className="font-mono-num mt-1.5 text-2xl font-semibold tracking-tight text-[#14191f]">
        {value}
      </p>
      {meta && <p className="mt-1 text-xs text-[#64748b]">{meta}</p>}
    </div>
  );
}

export function LoadingPanel({ label = "Loading analytical artifacts..." }: { label?: string }) {
  return (
    <div className="flex min-h-[240px] items-center justify-center rounded-xl border border-[#e6e4de] bg-white p-8">
      <div className="flex items-center gap-3 text-sm text-[#5b6572]">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#0f766e] border-t-transparent" />
        <span>{label}</span>
      </div>
    </div>
  );
}

export function ErrorPanel({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-red-200 bg-red-50/70 p-5 text-sm text-red-900">
      <p className="font-semibold">Unable to load data from backend API</p>
      <p className="mt-1 font-mono text-xs text-red-800">{message}</p>
    </div>
  );
}

export function formatPct(value: number, digits = 2): string {
  return `${(value * 100).toFixed(digits)}%`;
}

export function formatEur(value: number): string {
  const sign = value < 0 ? "-" : "";
  return `${sign}EUR ${Math.abs(value).toLocaleString("en-US", {
    maximumFractionDigits: 0,
  })}`;
}
