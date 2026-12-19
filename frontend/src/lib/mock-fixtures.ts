import type {
  AgentName, Artifact, ArtifactType, ApiError, Preview, Project, ProgressEvent, Run,
} from "./types";

export const agentDefinitions: Record<AgentName, { name: string; role: string; responsibilities: string; task: string; output: string; color: string }> = {
  manager: { name: "Manager", role: "Planning", responsibilities: "Translate the startup idea into a coordinated plan, dependencies and milestones.", task: "Define scope and execution plan", output: "Execution plan", color: "violet" },
  research: { name: "Researcher", role: "Intelligence", responsibilities: "Identify audiences, customer pain points, competitors and evidence gaps.", task: "Analyse market and customers", output: "Research & business strategy", color: "sky" },
  product: { name: "Product Manager", role: "Specification", responsibilities: "Prioritise MVP features and turn insights into actionable requirements.", task: "Write MVP requirements", output: "Product specification", color: "amber" },
  developer: { name: "Developer", role: "Engineering", responsibilities: "Generate prototype source files and run them in an isolated execution environment.", task: "Assemble prototype application", output: "Source files & execution log", color: "green" },
  qa: { name: "QA Engineer", role: "Verification", responsibilities: "Review execution evidence, test acceptance criteria and request bounded repairs.", task: "Validate prototype and test flows", output: "QA report", color: "rose" },
};

export const agentOrder = Object.keys(agentDefinitions) as AgentName[];
export const demoProject: Project = {
  id: "demo-fieldwork",
  name: "Fieldwork",
  idea: "A booking and client management workspace for independent service businesses.",
  created_at: "2026-12-19T08:00:00Z",
  updated_at: "2026-12-19T08:00:00Z",
  latest_run: null,
};
export const demoSteps = 10;
export const emptyPreview: Preview = {
  status: "unavailable", url: null, expires_at: null, provider: "mock", mode: "mock",
  port: null, reason: "No live sandbox is attached to this demonstration.",
};
const loadingPreview: Preview = { ...emptyPreview, status: "pending", reason: "Simulated build in progress" };
export const repairError: ApiError = {
  code: "DEMO_CHECK_FAILED", message: "Simulated booking validation check failed. A repair was requested.",
  retryable: true, details: {}, request_id: "demo-repair",
};

export function makeRun(projectId: string, runId: string, timestamp: string): Run {
  return {
    id: runId, project_id: projectId, status: "queued", created_at: timestamp,
    updated_at: timestamp, started_at: null, finished_at: null, progress_percent: 0,
    cancel_requested: false, artifacts: [], error: null,
    agents: agentOrder.map((agent) => ({
      agent, status: "pending", attempt: 0, started_at: null, finished_at: null, message: null, error: null,
    })),
  };
}

export interface SourceFile { path: string; language: string; content: string }
export const sourceFiles: SourceFile[] = [
  { path: "app.py", language: "Python", content: `from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="Fieldwork Prototype")

class Booking(BaseModel):
    customer: str
    service: str

bookings: list[Booking] = []

@app.get("/health")
def health():
    return {"status": "ok"}

@app.get("/bookings")
def list_bookings():
    return bookings

@app.post("/bookings", status_code=201)
def create_booking(booking: Booking):
    bookings.append(booking)
    return booking
` },
  { path: "requirements.txt", language: "Text", content: "fastapi\nuvicorn\npydantic\n" },
  { path: "README.md", language: "Markdown", content: "# Demonstration prototype\n\nSample booking API fixture. It has not been generated or executed by an agent.\n" },
  { path: "tests/test_bookings.py", language: "Python", content: `from fastapi.testclient import TestClient
from app import app

def test_health():
    response = TestClient(app).get("/health")
    assert response.status_code == 200

def test_create_booking():
    response = TestClient(app).post("/bookings", json={
        "customer": "Demo client",
        "service": "Consultation",
    })
    assert response.status_code == 201
` },
];

