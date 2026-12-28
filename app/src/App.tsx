import {
  Activity,
  BarChart3,
  BookOpen,
  Check,
  ChevronDown,
  Code2,
  Headphones,
  LayoutDashboard,
  Menu,
  Scale,
  SlidersHorizontal,
  Target,
  UserCircle2,
  Users,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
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
  subtitle: string;
  section: "workspace" | "governance";
  icon: typeof LayoutDashboard;
}

interface RoleConfig {
  id: UserRole;
  label: string;
  shortLabel: string;
  group: "Business User" | "Developer / DS";
  description: string;
  defaultPage: PageId;
  allowedPages: PageId[];
  icon: typeof Target;
}

const ROLE_CONFIGS: RoleConfig[] = [
  {
    id: "campaign_manager",
    label: "Campaign Manager",
    shortLabel: "Campaign Mgr",
    group: "Business User",
    description: "Budget planning, call capacity, priority tiers & call list",
    defaultPage: "overview",
    allowedPages: ["overview", "simulator", "customers"],
    icon: Target,
  },
  {
    id: "telemarketing_lead",
    label: "Telemarketing Lead",
    shortLabel: "Telemarketing",
    group: "Business User",
    description: "Daily prioritized call queue, pre-call brief & CSV export",
    defaultPage: "customers",
    allowedPages: ["customers", "overview"],
    icon: Headphones,
  },
  {
    id: "ds_dev",
    label: "Data Scientist / Dev",
    shortLabel: "DS / Dev",
    group: "Developer / DS",
    description: "Full workspace + benchmarks, Optuna, calibration, fairness & methodology",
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

const NAV_SECTIONS: Array<{
  key: "workspace" | "governance";
  heading: string;
  audience: string;
  items: NavItem[];
}> = [
  {
    key: "workspace",
    heading: "Decision Workspace",
    audience: "Campaign & Telemarketing Teams",
    items: [
      {
        id: "overview",
        label: "Campaign Overview",
        subtitle: "Decision brief & expected return",
        section: "workspace",
        icon: LayoutDashboard,
      },
      {
        id: "simulator",
        label: "Campaign Simulator",
        subtitle: "Budget, call capacity & scenarios",
        section: "workspace",
        icon: SlidersHorizontal,
      },
      {
        id: "customers",
        label: "Call List Explorer",
        subtitle: "Prioritized call list & CSV export",
        section: "workspace",
        icon: Users,
      },
    ],
  },
  {
    key: "governance",
    heading: "Model Governance",
    audience: "DS, Risk & Compliance Review",
    items: [
      {
        id: "models",
        label: "Model Performance",
        subtitle: "6-model benchmark & Optuna",
        section: "governance",
        icon: BarChart3,
      },
      {
        id: "calibration",
        label: "Probability Reliability",
        subtitle: "Calibration, CI & multi-seed",
        section: "governance",
        icon: Activity,
      },
      {
        id: "fairness",
        label: "Responsible Modeling",
        subtitle: "Subgroup metrics & disparity",
        section: "governance",
        icon: Scale,
      },
      {
        id: "methodology",
        label: "Research & Methodology",
        subtitle: "Provenance, policy & caveats",
        section: "governance",
        icon: BookOpen,
      },
    ],
  },
];

const ALL_NAV_ITEMS: NavItem[] = NAV_SECTIONS.flatMap((s) => s.items);

export default function App() {
  const [role, setRole] = useState<UserRole>("campaign_manager");
  const [page, setPage] = useState<PageId>("overview");
  const [experiment, setExperiment] = useState<ExperimentName>("experiment_b");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [tierFilter, setTierFilter] = useState<string>("all");
  const [plan, setPlan] = useState<CampaignPlan>({
    mode: "top_k_capacity",
    threshold: 0.2,
    maxCapacity: 1000,
    costPerCall: 5,
    netValuePerSub: 100,
    callsPerAgentDay: 40,
  });

  const profileMenuRef = useRef<HTMLDivElement | null>(null);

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

  const visibleSections = NAV_SECTIONS.map((sec) => ({
    ...sec,
    items: sec.items.filter((item) => activeRole.allowedPages.includes(item.id)),
  })).filter((sec) => sec.items.length > 0);

  const activeNav = ALL_NAV_ITEMS.find((item) => item.id === page) ?? ALL_NAV_ITEMS[0];

  const handleSelectRole = (nextRoleId: UserRole) => {
    const nextRole = ROLE_CONFIGS.find((r) => r.id === nextRoleId) ?? ROLE_CONFIGS[0];
    setRole(nextRoleId);
    setProfileMenuOpen(false);
    // Navigate to that role's primary landing page when switching persona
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
            onOpenSimulator={() => {
              if (activeRole.allowedPages.includes("simulator")) {
                setPage("simulator");
              } else {
                setRole("campaign_manager");
                setPage("simulator");
              }
            }}
          />
        );
      case "fairness":
        return <FairnessPage experiment={experiment} />;
      case "methodology":
        return <MethodologyPage experiment={experiment} />;
    }
  };

  const renderNavSections = (onSelect?: () => void) => (
    <nav className="flex-1 space-y-5 overflow-y-auto p-3">
      {visibleSections.map((group) => (
        <div key={group.key}>
          <div className="mb-1.5 px-3">
            <p className="text-[10px] font-semibold tracking-wider text-[#5b6572] uppercase">
              {group.heading}
            </p>
            <p className="text-[10px] text-[#8a94a2]">{group.audience}</p>
          </div>
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = page === item.id;
              const activeStyle =
                group.key === "workspace"
                  ? "bg-[#0f766e]/10 text-[#0f766e]"
                  : "bg-[#1d4ed8]/10 text-[#1d4ed8]";
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setPage(item.id);
                    onSelect?.();
                  }}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors ${
                    active ? activeStyle : "text-[#334155] hover:bg-[#f8f7f4]"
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
          </div>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[#f8f7f4] text-[#14191f]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-68 shrink-0 flex-col border-r border-[#e6e4de] bg-white lg:flex">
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

        {renderNavSections()}

        <div className="border-t border-[#e6e4de] p-4 text-[11px] text-[#64748b]">
          <p className="font-medium text-[#334155]">Viewing as: {activeRole.label}</p>
          <p className="mt-0.5">Switch role from the profile icon in the top-right header.</p>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/30"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-68 flex-col bg-white shadow-xl">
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
            {renderNavSections(() => setMobileMenuOpen(false))}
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
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold tracking-tight text-[#14191f]">
                  {activeNav.label}
                </h2>
                <span
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                    activeNav.section === "workspace"
                      ? "bg-[#0f766e]/10 text-[#0f766e]"
                      : "bg-[#1d4ed8]/10 text-[#1d4ed8]"
                  }`}
                >
                  {activeNav.section === "workspace" ? "Decision Workspace" : "Model Governance"}
                </span>
              </div>
              <p className="text-xs text-[#5b6572]">{activeNav.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Scoring Mode / Experiment Switcher */}
            <div className="flex items-center gap-2">
              <span className="hidden text-xs font-medium text-[#5b6572] xl:inline">
                {isDevRole ? "Feature Policy:" : "Scoring Mode:"}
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
                  {isDevRole ? "Exp A: Strict Pre-Campaign" : "Customer Profile Only"}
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
                  {isDevRole ? "Exp B: Pre-Contact Context" : "With Contact Schedule"}
                </button>
              </div>
            </div>

            {/* Profile / Persona Switcher */}
            <div className="relative" ref={profileMenuRef}>
              <button
                type="button"
                onClick={() => setProfileMenuOpen((open) => !open)}
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-2 rounded-lg border border-[#d6d3cb] bg-white px-2.5 py-1.5 text-xs font-medium text-[#14191f] hover:bg-[#f8f7f4]"
              >
                <UserCircle2
                  className={`h-4 w-4 ${isDevRole ? "text-[#1d4ed8]" : "text-[#0f766e]"}`}
                />
                <span className="hidden sm:inline">{activeRole.shortLabel}</span>
                <ChevronDown className="h-3.5 w-3.5 text-[#64748b]" />
              </button>

              {profileMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-76 rounded-xl border border-[#e6e4de] bg-white p-2 shadow-lg"
                >
                  <div className="border-b border-[#f1f0eb] px-2.5 py-2">
                    <p className="text-[11px] font-semibold tracking-wider text-[#5b6572] uppercase">
                      Switch View Profile
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#64748b]">
                      Tailors navigation and controls to the selected role
                    </p>
                  </div>

                  {(["Business User", "Developer / DS"] as const).map((groupLabel) => (
                    <div key={groupLabel} className="mt-2">
                      <p className="px-2.5 pb-1 text-[10px] font-semibold tracking-wider text-[#8a94a2] uppercase">
                        {groupLabel}
                      </p>
                      <div className="space-y-1">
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
                                selected ? "bg-[#f8f7f4]" : "hover:bg-[#faf9f6]"
                              }`}
                            >
                              <RoleIcon
                                className={`mt-0.5 h-4 w-4 shrink-0 ${
                                  r.id === "ds_dev" ? "text-[#1d4ed8]" : "text-[#0f766e]"
                                }`}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-[#14191f]">
                                    {r.label}
                                  </span>
                                  {selected && <Check className="h-3.5 w-3.5 text-[#0f766e]" />}
                                </div>
                                <p className="mt-0.5 text-[11px] leading-snug text-[#5b6572]">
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
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-5 lg:p-6">{renderPage()}</main>
      </div>
    </div>
  );
}
