"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/system";
import { projectApi } from "@/lib/api";

export type BuildResult = {
  name: string;
  source: Record<"index.html" | "styles.css" | "app.js", string>;
  reports: Record<string, Record<string, unknown>>;
  archive: string;
};

export function IdeaForm({onBuild, remote = false}: {onBuild?: (busy: boolean) => void; remote?: boolean}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [idea, setIdea] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (name.trim().length < 2 || idea.trim().length < 10) {
      setError("Enter a project name and at least 10 characters describing your idea.");
      return;
    }
    setError("");
    setSubmitting(true); onBuild?.(true);
    try {
      if (remote) {
        const input = event.currentTarget.querySelector<HTMLInputElement>("#team-code");
        const code = input?.value.trim();
        if (!code || !input) throw new Error("Enter your team access code.");
        input.value = "";
        const response = await fetch("/api/build", {
          method: "POST",
          headers: {"Content-Type": "application/json", Authorization: "Bearer " + code},
          body: JSON.stringify({name: name.trim(), idea: idea.trim()}),
          redirect: "error", cache: "no-store",
        });
        const data = await response.json().catch(() => null);
        if (!response.ok || !data?.archive || !data?.source || !data?.reports || !data?.name) {
          throw new Error(typeof data?.error === "string" ? data.error : "Could not complete the build. Please try again.");
        }
        const {name: projectName, source, reports, archive} = data;
        const id = crypto.randomUUID();
        try {
          sessionStorage.setItem("startupos:build:" + id, JSON.stringify({name: projectName, source, reports, archive}));
        } catch {
          throw new Error("This browser could not save the build. Allow storage and free up space in this tab.");
        }
        router.push("/live?remote=" + id);
        return;
      }
      const project = await projectApi.create({ name: name.trim(), idea: idea.trim() });
      const run = await projectApi.start(project.id, crypto.randomUUID());
      router.push("/live?project=" + project.id + "&run=" + run.id);
    } catch (error) {
      setSubmitting(false); onBuild?.(false);
      setError(remote && error instanceof Error ? error.message : "Could not start the build. Check your Bizmaker API connection.");
    }
  }
  return <form id="idea-form" className="idea-form" aria-busy={submitting} onSubmit={submit}>
    <div className="form-field"><label htmlFor="project-name">Project name</label><input id="project-name" disabled={submitting} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. CampusBites" required maxLength={60} autoComplete="off" /></div>
    <div className="form-field"><label htmlFor="project-idea">Describe your startup idea</label><textarea id="project-idea" disabled={submitting} value={idea} onChange={(event) => setIdea(event.target.value)} placeholder="Help students plan lunches on a $20 budget. Track cost and protein as they choose meals." required rows={5} maxLength={1000} /></div>
    {remote && <div className="form-field">
      <label htmlFor="team-code">Team access code</label>
      <input id="team-code" type="password" required disabled={submitting} autoComplete="off" placeholder="Enter your team code" />
    </div>}
    {error && <p role="alert" className="form-error">{error}</p>}
    <Button type="submit" variant="primary" disabled={submitting} className="form-submit">{submitting ? <><LoaderCircle size={17} className="status-spinner" /> Building prototype</> : <>Build prototype <ArrowRight size={17} /></>}</Button>
    <p className="form-note" role="status">{remote && submitting ? "Keep this tab open while Qwen and Daytona build and verify your app." : "Powered by Qwen Cloud and Daytona"}</p>
  </form>;
}
