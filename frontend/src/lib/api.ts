import type { ApiError, Artifact, Preview, Project, ProjectInput, Run } from "./types";

const DEFAULT_API_BASE_URL = "http://localhost:8000";

export function apiOrigin(): URL {
  const baseUrl = new URL(process.env.NEXT_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL);
  if (!["http:", "https:"].includes(baseUrl.protocol) || baseUrl.username ||
    baseUrl.password || baseUrl.pathname !== "/" || baseUrl.search || baseUrl.hash) {
    throw new Error("Invalid backend origin");
  }
  return baseUrl;
}

export class ApiRequestError extends Error {
  constructor(readonly status: number, readonly detail: ApiError | null) {
    super(detail?.message || `Request failed (${status})`);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set("Content-Type", "application/json");
  const response = await fetch(new URL(path, apiOrigin()), { ...init, headers, cache: "no-store" });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiRequestError(response.status, body?.error ?? null);
  }
  return response.json() as Promise<T>;
}

export function runPath(projectId: string, runId: string) {
  return `/api/v1/projects/${encodeURIComponent(projectId)}/runs/${encodeURIComponent(runId)}`;
}

/** Live client for the shared API contract. Demo mode never invokes these routes. */
export const projectApi = {
  create: (input: ProjectInput, signal?: AbortSignal) =>
    request<Project>("/api/v1/projects", { method: "POST", body: JSON.stringify(input), signal }),
  get: (id: string, signal?: AbortSignal) =>
    request<Project>(`/api/v1/projects/${encodeURIComponent(id)}`, { signal }),
  start: (id: string, key: string, signal?: AbortSignal) =>
    request<Run>(`/api/v1/projects/${encodeURIComponent(id)}/runs`, {
      method: "POST", body: "{}", headers: { "Idempotency-Key": key }, signal,
    }),
  getRun: (projectId: string, runId: string, signal?: AbortSignal) =>
    request<Run>(runPath(projectId, runId), { signal }),
  cancel: (projectId: string, runId: string, signal?: AbortSignal) =>
    request<Run>(`${runPath(projectId, runId)}/cancel`, { method: "POST", signal }),
  artifacts: (projectId: string, runId: string, signal?: AbortSignal) =>
    request<{ items: Artifact[] }>(`${runPath(projectId, runId)}/artifacts`, { signal }),
  preview: (projectId: string, runId: string, signal?: AbortSignal) =>
    request<Preview>(`${runPath(projectId, runId)}/preview`, { signal }),
};

export async function checkBackend(signal: AbortSignal): Promise<void> {
  const health = await request<unknown>("/health", { signal });
  if (typeof health !== "object" || health === null || !("status" in health) ||
      health.status !== "ok" || !("service" in health) || health.service !== "startupos-api") {
    throw new Error("Unexpected health response");
  }
}

export async function fetchArtifact(artifact: Artifact, signal?: AbortSignal): Promise<Blob> {
  if (typeof artifact.download_path !== "string" || !artifact.download_path) {
    throw new Error("This artifact does not have a download path.");
  }
  const origin = apiOrigin();
  const url = new URL(artifact.download_path, origin);
  if (url.origin !== origin.origin || url.username || url.password ||
      !url.pathname.startsWith("/api/v1/projects/")) {
    throw new Error("Invalid artifact download path.");
  }
  const response = await fetch(url, { signal, cache: "no-store" });
  if (!response.ok) throw new Error(`Artifact download failed (${response.status}).`);
  const maxBytes = 2 * 1024 * 1024;
  if (Number(response.headers.get("Content-Length")) > maxBytes) throw new Error("Artifact is too large.");
  const blob = await response.blob();
  if (blob.size > maxBytes) throw new Error("Artifact is too large.");
  return blob;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) return error.message;
  if (error instanceof TypeError) return "Could not connect to StartupOS API. Check that the backend is running.";
  return error instanceof Error ? error.message : "Unexpected error.";
}
