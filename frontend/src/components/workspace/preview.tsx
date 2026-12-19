"use client";

import { useState } from "react";
import { CalendarDays, Monitor, Plus, Radio } from "lucide-react";
import { Button, PageHeading, Panel } from "@/components/ui/system";
import { previewBookings } from "@/lib/mock-fixtures";
import { useProjects } from "@/lib/project-store";
import { PreviewPanel } from "./preview-panel";
import { LivePreviewWorkspace } from "./live-preview";

function PrototypeSample() {
  const [bookings, setBookings] = useState(previewBookings);
  const [adding, setAdding] = useState(false);
  const [customer, setCustomer] = useState("");
  const [service, setService] = useState("");
  function addBooking(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!customer.trim() || !service.trim()) return;
    setBookings((previous) => [...previous, { customer: customer.trim(), service: service.trim(), time: "—", status: "Upcoming" }]);
    setCustomer("");
    setService("");
    setAdding(false);
  }

  return <div className="reference-app">
    <div className="reference-app-heading"><span className="reference-app-brand"><CalendarDays size={18} /> Fieldwork</span><span className="reference-demo">Interactive demo fixture</span></div>
    <div className="reference-app-body">
      <div className="prototype-heading"><div><h3>Today&apos;s bookings</h3><p>Sample appointments for a service business.</p></div><Button variant="secondary" onClick={() => setAdding(!adding)}><Plus size={15} /> New booking</Button></div>
      {adding && <form className="prototype-form" onSubmit={addBooking}><div className="form-field"><label htmlFor="sample-customer">Customer</label><input id="sample-customer" value={customer} onChange={event => setCustomer(event.target.value)} required /></div><div className="form-field"><label htmlFor="sample-service">Service</label><input id="sample-service" value={service} onChange={event => setService(event.target.value)} required /></div><Button type="submit" variant="primary">Add booking</Button></form>}
      <div className="reference-stats"><div><strong>{bookings.length}</strong><span>Appointments</span></div><div><strong>{bookings.filter(item => item.status === "Confirmed").length}</strong><span>Confirmed</span></div><div><strong>{bookings.filter(item => item.status === "Upcoming").length}</strong><span>Upcoming</span></div></div>
      <div className="table-scroll"><table><thead><tr><th>Client</th><th>Service</th><th>Time</th><th>Status</th></tr></thead><tbody>{bookings.map((booking, index) => <tr key={index}><td>{booking.customer}</td><td>{booking.service}</td><td>{booking.time}</td><td><span className="tag">{booking.status}</span></td></tr>)}</tbody></table></div>
    </div>
  </div>;
}

export function PreviewWorkspace() {
  const { selected } = useProjects();
  if (selected.mode === "live") return <LivePreviewWorkspace />;
  const sampleReady = selected.nextStep >= 6;
  return <>
    <PageHeading title="Application Preview" description="Inspect a prototype and its execution status." />
    <div className="status-summary"><span className="simple-icon"><Radio size={20} /></span><div><h3>{sampleReady ? "Sample prototype ready" : "Preview connection"}</h3><p>{sampleReady ? "Explore a working front-end fixture. No live sandbox was created." : selected.preview.reason || "Preview metadata from the execution provider"}</p></div><span className="tag">Mock provider</span></div>
    {sampleReady && <Panel title="Prototype preview" description="Interactive sample application · simulated output"><PrototypeSample /></Panel>}
    <Panel title="Live sandbox preview" action={<span className="tag">Isolated origin</span>}><PreviewPanel preview={selected.preview} /></Panel>
    {!sampleReady && <Panel title="Reference prototype layout" description="Interactive sample to explore before the demo completes"><PrototypeSample /></Panel>}
    <p className="detail-note"><Monitor size={14} /> A live preview appears when the backend supplies a valid URL.</p>
  </>;
}
