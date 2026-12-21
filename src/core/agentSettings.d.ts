export type AgentApi = 'openai-completions' | 'anthropic-messages';
export type AgentThinking = 'off' | 'low' | 'medium' | 'high';

export interface AgentProviderMeta {
  id: string;
  label: string;
  api: AgentApi;
  baseUrl: string;
  modelHint: string;
  needKey: boolean;
  models: string[];
}

export interface AgentSettings {
  enabled: boolean;
  provider: string;
  baseUrl: string;
  model: string;
  apiKey: string;
  thinking: AgentThinking;
}

export interface AgentFieldErrors {
  agentBaseUrl?: string;
  agentModel?: string;
  agentKey?: string;
}

export interface AgentValidationResult {
  ok: boolean;
  errors: AgentFieldErrors;
}

export interface AgentProbeResult {
  ok: boolean;
  skipped?: boolean;
  latencyMs?: number;
  endpoint?: string;
  models?: string[] | null;
  modelAvailable?: boolean | null;
  error?: string;
  fieldErrors?: AgentFieldErrors;
}

export const AGENT_STORAGE_KEY: string;
export const AGENT_PROVIDERS: AgentProviderMeta[];
export const AGENT_THINKING: { id: AgentThinking; label: string }[];
export const DEFAULT_AGENT_SETTINGS: AgentSettings;

export function agentProvider(provider: string): AgentProviderMeta;
export function agentProviderLabel(provider: string): string;
export function normalizeAgentSettings(raw: unknown): AgentSettings;
export function validateAgentSettings(raw: unknown): AgentValidationResult;
export function loadAgentSettings(storage?: Storage | null): AgentSettings;
export function saveAgentSettings(raw: unknown, storage?: Storage | null): AgentSettings;
export function agentModelsUrl(settings: AgentSettings): string;
export function agentAuthHeaders(settings: AgentSettings): Record<string, string>;
export function probeAgentModel(
  raw: unknown,
  options?: { fetchImpl?: typeof fetch; timeoutMs?: number }
): Promise<AgentProbeResult>;
