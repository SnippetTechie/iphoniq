import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // embedded Postgres ships WASM files; keep it out of the server bundle
  serverExternalPackages: ["@electric-sql/pglite"],
  partialPrefetching: true,
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          // no other site may show the app (or a bill) inside a frame
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // camera only for the IMEI scanner on our own pages; nothing else
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
        ],
      },
      {
        // bill links carry a secret token: keep them out of search engines
        source: "/b/:token*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
  // The whole app sits behind the staff login and renders in the browser,
  // so automatic instant-navigation checks don't apply.
  experimental: {
    // a shop's existing stock sheet can run to thousands of rows (Vercel caps requests at 4.5 MB)
    serverActions: { bodySizeLimit: "4mb" },
    instantInsights: {
      validationLevel: "manual-warning",
    },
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
