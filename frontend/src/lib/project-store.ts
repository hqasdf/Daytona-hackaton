"use client";

import { useSyncExternalStore } from "react";
import { applyRunEvent, subscribeRunEvents } from "./events";
import { errorMessage, fetchArtifact, projectApi } from "./api";
import { readArtifact, type LoadedArtifact } from "./artifacts";
import { createDemoFrame, demoProject, demoSteps, emptyPreview, makeRun } from "./mock-fixtures";
import type { Artifact, Mode, Preview, ProgressEvent, Project, ProjectInput, Run } from "./types";

export interface WorkspaceProject {
  mode: Mode;
  loadedArtifacts: Record<string, LoadedArtifact>;
  project: Project;
  events: ProgressEvent[];
  preview: Preview;
  nextStep: number;
}
interface ProjectState {
  version: 1;
  selected: WorkspaceProject;
  playing: boolean;
  pendingAction: boolean;
  connection: "idle" | "connecting" | "connected" | "reconnecting" | "closed";
  error: string | null;
}

function applyFrame(entry: WorkspaceProject): WorkspaceProject {
  const run = entry.project.latest_run;
  if (!run || entry.nextStep >= demoSteps) return entry;
  const frame = createDemoFrame(run, entry.nextStep, entry.events.at(-1)?.sequence ?? 0);
  let preview = entry.preview;
  let updatedRun = run;
  for (const event of frame) {
    updatedRun = applyRunEvent(updatedRun, event);
    if (event.type === "preview.updated") preview = event.data;
  }
  return {
    ...entry, nextStep: entry.nextStep + 1, preview,
    events: [...entry.events, ...frame],
    project: { ...entry.project, updated_at: updatedRun.updated_at, latest_run: updatedRun },
  };
}

function initialState(): ProjectState {
  let entry: WorkspaceProject = {
    mode: "mock", loadedArtifacts: {},
    project: { ...demoProject, latest_run: makeRun(demoProject.id, "demo-run-fieldwork", demoProject.created_at) },
    events: [], preview: emptyPreview, nextStep: 0,
  };
  for (let i = 0; i < 4; i++) entry = applyFrame(entry);
  return { version: 1, selected: entry, playing: false, pendingAction: false, connection: "idle", error: null };
}
const serverState = initialState();
let state = serverState;
let timer: ReturnType<typeof setInterval> | null = null;
let closeStream: (() => void) | null = null;
let liveEpoch = 0;
let pendingKey: string | null = null;
let refreshing = false;

const livePreview: Preview = {
  status: "unavailable", url: null, expires_at: null, provider: null, mode: "live",
  port: null, reason: "No generated application is available yet.",
};
function terminal(run: Run | null) {
  return !!run && ["succeeded", "failed", "cancelled"].includes(run.status);
}
function normalizeRun(run: Run): Run {
  return { ...run, agents: Array.isArray(run.agents) ? run.agents : [],
    artifacts: Array.isArray(run.artifacts) ? run.artifacts.filter(a => a && typeof a.id === "string") : [] };
}
function stopLive() {
  closeStream?.();
  closeStream = null;
  liveEpoch++;
  refreshing = false;
  pendingKey = null;
}
const listeners = new Set<() => void>();

function getSnapshot() { return state; }
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function publish(next: ProjectState) {
  state = next;
  listeners.forEach((listener) => listener());
}
function stopTimer() {
  if (timer !== null) clearInterval(timer);
  timer = null;
}
function updateSelected(updater: (entry: WorkspaceProject) => WorkspaceProject, playing = state.playing) {
  publish({ ...state, playing, selected: updater(state.selected) });
}
/** Explicit choice; live errors never trigger demo substitution. */
export async function createProject(input: ProjectInput, mode: Mode = "mock") {
  const timestamp = new Date().toISOString();
  const project: Project = mode === "live"
    ? await projectApi.create(input)
    : { ...input, id: `demo-${crypto.randomUUID()}`, created_at: timestamp, updated_at: timestamp, latest_run: null };
  stopTimer();
  stopLive();
  publish({ ...state, playing: false, pendingAction: false, connection: "idle", error: null,
    selected: { mode, loadedArtifacts: {}, project, events: [], preview: mode === "live" ? livePreview : emptyPreview, nextStep: 0 },
  });
  return project;
}

export function openDemoProject() {
  stopTimer();
  stopLive();
  publish(initialState());
}

function currentLive(epoch: number, projectId: string, runId: string) {
  return epoch === liveEpoch && state.selected.mode === "live" &&
    state.selected.project.id === projectId && state.selected.project.latest_run?.id === runId;
}

