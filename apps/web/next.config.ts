import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Linting is handled by the root ESLint flat config via `pnpm lint`.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
