import { execSync } from "node:child_process";

import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import "./env";

/**
 * Build version, baked into the browser and server bundles and sent on every response
 * (lib/app-version). deploy/update.sh sets NJD_APP_VERSION per deploy; otherwise the git
 * commit is used. Must be identical everywhere next.config is evaluated during one build,
 * so it never uses the clock.
 */
function resolveAppVersion(): string {
  const fromEnv = process.env.NJD_APP_VERSION?.trim();
  if (fromEnv) return fromEnv;
  try {
    return execSync("git rev-parse --short=12 HEAD", {
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString()
      .trim();
  } catch {
    return "dev";
  }
}

const appVersion = process.env.NODE_ENV === "development" ? "dev" : resolveAppVersion();

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const nextConfig: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  env: {
    NEXT_PUBLIC_APP_VERSION: appVersion,
  },
  serverExternalPackages: [
    "tesseract.js",
    "tesseract.js-core",
    "@aws-sdk/client-s3",
    "harfbuzzjs",
    "playwright",
  ],
  outputFileTracingIncludes: {
    "/**/*": [
      "./node_modules/harfbuzzjs/**/*.wasm",
      "./lib/official-documents/assets/NotoNaskhArabic-Regular.ttf",
      "./lib/official-documents/handover/assets/**",
      "./public/brand/j-communities-light.png",
    ],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-DNS-Prefetch-Control", value: "on" },
          // Keep in sync with APP_VERSION_HEADER in lib/app-version/app-version.ts.
          { key: "x-njd-app-version", value: appVersion },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "15mb",
      allowedOrigins: [
        "njd-crm.com",
        "www.njd-crm.com",
        "app.njd-crm.com",
        "https://njd-crm.com",
        "https://www.njd-crm.com",
        "https://app.njd-crm.com",
        "cs-njd.duckdns.org",
        "https://cs-njd.duckdns.org",
        "localhost:3000",
        "localhost:3001",
      ],
    },
  },
};

export default withNextIntl(nextConfig);