async function loadArtifact(artifact: Artifact, epoch: number) {
  const projectId = state.selected.project.id;
  const runId = state.selected.project.latest_run?.id;
  if (!runId || !currentLive(epoch, projectId, runId) || !artifact.id ||
      state.selected.loadedArtifacts[artifact.id]) return;
  updateSelected(entry => ({ ...entry, loadedArtifacts: { ...entry.loadedArtifacts, [artifact.id]: { status: "loading" } } }));
  let loaded: LoadedArtifact;
  let blob: Blob | undefined;
  try {
    blob = await fetchArtifact(artifact);
    loaded = await readArtifact(artifact, blob);
  } catch (error) {
    loaded = { status: "error", blob, error: errorMessage(error) };
  }
  if (currentLive(epoch, projectId, runId)) {
    updateSelected(entry => ({ ...entry, loadedArtifacts: { ...entry.loadedArtifacts, [artifact.id]: loaded } }));
  }
}

export function retryArtifact(artifact: Artifact) {
  if (state.selected.mode !== "live") return;
  updateSelected(entry => {
    const loadedArtifacts = { ...entry.loadedArtifacts };
    delete loadedArtifacts[artifact.id];
    return { ...entry, loadedArtifacts };
  });
  void loadArtifact(artifact, liveEpoch);
}

async function refreshLive(epoch: number, projectId: string, runId: string) {
  if (!currentLive(epoch, projectId, runId) || refreshing) return;
  refreshing = true;
  try {
    const [result, preview] = await Promise.allSettled([
      projectApi.getRun(projectId, runId), projectApi.preview(projectId, runId),
    ]);
    if (!currentLive(epoch, projectId, runId)) return;
    if (result.status === "fulfilled") {
      const run = normalizeRun(result.value);
      const local = state.selected.project.latest_run;
      if (!local || Date.parse(run.updated_at) >= Date.parse(local.updated_at) || terminal(run)) {
        updateSelected(entry => ({
          ...entry, project: { ...entry.project, updated_at: run.updated_at, latest_run: run },
        }));
      }
      for (const artifact of run.artifacts) void loadArtifact(artifact, epoch);
      if (terminal(run)) {
        closeStream?.();
        closeStream = null;
        publish({ ...state, connection: "closed" });
      }
    } else {
      publish({ ...state, error: errorMessage(result.reason) });
    }
    if (preview.status === "fulfilled") updateSelected(entry => ({ ...entry, preview: preview.value }));
  } finally {
    if (epoch === liveEpoch) refreshing = false;
  }
}

function connectLiveRun(projectId: string, runId: string, runEpoch: number) {
  try {
    closeStream = subscribeRunEvents(projectId, runId, event => {
      if (!currentLive(runEpoch, projectId, runId)) return;
      if (state.selected.events.some(previous => previous.sequence === event.sequence)) return;
      updateSelected(selected => {
        const previous = selected.project.latest_run;
        if (!previous) return selected;
        const updated = applyRunEvent(previous, event);
        return { ...selected, events: [...selected.events, event], project: { ...selected.project, latest_run: updated },
          preview: event.type === "preview.updated" ? event.data : selected.preview };
      });
      if (event.type === "artifact.created") void loadArtifact(event.data, runEpoch);
      if (event.type === "run.status" && ["succeeded", "failed", "cancelled"].includes(event.data.status)) {
        closeStream?.();
        closeStream = null;
        publish({ ...state, connection: "closed" });
        void refreshLive(runEpoch, projectId, runId);
      }
    }, () => {
      if (!currentLive(runEpoch, projectId, runId)) return;
      publish({ ...state, connection: "reconnecting" });
      void refreshLive(runEpoch, projectId, runId);
    }, () => {
      if (currentLive(runEpoch, projectId, runId)) publish({ ...state, connection: "connected" });
    });
  } catch (error) {
    if (currentLive(runEpoch, projectId, runId)) {
      publish({ ...state, connection: "reconnecting", error: errorMessage(error) });
      void refreshLive(runEpoch, projectId, runId);
    }
  }
}

export async function restoreLiveProject(projectId: string) {
  if (state.selected.mode === "live" && state.selected.project.id === projectId) return;
  stopTimer();
  stopLive();
  const epoch = liveEpoch;
  publish({ ...state, pendingAction: true, playing: false, error: null, connection: "connecting" });
  try {
    const project = await projectApi.get(projectId);
    if (epoch !== liveEpoch) return;
    const run = project.latest_run ? normalizeRun(project.latest_run) : null;
    publish({ ...state, pendingAction: false, connection: run ? "connecting" : "idle",
      selected: { mode: "live", project: { ...project, latest_run: run }, loadedArtifacts: {}, events: [],
        preview: run ? { ...livePreview, status: "pending" } : livePreview, nextStep: 0 },
    });
    if (run) {
      for (const artifact of run.artifacts) void loadArtifact(artifact, epoch);
      connectLiveRun(projectId, run.id, epoch);
      // A terminal run will replay all events and then refresh its preview.
    }
  } catch (error) {
    if (epoch === liveEpoch) publish({ ...state, pendingAction: false, connection: "closed", error: errorMessage(error) });
  }
}

