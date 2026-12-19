import { Suspense } from "react";
import { WorkspaceDashboard } from "@/components/workspace/shell";

export default function WorkspacePage() {
  return <Suspense fallback={<main className="workspace-content"><p>Loading workspace…</p></main>}><WorkspaceDashboard /></Suspense>;
}