export const researchContent = {
  summary: "Small service businesses often coordinate bookings, reminders and customer details across separate tools. A focused workspace may reduce administrative overhead.",
  painPoints: [
    { title: "Fragmented scheduling", detail: "Appointments are spread across calendars, messages and spreadsheets.", impact: "High" },
    { title: "Manual follow-up", detail: "Confirmations and reminders consume time between client appointments.", impact: "High" },
    { title: "Limited customer history", detail: "Repeat customers may require searching several systems.", impact: "Medium" },
  ],
  audiences: [
    { title: "Independent consultants", detail: "Solo operators who manage appointments directly." },
    { title: "Local studios", detail: "Small teams with recurring client bookings." },
    { title: "Mobile service professionals", detail: "Businesses scheduling visits between locations." },
  ],
  opportunities: [
    { title: "Unified daily workflow", detail: "A single booking list with client context and status." },
    { title: "Faster setup", detail: "A narrowly scoped MVP requiring minimal configuration." },
  ],
  competitors: [
    { name: "Calendar-based scheduling tools", position: "Scheduling first", gap: "Limited business workflow context in the illustrative comparison." },
    { name: "General CRM systems", position: "Customer records first", gap: "Potentially more setup than a solo operator needs." },
    { name: "Manual spreadsheets", position: "Low cost", gap: "Manual coordination and updates." },
  ],
  assumptions: ["Customers would pay for reduced administrative time.", "A simple booking flow is sufficient for early adopters.", "Existing workflows can be replaced without costly migration."],
  sources: [] as { title: string; url: string; retrieved_at: string }[],
};
export const strategyContent = {
  model: "Subscription-based software for independent service businesses, with a limited free tier to validate adoption.",
  revenue: [
    { title: "Free", price: "$0", detail: "Basic booking management for early adopters." },
    { title: "Starter", price: "$12 / mo", detail: "Unlimited bookings and client records." },
    { title: "Team", price: "$29 / mo", detail: "Shared schedules and team workflows; future scope." },
  ],
  positioning: "A focused scheduling and client workspace for teams that have outgrown spreadsheets and do not need a complex CRM.",
  pricing: "Illustrative pricing hypotheses only. Validate willingness to pay with customer interviews before launch.",
  risks: [
    { title: "Low willingness to pay", severity: "High", mitigation: "Interview prospective customers and test pricing." },
    { title: "Established alternatives", severity: "Medium", mitigation: "Focus on a specific underserved workflow." },
    { title: "Adoption friction", severity: "Medium", mitigation: "Provide a minimal setup flow and clear import path." },
  ],
};
export const productContent = {
  features: [
    { name: "Booking management", priority: "P0", description: "Create, edit and list appointments.", story: "As an owner, I can manage bookings in one place.", criteria: "Creating a booking returns it in the booking list." },
    { name: "Client directory", priority: "P0", description: "Store customer contact information.", story: "As an owner, I can find a returning client.", criteria: "Search returns matching customer records." },
    { name: "Booking status", priority: "P1", description: "Track upcoming, completed and cancelled appointments.", story: "As an owner, I can see upcoming work.", criteria: "Status changes appear in the booking view." },
    { name: "Reminder settings", priority: "P2", description: "Configure future reminder preferences.", story: "As an owner, I can reduce manual follow-up.", criteria: "A reminder preference can be saved." },
  ],
  roadmap: [
    { phase: "MVP", detail: "Booking, client directory and status tracking." },
    { phase: "Validate", detail: "Pilot with early users and review workflow gaps." },
    { phase: "Expand", detail: "Explore reminders and integrations after feedback." },
  ],
};
export const qaChecks = [
  { name: "API health", detail: "Health endpoint returns HTTP 200", duration: "18 ms", initial: "passed" },
  { name: "Create booking", detail: "Valid booking returns HTTP 201", duration: "32 ms", initial: "passed" },
  { name: "Required fields", detail: "Missing customer is rejected", duration: "24 ms", initial: "failed" },
  { name: "Booking list", detail: "Created booking appears in list", duration: "21 ms", initial: "passed" },
] as const;

export const artifactContents: Record<ArtifactType, { name: string; label: string; content: string; mediaType: string }> = {
  research_report: { name: "research-report.md", label: "Research report", mediaType: "text/markdown", content: `# Demonstration research report\n\n${researchContent.summary}\n\n## Unverified assumptions\n${researchContent.assumptions.map(a => "- " + a).join("\n")}\n\nNo verified external sources were retrieved.\n` },
  business_strategy: { name: "business-strategy.md", label: "Business strategy", mediaType: "text/markdown", content: `# Demonstration business strategy\n\n${strategyContent.model}\n\n${strategyContent.positioning}\n\n${strategyContent.pricing}\n` },
  product_requirements: { name: "product-spec.json", label: "Product requirements", mediaType: "application/json", content: JSON.stringify({ mode: "mock", ...productContent }, null, 2) },
  design_spec: { name: "design-spec.md", label: "Design specification", mediaType: "text/markdown", content: "# Demonstration design specification\n\nUse a compact booking dashboard with a client list, appointment table and form.\n" },
  source_archive: { name: "source-bundle.json", label: "Source bundle", mediaType: "application/json", content: JSON.stringify({ mode: "mock", files: sourceFiles }, null, 2) },
  development_log: { name: "development-log.txt", label: "Development log", mediaType: "text/plain", content: "DEMO FIXTURE — no commands executed\nSample: application files prepared\nSample: simulated validation requested\n" },
  qa_report: { name: "qa-report.json", label: "QA report", mediaType: "application/json", content: JSON.stringify({ mode: "mock", executed: false, checks: qaChecks, simulated_repair: true }, null, 2) },
};

