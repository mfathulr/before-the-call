import type {
  CalibrationResponse,
  CustomersResponse,
  ExperimentName,
  FairnessResponse,
  MethodologyResponse,
  ModelsResponse,
  OverviewResponse,
  SimulationRequest,
  SimulationResponse,
  TargetingMode,
} from "../types/api";

export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => res.statusText);
    throw new Error(`API ${res.status}: ${detail}`);
  }
  return (await res.json()) as T;
}

export interface HealthResponse {
  status: string;
  project: string;
  version: string;
  dataset: string;
  split: string;
  scored_population: number;
}

export const api = {
  getHealth: async (timeoutMs = 8000): Promise<HealthResponse> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetchJson<HealthResponse>("/api/health", {
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  },

  wakeUpApi: async (
    onProgress?: (attempt: number, maxAttempts: number) => void,
    maxAttempts = 10,
    delayMs = 5000
  ): Promise<boolean> => {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      onProgress?.(attempt, maxAttempts);
      try {
        const res = await api.getHealth(10000);
        if (res.status === "ok") return true;
      } catch {
        // Ignore transient network / cold-start errors while waking
      }
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
    return false;
  },

  getOverview: (experiment: ExperimentName) =>
    fetchJson<OverviewResponse>(`/api/overview?experiment=${experiment}`),

  getModels: (experiment: ExperimentName) =>
    fetchJson<ModelsResponse>(`/api/models?experiment=${experiment}`),

  getCalibration: (experiment: ExperimentName) =>
    fetchJson<CalibrationResponse>(`/api/calibration?experiment=${experiment}`),

  simulate: (payload: SimulationRequest) =>
    fetchJson<SimulationResponse>("/api/simulate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getCustomers: (params: {
    experiment: ExperimentName;
    mode: TargetingMode;
    threshold: number;
    max_capacity: number;
    search?: string;
    job?: string;
    age_group?: string;
    housing?: string;
    poutcome?: string;
    tier?: string;
    selected_only?: boolean;
    sort_by?: string;
    sort_dir?: string;
    page?: number;
    page_size?: number;
  }) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== "" && v !== "all") {
        qs.set(k, String(v));
      }
    });
    return fetchJson<CustomersResponse>(`/api/customers?${qs.toString()}`);
  },

  getCustomersExportUrl: (params: {
    experiment: ExperimentName;
    mode: TargetingMode;
    threshold: number;
    max_capacity: number;
    search?: string;
    job?: string;
    age_group?: string;
    housing?: string;
    poutcome?: string;
    tier?: string;
    selected_only?: boolean;
  }) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== "" && v !== "all") {
        qs.set(k, String(v));
      }
    });
    return `${API_BASE_URL}/api/customers/export?${qs.toString()}`;
  },

  getFairness: (experiment: ExperimentName) =>
    fetchJson<FairnessResponse>(`/api/fairness?experiment=${experiment}`),

  getMethodology: (experiment: ExperimentName) =>
    fetchJson<MethodologyResponse>(`/api/methodology?experiment=${experiment}`),
};
