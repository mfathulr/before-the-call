import {
  Activity,
  BarChart3,
  BookOpen,
  Check,
  ChevronDown,
  Code2,
  LayoutDashboard,
  Power,
  Scale,
  SlidersHorizontal,
  Target,
  UserCircle2,
  Users,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "./lib/api";
import { CalibrationPage } from "./pages/CalibrationPage";
import { CustomersPage } from "./pages/CustomersPage";
import { FairnessPage } from "./pages/FairnessPage";
import { MethodologyPage } from "./pages/MethodologyPage";
import { ModelsPage } from "./pages/ModelsPage";
import { OverviewPage } from "./pages/OverviewPage";
import { SimulatorPage } from "./pages/SimulatorPage";
import type { CampaignPlan, ExperimentName, PageId, UserRole } from "./types/api";

interface NavItem {
  id: PageId;
  label: string;
  shortLabel: string;
  subtitle: string;
  section: "workspace" | "governance";
  icon: typeof LayoutDashboard;
}

interface RoleConfig {
  id: UserRole;
  label: string;
  shortLabel: string;
  group: "Business user" | "Developer / DS";
  description: string;
  defaultPage: PageId;
  allowedPages: PageId[];
  icon: typeof Target;
}

const ROLE_CONFIGS: RoleConfig[] = [
  {
    id: "business_user",
    label: "Business User",
    shortLabel: "User",
    group: "Business user",
    description: "Campaign overview, budget simulator, priority tiers and call list",
    defaultPage: "overview",
    allowedPages: ["overview", "simulator", "customers"],
    icon: Target,
  },
  {
    id: "ds_dev",
    label: "Data Scientist / Dev",
    shortLabel: "DS / Dev",
    group: "Developer / DS",
    description: "Full workspace plus benchmarks, Optuna, calibration, fairness and methodology",
    defaultPage: "models",
    allowedPages: [
      "overview",
      "simulator",
      "customers",
      "models",
      "calibration",
      "fairness",
      "methodology",
    ],
    icon: Code2,
  },
];

const WORKSPACE_ITEMS: NavItem[] = [
  {
    id: "overview",
    label: "Campaign overview",
    shortLabel: "Overview",
    subtitle: "Decision brief and expected return",
    section: "workspace",
    icon: LayoutDashboard,
  },
  {
    id: "simulator",
    label: "Campaign simulator",
    shortLabel: "Simulator",
    subtitle: "Budget, capacity and scenarios",
    section: "workspace",
    icon: SlidersHorizontal,
  },
  {
    id: "customers",
    label: "Call list explorer",
    shortLabel: "Call list",
    subtitle: "Prioritized list and CSV export",
    section: "workspace",
    icon: Users,
  },
];

const GOVERNANCE_ITEMS: NavItem[] = [
  {
    id: "models",
    label: "Model performance",
    shortLabel: "Models",
    subtitle: "6-model benchmark and Optuna",
    section: "governance",
    icon: BarChart3,
  },
  {
    id: "calibration",
    label: "Probability reliability",
    shortLabel: "Reliability",
    subtitle: "Calibration, CI and multi-seed",
    section: "governance",
    icon: Activity,
  },
  {
    id: "fairness",
    label: "Responsible modeling",
    shortLabel: "Fairness",
    subtitle: "Subgroup metrics and disparity",
    section: "governance",
    icon: Scale,
  },
  {
    id: "methodology",
    label: "Research & methodology",
    shortLabel: "Methodology",
    subtitle: "Provenance, policy and caveats",
    section: "governance",
    icon: BookOpen,
  },
];

const ALL_NAV_ITEMS: NavItem[] = [...WORKSPACE_ITEMS, ...GOVERNANCE_ITEMS];

export default function App() {
  const [role, setRole] = useState<UserRole>("business_user");
  const [page, setPage] = useState<PageId>("overview");
  const [experiment, setExperiment] = useState<ExperimentName>("experiment_b");
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [tierFilter, setTierFilter] = useState<string>("all");
  const [apiStatus, setApiStatus] = useState<"checking" | "online" | "waking" | "offline">(
    "checking"
  );
  const [wakeProgress, setWakeProgress] = useState<{ attempt: number; max: number } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [plan, setPlan] = useState<CampaignPlan>({
    mode: "top_k_capacity",
    threshold: 0.2,
    maxCapacity: 1000,
    costPerCall: 5,
    netValuePerSub: 100,
    callsPerAgentDay: 40,
  });

  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const wakingRef = useRef(false);

  const handleActivateApi = async () => {
    if (wakingRef.current) return;
    wakingRef.current = true;
    setApiStatus("waking");
    const ok = await api.wakeUpApi((attempt, max) => {
      setWakeProgress({ attempt, max });
    });
    wakingRef.current = false;
    setWakeProgress(null);
    if (ok) {
      setApiStatus("online");
      setRefreshKey((k) => k + 1);
    } else {
      setApiStatus("offline");
    }
  };

  useEffect(() => {
    let active = true;
    api
      .getHealth(5000)
      .then(() => {
        if (active) setApiStatus("online");
      })
      .catch(() => {
        if (active) setApiStatus("offline");
      });

    const onWakeEvent = () => {
      void handleActivateApi();
    };
    window.addEventListener("btc:wake-api", onWakeEvent);
    return () => {
      active = false;
      window.removeEventListener("btc:wake-api", onWakeEvent);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setProfileMenuOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const activeRole = ROLE_CONFIGS.find((r) => r.id === role) ?? ROLE_CONFIGS[0];
  const isDevRole = role === "ds_dev";
  const activeNav = ALL_NAV_ITEMS.find((item) => item.id === page) ?? ALL_NAV_ITEMS[0];

  const handleSelectRole = (nextRoleId: UserRole) => {
    const nextRole = ROLE_CONFIGS.find((r) => r.id === nextRoleId) ?? ROLE_CONFIGS[0];
    setRole(nextRoleId);
    setProfileMenuOpen(false);
    setPage(nextRole.defaultPage);
  };

  const handleOpenCallListWithTier = (tier: string) => {
    setTierFilter(tier);
    setPage("customers");
  };

  const renderPage = () => {
    switch (page) {
      case "overview":
        return (
          <OverviewPage
            experiment={experiment}
            plan={plan}
            role={role}
            onNavigate={setPage}
            onSelectTier={handleOpenCallListWithTier}
          />
        );
      case "models":
        return <ModelsPage experiment={experiment} />;
      case "calibration":
        return <CalibrationPage experiment={experiment} />;
      case "simulator":
        return (
          <SimulatorPage
            experiment={experiment}
            plan={plan}
            onUpdatePlan={setPlan}
            onApplyToCallList={() => {
              setTierFilter("all");
              setPage("customers");
            }}
          />
        );
      case "customers":
        return (
          <CustomersPage
            experiment={experiment}
            plan={plan}
            onUpdatePlan={setPlan}
            tierFilter={tierFilter}
            onChangeTierFilter={setTierFilter}
            onOpenSimulator={() => setPage("simulator")}
          />
        );
      case "fairness":
        return <FairnessPage experiment={experiment} />;
      case "methodology":
        return <MethodologyPage experiment={experiment} />;
    }
  };

  const renderVerticalDockItem = (item: NavItem) => {
    const Icon = item.icon;
    const active = page === item.id;
    return (
      <button
        key={item.id}
        type="button"
        aria-label={item.label}
        onClick={() => setPage(item.id)}
        className={`group relative inline-flex h-10 w-10 items-center justify-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-[#0f6b5c] ${
          active
            ? "bg-[#0f6b5c] text-white"
            : "text-[#4b5563] hover:bg-[#f2f2ef] hover:text-[#111820]"
        }`}
      >
        <Icon className="h-4 w-4 shrink-0" strokeWidth={1.7} />
        <span className="pointer-events-none absolute left-full ml-3 whitespace-nowrap rounded-lg bg-[#111820] px-2.5 py-1 text-[11px] font-medium text-white opacity-0 shadow-sm transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100">
          {item.shortLabel}
        </span>
      </button>
    );
  };

  const renderMobileDockItem = (item: NavItem) => {
    const Icon = item.icon;
    const active = page === item.id;
    return (
      <button
        key={item.id}
        type="button"
        aria-label={item.label}
        title={item.label}
        onClick={() => setPage(item.id)}
        className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-xl px-3 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-[#0f6b5c] ${
          active
            ? "bg-[#0f6b5c] font-medium text-white"
            : "font-medium text-[#4b5563] hover:bg-[#f2f2ef] hover:text-[#111820]"
        }`}
      >
        <Icon className="h-4 w-4 shrink-0" strokeWidth={1.6} />
        <span className={active ? "inline whitespace-nowrap" : "hidden whitespace-nowrap sm:inline"}>
          {item.shortLabel}
        </span>
      </button>
    );
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#f6f6f4] text-[#111820]">
      {/* Quiet, Uncluttered Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#111820]/[0.08] bg-white">
        <div className="mx-auto flex h-14 max-w-[1360px] items-center justify-between gap-4 px-6">
          <button
            type="button"
            onClick={() => setPage(activeRole.defaultPage)}
            className="flex items-baseline gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-[#0f6b5c]"
          >
            <span className="text-[15px] font-semibold tracking-tight text-[#111820]">
              Before the Call
            </span>
            <span className="hidden text-xs text-[#737d8a] sm:inline">
              Campaign targeting workspace
            </span>
          </button>

          <div className="flex items-center gap-3">
            {/* Live API Status / Wake-Up Control */}
            {apiStatus === "online" ? (
              <span
                title="Backend API is reachable"
                className="inline-flex items-center gap-1.5 text-xs text-[#64707d]"
              >
                <span className="h-2 w-2 rounded-full bg-[#0f6b5c]" />
                <span className="hidden md:inline">API online</span>
              </span>
            ) : (
              <button
                type="button"
                disabled={apiStatus === "waking" || apiStatus === "checking"}
                onClick={() => void handleActivateApi()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#b45309]/30 bg-[#fffbeb] px-2.5 text-xs font-medium text-[#92400e] transition-colors hover:bg-[#fef3c7] disabled:opacity-70"
              >
                <Power className="h-3.5 w-3.5" strokeWidth={1.7} />
                {apiStatus === "waking" && wakeProgress
                  ? `Activating (${wakeProgress.attempt}/${wakeProgress.max})...`
                  : apiStatus === "checking"
                    ? "Checking..."
                    : "Activate API"}
              </button>
            )}

            {/* Scoring Mode / Experiment Switcher */}
            <div className="hidden rounded-lg border border-[#111820]/[0.1] bg-[#f6f6f4] p-0.5 text-xs sm:inline-flex">
              <button
                type="button"
                onClick={() => setExperiment("experiment_a")}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  experiment === "experiment_a"
                    ? "bg-white text-[#111820] shadow-[0_1px_2px_rgba(17,24,32,0.06)]"
                    : "text-[#64707d] hover:text-[#111820]"
                }`}
              >
                {isDevRole ? "Exp A: Strict pre-campaign" : "Profile only"}
              </button>
              <button
                type="button"
                onClick={() => setExperiment("experiment_b")}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  experiment === "experiment_b"
                    ? "bg-white text-[#111820] shadow-[0_1px_2px_rgba(17,24,32,0.06)]"
                    : "text-[#64707d] hover:text-[#111820]"
                }`}
              >
                {isDevRole ? "Exp B: Pre-contact context" : "With contact schedule"}
              </button>
            </div>

            {/* Profile / Persona Switcher */}
            <div className="relative" ref={profileMenuRef}>
              <button
                type="button"
                onClick={() => setProfileMenuOpen((open) => !open)}
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                className="inline-flex h-8 items-center gap-2 rounded-lg border border-[#111820]/[0.12] bg-white px-2.5 text-xs font-medium text-[#111820] transition-colors hover:bg-[#f6f6f4] focus-visible:outline-2 focus-visible:outline-[#0f6b5c]"
              >
                <UserCircle2 className="h-4 w-4 text-[#0f6b5c]" strokeWidth={1.6} />
                <span>{activeRole.shortLabel}</span>
                <ChevronDown className="h-3.5 w-3.5 text-[#737d8a]" strokeWidth={1.6} />
              </button>

              {profileMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-76 rounded-xl border border-[#111820]/[0.1] bg-white p-2 shadow-[0_8px_24px_rgba(17,24,32,0.08)]"
                >
                  <div className="border-b border-[#111820]/[0.08] px-2.5 py-2">
                    <p className="text-xs font-semibold text-[#111820]">Switch view profile</p>
                    <p className="mt-0.5 text-[11px] text-[#737d8a]">
                      Adjusts navigation and controls for the selected role
                    </p>
                  </div>

                  {(["Business user", "Developer / DS"] as const).map((groupLabel) => (
                    <div key={groupLabel} className="mt-2">
                      <p className="px-2.5 pb-1 text-[11px] font-medium text-[#737d8a]">
                        {groupLabel}
                      </p>
                      <div className="space-y-0.5">
                        {ROLE_CONFIGS.filter((r) => r.group === groupLabel).map((r) => {
                          const RoleIcon = r.icon;
                          const selected = r.id === role;
                          return (
                            <button
                              key={r.id}
                              type="button"
                              role="menuitem"
                              onClick={() => handleSelectRole(r.id)}
                              className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                                selected ? "bg-[#0f6b5c]/[0.06]" : "hover:bg-[#f6f6f4]"
                              }`}
                            >
                              <RoleIcon
                                className={`mt-0.5 h-4 w-4 shrink-0 ${
                                  selected ? "text-[#0f6b5c]" : "text-[#64707d]"
                                }`}
                                strokeWidth={1.6}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-[#111820]">
                                    {r.label}
                                  </span>
                                  {selected && (
                                    <Check className="h-3.5 w-3.5 text-[#0f6b5c]" strokeWidth={1.8} />
                                  )}
                                </div>
                                <p className="mt-0.5 text-[11px] leading-snug text-[#64707d]">
                                  {r.description}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Canvas (left clearance for vertical dock on desktop, bottom clearance on mobile) */}
      <main className="mx-auto w-full max-w-[1360px] flex-1 px-6 pt-6 pb-24 lg:pb-10 lg:pl-24">
        {(apiStatus === "offline" || apiStatus === "waking") && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#b45309]/25 bg-[#fffbeb] px-5 py-3.5 text-xs text-[#78350f]">
            <div>
              <p className="font-semibold text-[#92400e]">
                {apiStatus === "waking"
                  ? "Waking backend API server..."
                  : "Backend API is currently idle or offline"}
              </p>
              <p className="mt-0.5 text-[#92400e]/90">
                {apiStatus === "waking" && wakeProgress
                  ? `Checking /api/health (attempt ${wakeProgress.attempt} of ${wakeProgress.max}). Render free tier usually takes 30 to 50 seconds to wake.`
                  : "Free-tier hosting sleeps after inactivity. Click Activate API to wake the service and refresh data automatically."}
              </p>
            </div>
            <button
              type="button"
              disabled={apiStatus === "waking"}
              onClick={() => void handleActivateApi()}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[#0f6b5c] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#0c564a] disabled:opacity-60"
            >
              <Power className="h-3.5 w-3.5" strokeWidth={1.7} />
              {apiStatus === "waking" ? "Activating..." : "Activate API"}
            </button>
          </div>
        )}

        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-[#111820]">
              {activeNav.label}
            </h1>
            <p className="text-xs text-[#737d8a]">{activeNav.subtitle}</p>
          </div>
          <span className="text-xs text-[#737d8a]">
            UCI Bank Marketing dataset (CC BY 4.0)
          </span>
        </div>

        <div key={`${page}-${refreshKey}`}>{renderPage()}</div>
      </main>

      {/* Floating Vertical Left Dock (Desktop) */}
      <nav
        aria-label="Workspace navigation dock"
        className="fixed top-1/2 left-4 z-40 hidden -translate-y-1/2 lg:block"
      >
        <div className="flex flex-col items-center gap-1 rounded-2xl border border-[#111820]/[0.12] bg-white/95 p-1.5 shadow-[0_10px_30px_rgba(17,24,32,0.10)] backdrop-blur-sm">
          {WORKSPACE_ITEMS.map(renderVerticalDockItem)}
          {isDevRole && (
            <>
              <span className="my-1 h-px w-6 bg-[#111820]/[0.12]" />
              {GOVERNANCE_ITEMS.map(renderVerticalDockItem)}
            </>
          )}
        </div>
      </nav>

      {/* Floating Bottom Dock (Mobile / Tablet) */}
      <nav
        aria-label="Mobile navigation dock"
        className="fixed bottom-4 left-1/2 z-40 max-w-[calc(100vw-2rem)] -translate-x-1/2 lg:hidden"
      >
        <div className="flex items-center gap-1 overflow-x-auto rounded-2xl border border-[#111820]/[0.12] bg-white/95 p-1.5 shadow-[0_10px_30px_rgba(17,24,32,0.10)] backdrop-blur-sm">
          {WORKSPACE_ITEMS.map(renderMobileDockItem)}
          {isDevRole && (
            <>
              <span className="mx-1 h-5 w-px shrink-0 bg-[#111820]/[0.12]" />
              {GOVERNANCE_ITEMS.map(renderMobileDockItem)}
            </>
          )}
        </div>
      </nav>
    </div>
  );
}
