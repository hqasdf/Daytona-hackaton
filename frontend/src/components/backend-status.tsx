"use client";

import { useEffect, useState } from "react";
import { checkBackend } from "@/lib/api";

type ConnectionStatus = "checking" | "connected" | "unavailable";

export function BackendStatus() {
  const [status, setStatus] = useState<ConnectionStatus>("checking");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    let active = true;

    checkBackend(controller.signal)
      .then(() => {
        if (active) setStatus("connected");
      })
      .catch(() => {
        if (active) setStatus("unavailable");
      })
      .finally(() => window.clearTimeout(timeout));

    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [attempt]);

  const labels = {
    checking: "Checking connection",
    connected: "Connected",
    unavailable: "Unavailable",
  };

  return (
    <section className="rounded-xl border border-white/10 bg-white/5 p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-medium">Backend connection</h2>
          <p role="status" className="mt-2 text-sm text-zinc-300">
            {labels[status]}
          </p>
        </div>
        <button
          type="button"
          disabled={status === "checking"}
          onClick={() => {
            setStatus("checking");
            setAttempt((previous) => previous + 1);
          }}
          className="rounded-md border border-white/15 px-3 py-2 text-sm hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-4 disabled:opacity-50"
        >
          Retry
        </button>
      </div>
    </section>
  );
}
