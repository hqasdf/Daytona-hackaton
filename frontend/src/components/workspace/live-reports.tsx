"use client";

import { CircleAlert, Lightbulb, Target, Users } from "lucide-react";
import { EmptyState, PageHeading, Panel } from "@/components/ui/system";
import { strings, text } from "@/lib/artifacts";
import { ArtifactDownload, LiveReport, useArtifact } from "./live-artifact";

function ReportList({ items }: { items: string[] }) {
  return items.length ? <ul className="check-list">{items.map((item,index) => <li key={index}><span className="muted">•</span>{item}</li>)}</ul> : <p className="detail-note">Not supplied by the agent.</p>;
}
function Note({ children }: { children: React.ReactNode }) {
  return <div className="reference-note"><CircleAlert size={16} /><span>{children}</span></div>;
}
export function LiveResearchWorkspace() {
  return <>
    <PageHeading title="Research" description="Market intelligence from the Research Agent." />
    <Note>Backend-generated research. Market findings are model-generated hypotheses with no verified external sources.</Note>
    <LiveReport type="research_report">{(report, artifact) => <>
      <Panel title="Market overview" action={<ArtifactDownload artifact={artifact} />}><p className="report-intro">{text(report.evidence_status) === "unverified_hypotheses" ? "Unverified market hypotheses. Validate these findings with real customers." : "Evidence status: " + (text(report.evidence_status) || "not supplied")}</p></Panel>
      <div className="report-grid"><Panel title="Customer pain points"><ReportList items={strings(report.pain_points)} /></Panel><Panel title="Target audiences"><ReportList items={strings(report.customer_segments)} /></Panel></div>
      <Panel title="Market opportunities and differentiation"><div className="report-rows">{strings(report.differentiation).length ? strings(report.differentiation).map((item,index) => <div className="report-row" key={index}><span className="simple-icon"><Lightbulb size={16} /></span><p>{item}</p></div>) : <ReportList items={[]} />}</div></Panel>
      <Panel title="Competitive landscape" description="Potential competitors and substitutes"><ReportList items={strings(report.competitor_hypotheses)} /></Panel>
      <div className="report-grid"><Panel title="Verified sources"><EmptyState title="No verified sources" description="The Research Agent labels this report as hypotheses." /></Panel><Panel title="Validation steps"><ReportList items={strings(report.validation_steps)} /></Panel></div>
      <Panel title="Revenue hypotheses"><ReportList items={strings(report.revenue_hypotheses)} /></Panel>
    </>}</LiveReport>
  </>;
}
export function LiveStrategyWorkspace() {
  const { loaded: research } = useArtifact("research_report");
  return <>
    <PageHeading title="Business Strategy" description="Execution plan, business recommendations and monetisation hypotheses." />
    <Note>Business strategy uses the Manager Agent’s plan and the Research Agent’s revenue hypotheses. These recommendations require market validation.</Note>
    <LiveReport type="business_strategy">{(report, artifact) => <>
      <Panel title="Business objective" action={<ArtifactDownload artifact={artifact} />}><p className="report-intro">{text(report.objective) || text(report.idea) || "Objective not supplied."}</p></Panel>
      <div className="report-grid"><Panel title="Execution strategy"><ReportList items={strings(report.steps)} /></Panel><Panel title="Revenue streams & pricing hypotheses"><ReportList items={strings(research?.report?.revenue_hypotheses)} /></Panel></div>
      <Panel title="Competitive positioning"><div className="report-row"><span className="simple-icon"><Target size={18} /></span><ReportList items={strings(research?.report?.differentiation)} /></div></Panel>
      <div className="report-grid"><Panel title="Constraints"><ReportList items={strings(report.constraints)} /></Panel><Panel title="Assumptions and business risks"><ReportList items={strings(report.assumptions)} /></Panel></div>
      <Panel title="Planned deliverables"><ReportList items={strings(report.deliverables)} /></Panel>
    </>}</LiveReport>
  </>;
}
export function LiveRequirementsWorkspace() {
  return <>
    <PageHeading title="Product Requirements" description="Live Product Agent feature scope, user stories and acceptance criteria." />
    <LiveReport type="product_requirements">{(report, artifact) => {
      const features = strings(report.features);
      return <>
        <Panel title={text(report.name) || "MVP specification"} action={<ArtifactDownload artifact={artifact} />}><p className="report-intro">{text(report.goal) || "Product goal not supplied."}</p></Panel>
        <Panel title="MVP feature priorities" description="Order returned by the Product Agent" action={<span className="panel-meta">{features.length} features</span>}>
          {features.length ? <div className="table-scroll"><table><thead><tr><th>Priority order</th><th>Feature</th></tr></thead><tbody>{features.map((feature,index) => <tr key={index}><td><span className="tag tag-violet">{index+1}</span></td><td className="table-strong">{feature}</td></tr>)}</tbody></table></div> : <ReportList items={[]} />}
        </Panel>
        <div className="report-grid"><Panel title="User stories"><div className="report-row"><span className="simple-icon"><Users size={16} /></span><ReportList items={strings(report.user_stories)} /></div></Panel><Panel title="Acceptance criteria"><ReportList items={strings(report.acceptance_criteria)} /></Panel></div>
        <Panel title="Design direction"><p className="report-intro">{text(report.design_direction) || "Design direction not supplied."}</p></Panel>
      </>;
    }}</LiveReport>
  </>;
}
