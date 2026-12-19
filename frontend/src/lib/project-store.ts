"use client";

import { useSyncExternalStore } from "react";
import { applyRunEvent } from "./events";
import { createDemoFrame, demoProject, demoSteps, emptyPreview, makeRun } from "./mock-fixtures";
import type { Preview, ProgressEvent, Project, ProjectInput } from "./types";

export interface DemoProject {
  project: Project;
  events: ProgressEvent[];
  preview: Preview;
  nextStep: number;
}
interface ProjectState {
  version: 1;
  selected: DemoProject;
  playing: boolean;
}

function applyFrame(entry: DemoProject): DemoProject {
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
  let entry: DemoProject = {
    project: { ...demoProject, latest_run: makeRun(demoProject.id, "demo-run-fieldwork", demoProject.created_at) },
    events: [], preview: emptyPreview, nextStep: 0,
  };
  for (let i = 0; i < 4; i++) entry = applyFrame(entry);
  return { version: 1, selected: entry, playing: false };
}
const serverState = initialState();
let state = serverState;
let timer: ReturnType<typeof setInterval> | null = null;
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
function updateSelected(updater: (entry: DemoProject) => DemoProject, playing = state.playing) {
  publish({ ...state, playing, selected: updater(state.selected) });
}
export function createProject(input: ProjectInput) {
  stopTimer();
  const timestamp = new Date().toISOString();
  const project: Project = {
    ...input, id: `demo-${crypto.randomUUID()}`, created_at: timestamp, updated_at: timestamp, latest_run: null,
  };
  publish({ ...state, playing: false, selected: { project, events: [], preview: emptyPreview, nextStep: 0 } });
  return project;
}
export function playDemo() {
  getSnapshot();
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
  stopTimer();
  publish({ ...state, playing: false });
}
export function cancelDemo() {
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
