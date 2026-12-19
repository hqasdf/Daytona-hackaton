"use client";

import { CheckCircle2, Circle, GitBranch, ShieldCheck, TriangleAlert } from "lucide-react";
import { EmptyState, PageHeading, Panel, StatusBadge } from "@/components/ui/system";
import { qaChecks } from "@/lib/mock-fixtures";
import { useProjects } from "@/lib/project-store";
import { DemoActions } from "./mission-control";
import { LiveQAWorkspace } from "./live-qa";

export function QAWorkspace() {
  const { selected } = useProjects();
  if (selected.mode === "live") return <LiveQAWorkspace />;
  const run = selected.project.latest_run;
  const qa = run?.agents.find((agent) => agent.agent === "qa");
  const step = selected.nextStep;
  const started = step >= 6;
  const failed = step >= 7 && step < 10;
  const completed = step >= 10 && run?.status === "succeeded";
  const results = qaChecks.map((check) => ({ ...check, status: !started || step === 6 ? "pending" : completed ? "passed" : check.initial }));
  const passed = results.filter((check) => check.status === "passed").length;
  const failures = results.filter((check) => check.status === "failed").length;
  return <>
    <PageHeading title="Quality Assurance" description="Acceptance checks, repair attempts and verification outcomes." action={<DemoActions />} />
    <div className="reference-note"><ShieldCheck size={16} /><span>Every check below is explicitly simulated. No automated tests were run against a generated application.</span></div>
    <div className="qa-metrics"><div className="metric"><div className="metric-top">Passed <CheckCircle2 size={17} className="success-text" /></div><div className="metric-value">{passed}</div><small>of {qaChecks.length} sample checks</small></div><div className="metric"><div className="metric-top">Failed <TriangleAlert size={17} className="danger-text" /></div><div className="metric-value">{failures}</div><small>Simulated failed checks</small></div><div className="metric"><div className="metric-top">Repair attempts <GitBranch size={17} /></div><div className="metric-value">{step >= 8 ? 1 : 0}<span className="metric-denominator"> / 2</span></div><small>Illustrative bounded retries</small></div></div>
    <Panel title="Acceptance test results" action={<StatusBadge status={qa?.status ?? "pending"} />}>
      {!started ? <EmptyState icon="clock" title="Verification pending" description="QA begins after the Developer agent prepares the prototype." /> :
        <div className="table-scroll"><table><thead><tr><th>Check</th><th>Outcome</th><th>Sample duration</th></tr></thead><tbody>{results.map((check) => <tr key={check.name}><td><strong className="table-strong">{check.name}</strong><span className="table-sub">{check.detail}</span></td><td><span className={`check-result ${check.status}`}>{check.status === "passed" ? <CheckCircle2 size={15} /> : check.status === "failed" ? <TriangleAlert size={15} /> : <Circle size={15} />}{check.status}</span></td><td>{check.status === "pending" ? "—" : check.duration}</td></tr>)}</tbody></table></div>}
    </Panel>
    <Panel title="Repair history">{step < 7 ? <EmptyState title="No repair attempts" description="Failed checks will appear here when demonstrated." /> :
      <div className="report-rows"><div className="report-row"><span className="simple-icon"><TriangleAlert size={17} className="warning-text" /></span><div><h3>Required-field validation</h3><p>Simulated failure led to repair attempt 1.</p></div><span className={`tag ${completed ? "tag-green" : "tag-amber"}`}>{completed ? "Resolved" : "Repair requested"}</span></div>{step >= 8 && <div className="report-row"><span className="simple-icon"><GitBranch size={17} /></span><div><h3>Developer repair</h3><p>Illustrative input validation fix.</p></div><span className="tag">{completed ? "Rechecked" : "In progress"}</span></div>}</div>}
    </Panel>
    <div className={`verification-banner ${completed ? "verified" : failed ? "verification-error" : ""}`}><ShieldCheck size={25} /><div><h3>{completed ? "Sample verification complete" : failed ? "Simulated check requires repair" : "Verification pending"}</h3><p>{completed ? "All illustrative checks passed after one repair. Live verification is still unavailable." : failed ? "The demo workflow will apply a bounded repair and recheck." : "Results will be available after the simulated QA stage."}</p></div></div>
  </>;
}
