import { apiOrigin, runPath } from "./api";
import type { AgentExecution, EventType, ProgressEvent, Run } from "./types";

const types: EventType[] = [
  "run.status", "agent.status", "run.progress", "log.appended",
  "artifact.created", "preview.updated", "run.error",
];

/** Browser-native EventSource handles reconnect and Last-Event-ID automatically. */
export function subscribeRunEvents(
  projectId: string, runId: string,
  onEvent: (event: ProgressEvent) => void,
  onConnectionError: () => void,
  onOpen?: () => void,
) {
  const source = new EventSource(new URL(`${runPath(projectId, runId)}/events`, apiOrigin()));
  let lastSequence = 0;
  for (const type of types) {
    source.addEventListener(type, (message: MessageEvent<string>) => {
      try {
        const event = JSON.parse(message.data) as ProgressEvent;
        if (event.type !== type || event.project_id !== projectId || event.run_id !== runId ||
            !Number.isInteger(event.sequence) || event.sequence <= lastSequence) return;
        lastSequence = event.sequence;
        onEvent(event);
      } catch {
        onConnectionError();
      }
    });
  }
  source.onopen = () => onOpen?.();
  source.onerror = onConnectionError;
  return () => source.close();
}

export function applyRunEvent(run: Run, event: ProgressEvent): Run {
  if (event.run_id !== run.id || event.project_id !== run.project_id) return run;
  const next: Run = { ...run, updated_at: event.timestamp };
  switch (event.type) {
    case "run.status":
      next.status = event.data.status;
      next.progress_percent = event.data.progress_percent;
      next.error = event.data.error ?? null;
      if (["succeeded", "failed", "cancelled"].includes(next.status)) next.finished_at = event.timestamp;
      if (next.status === "running" && !next.started_at) next.started_at = event.timestamp;
      break;
    case "run.progress":
      next.progress_percent = event.data.progress_percent;
      break;
    case "agent.status": {
      const update = event.data;
      next.agents = run.agents.map((agent): AgentExecution => {
        if (agent.agent !== update.agent) return agent;
        const terminal = ["succeeded", "failed", "cancelled", "skipped"].includes(update.status);
        return {
          ...agent, ...update, error: update.error ?? null,
          started_at: update.attempt !== agent.attempt || !agent.started_at ? event.timestamp : agent.started_at,
          finished_at: terminal ? event.timestamp : null,
        };
      });
      break;
    }
    case "artifact.created":
      if (!run.artifacts.some((artifact) => artifact.id === event.data.id)) {
        next.artifacts = [...run.artifacts, event.data];
      }
      break;
    case "run.error":
      next.error = event.data;
      break;
  }
  return next;
}
