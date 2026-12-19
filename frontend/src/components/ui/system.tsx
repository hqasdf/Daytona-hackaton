import type { ButtonHTMLAttributes, ReactNode } from "react";
import {
  ArrowUpRight, CheckCircle2, Circle, Clock3, Code2, FileText,
  Layers3, LoaderCircle, Network, Search, ShieldCheck, TriangleAlert,
} from "lucide-react";
import { agentDefinitions } from "@/lib/mock-fixtures";
import type { AgentName, AgentStatus, Mode, RunStatus } from "@/lib/types";

export const agentIcons = {
  manager: Network, research: Search, product: Layers3, developer: Code2, qa: ShieldCheck,
};

export function Brand({ compact = false }: { compact?: boolean }) {
  return <span className="brand"><span className="brand-mark"><Layers3 size={19} strokeWidth={2.3} /></span>{!compact && <span>Startup<span className="brand-suffix">OS</span></span>}</span>;
}

export function AgentIcon({ agent, size = 18 }: { agent: AgentName; size?: number }) {
  const Icon = agentIcons[agent];
  return <span className={`agent-icon tone-${agentDefinitions[agent].color}`}><Icon size={size} strokeWidth={1.8} aria-hidden="true" /></span>;
}
const statusLabels: Record<AgentStatus | RunStatus, string> = {
  pending: "Pending", queued: "Queued", running: "Running", retrying: "Repairing",
  succeeded: "Completed", failed: "Failed", cancelled: "Cancelled", cancelling: "Cancelling", skipped: "Skipped",
};
export function StatusBadge({ status }: { status: AgentStatus | RunStatus }) {
  const StatusIcon = status === "succeeded" ? CheckCircle2 : status === "running" || status === "retrying" || status === "cancelling"
    ? LoaderCircle : status === "failed" ? TriangleAlert : status === "queued" ? Clock3 : Circle;
  return <span className={`status-badge status-${status}`}><StatusIcon size={12} aria-hidden="true" className={status === "running" || status === "retrying" ? "status-spinner" : ""} />{statusLabels[status]}</span>;
}
export function Button({ children, className = "", variant = "secondary", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger" }) {
  return <button type="button" {...props} className={`button button-${variant} ${className}`}>{children}</button>;
}
export function DemoBadge({ className = "" }: { className?: string }) {
  return <span className={`demo-badge ${className}`}><span className="demo-dot" />Demo mode</span>;
}
export function ModeBadge({ mode }: { mode: Mode }) {
  return mode === "mock" ? <DemoBadge /> : <span className="demo-badge live-badge"><span className="demo-dot" />Live mode</span>;
}
export function Panel({ title, description, action, children, className = "" }: { title?: string; description?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`panel ${className}`}>
    {(title || action) && <div className="panel-header"><div>{title && <h2>{title}</h2>}{description && <p>{description}</p>}</div>{action}</div>}
    <div className="panel-body">{children}</div>
  </section>;
}
export function PageHeading({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1><p>{description}</p></div>{action && <div className="heading-actions">{action}</div>}</div>;
}
export function EmptyState({ title, description, icon = "file", children }: { title: string; description: string; icon?: "file" | "clock"; children?: ReactNode }) {
  const Icon = icon === "clock" ? Clock3 : FileText;
  return <div className="empty-state"><span className="empty-icon"><Icon size={23} strokeWidth={1.6} /></span><h3>{title}</h3><p>{description}</p>{children}</div>;
}
export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return <a className="button button-secondary" href={href} target="_blank" rel="noopener noreferrer">{children}<ArrowUpRight size={14} /></a>;
}
export function formatDuration(start: string | null, end: string | null) {
  if (!start || !end) return "—";
  const seconds = Math.max(0, Math.floor((Date.parse(end) - Date.parse(start)) / 1000));
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, "0")}s`;
}
