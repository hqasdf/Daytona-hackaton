"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/system";
import { createProject } from "@/lib/project-store";
import { errorMessage } from "@/lib/api";
import type { Mode } from "@/lib/types";

export function IdeaForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [idea, setIdea] = useState("");
  const [mode, setMode] = useState<Mode>("live");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim() || !idea.trim() || idea.trim().length > 1000) {
      setError("Enter a project name and an idea of up to 1,000 characters.");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      const project = await createProject({ name: name.trim(), idea: idea.trim() }, mode);
      router.push(mode === "live" ? `/workspace?project=${encodeURIComponent(project.id)}` : "/workspace");
    } catch (cause) {
      setSubmitting(false);
      setError(errorMessage(cause));
    }
  }
  return <form className="idea-form" onSubmit={submit}>
    <div className="form-modes" role="group" aria-label="Execution mode">
      <Button variant={mode === "live" ? "primary" : "secondary"} aria-pressed={mode === "live"} disabled={submitting} onClick={() => { setMode("live"); setError(""); }}>Live mode</Button>
      <Button variant={mode === "mock" ? "primary" : "secondary"} aria-pressed={mode === "mock"} disabled={submitting} onClick={() => { setMode("mock"); setError(""); }}>Demo mode</Button>
    </div>
    <div className="form-field"><label htmlFor="project-name">Project name</label><input id="project-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Fieldwork" required maxLength={120} autoComplete="off" /></div>
    <div className="form-field"><label htmlFor="project-idea">Describe your startup idea</label><textarea id="project-idea" value={idea} onChange={(event) => setIdea(event.target.value)} placeholder="What problem will you solve, and who are your customers?" required rows={5} maxLength={1000} /></div>
    {error && <p role="alert" className="form-error">{error}</p>}
    <Button type="submit" variant="primary" disabled={submitting} className="form-submit">{submitting ? <><LoaderCircle size={17} className="status-spinner" /> Creating project</> : <>{mode === "live" ? "Create live project" : "Create demo project"} <ArrowRight size={17} /></>}</Button>
    <p className="form-note">{mode === "live" ? "Uses the real backend and configured AI providers." : "Agent execution and outputs are simulated."}</p>
  </form>;
}
