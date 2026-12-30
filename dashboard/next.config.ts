import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
  // The celebration animation is large and never changes under the same name: keep it in the browser's cache.
  async headers() {
    return [{ source: "/celebrate/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=2592000, immutable" }] }];
  },
};

export default nextConfig;
