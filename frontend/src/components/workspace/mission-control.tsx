"use client";

import { useState } from "react";
import {
  ArrowRight, ArrowUpRight, CalendarDays, Check, CheckCircle2, ChevronRight, Clock3,
  FileText, GitBranch, ListChecks, Pause, Play, Square, TriangleAlert, Zap,
} from "lucide-react";
import { AgentIcon, Button, ModeBadge, EmptyState, PageHeading, Panel, StatusBadge, formatDuration } from "@/components/ui/system";
import { agentDefinitions, agentOrder, previewBookings } from "@/lib/mock-fixtures";
import { cancelDemo, cancelLive, pauseDemo, playDemo, startLive, useProjects } from "@/lib/project-store";
import type { AgentName, Mode, ProgressEvent, Run } from "@/lib/types";
import { PreviewPanel } from "./preview-panel";
import { artifactLabel } from "@/lib/artifacts";

export function DemoActions() {
  const { selected, playing, pendingAction } = useProjects();
  const run = selected.project.latest_run;
  const active = run && ["queued", "running"].includes(run.status);
  if (selected.mode === "live") {
    const liveActive = run && ["queued", "running", "cancelling"].includes(run.status);
    return <div className="heading-actions">
      {liveActive ? <Button variant="secondary" disabled={pendingAction || run.status === "cancelling"} onClick={() => void cancelLive()}><Square size={13} />{run.status === "cancelling" ? "Cancelling" : "Cancel run"}</Button>
        : <Button variant="primary" disabled={pendingAction} onClick={() => void startLive()}><Play size={15} fill="currentColor" />{pendingAction ? "Starting…" : run ? "Start new run" : "Start live run"}</Button>}
    </div>;
  }
  return <div className="heading-actions">
    {active && <Button variant="ghost" onClick={cancelDemo}><Square size={13} /> Cancel</Button>}
    {playing
      ? <Button variant="primary" onClick={pauseDemo}><Pause size={16} fill="currentColor" /> Pause demo</Button>
      : <Button variant="primary" onClick={playDemo}><Play size={15} fill="currentColor" /> {active ? "Continue demo" : run ? "Replay demo" : "Start demo"}</Button>}
  </div>;
}
function Metric({ label, value, note, icon }: { label: string; value: string; note: string; icon: React.ReactNode }) {
  return <div className="metric"><div className="metric-top"><span>{label}</span>{icon}</div><div className="metric-value">{value}</div><small>{note}</small></div>;
}