export async function startLive() {
  const entry = state.selected;
  if (entry.mode !== "live" || state.pendingAction || (entry.project.latest_run && !terminal(entry.project.latest_run))) return;
  const projectId = entry.project.id;
  const epoch = liveEpoch;
  pendingKey ||= crypto.randomUUID();
  publish({ ...state, pendingAction: true, error: null });
  try {
    const run = normalizeRun(await projectApi.start(projectId, pendingKey));
    if (epoch !== liveEpoch || state.selected.project.id !== projectId) return;
    // Subsequent explicit starts use new keys. A failed HTTP request reuses its key.
    pendingKey = null;
    closeStream?.();
    const runEpoch = ++liveEpoch;
    refreshing = false;
    publish({ ...state, pendingAction: false, connection: "connecting", error: null,
      selected: { ...state.selected, project: { ...state.selected.project, latest_run: run },
        events: [], loadedArtifacts: {}, preview: { ...livePreview, status: "pending", reason: "Waiting for generated application." },
      },
    });
    for (const artifact of run.artifacts) void loadArtifact(artifact, runEpoch);
    connectLiveRun(projectId, run.id, runEpoch);
  } catch (error) {
    if (epoch === liveEpoch) publish({ ...state, pendingAction: false, error: errorMessage(error) });
  }
}

export async function cancelLive() {
  const { selected } = state;
  const run = selected.project.latest_run;
  if (selected.mode !== "live" || !run || terminal(run) || state.pendingAction) return;
  const epoch = liveEpoch;
  publish({ ...state, pendingAction: true, error: null });
  try {
    const result = normalizeRun(await projectApi.cancel(selected.project.id, run.id));
    if (currentLive(epoch, selected.project.id, run.id)) {
      const local = state.selected.project.latest_run;
      if (!local || Date.parse(result.updated_at) >= Date.parse(local.updated_at)) {
        updateSelected(entry => ({ ...entry, project: { ...entry.project, latest_run: result } }));
      }
      if (terminal(result)) void refreshLive(epoch, selected.project.id, run.id);
      publish({ ...state, pendingAction: false });
    }
  } catch (error) {
    if (epoch === liveEpoch) publish({ ...state, pendingAction: false, error: errorMessage(error) });
  }
}

export function playDemo() {
  if (state.selected.mode !== "mock") return;
  stopTimer();
  const selected = state.selected;
  if (!selected.project.latest_run || ["succeeded", "cancelled", "failed"].includes(selected.project.latest_run.status)) {
    const timestamp = new Date().toISOString();
    updateSelected((entry) => ({
      ...entry, events: [], preview: emptyPreview, nextStep: 0,
      project: { ...entry.project, latest_run: makeRun(entry.project.id, `demo-run-${crypto.randomUUID()}`, timestamp) },
    }));
  }
  function tick() {
    const active = state.selected;
    const next = applyFrame(active);
    const complete = next.nextStep >= demoSteps;
    if (complete) stopTimer();
    updateSelected(() => next, !complete);
  }
  tick();
  if (state.playing) timer = setInterval(tick, 1100);
}
export function pauseDemo() {
  if (state.selected.mode !== "mock") return;
  stopTimer();
  publish({ ...state, playing: false });
}
export function cancelDemo() {
  if (state.selected.mode !== "mock") return;
  stopTimer();
  updateSelected((entry) => {
    const run = entry.project.latest_run;
    if (!run || !["running", "queued"].includes(run.status)) return entry;
    const timestamp = run.updated_at;
    const event: ProgressEvent = {
      sequence: (entry.events.at(-1)?.sequence ?? 0) + 1, type: "run.status",
      project_id: run.project_id, run_id: run.id, timestamp,
      data: { status: "cancelled", progress_percent: run.progress_percent },
    };
    return {
      ...entry, events: [...entry.events, event], preview: emptyPreview,
      project: { ...entry.project, latest_run: {
        ...applyRunEvent(run, event), cancel_requested: true,
        agents: run.agents.map((agent) => ["pending", "running", "retrying"].includes(agent.status)
          ? { ...agent, status: "cancelled", finished_at: timestamp } : agent),
      } },
    };
  }, false);
}
export function useProjects() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, () => serverState);
  return snapshot;
}
