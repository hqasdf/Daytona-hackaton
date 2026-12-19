"use client";

import { useEffect, useRef } from "react";

// Sample a trefoil tube in 3D. Pointer displacement is local to the canvas.
export function Sculpture({ building }: { building: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const tau = Math.PI * 2;
    const {sin, cos, hypot} = Math;
    const points: number[][] = [];
    for (let i = 0; i < 440; i++) {
      const t = tau * i / 440;
      const x = sin(t)+2*sin(2*t), y = cos(t)-2*cos(2*t), z = -sin(3*t);
      const dx = cos(t)+4*cos(2*t), dy = -sin(t)+4*sin(2*t), dz = -3*cos(3*t);
      const h = hypot(dx,dy), len = hypot(h,dz);
      for (let j=0; j<58; j++) {
        const angle = tau*j/58+t*2;
        const r = .69+.06*sin(6*t);
        const a = r*cos(angle), b = r*sin(angle);
        const seed = (i*491+j*97)%997/997;
        points.push([x-a*dy/h-b*dx*dz/(h*len),y+a*dx/h-b*dy*dz/(h*len),z+b*h/len,seed]);
      }
    }
    let frame = 0, w=0, height=0, px=-1e4, py=-1e4, phase=0, last=0;
    let visible = true;
    function draw(time:number) {
      if (!ctx) return;
      if (!reduced.matches && time-last<32) { frame=requestAnimationFrame(draw); return; }
      phase+=Math.min(50,time-last)*.00024;
      last=time;
      ctx.clearRect(0,0,w,height);
      const angle=phase+.6, c=cos(angle), s=sin(angle), scale=Math.min(w,height)/8.6;
      const tilt=.45+.21*sin(phase*1.7);
      const ct=cos(tilt), st=sin(tilt);
      const colors=["#7c1908","#a9270a","#d1350b","#ed420c","#ff5418","#ff6d30"];
      for(const [x,y,z,seed] of points) {
        const u=x*c-y*s, v=x*s+y*c, depth=z*ct+v*st;
        const k=scale*10/(10-depth);
        let X=w*.5+u*k, Y=height*.5+(v*ct-z*st)*k;
        const ax=X-px, ay=Y-py;
        const spread=reduced.matches?0:Math.max(0,1-(ax*ax+ay*ay)/(scale*scale*2.5));
        const drift=building && !reduced.matches ? Math.min(1,phase*6) : 0;
        const scatter=scale*(spread*spread+drift)*(seed+.3);
        X+=scatter*(cos(seed*73)+drift*2);
        Y+=scatter*sin(seed*79);
        const size=Math.max(.75,k*.033);
        ctx.fillStyle=colors[Math.min(5,Math.max(0,Math.floor(3+depth*1.24)))];
        ctx.fillRect(X,Y,size,size);
      }
      if (!reduced.matches && visible) frame=requestAnimationFrame(draw);
    }
    function refresh() {
      cancelAnimationFrame(frame);
      const ratio=Math.min(devicePixelRatio,2);
      w=canvas.clientWidth; height=canvas.clientHeight;
      canvas.width=w*ratio; canvas.height=height*ratio;
      ctx?.setTransform(ratio,0,0,ratio,0,0);
      if (visible) frame=requestAnimationFrame(draw);
    }
    function move(e:PointerEvent) {px=e.offsetX; py=e.offsetY;}
    function leave(){px=py=-1e4;}
    const resize=new ResizeObserver(refresh);
    const visibility=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;refresh();});
    resize.observe(canvas);visibility.observe(canvas);
    reduced.addEventListener("change",refresh);
    canvas.addEventListener("pointermove",move);
    canvas.addEventListener("pointerleave",leave);
    return ()=>{cancelAnimationFrame(frame);resize.disconnect();visibility.disconnect();
      reduced.removeEventListener("change",refresh);canvas.removeEventListener("pointermove",move);
      canvas.removeEventListener("pointerleave",leave);};
  },[building]);
  return <canvas aria-hidden="true" ref={ref}/>;
}
