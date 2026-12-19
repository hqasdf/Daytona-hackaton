"use client";

import type { ReactNode } from "react";
import { ArrowDownToLine } from "lucide-react";
import { Button, EmptyState, Panel } from "@/components/ui/system";
import { artifactLabel, saveBlob, type ReportData } from "@/lib/artifacts";
import { retryArtifact, useProjects } from "@/lib/project-store";
import type { Artifact, ArtifactType } from "@/lib/types";
import { DemoActions } from "./mission-control";

export function useArtifact(type: ArtifactType) {
  const { selected } = useProjects();
  const artifact = (selected.project.latest_run?.artifacts ?? []).find(item => item.type === type);
  return { artifact, loaded: artifact ? selected.loadedArtifacts[artifact.id] : undefined };
}
export function ArtifactDownload({ artifact, label = "Download" }: { artifact?: Artifact; label?: string }) {
  const { selected } = useProjects();
  const blob = artifact ? selected.loadedArtifacts[artifact.id]?.blob : undefined;
  return <Button disabled={!blob || !artifact} onClick={() => { if (blob && artifact) saveBlob(blob, artifact.name || `${artifact.type}.json`); }}>
    <ArrowDownToLine size={15} /> {label}
  </Button>;
}
export function LiveReport({ type, children }: { type: ArtifactType; children: (report: ReportData, artifact: Artifact) => ReactNode }) {
  const { artifact, loaded } = useArtifact(type);
  if (!artifact) return <Panel><EmptyState title={`No ${artifactLabel(type).toLowerCase()} yet`} description="This result appears when the corresponding backend agent produces an artifact."><DemoActions /></EmptyState></Panel>;
  if (!loaded || loaded.status === "loading") return <Panel><EmptyState icon="clock" title="Loading artifact" description="Retrieving the backend-generated report." /></Panel>;
  if (loaded.status === "error") return <Panel><EmptyState title="Report unavailable" description={loaded.error || "The artifact could not be read."}><div className="artifact-actions"><Button onClick={() => retryArtifact(artifact)}>Retry</Button><ArtifactDownload artifact={artifact} /></div></EmptyState></Panel>;
  return <>{artifact.mode === "mock" && <div className="reference-note">The backend supplied a mock artifact. These results are simulated.</div>}{!artifact.mode && <div className="reference-note">The backend did not supply artifact provenance.</div>}{children(loaded.report ?? {}, artifact)}</>;
}
