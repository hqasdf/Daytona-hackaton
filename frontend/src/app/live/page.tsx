"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AgentIcon, Brand, Button, PageHeading, Panel, StatusBadge } from "@/components/ui/system";
import { PreviewPanel } from "@/components/workspace/preview-panel";
import { apiOrigin, projectApi, runPath } from "@/lib/api";
import type { Run, Preview } from "@/lib/types";

function SavedApp({run, preview}: {run: Run; preview: Preview}) {
  const [documentText, setDocumentText] = useState("");
  const [revision, setRevision] = useState(0);
  const path = runPath(run.project_id, run.id) + "/source";
  useEffect(() => {
    const controller = new AbortController();
    fetch(new URL(path, apiOrigin()), {signal: controller.signal}).then(async response => {
      if (!response.ok) return;
      const files = await response.json();
      const policy = "default-src 'none'; style-src data: 'unsafe-inline'; script-src data:; img-src data:; base-uri 'none'; form-action 'none'";
      const html = files["index.html"]
        .replace(/(<link\b[^>]*?href\s*=\s*["']?)(?:\.\/)?styles\.css/gi,
          (_: string, prefix: string) => prefix + "data:text/css;charset=utf-8," + encodeURIComponent(files["styles.css"]).replaceAll("'", "%27"))
        .replace(/(<script\b[^>]*?src\s*=\s*["']?)(?:\.\/)?app\.js/gi,
          (_: string, prefix: string) => prefix + "data:text/javascript;charset=utf-8," + encodeURIComponent(files["app.js"]).replaceAll("'", "%27"));
      setDocumentText(`<!doctype html><meta http-equiv="Content-Security-Policy" content="${policy}">${html}`);
    }).catch(() => {}); // The signed preview remains available if the archive cannot load.
    return () => controller.abort();
  }, [path]);
  if (!documentText) return <PreviewPanel preview={preview}/>;
  return <div className="preview-panel saved-build">
    <div className="preview-browser"><span>Saved build · isolated preview</span>
      <button type="button" onClick={() => setRevision(v => v + 1)}>Restart app</button>
      {preview.status === "available" && preview.url?.startsWith("https://") &&
        <a href={preview.url} target="_blank" rel="noopener noreferrer">Open Daytona ↗</a>}
    </div>
    <iframe key={revision} sandbox="allow-scripts" referrerPolicy="no-referrer" title="Saved application" srcDoc={documentText}/>
  </div>;
}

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
      {preview && (run?.status === "succeeded" ? <SavedApp run={run} preview={preview}/> :
        <PreviewPanel preview={preview} compact={preview.status !== "available"} />)}
      {run && <Panel title="Agent activity" action={["queued","running"].includes(run.status) && <Button onClick={() => projectApi.cancel(run.project_id,run.id).then(setRun).catch(() => setError("Cancellation failed."))}>Cancel build</Button>}>
        {run.agents.map(a => <div className="status-summary" key={a.agent}><AgentIcon agent={a.agent}/><div><h3 style={{textTransform:"capitalize"}}>{a.agent}</h3><p>{a.message}</p></div><StatusBadge status={a.status}/></div>)}
      </Panel>}
      {!!run?.artifacts.length && <Panel title="Project files" description="Market hypotheses are unverified. See the QA report for actual test coverage.">
        <div style={{display:"flex",flexWrap:"wrap",gap:10}}>{run.artifacts.map(a => <a className="button button-secondary" key={a.id} href={new URL(a.download_path,apiOrigin()).href}>{a.type.replaceAll("_"," ")}</a>)}</div>
      </Panel>}
    </main>
  </div>;
}
