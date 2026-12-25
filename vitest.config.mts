import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

// Unit and component tests. Browser (end-to-end) tests live in e2e/ and run
// with Playwright instead (npm run test:e2e).
// Images imported in components become Next.js-style image data, as they do in the app.
const staticImages: Plugin = {
  name: "static-images",
  enforce: "pre",
  load(id) {
    if (!/\.(webp|png|jpe?g)$/.test(id)) return null;
    const src = id.split("/src/").pop();
    return `export default { src: "/${src}", width: 800, height: 600, blurDataURL: "data:image/png;base64,iVBORw0KGgo=" };`;
  },
};

export default defineConfig({
  plugins: [react(), staticImages],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    // So tests can stand in for the next/headers that Better Auth sets cookies with.
    server: { deps: { inline: [/better-auth/] } },
  },
});
