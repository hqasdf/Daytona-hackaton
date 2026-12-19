"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/system";
import { projectApi } from "@/lib/api";

export function IdeaForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [idea, setIdea] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (name.trim().length < 2 || idea.trim().length < 10) {
      setError("Enter a project name and at least 10 characters describing your idea.");
      return;
    }
    setError("");
    setSubmitting(true);
    try {
      const project = await projectApi.create({ name: name.trim(), idea: idea.trim() });
      const run = await projectApi.start(project.id, crypto.randomUUID());
      router.push("/live?project=" + project.id + "&run=" + run.id);
    } catch {
      setSubmitting(false);
      setError("Could not start the build. Check your StartupOS API connection.");
    }
  }
  return <form className="idea-form" onSubmit={submit}>
    <div className="form-field"><label htmlFor="project-name">Project name</label><input id="project-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Fieldwork" required maxLength={60} autoComplete="off" /></div>
    <div className="form-field"><label htmlFor="project-idea">Describe your startup idea</label><textarea id="project-idea" value={idea} onChange={(event) => setIdea(event.target.value)} placeholder="What problem will you solve, and who are your customers?" required rows={5} maxLength={1000} /></div>
    {error && <p role="alert" className="form-error">{error}</p>}
    <Button type="submit" variant="primary" disabled={submitting} className="form-submit">{submitting ? <><LoaderCircle size={17} className="status-spinner" /> Creating project</> : <>Build my project <ArrowRight size={17} /></>}</Button>
    <p className="form-note">Uses Qwen Cloud and Daytona through your configured backend.</p>
  </form>;
}
