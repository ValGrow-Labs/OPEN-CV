/// <reference types="vitest/config" />
import { execSync } from "node:child_process";
import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import basicSsl from "@vitejs/plugin-basic-ssl";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The commit a build came from, recorded in every Milestone 1C test report (m1c.html). Coolify passes SOURCE_COMMIT;
// a local build asks git; otherwise "unknown".
function buildCommit(): string {
  if (process.env.SOURCE_COMMIT) return process.env.SOURCE_COMMIT;
  try {
    return execSync("git rev-parse HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "unknown";
  }
}

// `npm run dev` proxies /api to the FastAPI backend on :8000.
// `npm run dev:https` serves over HTTPS on the LAN so phones can grant camera access
// (browsers only expose cameras on secure origins or localhost).
// GLOVESIZE_API_URL overrides the backend address, e.g. when port 8000 is taken.
const api = process.env.GLOVESIZE_API_URL ?? "http://127.0.0.1:8000";

export default defineConfig(({ mode }) => ({
  // Tailwind only processes stylesheets that import it: the approved interface's (src/approved/styles.css).
  plugins: [react(), tailwindcss(), ...(mode === "https" ? [basicSsl()] : [])],
  define: { __BUILD_COMMIT__: JSON.stringify(buildCommit()) },
  server: {
    port: 5173,
    proxy: { "/api": { target: api, changeOrigin: false } },
  },
  preview: {
    proxy: { "/api": { target: api, changeOrigin: false } },
  },
  optimizeDeps: { exclude: ["@techstark/opencv-js"] },
  build: {
    chunkSizeWarningLimit: 12000,
    // Two pages: the app (index.html) and the approved interface on the live engine (m1c.html, Milestone 1C).
    rollupOptions: { input: { main: resolve(__dirname, "index.html"), m1c: resolve(__dirname, "m1c.html") } },
  },
  // The coin worker is a module worker (vision/coinEngine.ts).
  worker: { format: "es" },
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
    testTimeout: 30000,
  },
}));
