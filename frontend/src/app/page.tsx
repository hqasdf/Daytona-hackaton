import Link from "next/link";
import { ArrowRight, CircleCheck, Code2, FileText, GitBranch, ShieldCheck } from "lucide-react";
import { Brand, DemoBadge } from "@/components/ui/system";
import { IdeaForm } from "@/components/idea-form";

const steps = [
  { icon: GitBranch, title: "Plan & research", detail: "Turn a business idea into a structured plan." },
  { icon: FileText, title: "Specify the product", detail: "Define MVP features and acceptance criteria." },
  { icon: Code2, title: "Develop a prototype", detail: "Coordinate application source and execution." },
  { icon: ShieldCheck, title: "Verify & deliver", detail: "Review sample reports and verification outcomes." },
];
export default function Home() {
  return <div className="landing-page">
    <header className="landing-header"><Link href="/" aria-label="StartupOS home"><Brand /></Link><div className="landing-nav"><DemoBadge /><Link href="/workspace" className="button button-secondary">Open workspace <ArrowRight size={15} /></Link></div></header>
    <main className="landing-main">
      <section className="landing-hero">
        <div className="hero-copy"><span className="hero-kicker"><span className="demo-dot" /> Autonomous startup development</span><h1>From an idea<br />to a working<br /><span>startup.</span></h1><p>Research your market, define your MVP, build a prototype and verify the results in one coordinated workspace.</p><Link href="/workspace" className="button button-secondary hero-demo-link">Explore Mission Control <ArrowRight size={17} /></Link><div className="hero-check"><CircleCheck size={16} /> Explore the complete workflow in demo mode</div></div>
        <div id="idea-form" className="form-card hero-form"><div className="form-card-label"><span className="simple-icon"><GitBranch size={20} /></span><div><h2>Start your project</h2><p>Tell StartupOS what you want to build.</p></div></div><IdeaForm /></div>
      </section>
      <section className="landing-steps" aria-label="StartupOS workflow">{steps.map(({ icon: Icon, title, detail }) => <div className="landing-step" key={title}><Icon size={23} strokeWidth={1.6} /><h2>{title}</h2><p>{detail}</p></div>)}</section>
      <div className="landing-bottom"><div><strong>Explore the demonstration workspace</strong><p>Five specialised agents, a single project workspace, and a sample application preview.</p></div><Link href="/workspace" className="button button-primary">Open Mission Control <ArrowRight size={16} /></Link></div>
    </main>
  </div>;
}
