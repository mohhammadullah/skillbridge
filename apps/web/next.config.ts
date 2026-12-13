import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Linting is handled by the root ESLint flat config via `pnpm lint`.
  eslint: { ignoreDuringBuilds: true },
  // Phase 9: conservative security headers on every web response.
  // (No Content-Security-Policy here — the app relies on inline Next.js
  // runtime scripts; a CSP needs its own nonce rollout and is out of scope.)
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
        ],
      },
    ];
  },
};

export default nextConfig;