export function Workflow({ run }: { run: Run | null }) {
  const [selectedAgent, setSelectedAgent] = useState<AgentName>("developer");
  const agent = run?.agents.find((item) => item.agent === selectedAgent);
  const details = agentDefinitions[selectedAgent];
  const previous = agentOrder.indexOf(selectedAgent) > 0 ? agentDefinitions[agentOrder[agentOrder.indexOf(selectedAgent) - 1]].name : null;
  return <Panel title="Agent workflow" description="Sequential dependencies and handoffs" action={<span className="panel-meta"><GitBranch size={14} /> 5 agents</span>}>
    <div className="workflow-map" aria-label="Agent workflow dependencies">
      {agentOrder.map((name, index) => {
        const execution = run?.agents.find((item) => item.agent === name);
        const definition = agentDefinitions[name];
        return <div className="workflow-step" key={name}>
          <button type="button" onClick={() => setSelectedAgent(name)} aria-pressed={selectedAgent === name} className={`workflow-node ${selectedAgent === name ? "workflow-node-selected" : ""}`}>
            <div className="workflow-node-top"><AgentIcon agent={name} size={17} /><span className="workflow-index">0{index + 1}</span></div>
            <strong>{definition.name}</strong><small>{definition.role}</small>
            <StatusBadge status={execution?.status ?? "pending"} />
          </button>
          {index < agentOrder.length - 1 && <span className={`workflow-edge ${execution?.status === "succeeded" ? "edge-complete" : ""}`} aria-hidden="true"><ChevronRight size={13} /></span>}
        </div>;
      })}
    </div>
    <div className="agent-detail" aria-live="polite">
      <div className="agent-detail-head"><AgentIcon agent={selectedAgent} size={20} /><div><h3>{details.name}</h3><small>{details.role}</small></div><StatusBadge status={agent?.status ?? "pending"} /></div>
      <p>{details.responsibilities}</p>
      <div className="agent-detail-grid">
        <div><span>Current task</span><strong>{agent?.message || details.task}</strong></div>
        <div><span>Dependency</span><strong>{previous ? `${previous} output` : "Startup idea"}</strong></div>
        <div><span>Output</span><strong>{details.output}</strong></div>
        <div><span>Attempt</span><strong>{agent?.attempt || "—"}</strong></div>
      </div>
      {agent?.error && <div className="inline-error"><TriangleAlert size={15} />{agent.error.message}</div>}
    </div>
  </Panel>;
}
function eventDisplay(event: ProgressEvent, mode: Mode) {
  switch (event.type) {
    case "agent.status": return { title: `${agentDefinitions[event.data.agent].name} · ${event.data.status === "succeeded" ? "completed" : event.data.status}`, detail: event.data.message ?? "", tone: event.data.status === "failed" ? "red" : event.data.status === "succeeded" ? "green" : "violet" };
    case "artifact.created": return { title: artifactLabel(event.data.type, event.data.name), detail: mode === "live" ? "Backend artifact available" : "Sample deliverable prepared", tone: "sky" };
    case "log.appended": return { title: "Development log", detail: event.data.text, tone: event.data.stream === "stderr" ? "red" : "muted" };
    case "run.error": return { title: mode === "live" ? "Workflow error" : "Repair requested", detail: event.data.message, tone: "red" };
    case "preview.updated": return { title: "Preview status updated", detail: event.data.reason ?? event.data.status, tone: "muted" };
    case "run.status": return { title: `${mode === "live" ? "Run" : "Demo run"} ${event.data.status}`, detail: mode === "live" ? "Backend workflow" : "Simulated workflow", tone: "violet" };
    case "run.progress": return { title: event.data.message ?? "Progress updated", detail: `${event.data.progress_percent}% complete`, tone: "muted" };
  }
}
export function ActivityPanel({ events, playing, mode, connection }: { events: ProgressEvent[]; playing: boolean; mode: Mode; connection: string }) {
  const active = mode === "live" ? connection === "connected" : playing;
  return <Panel title="Activity" description={mode === "live" ? "Backend event stream" : "Simulated event stream"} className="activity-panel" action={<span className="activity-live"><span className={active ? "live-dot pulsing" : "live-dot"} />{mode === "live" ? connection : playing ? "Playing" : "Idle"}</span>}>
    {events.length === 0 ? <EmptyState icon="clock" title="No activity yet" description={mode === "live" ? "Start a live run to see backend events." : "Start a demo to see the event stream."} /> :
      <div className="activity-list" aria-label="Activity events" aria-live="polite">
        {[...events].reverse().map((event) => {
          const info = eventDisplay(event, mode);
          return <div className="activity-row" key={event.sequence}><span className={`activity-dot dot-${info.tone}`} />
            <div><div className="activity-row-title">{info.title}</div><p>{info.detail}</p></div><time>{new Date(event.timestamp).toISOString().slice(11, 16)}</time>
          </div>;
        })}
      </div>}
  </Panel>;
}
export function MissionControl({ onSelectTab }: { onSelectTab: (tab: "qa" | "research" | "preview") => void }) {
  const { selected, playing, connection, error } = useProjects();
  const { project, events, preview, mode, loadedArtifacts } = selected;
  const run = project.latest_run;
  const completed = run?.agents.filter((item) => item.status === "succeeded").length ?? 0;
  const progress = run?.progress_percent ?? 0;
  const artifacts = run?.artifacts ?? [];
  const source = artifacts.find(a => a.type === "source_archive");
  const sourceHtml = source ? loadedArtifacts[source.id]?.html : undefined;
  const repair = events.some((event) => event.type === "run.error");
  return <>
    <div className="project-eyebrow"><span className="project-avatar small">{project.name[0]}</span>{project.name}<span className="divider" /> <span>Project overview</span></div>
    <PageHeading title="Mission Control" description={project.idea} action={<DemoActions />} />
    <div className="mode-notice"><ModeBadge mode={mode} /><span>{mode === "live" ? "Results are produced by the connected backend. Demo fixtures are disabled." : playing ? "Playing a scripted workflow. No AI or sandbox calls are being made." : "Explore a scripted workflow using reference fixtures. Start or continue the demo to see transitions."}</span></div>
    {error && <div role="alert" className="recovery-banner"><TriangleAlert size={17} /><span>{error}</span></div>}
    <div className="metrics-row">
      <Metric label="Workflow progress" value={`${progress}%`} note={mode === "live" ? run?.status === "succeeded" ? "Workflow completed" : run ? "Backend execution" : "Ready to start" : run?.status === "succeeded" ? "Demo completed" : run ? "Simulated execution" : "Ready to start"} icon={<Zap size={17} />} />
      <Metric label="Agents completed" value={`${completed}/5`} note="Specialised agents" icon={<ListChecks size={17} />} />
      <Metric label="Duration" value={formatDuration(run?.started_at ?? null, run?.finished_at ?? run?.updated_at ?? null)} note={mode === "live" ? "Recorded elapsed time" : "Simulated elapsed time"} icon={<Clock3 size={17} />} />
      <Metric label="Deliverables" value={String(artifacts.length)} note={mode === "live" ? "Backend artifacts" : "Available sample artifacts"} icon={<FileText size={17} />} />
    </div>
    <div className="run-progress">
      <div><strong>Workflow status</strong><StatusBadge status={run?.status ?? "queued"} /></div>
      <div className="progress-track" role="progressbar" aria-label="Workflow progress" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress}%` }} /></div>
      <span className="progress-label">{progress}%</span>
    </div>
    {run?.error && <div className="recovery-banner"><TriangleAlert size={17} /><span>{run.error.message}</span><button className="text-link" onClick={() => onSelectTab("qa")}>Review QA <ArrowRight size={14} /></button></div>}
    {mode === "mock" && repair && !run?.error && run?.status === "succeeded" && <div className="recovery-banner recovery-success"><CheckCircle2 size={17} /><span>Simulated recovery completed. All sample checks passed.</span><button className="text-link" onClick={() => onSelectTab("qa")}>Review QA <ArrowRight size={14} /></button></div>}
    <div className="mission-grid">
      <div className="mission-primary"><Workflow run={run} />
        <div className="mission-secondary">
          <Panel title="Recent deliverables" action={<button className="text-link" onClick={() => onSelectTab("research")}>Explore reports <ArrowUpRight size={13} /></button>}>
            {artifacts.length === 0 ? <EmptyState title="No deliverables yet" description="Artifacts appear as agents finish." /> :
              <div className="artifact-mini-list">{artifacts.slice(-3).reverse().map((artifact) => <div className="artifact-mini" key={artifact.id}><span className="file-icon"><FileText size={17} /></span><div><strong>{artifactLabel(artifact.type, artifact.name)}</strong><small>{artifact.name}</small></div><Check size={15} className="success-text" /></div>)}</div>}
          </Panel>
          <Panel title="Application preview" action={<button className="text-link" onClick={() => onSelectTab("preview")}>Open <ArrowUpRight size={13} /></button>}>
            {mode === "mock" && selected.nextStep >= 6 ? <div className="preview-panel"><div className="preview-browser"><span className="browser-dots"><i /><i /><i /></span><span className="preview-address">Sample prototype · demo</span></div><div className="mini-prototype"><span><CalendarDays size={17} /> Fieldwork</span><strong>{previewBookings.length} appointments</strong><small>Interactive sample ready to explore</small></div></div> : <PreviewPanel preview={preview} html={mode === "live" ? sourceHtml : undefined} compact />}
          </Panel>
        </div>
      </div>
      <ActivityPanel events={events} playing={playing} mode={mode} connection={connection} />
    </div>
    
  </>;
}
