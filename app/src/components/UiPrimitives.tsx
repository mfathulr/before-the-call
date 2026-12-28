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
      className={`rounded-xl border border-[#111820]/[0.08] bg-white p-6 ${className}`}
    >
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight text-[#111820]">
            {title}
          </h2>
          {subtitle && (
            <p className="mt-1 text-xs text-[#64707d]">{subtitle}</p>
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
  const valueColor =
    accent === "teal"
      ? "text-[#0f6b5c]"
      : "text-[#111820]";

  return (
    <div className="rounded-xl border border-[#111820]/[0.08] bg-white p-5">
      <p className="text-xs font-medium text-[#64707d]">{label}</p>
      <p className={`font-mono-num mt-2 text-2xl font-medium tracking-tight ${valueColor}`}>
        {value}
      </p>
      {meta && <p className="mt-1.5 text-xs text-[#737d8a]">{meta}</p>}
    </div>
  );
}

export function LoadingPanel({ label = "Loading campaign data..." }: { label?: string }) {
  return (
    <div className="flex min-h-[240px] items-center justify-center rounded-xl border border-[#111820]/[0.08] bg-white p-8">
      <div className="flex items-center gap-3 text-sm text-[#64707d]">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#0f6b5c] border-t-transparent" />
        <span>{label}</span>
      </div>
    </div>
  );
}

export function ErrorPanel({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-[#b91c1c]/20 bg-[#fef2f2] p-5 text-sm text-[#7f1d1d]">
      <p className="font-medium">Unable to load data from backend API</p>
      <p className="mt-1 font-mono text-xs text-[#991b1b]">{message}</p>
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
