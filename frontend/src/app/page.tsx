"use client";
import Image from 'next/image';
import Link from "next/link";
import { useEffect, useState, useRef } from "react";
import { ArrowUpRight, X, ArrowRight } from "lucide-react";
import { IdeaForm } from "@/components/idea-form";
import { Sculpture } from "@/components/sculpture";
import "./studio.css";

const guide = [
  ["Describe a problem", "Name your project and say who needs it. Include a concrete action, like choosing three lunches under $20."],
  ["Watch the build", "The manager scopes the idea. Research proposes market hypotheses and product turns them into testable requirements."],
  ["Try the prototype", "The developer generates source files. Daytona runs the app in isolation. QA checks the served files and HTTP response."],
  ["Take it with you", "Test the controls yourself, read the reports and download the source. Saved builds stay available after the sandbox closes."]
];
export default function Home() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [building, setBuilding] = useState(false);
  const [local, setLocal] = useState(false);
  useEffect(() => {
    const enabled = ["localhost","127.0.0.1","[::1]"].includes(location.hostname) || !!process.env.NEXT_PUBLIC_API_BASE_URL;
    const id = requestAnimationFrame(() => setLocal(enabled));
    return () => cancelAnimationFrame(id);
  }, []);
  return <div className="studio">
    <header><Link className="wordmark" href="/"><i aria-hidden="true"/>StartupOS</Link>
      <nav><button onClick={()=>dialog.current?.showModal()}>How it works</button>
        <Link href="/workspace">Sample workspace <ArrowUpRight size={16}/></Link></nav>
    </header>
    <main>
      <section>
        <h1>Build your<br/><em>first version.</em></h1>
        <p>Five agents turn a rough idea into a working prototype, a market brief and source code you can keep.</p>
        {local ? <IdeaForm onBuild={setBuilding}/> : <div className="tour">
          <Link href="/live?example=campusbites">Try CampusBites <ArrowRight size={20}/></Link>
          <small>Explore a saved build from a real Qwen and Daytona run.</small>
          <a href="https://github.com/hqasdf/Daytona-hackaton/tree/fix/merge-integration">Run your own build locally <ArrowUpRight size={16}/></a>
        </div>}
      </section>
      <figure><Sculpture building={building}/><figcaption>Move through the particles</figcaption></figure>
    </main>
    <footer><span>StartupOS &nbsp; / &nbsp; Singapore</span><Link href="/live?example=campusbites">See a finished build <ArrowUpRight size={15}/></Link></footer>
    <dialog ref={dialog} aria-labelledby="guide-heading">
      <button onClick={()=>dialog.current?.close()} aria-label="Close guide"><X/></button>
      <h2 id="guide-heading">How it works</h2>
      <Image src="/process.png" alt="" width={480} height={270} style={{width:"100%",height:140,objectFit:"cover",marginBottom:16}}/>{guide.map(([title,detail],i)=><article key={title}><b>0{i+1}</b><div><h3>{title}</h3><p>{detail}</p></div></article>)}
      <Link href="/live?example=campusbites">Explore CampusBites <ArrowRight size={16}/></Link>
    </dialog>
  </div>;
}
