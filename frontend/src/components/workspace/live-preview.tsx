"use client";

import { useState } from "react";
import { ArrowDownToLine, Code2, Radio } from "lucide-react";
import { Button, EmptyState, PageHeading, Panel } from "@/components/ui/system";
import { saveBlob, type SourceFiles } from "@/lib/artifacts";
import { retryArtifact, useProjects } from "@/lib/project-store";
import { ArtifactDownload, useArtifact } from "./live-artifact";
import { PreviewPanel } from "./preview-panel";

function SourceViewer({ files }: { files: SourceFiles }) {
  const [file, setFile] = useState<keyof SourceFiles>("index.html");
  return <>
    <div className="source-tabs">
      {(Object.keys(files) as (keyof SourceFiles)[]).map(name => <Button key={name} variant={name === file ? "primary" : "secondary"} onClick={() => setFile(name)} aria-pressed={name === file}><Code2 size={15} />{name}</Button>)}
      <Button onClick={() => saveBlob(new Blob([files[file]], { type: "text/plain" }), file)}><ArrowDownToLine size={15} />Download file</Button>
    </div>
    <pre className="source-code" tabIndex={0} aria-label={`Generated source ${file}`}>{files[file]}</pre>
  </>;
}
export function LivePreviewWorkspace() {
  const { selected } = useProjects();
  const { artifact, loaded } = useArtifact("source_archive");
  const preview = selected.preview;
  return <>
    <PageHeading title="Application Preview" description="Interactive preview from the generated application source." />
    <div className="status-summary"><span className="simple-icon"><Radio size={20} /></span><div><h3>{preview.status === "available" && preview.url ? "Sandbox preview available" : loaded?.html ? "Generated application ready" : "Preview connection"}</h3><p>{loaded?.html ? "The backend-generated files are rendered in a restricted browser iframe." : preview.reason || "Waiting for a backend preview or generated application files."}</p></div><span className="tag">{preview.provider || artifact?.provider || "No provider yet"}</span></div>
    {artifact?.mode === "mock" && <div className="reference-note">The backend supplied mock source files. This preview is simulated.</div>}
    <Panel title="Application preview" action={<span className="tag">Restricted iframe</span>}><PreviewPanel preview={preview} html={loaded?.html} /></Panel>
    <Panel title="Generated source files" description="Actual Developer Agent output" action={<ArtifactDownload artifact={artifact} label="Download ZIP" />}>
      {!artifact ? <EmptyState title="Source files pending" description="The Developer Agent has not created a source archive yet." /> :
        loaded?.files ? <SourceViewer key={artifact.id} files={loaded.files} /> :
          loaded?.status === "error" ? <EmptyState title="Source preview unavailable" description={loaded.error || "The generated archive could not be opened."}><Button onClick={() => retryArtifact(artifact)}>Retry</Button></EmptyState> :
            <EmptyState title="Loading generated files" description="Retrieving the source archive from the backend." />}
    </Panel>
  </>;
}
