import {
  Activity,
  BarChart3,
  BookOpen,
  LayoutDashboard,
  Menu,
  Scale,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";
import { CalibrationPage } from "./pages/CalibrationPage";
import { CustomersPage } from "./pages/CustomersPage";
import { FairnessPage } from "./pages/FairnessPage";
import { MethodologyPage } from "./pages/MethodologyPage";
import { ModelsPage } from "./pages/ModelsPage";
import { OverviewPage } from "./pages/OverviewPage";
import { SimulatorPage } from "./pages/SimulatorPage";
import type { ExperimentName, PageId } from "./types/api";

const NAV_ITEMS: Array<{
  id: PageId;
  label: string;
  subtitle: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: "overview", label: "Overview", subtitle: "Executive summary & KPIs", icon: LayoutDashboard },
  { id: "models", label: "Model Performance", subtitle: "6-model benchmark & Optuna", icon: BarChart3 },
  { id: "calibration", label: "Probability Reliability", subtitle: "Calibration, CI & multi-seed", icon: Activity },
  { id: "simulator", label: "Campaign Simulator", subtitle: "Threshold, Top-K & economics", icon: SlidersHorizontal },
  { id: "customers", label: "Customer Explorer", subtitle: "Scored list, SHAP & CSV", icon: Users },
  { id: "fairness", label: "Responsible Modeling", subtitle: "Subgroup metrics & disparity", icon: Scale },
  { id: "methodology", label: "Research & Methodology", subtitle: "Provenance, policy & caveats", icon: BookOpen },
];

export default function App() {
  const [page, setPage] = useState<PageId>("overview");
  const [experiment, setExperiment] = useState<ExperimentName>("experiment_b");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeNav = NAV_ITEMS.find((item) => item.id === page) ?? NAV_ITEMS[0];

  const renderPage = () => {
    switch (page) {
      case "overview":
        return <OverviewPage experiment={experiment} />;
      case "models":
        return <ModelsPage experiment={experiment} />;
      case "calibration":
        return <CalibrationPage experiment={experiment} />;
      case "simulator":
        return <SimulatorPage experiment={experiment} />;
      case "customers":
        return <CustomersPage experiment={experiment} />;
      case "fairness":
        return <FairnessPage experiment={experiment} />;
      case "methodology":
        return <MethodologyPage experiment={experiment} />;
    }
  };

  return (
    <div className="flex min-h-screen bg-[#f8f7f4] text-[#14191f]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#e6e4de] bg-white lg:flex">
        <div className="border-b border-[#e6e4de] px-5 py-5">
          <p className="font-mono-num text-[11px] font-semibold tracking-wider text-[#0f766e] uppercase">
            DS01 Decision Lab
          </p>
          <h1 className="mt-1 text-lg font-bold tracking-tight text-[#14191f]">
            Before the Call
          </h1>
          <p className="mt-0.5 text-xs text-[#5b6572]">
            Predicting interest. Prioritizing conversations.
          </p>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPage(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${
                  active
                    ? "bg-[#0f766e]/10 text-[#0f766e]"
                    : "text-[#334155] hover:bg-[#f8f7f4]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <div className="min-w-0">
                  <p className={`truncate text-xs ${active ? "font-semibold" : "font-medium"}`}>
                    {item.label}
                  </p>
                  <p className="truncate text-[10px] text-[#64748b]">{item.subtitle}</p>
                </div>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#e6e4de] p-4 text-[11px] text-[#64748b]">
          <p className="font-medium text-[#334155]">Historical Research Environment</p>
          <p className="mt-0.5">UCI Bank Marketing (bank-full.csv, CC BY 4.0)</p>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/30"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#e6e4de] px-4 py-4">
              <span className="text-sm font-bold">Before the Call</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = page === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setPage(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs ${
                      active ? "bg-[#0f766e]/10 font-semibold text-[#0f766e]" : "text-[#334155]"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[#e6e4de] bg-white/90 px-5 py-3.5 backdrop-blur">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-[#d6d3cb] p-1.5 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-[#14191f]">
                {activeNav.label}
              </h2>
              <p className="text-xs text-[#5b6572]">{activeNav.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden text-xs font-medium text-[#5b6572] sm:inline">
              Feature Policy:
            </span>
            <div className="inline-flex rounded-lg border border-[#d6d3cb] bg-[#f8f7f4] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setExperiment("experiment_a")}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  experiment === "experiment_a"
                    ? "bg-white text-[#0f766e] shadow-xs"
                    : "text-[#5b6572] hover:text-[#14191f]"
                }`}
              >
                Exp A: Strict Pre-Campaign
              </button>
              <button
                type="button"
                onClick={() => setExperiment("experiment_b")}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  experiment === "experiment_b"
                    ? "bg-white text-[#1d4ed8] shadow-xs"
                    : "text-[#5b6572] hover:text-[#14191f]"
                }`}
              >
                Exp B: Pre-Contact Context
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-5 lg:p-6">{renderPage()}</main>
      </div>
    </div>
  );
}
