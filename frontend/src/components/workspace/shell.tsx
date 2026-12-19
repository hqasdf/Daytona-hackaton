"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft, BookOpen, ChevronRight, CircleHelp, ListChecks, Menu, Monitor, Plus,
  Radio, Rocket, Search, ShieldCheck, X,
} from "lucide-react";
import { Brand, Button, EmptyState, ModeBadge, Panel } from "@/components/ui/system";
import { openDemoProject, restoreLiveProject, useProjects } from "@/lib/project-store";
import { MissionControl } from "./mission-control";
import { ResearchWorkspace, RequirementsWorkspace, StrategyWorkspace } from "./reports";
import { PreviewWorkspace } from "./preview";
import { QAWorkspace } from "./qa";

const tabs = [
  { slug: "overview", label: "Mission Control", icon: Radio },
  { slug: "research", label: "Research", icon: Search },
  { slug: "strategy", label: "Business Strategy", icon: BookOpen },
  { slug: "requirements", label: "Product Requirements", icon: ListChecks },
  { slug: "preview", label: "Application Preview", icon: Monitor },
  { slug: "qa", label: "Quality Assurance", icon: ShieldCheck },
] as const;
type Tab = typeof tabs[number]["slug"];

export function WorkspaceDashboard() {
  const { selected, error, pendingAction } = useProjects();
  const router = useRouter();
  const projectId = useSearchParams().get("project");
  useEffect(() => { if (projectId) void restoreLiveProject(projectId); }, [projectId]);
  const [tab, setTab] = useState<Tab>("overview");
  const [mobileOpen, setMobileOpen] = useState(false);
  const current = tabs.find((item) => item.slug === tab) ?? tabs[0];
  function selectTab(value: Tab) {
    setTab(value);
    setMobileOpen(false);
  }
  function selectDemo() {
    openDemoProject();
    router.replace("/workspace");
    selectTab("overview");
  }
  if (projectId && (selected.mode !== "live" || selected.project.id !== projectId)) {
    return <main className="workspace-content"><Panel><EmptyState icon="clock" title={error && !pendingAction ? "Live project unavailable" : "Loading live project"} description={error && !pendingAction ? error : "Retrieving the real project from the backend."}>
      <Button onClick={() => void restoreLiveProject(projectId)} disabled={pendingAction}>Retry</Button>
      <Button variant="ghost" onClick={selectDemo}>Open demo instead</Button>
    </EmptyState></Panel></main>;
  }
  return <div className="workspace-shell">
    {mobileOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
    <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
      <div className="sidebar-brand"><Link href="/" aria-label="StartupOS home"><Brand /></Link><button className="mobile-close icon-button" aria-label="Close navigation" onClick={() => setMobileOpen(false)}><X size={19} /></button></div>
      <div className="side-project">
        <div className="side-label">Current project</div>
        <div className="project-select-wrap"><span className="project-avatar">{selected.project.name[0].toUpperCase()}</span><div className="project-name"><strong>{selected.project.name}</strong><span>{selected.mode === "live" ? "Live project" : "Demo project"}</span></div></div>
        <Link href="/#idea-form" className="new-project"><Plus size={15} /> New project</Link>
      </div>
      <nav aria-label="Workspace tabs" className="navigation">
        <div className="side-label">Workspace</div>
        {tabs.map(({ slug, label, icon: Icon }) => {
          const active = tab === slug;
          return <button type="button" key={slug} onClick={() => selectTab(slug)} className={`nav-item ${active ? "nav-active" : ""}`} aria-current={active ? "page" : undefined}>
            <Icon size={17} strokeWidth={1.75} /><span>{label}</span>{active && <span className="nav-active-dot" />}
          </button>;
        })}
      </nav>
      <div className="sidebar-bottom">
        <div className="demo-side"><CircleHelp size={16} /><div><strong>{selected.mode === "live" ? "Connected workspace" : "Demonstration workspace"}</strong><small>{selected.mode === "live" ? "Backend agent activity" : "Simulated agent activity"}</small></div></div>
        <Link className="nav-item" href="/"><ArrowLeft size={16} /><span>Back to home</span></Link>
      </div>
    </aside>
    <div className="workspace-main">
      <header className="topbar">
        <div className="breadcrumbs"><Button variant="ghost" className="mobile-menu icon-button" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={20} /></Button>
          <span className="breadcrumb-project"><Rocket size={15} /> {selected.project.name}</span><ChevronRight size={14} className="muted" /><span className="breadcrumb-current">{current.label}</span>
        </div>
        <div className="heading-actions"><ModeBadge mode={selected.mode} />{selected.mode === "live" && <Button variant="ghost" onClick={selectDemo}>Open demo</Button>}</div>
      </header>
      <div className="workspace-tabs" role="tablist" aria-label="Project workspace">
        {tabs.map(({ slug, label, icon: Icon }) => <button type="button" key={slug} role="tab" aria-selected={tab === slug} aria-controls="workspace-panel" className={tab === slug ? "tab-active" : ""} onClick={() => selectTab(slug)}><Icon size={15} />{label}</button>)}
      </div>
      <main id="workspace-panel" role="tabpanel" aria-label={current.label} className="workspace-content">
        {tab === "overview" && <MissionControl onSelectTab={selectTab} />}
        {tab === "research" && <ResearchWorkspace />}
        {tab === "strategy" && <StrategyWorkspace />}
        {tab === "requirements" && <RequirementsWorkspace />}
        {tab === "preview" && <PreviewWorkspace />}
        {tab === "qa" && <QAWorkspace />}
      </main>
    </div>
  </div>;
}
