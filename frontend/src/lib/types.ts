export type AgentName = "manager" | "research" | "product" | "developer" | "qa";
export type AgentStatus = "pending" | "running" | "retrying" | "succeeded" | "failed" | "cancelled" | "skipped";
export type RunStatus = "queued" | "running" | "cancelling" | "succeeded" | "failed" | "cancelled";
export type Mode = "live" | "mock";

export interface ApiError {
  code: string;
  message: string;
  retryable: boolean;
  details: Record<string, unknown>;
  request_id: string;
}
export interface ProjectInput {
  name: string;
  idea: string;
}
export interface AgentExecution {
  agent: AgentName;
  status: AgentStatus;
  attempt: number;
  started_at: string | null;
  finished_at: string | null;
  message?: string | null;
  error: ApiError | null;
}
export type ArtifactType = "research_report" | "business_strategy" | "product_requirements" | "design_spec" | "source_archive" | "development_log" | "qa_report";
export interface Artifact {
  id: string;
  project_id: string;
  run_id: string;
  type: ArtifactType;
  name: string;
  media_type: string;
  size_bytes: number;
  created_at: string;
  provider: string;
  mode: Mode;
  download_path: string;
}
export interface Run {
  id: string;
  project_id: string;
  status: RunStatus;
  created_at: string;
  updated_at: string;
  started_at: string | null;
  finished_at: string | null;
  progress_percent: number | null;
  cancel_requested: boolean;
  agents: AgentExecution[];
  artifacts: Artifact[];
  error: ApiError | null;
}
export interface Project extends ProjectInput {
  id: string;
  created_at: string;
  updated_at: string;
  latest_run: Run | null;
}
export interface Preview {
  status: "pending" | "available" | "unavailable" | "expired";
  url: string | null;
  expires_at: string | null;
  provider: string | null;
  mode: Mode;
  port: number | null;
  reason: string | null;
}
export interface LogEntry {
  agent: AgentName;
  attempt: number;
  stream: "stdout" | "stderr" | "system";
  text: string;
  provider: string;
  mode: Mode;
}
type EventData = {
  "run.status": { status: RunStatus; progress_percent: number | null; error?: ApiError | null };
  "agent.status": { agent: AgentName; status: AgentStatus; attempt: number; message?: string; error?: ApiError | null };
  "run.progress": { progress_percent: number; message?: string };
  "log.appended": LogEntry;
  "artifact.created": Artifact;
  "preview.updated": Preview;
  "run.error": ApiError;
};
export type EventType = keyof EventData;
export type ProgressEvent = {
  [K in EventType]: {
    sequence: number;
    type: K;
    project_id: string;
    run_id: string;
    timestamp: string;
    data: EventData[K];
  }
}[EventType];