function makeArtifact(run: Run, type: ArtifactType, timestamp: string): Artifact {
  const fixture = artifactContents[type];
  const id = `${run.id}-${type}`;
  return {
    id, project_id: run.project_id, run_id: run.id, type, name: fixture.name,
    media_type: fixture.mediaType, size_bytes: new TextEncoder().encode(fixture.content).length,
    created_at: timestamp, provider: "mock", mode: "mock",
    download_path: `/api/v1/projects/${run.project_id}/runs/${run.id}/artifacts/${id}/download`,
  };
}

/** All events are scripted fixtures with contract-compatible envelopes. */
export function createDemoFrame(run: Run, step: number, sequence: number): ProgressEvent[] {
  const timestamp = new Date(new Date(run.created_at).getTime() + (step + 1) * 18000).toISOString();
  const result: ProgressEvent[] = [];
  function add<T extends ProgressEvent["type"]>(type: T, data: Extract<ProgressEvent, { type: T }>["data"]) {
    result.push({ sequence: ++sequence, type, project_id: run.project_id, run_id: run.id, timestamp, data } as ProgressEvent);
  }
  function agent(agent: AgentName, status: "running" | "succeeded" | "retrying" | "failed", attempt = 1, message?: string, error?: ApiError) {
    add("agent.status", { agent, status, attempt, message, error });
  }
  function progress(progress_percent: number, message: string) { add("run.progress", { progress_percent, message }); }
  function artifact(type: ArtifactType) { add("artifact.created", makeArtifact(run, type, timestamp)); }
  function log(text: string, stream: "stdout" | "stderr" | "system" = "system") {
    add("log.appended", { agent: "developer", attempt: step >= 7 ? 2 : 1, stream, text, provider: "mock", mode: "mock" });
  }
  switch (step) {
    case 0:
      add("run.status", { status: "running", progress_percent: 5 });
      agent("manager", "running", 1, "Preparing an illustrative execution plan");
      break;
    case 1:
      agent("manager", "succeeded", 1, "Plan and dependencies defined");
      agent("research", "running", 1, "Building illustrative customer and market findings");
      progress(20, "Research begins");
      break;
    case 2:
      agent("research", "succeeded", 1, "Research and strategy fixtures prepared");
      artifact("research_report"); artifact("business_strategy");
      agent("product", "running", 1, "Preparing MVP features and acceptance criteria");
      progress(40, "Product specification begins");
      break;
    case 3:
      agent("product", "succeeded", 1, "MVP requirements ready");
      artifact("product_requirements"); artifact("design_spec");
      agent("developer", "running", 1, "Assembling illustrative source files");
      add("preview.updated", loadingPreview);
      progress(60, "Prototype development");
      log("Sample project structure prepared");
      break;
    case 4:
      log("Sample dependencies resolved; no installation performed", "stdout");
      log("Sample application files prepared", "stdout");
      progress(68, "Source fixture ready");
      break;
    case 5:
      agent("developer", "succeeded", 1, "Source bundle fixture prepared");
      artifact("source_archive"); artifact("development_log");
      agent("qa", "running", 1, "Simulating acceptance checks");
      progress(80, "Quality checks begin");
      break;
    case 6:
      agent("qa", "failed", 1, "Required-field check failed in simulation", repairError);
      add("run.error", repairError);
      add("preview.updated", { ...emptyPreview, reason: "Simulated validation failed. Repair requested." });
      log("Illustrative validation error: required customer field", "stderr");
      progress(83, "Repair requested");
      break;
    case 7:
      agent("developer", "retrying", 2, "Applying simulated bounded repair");
      agent("qa", "retrying", 2, "Waiting for simulated repair");
      add("preview.updated", loadingPreview);
      log("Sample repair: add input validation");
      progress(88, "Repair attempt 1 of 2");
      break;
    case 8:
      agent("developer", "succeeded", 2, "Simulated repair complete");
      agent("qa", "running", 2, "Rechecking acceptance criteria");
      progress(95, "Verification in progress");
      break;
    case 9:
      agent("qa", "succeeded", 2, "All illustrative checks passed");
      artifact("qa_report");
      add("preview.updated", emptyPreview);
      add("run.status", { status: "succeeded", progress_percent: 100 });
      break;
  }
  return result;
}

export const previewBookings = [
  { customer: "Avery Chen", service: "Consultation", time: "10:00", status: "Confirmed" },
  { customer: "Jamie Rivera", service: "Discovery call", time: "11:30", status: "Upcoming" },
  { customer: "Morgan Lee", service: "Follow-up", time: "14:00", status: "Confirmed" },
];
