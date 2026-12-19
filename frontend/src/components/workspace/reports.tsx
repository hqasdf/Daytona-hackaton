"use client";

import { ArrowUpRight, BookOpen, CheckCircle2, CircleAlert, Lightbulb, Target, Users } from "lucide-react";
import { EmptyState, PageHeading, Panel } from "@/components/ui/system";
import { productContent, researchContent, strategyContent } from "@/lib/mock-fixtures";
import { useProjects } from "@/lib/project-store";
import type { ArtifactType } from "@/lib/types";
import { DemoActions } from "./mission-control";
import { LiveResearchWorkspace, LiveStrategyWorkspace, LiveRequirementsWorkspace } from "./live-reports";

function ReferenceNote() {
  const { selected } = useProjects();
  return <div className="reference-note"><CircleAlert size={16} /><span>Illustrative Fieldwork reference content for {selected.project.name}. Analysis and pricing are unverified assumptions.</span></div>;
}
function MissingReport({ type, label, children }: { type: ArtifactType; label: string; children: React.ReactNode }) {
  const { selected } = useProjects();
  const exists = selected.project.latest_run?.artifacts.some((artifact) => artifact.type === type);
  return exists ? children : <Panel><EmptyState title={`No ${label} yet`} description="Continue the demonstration until the responsible agent produces a sample report."><DemoActions /></EmptyState></Panel>;
}
export function ResearchWorkspace() {
  const { selected } = useProjects();
  if (selected.mode === "live") return <LiveResearchWorkspace />;
  return <>
    <PageHeading title="Research" description="Market intelligence, customer needs and evidence." />
    <ReferenceNote />
    <MissingReport type="research_report" label="research report">
      <Panel title="Market overview" action={<span className="tag tag-amber">AI analysis · mock</span>}>
        <p className="report-intro">{researchContent.summary}</p>
      </Panel>
      <div className="report-grid">
        <Panel title="Customer pain points" description="Illustrative customer problems"><div className="report-rows">{researchContent.painPoints.map((item) => <div className="report-row" key={item.title}><span className="simple-icon"><Target size={16} /></span><div><h3>{item.title}</h3><p>{item.detail}</p></div><span className={`tag ${item.impact === "High" ? "tag-amber" : ""}`}>{item.impact}</span></div>)}</div></Panel>
        <Panel title="Target audiences"><div className="report-rows">{researchContent.audiences.map((item) => <div className="report-row" key={item.title}><span className="simple-icon"><Users size={16} /></span><div><h3>{item.title}</h3><p>{item.detail}</p></div></div>)}</div></Panel>
      </div>
      <Panel title="Market opportunities"><div className="opportunity-grid">{researchContent.opportunities.map((item) => <div className="sub-card" key={item.title}><Lightbulb size={18} className="accent-text" /><h3>{item.title}</h3><p>{item.detail}</p></div>)}</div></Panel>
      <Panel title="Competitive landscape" description="Illustrative alternative categories; no verified competitor research."><div className="table-scroll"><table><thead><tr><th>Alternative</th><th>Positioning</th><th>Potential gap</th></tr></thead><tbody>{researchContent.competitors.map((item) => <tr key={item.name}><td className="table-strong">{item.name}</td><td>{item.position}</td><td>{item.gap}</td></tr>)}</tbody></table></div></Panel>
      <div className="report-grid">
        <Panel title="Verified sources" action={<span className="tag">0 sources</span>}>{researchContent.sources.length === 0 ? <EmptyState title="No verified sources" description="This demonstration did not retrieve external research." /> : researchContent.sources.map((source) => <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer" className="text-link">{source.title}<ArrowUpRight size={14} /></a>)}</Panel>
        <Panel title="Unverified assumptions" action={<span className="tag tag-amber">Needs validation</span>}><ul className="check-list">{researchContent.assumptions.map((assumption) => <li key={assumption}><CircleAlert size={15} className="warning-text" />{assumption}</li>)}</ul></Panel>
      </div>
    </MissingReport>
  </>;
}
export function StrategyWorkspace() {
  const { selected } = useProjects();
  if (selected.mode === "live") return <LiveStrategyWorkspace />;
  return <>
    <PageHeading title="Business Strategy" description="Business model, monetisation and competitive positioning." />
    <ReferenceNote />
    <MissingReport type="business_strategy" label="business strategy">
      <Panel title="Business model" action={<span className="tag">Subscription SaaS</span>}><p className="report-intro">{strategyContent.model}</p></Panel>
      <Panel title="Revenue streams & pricing" description="Pricing assumptions for validation"><div className="pricing-grid">{strategyContent.revenue.map((item, index) => <div key={item.title} className={`pricing-card ${index === 1 ? "pricing-selected" : ""}`}><h3>{item.title}</h3><div className="price">{item.price}</div><p>{item.detail}</p></div>)}</div><p className="detail-note">{strategyContent.pricing}</p></Panel>
      <Panel title="Competitive positioning"><div className="report-row"><span className="simple-icon"><Target size={18} /></span><p className="report-intro">{strategyContent.positioning}</p></div></Panel>
      <Panel title="Business risks"><div className="table-scroll"><table><thead><tr><th>Risk</th><th>Severity</th><th>Mitigation</th></tr></thead><tbody>{strategyContent.risks.map((risk) => <tr key={risk.title}><td className="table-strong">{risk.title}</td><td><span className={`tag ${risk.severity === "High" ? "tag-amber" : ""}`}>{risk.severity}</span></td><td>{risk.mitigation}</td></tr>)}</tbody></table></div></Panel>
    </MissingReport>
  </>;
}
export function RequirementsWorkspace() {
  const { selected } = useProjects();
  if (selected.mode === "live") return <LiveRequirementsWorkspace />;
  return <>
    <PageHeading title="Product Requirements" description="MVP feature scope, user stories and acceptance criteria." />
    <ReferenceNote />
    <MissingReport type="product_requirements" label="product specification">
      <Panel title="MVP feature priorities" action={<span className="panel-meta">{productContent.features.length} features</span>}>
        <div className="table-scroll"><table><thead><tr><th>Feature</th><th>Priority</th><th>Description</th></tr></thead><tbody>{productContent.features.map((feature) => <tr key={feature.name}><td className="table-strong">{feature.name}</td><td><span className={`tag ${feature.priority === "P0" ? "tag-violet" : feature.priority === "P1" ? "tag-sky" : ""}`}>{feature.priority}</span></td><td>{feature.description}</td></tr>)}</tbody></table></div>
      </Panel>
      <Panel title="User stories & acceptance criteria"><div className="report-rows">{productContent.features.map((feature) => <div className="story-row" key={feature.name}><span className="simple-icon"><BookOpen size={16} /></span><div><h3>{feature.name}</h3><p>{feature.story}</p><div className="criteria"><CheckCircle2 size={14} />{feature.criteria}</div></div></div>)}</div></Panel>
      <Panel title="Product roadmap"><div className="roadmap">{productContent.roadmap.map((phase, index) => <div className="roadmap-item" key={phase.phase}><span className="roadmap-index">{index + 1}</span><h3>{phase.phase}</h3><p>{phase.detail}</p></div>)}</div></Panel>
    </MissingReport>
  </>;
}
