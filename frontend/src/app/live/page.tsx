"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Brand } from "@/components/ui/system";
import { PreviewPanel } from "@/components/workspace/preview-panel";
import { apiOrigin, projectApi, runPath } from "@/lib/api";
import { Check, ArrowDownToLine, Plus, LoaderCircle, ChevronDown } from "lucide-react";
import "./live.css";
import type { BuildResult } from "@/components/idea-form";
import type { Run, Preview } from "@/lib/types";

function SavedApp({run, preview, source}: {run?: Run; preview?: Preview; source?: BuildResult["source"]}) {
  const [failed, setFailed] = useState(false);
  const [documentText, setDocumentText] = useState("");
  const [revision, setRevision] = useState(0);
  const path = run ? new URL(runPath(run.project_id, run.id) + "/source", apiOrigin()).href : "/examples/campusbites/source.json";
  useEffect(() => {
    const controller = new AbortController();
    const request = source ? Promise.resolve(source) : fetch(path, {signal: controller.signal}).then(response => {
      if (!response.ok) throw new Error();
      return response.json();
    });
    request.then(files => {
      if (controller.signal.aborted) return;
      const policy = "default-src 'none'; style-src data: 'unsafe-inline'; script-src data:; img-src data:; base-uri 'none'; form-action 'none'";
      const html = files["index.html"]
        .replace(/(<link\b[^>]*?href\s*=\s*["']?)(?:\.\/)?styles\.css/gi,
          (_: string, prefix: string) => prefix + "data:text/css;charset=utf-8," + encodeURIComponent(files["styles.css"]).replaceAll("'", "%27"))
        .replace(/(<script\b[^>]*?src\s*=\s*["']?)(?:\.\/)?app\.js/gi,
          (_: string, prefix: string) => prefix + "data:text/javascript;charset=utf-8," + encodeURIComponent(files["app.js"]).replaceAll("'", "%27"));
      setDocumentText(`<!doctype html><meta http-equiv="Content-Security-Policy" content="${policy}">${html}`);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [path, source]);
  if (!documentText) return preview ? <PreviewPanel preview={preview}/> : <p role="status">{failed ? "Could not load the saved app." : "Loading saved app…"}</p>;
  return <div className="preview-panel saved-build">
    <div className="preview-browser"><span>Saved build · isolated preview</span>
      <button type="button" onClick={() => setRevision(v => v + 1)}>Restart app</button>
      {preview?.status === "available" && preview.url?.startsWith("https://") &&
        <a href={preview.url} target="_blank" rel="noopener noreferrer">Open Daytona ↗</a>}
    </div>
    <iframe key={revision} sandbox="allow-scripts" referrerPolicy="no-referrer" title="Saved application" srcDoc={documentText}/>
  </div>;
}

export default function Live() {
  return <Suspense fallback={<p>Loading project…</p>}><ProjectView /></Suspense>;
}

function ProjectView() {
  const params = useSearchParams();
  const id = params.get("remote");
  if (id) return <RemoteBuild key={id} id={id} />;
  return params.get("example") === "campusbites" ? <SavedExample/> : <LiveRun/>;
}

function RemoteBuild({id}: {id: string}) {
  const [build] = useState<BuildResult | null>(() => {
    try {
      const raw = sessionStorage.getItem("startupos:build:" + id);
      const data = raw ? JSON.parse(raw) : null;
      return data?.source && data?.reports && data?.archive ? data : null;
    } catch {
      return null;
    }
  });
  if (!build) return <div className="live-studio"><main>
    <h1>Build unavailable</h1>
    <p>Builds stay in the browser tab where they were created. Return to the original tab or start a new project.</p>
    <Link href="/">Back to home</Link>
  </main></div>;
  return <SavedExample build={build}/>;
}

function SavedExample({build}: {build?: BuildResult}) {
  const [section, select] = useState("");
  return <div className="live-studio">
    <header><Link href="/"><Brand /></Link><Link href="/">Back to home</Link></header>
    <main>
      <div className="live-intro">
        <div>
          <small>{build ? "Saved in this tab" : "Saved example"} &nbsp; / &nbsp; Qwen Cloud + Daytona</small>
          <h1>{build?.name ?? "CampusBites"}</h1>
        </div>
        {build ? <a className="live-download" download="startup-source.zip" href={"data:application/zip;base64," + build.archive}>
          <ArrowDownToLine size={16}/> Download source
        </a> : <p>Explore a completed build and its original reports.</p>}
      </div>
      <nav aria-label="Saved project views">
        <button aria-pressed={!section} onClick={() => select("")}>Application</button>
        {Object.entries(reportNames).filter(([key]) => !build || build.reports[key]).map(([key, label]) =>
          <button key={key} aria-pressed={section === key} onClick={() => select(key)}>{label}</button>)}
      </nav>
      {section && <Report key={section} initial={build?.reports[section]} file={{type: section, download_path: "/examples/campusbites/" + section + ".json"}} saved/>}
      <div hidden={!!section}><SavedApp source={build?.source}/></div>
    </main>
  </div>;
}

function LiveRun() {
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
  const [selected, select] = useState("");
  const report = run?.artifacts.find(a => a.id === selected);
  const source = run?.artifacts.find(a => a.type === "source_archive");
  const busy = run && ["queued","running","cancelling"].includes(run.status);
  const active = run?.agents.find(a => ["running", "retrying"].includes(a.status));
  const ready = preview && (run?.status === "succeeded" || preview.status === "available");
  return <div className="live-studio">
    <header><Link href="/"><Brand /></Link><Link href="/#idea-form"><Plus size={16}/> New project</Link></header>
    <main>
      <div className="live-intro">
        <div>
          <small>Mission control &nbsp; / &nbsp; Qwen Cloud + Daytona</small>
          <h1>{name}</h1>
        </div>
        {source && <a className="live-download" href={new URL(source.download_path, apiOrigin()).href}>
          <ArrowDownToLine size={16}/> Download source
        </a>}
      </div>
      {(error || run?.error) && <p className="live-error" role="alert">{error || run?.error?.message}</p>}
      {!run && !error && <p role="status">Loading project…</p>}
      {run && <>
        <div className="live-progress" role="status">
          <span>{busy && <LoaderCircle size={16} className="status-spinner"/>}
            {run.status === "succeeded" ? "Build complete" : active?.message || run.status}</span>
          <div role="progressbar" aria-label="Build progress" aria-valuenow={run.progress_percent ?? 0}>
            <div style={{width:(run.progress_percent ?? 0) + "%"}}/>
          </div>
          <b>{run.progress_percent ?? 0}%</b>
          {busy && !run.cancel_requested && <button onClick={() => projectApi.cancel(run.project_id,run.id).then(setRun).catch(() => setError("Cancellation failed."))}>Cancel</button>}
        </div>
        <nav aria-label="Project views">
          <button aria-pressed={!report} onClick={() => select("")}>Application</button>
          {run.artifacts.filter(a => a.media_type.includes("json")).map(a =>
            <button key={a.id} aria-pressed={report?.id === a.id} onClick={() => select(a.id)}>
              {reportNames[a.type] ?? title(a.type)}
            </button>)}
        </nav>
        {report && <Report key={report.id} file={report}/>}
        <div hidden={!!report}>
          {ready && preview && (run.status === "succeeded" ? <SavedApp run={run} preview={preview}/> :
            <PreviewPanel preview={preview}/>)}
          {!ready && !busy && <p className="live-error">No application preview is available for this build.</p>}
        </div>
        <details key={ready ? "done" : "pending"} open={!ready && !report} className="live-agents">
          <summary>Agent activity <ChevronDown size={18}/></summary>
          {run.agents.map((agent,index) => <div key={agent.agent}>
            <span>{agent.status === "succeeded" ? <Check size={16}/> : String(index + 1).padStart(2,"0")}</span>
            <strong>{agent.agent === "qa" ? "QA" : title(agent.agent)}</strong>
            <p>{agent.message}</p>
            <small>{agent.status}</small>
          </div>)}
        </details>
      </>}
    </main>
  </div>;
}

const reportNames: Record<string,string> = {
  research_report: "Market research", business_strategy: "Strategy",
  product_requirements: "Product brief", qa_report: "QA results"
};
function title(key: string) {
  return key.replaceAll("_"," ").replace(/^./, letter => letter.toUpperCase());
}

function Report({file, saved, initial}: {file: {type: string; download_path: string}; saved?: boolean; initial?: Record<string, unknown>}) {
  const [content, setContent] = useState<Record<string,unknown> | undefined>(initial);
  const [failed, setFailed] = useState(false);
  const url = saved ? file.download_path : new URL(file.download_path, apiOrigin()).href;
  useEffect(() => {
    const controller = new AbortController();
    if (initial) return;
    fetch(url, {signal: controller.signal}).then(async response => {
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error();
      setContent(data);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [url, initial]);
  return <article className="live-report">
    <header><h2>{reportNames[file.type] ?? title(file.type)}</h2>{!saved && <a href={url}><ArrowDownToLine size={15}/> Download</a>}</header>
    {failed ? <p role="alert">Could not read the report. Please reload the page.</p> :
      !content ? <p role="status">Opening report…</p> : <>
        {["research_report","business_strategy"].includes(file.type) && <p>AI-generated market hypotheses. These claims have not been independently verified.</p>}
        {Object.entries(content).map(([key,value]) => {
          if (key === "evidence_status" || !value || (Array.isArray(value) && !value.length)) return null;
          return <section key={key}><h3>{title(key)}</h3>
            {Array.isArray(value) ? <ul>{value.map((item,i) => {
              if (typeof item === "string") return <li key={i}>{item}</li>;
              if (typeof item?.evidence !== "string" || typeof item.name !== "string") return null;
              return <li key={i}><strong>{title(item.name)} · {item.passed ? "Passed" : "Failed"}</strong><p>{item.evidence}</p></li>;
            })}</ul> : typeof value === "string" && <p>{value}</p>}
          </section>;
        })}
      </>}
  </article>;
}
