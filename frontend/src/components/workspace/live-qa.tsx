"use client";

import { CheckCircle2, Circle, GitBranch, ShieldCheck, TriangleAlert } from "lucide-react";
import { EmptyState, PageHeading, Panel, StatusBadge } from "@/components/ui/system";
import { record, strings, text } from "@/lib/artifacts";
import { useProjects } from "@/lib/project-store";
import { ArtifactDownload, LiveReport } from "./live-artifact";
import { DemoActions } from "./mission-control";

export function LiveQAWorkspace() {
  const { selected } = useProjects();
  const qa = selected.project.latest_run?.agents.find(agent => agent.agent === "qa");
  return <>
    <PageHeading title="Quality Assurance" description="Actual sandbox evidence and acceptance coverage." action={<DemoActions />} />
    <LiveReport type="qa_report">{(report, artifact) => {
      const checks = Array.isArray(report.checks) ? report.checks.map(record) : [];
      const passed = checks.filter(check => check.passed === true).length;
      const failed = checks.filter(check => check.passed === false).length;
      const unverified = strings(report.unverified_criteria);
      const repairs = strings(report.repair_instructions);
      const verdict = text(report.verdict) || "unknown";
      return <>
        <div className="qa-metrics">
          <div className="metric"><div className="metric-top">Passed <CheckCircle2 size={17} className="success-text" /></div><div className="metric-value">{passed}</div><small>Recorded checks</small></div>
          <div className="metric"><div className="metric-top">Failed <TriangleAlert size={17} className="danger-text" /></div><div className="metric-value">{failed}</div><small>Recorded checks</small></div>
          <div className="metric"><div className="metric-top">Unverified <GitBranch size={17} /></div><div className="metric-value">{unverified.length}</div><small>Acceptance criteria</small></div>
        </div>
        <Panel title="QA verdict" action={<ArtifactDownload artifact={artifact} />}><div className="report-row"><span className={`tag ${verdict === "passed" ? "tag-green" : "tag-amber"}`}>{verdict}</span><p className="report-intro">{text(report.summary) || "No QA summary supplied."}</p></div></Panel>
        <Panel title="Recorded evidence" action={<StatusBadge status={qa?.status ?? "pending"} />}>
          {checks.length ? <div className="table-scroll"><table><thead><tr><th>Check</th><th>Outcome</th><th>Evidence</th></tr></thead><tbody>{checks.map((check,index) => {
            const status = check.passed === true ? "passed" : check.passed === false ? "failed" : "unknown";
            return <tr key={index}><td><strong className="table-strong">{text(check.name) || "Unnamed check"}</strong><span className="table-sub">{text(check.kind) || "Unknown type"}{text(check.criterion) ? ` · ${text(check.criterion)}` : ""}</span></td><td><span className={`check-result ${status}`}>{status === "passed" ? <CheckCircle2 size={15} /> : status === "failed" ? <TriangleAlert size={15} /> : <Circle size={15} />}{status}</span></td><td>{text(check.evidence) || "Evidence not supplied."}</td></tr>;
          })}</tbody></table></div> : <EmptyState title="No recorded checks" description="The QA artifact did not contain check evidence." />}
        </Panel>
        <Panel title="Unverified criteria">{unverified.length ? <ul className="check-list">{unverified.map((criterion,index) => <li key={index}><Circle size={14} />{criterion}</li>)}</ul> : <p className="detail-note">No unverified criteria listed in this report.</p>}</Panel>
        <Panel title="Repair recommendations">{repairs.length ? <ul className="check-list">{repairs.map((item,index) => <li key={index}><GitBranch size={14} />{item}</li>)}</ul> : <p className="detail-note">No repairs recommended. This does not imply that every requirement was tested.</p>}</Panel>
        <div className={`verification-banner ${verdict === "passed" ? "verified" : verdict === "failed" ? "verification-error" : ""}`}><ShieldCheck size={25} /><div><h3>{verdict === "passed" ? "QA report passed" : verdict === "failed" ? "QA reported failures" : "Verification coverage is partial or unknown"}</h3><p>Only checks recorded by the backend are displayed.</p></div></div>
      </>;
    }}</LiveReport>
  </>;
}
