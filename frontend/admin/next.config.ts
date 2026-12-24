import path from "node:path";

import type { NextConfig } from "next";

// Design tokens, fonts and a few dependency-free helpers are shared with frontend/web.
const frontendRoot = path.join(__dirname, "..");

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  images: { unoptimized: true },
  turbopack: { root: frontendRoot },
  outputFileTracingRoot: frontendRoot,
};

export default config;
