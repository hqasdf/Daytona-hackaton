import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Development policy is maintained in the repository root AGENTS.md.
  agentRules: false,
  devIndicators: false,
  experimental: {
    agentUpgrade: false,
  },
};

export default nextConfig;
