"use client";

import { useState } from "react";
import { Clock3, ExternalLink as ExternalIcon, LoaderCircle, Monitor, TriangleAlert } from "lucide-react";
import { ExternalLink } from "@/components/ui/system";
import type { Preview } from "@/lib/types";

function safePreviewUrl(preview: Preview, now: number): string | null {
  if (preview.status !== "available" || !preview.url || preview.mode === "mock" ||
      (preview.expires_at && Date.parse(preview.expires_at) <= now)) return null;
  try {
    const url = new URL(preview.url);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      (typeof window !== "undefined" && url.origin === window.location.origin)) return null;
    return url.href;
  } catch { return null; }
}
export function PreviewPanel({ preview, compact = false }: { preview: Preview; compact?: boolean }) {
  const [now] = useState(Date.now);
  const url = safePreviewUrl(preview, now);
  const pending = preview.status === "pending";
  const failed = preview.status === "unavailable" && preview.reason?.toLowerCase().includes("failed");
  const expired = preview.status === "expired" || (preview.expires_at && Date.parse(preview.expires_at) <= now);
  const Icon = pending ? LoaderCircle : failed ? TriangleAlert : expired ? Clock3 : Monitor;
  const title = url ? "Running" : pending ? "Waiting for preview" : failed ? "Preview failed" : expired ? "Preview expired" : "Preview unavailable";
  return <div className={`preview-panel ${compact ? "preview-compact" : ""}`}>
    <div className="preview-browser"><span className="browser-dots"><i /><i /><i /></span><span className="preview-address">{url ? new URL(url).origin : "Sandbox preview"}</span>{url && <a href={url} target="_blank" rel="noopener noreferrer" aria-label="Open preview in new tab"><ExternalIcon size={14} /></a>}</div>
    {url ? <><iframe src={url} title="Application preview" sandbox="allow-scripts allow-forms" referrerPolicy="no-referrer" /><div className="preview-footer"><span className="success-text">Running</span><ExternalLink href={url}>Open preview</ExternalLink></div></> :
      <div className="preview-placeholder"><span className={`preview-icon ${failed ? "danger-text" : ""}`}><Icon size={compact ? 22 : 36} className={pending ? "status-spinner" : ""} strokeWidth={1.5} /></span><strong>{title}</strong><p>{preview.reason || "A valid live preview URL is required."}</p>{preview.mode === "mock" && <span className="mini-label">Demo · no live runtime</span>}</div>}
  </div>;
}
