const DEFAULT_API_BASE_URL = "http://localhost:8000";

export async function checkBackend(signal: AbortSignal): Promise<void> {
  const baseUrl = new URL(
    process.env.NEXT_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL,
  );

  if (
    !["http:", "https:"].includes(baseUrl.protocol) ||
    baseUrl.username ||
    baseUrl.password ||
    baseUrl.pathname !== "/" ||
    baseUrl.search ||
    baseUrl.hash
  ) {
    throw new Error("Invalid backend origin");
  }

  const response = await fetch(new URL("/health", baseUrl), {
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    throw new Error("Health check failed");
  }

  const health: unknown = await response.json();
  if (
    typeof health !== "object" ||
    health === null ||
    !("status" in health) ||
    health.status !== "ok" ||
    !("service" in health) ||
    health.service !== "startupos-api"
  ) {
    throw new Error("Unexpected health response");
  }
}
