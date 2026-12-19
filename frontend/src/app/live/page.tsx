"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AgentIcon, Brand, Button, PageHeading, Panel, StatusBadge } from "@/components/ui/system";
import { PreviewPanel } from "@/components/workspace/preview-panel";
import { apiOrigin, projectApi } from "@/lib/api";
import type { Run, Preview } from "@/lib/types";

export default function Live() {
  const [run, setRun] = useState<Run>();
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState("");
  const [name, setName] = useState("Mission Control");
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const project = params.get("project"), id = params.get("run");
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      if (!project || !id) return setError("Start a project from the homepage.");
      try {
        const current = await projectApi.getRun(project, id);
        if (closed) return;
        setRun(current);
        const meta = await projectApi.preview(project, id);
        if (closed) return;
        setPreview(meta);
        setError("");
        if (["succeeded","cancelled","failed"].includes(current.status) && meta.status !== "available") return;
      } catch {
        if (closed) return;
        setError("Lost the API connection. Retrying…");
      }
      timer = setTimeout(refresh, 2000);
    }
    if (project) projectApi.get(project).then(p => { if (!closed) setName(p.name); }).catch(() => {});
    void refresh();
    return () => { closed = true; clearTimeout(timer); };
  }, []);
  return <div className="landing-page">
    <header className="landing-header"><Link href="/"><Brand /></Link><Link className="button button-secondary" href="/">New project</Link></header>
    <main className="workspace-content" style={{maxWidth:1100,margin:"auto"}}>
      <PageHeading title={name} description={run ? "Qwen Cloud · Daytona · " + (run.progress_percent ?? 0) + "%" : "Connecting…"} action={run && <StatusBadge status={run.status} />} />
      {(error || run?.error) && <p role="alert">{error || run?.error?.message}</p>}
      {preview && <PreviewPanel preview={preview} compact={preview.status !== "available"} />}
      {run && <Panel title="Agent activity" action={["queued","running"].includes(run.status) && <Button onClick={() => projectApi.cancel(run.project_id,run.id).then(setRun).catch(() => setError("Cancellation failed."))}>Cancel build</Button>}>
        {run.agents.map(a => <div className="status-summary" key={a.agent}><AgentIcon agent={a.agent}/><div><h3 style={{textTransform:"capitalize"}}>{a.agent}</h3><p>{a.message}</p></div><StatusBadge status={a.status}/></div>)}
      </Panel>}
      {!!run?.artifacts.length && <Panel title="Project files" description="Market hypotheses are unverified. See the QA report for actual test coverage.">
        <div style={{display:"flex",flexWrap:"wrap",gap:10}}>{run.artifacts.map(a => <a className="button button-secondary" key={a.id} href={new URL(a.download_path,apiOrigin()).href}>{a.type.replaceAll("_"," ")}</a>)}</div>
      </Panel>}
    </main>
  </div>;
}
