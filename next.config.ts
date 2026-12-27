import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Small self-contained server bundle for the Docker image.
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  // Files with everyone in a large organization. Vercel's own limit is 4.5 MB.
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  // The Help guides are read as files, so keep them beside the server. The help chat reads them from any dashboard page.
  outputFileTracingIncludes: { "/help/**": ["./src/content/help/*.md"], "/dashboard/**": ["./src/content/help/*.md"], "/dashboard": ["./src/content/help/*.md"] },
  // Basic protections for every page. No referrer means private survey links
  // never leak to other sites through links on the page.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
