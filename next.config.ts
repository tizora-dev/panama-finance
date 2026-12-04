import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow external tunnel domains to access the dev server (HMR websocket)
  // Without this, JS does not work when accessed via cloudflared or localtunnel
  allowedDevOrigins: [
    "*.trycloudflare.com",
    "*.loca.lt",
  ],
  experimental: {
    agentUpgrade: "security",
  },
};

export default nextConfig;
