/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  // The ticket picture is drawn on the server with the same fonts as the event page
  serverExternalPackages: ["@napi-rs/canvas"],
  outputFileTracingIncludes: { "/api/tickets/image": ["./src/assets/fonts/**"], "/[church]/[event]/ticket/[code]": ["./src/assets/fonts/**"] },
  // The service worker must never be cached, so every visitor picks up fixes to it straight away
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }, { key: "Service-Worker-Allowed", value: "/" }] }];
  },
};
