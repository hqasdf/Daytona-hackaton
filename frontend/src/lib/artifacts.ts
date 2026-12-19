import { unzipSync } from "fflate";
import type { Artifact, ArtifactType } from "./types";

export type ReportData = Record<string, unknown>;
export type SourceFiles = Record<"index.html" | "styles.css" | "app.js", string>;
export type LoadedArtifact = {
  status: "loading" | "ready" | "error";
  blob?: Blob;
  report?: ReportData;
  files?: SourceFiles;
  html?: string;
  error?: string;
};
const sourceNames = ["index.html", "styles.css", "app.js"] as const;
const MAX_FILE = 128_000;

export function record(value: unknown): ReportData {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as ReportData : {};
}
export function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}
export function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && !!item.trim()) : [];
}
export function artifactLabel(type: ArtifactType | undefined, name?: string) {
  const labels: Record<ArtifactType, string> = {
    research_report: "Research report", business_strategy: "Business recommendations",
    product_requirements: "Product requirements", design_spec: "Design specification",
    source_archive: "Source archive", development_log: "Development log", qa_report: "QA report",
  };
  return (type && labels[type]) || name || "Artifact";
}
export async function readArtifact(artifact: Artifact, blob: Blob): Promise<LoadedArtifact> {
  if (artifact.type === "source_archive") {
    const data = new Uint8Array(await blob.arrayBuffer());
    const decoded = unzipSync(data, { filter: (file) =>
      sourceNames.some(name => name === file.name) && file.originalSize <= MAX_FILE,
    });
    const files = {} as SourceFiles;
    for (const name of sourceNames) {
      const bytes = decoded[name];
      if (!bytes || bytes.length === 0 || bytes.length > MAX_FILE) throw new Error(`Missing or oversized generated file: ${name}`);
      files[name] = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    }
    return { status: "ready", blob, files, html: buildPreviewDocument(files) };
  }
  if (artifact.media_type?.includes("json") || artifact.name?.endsWith(".json") ||
      ["research_report", "business_strategy", "product_requirements", "qa_report"].includes(artifact.type)) {
    const parsed: unknown = JSON.parse(await blob.text());
    return { status: "ready", blob, report: record(parsed) };
  }
  return { status: "ready", blob };
}

function dataUrl(mime: string, value: string) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `data:${mime};base64,${btoa(binary)}`;
}

/** Assemble the three approved source files as inert text for a sandboxed iframe. */
export function buildPreviewDocument(files: SourceFiles) {
  const stylesheet = dataUrl("text/css", files["styles.css"]);
  const script = dataUrl("text/javascript", files["app.js"]);
  let html = files["index.html"];
  // SourceManifest restricts link/script assets to these two relative paths.
  const replaceAsset = (tag: "link" | "script", attr: "href" | "src", filename: string, url: string) => {
    const name = filename.replace(".", "\\.");
    const asset = new RegExp(`(\\b${attr}\\s*=\\s*)(?:"(?:\\./)?${name}"|'(?:\\./)?${name}'|(?:\\./)?${name}(?=\\s|>))`, "i");
    let found = false;
    html = html.replace(new RegExp(`<${tag}\\b[^>]*>`, "gi"), (match) => match.replace(asset, (_, prefix: string) => {
      found = true;
      return `${prefix}"${url}"`;
    }));
    if (!found) throw new Error(`Generated HTML does not reference ${filename}.`);
  };
  replaceAsset("link", "href", "styles.css", stylesheet);
  replaceAsset("script", "src", "app.js", script);
  const csp = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src data: \'unsafe-inline\'; style-src data: \'unsafe-inline\'; img-src data:; font-src data:; connect-src \'none\'; form-action \'none\'; base-uri \'none\'; object-src \'none\'; frame-src \'none\'">';
  // The policy must be encountered before any generated markup.
  const doctype = html.match(/^\s*<!doctype[^>]*>/i);
  return doctype ? doctype[0] + csp + html.slice(doctype[0].length) : "<!doctype html>" + csp + html;
}

export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name || "artifact";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
