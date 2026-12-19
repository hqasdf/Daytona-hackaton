import { BackendStatus } from "@/components/backend-status";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-6 px-6 py-16">
      <header>
        <h1 className="text-4xl font-semibold tracking-tight">StartupOS</h1>
        <p className="mt-3 text-zinc-400">Development foundation</p>
      </header>
      <BackendStatus />
    </main>
  );
}
