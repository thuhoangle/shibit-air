import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { APP_NAME } from "./shared/app-name.ts";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));
const isTest = Boolean(process.env["VITEST"]);

const appName = {
  name: "app-name",
  transformIndexHtml: (html: string) => html.replaceAll("%APP_NAME%", APP_NAME),
};

const PRIVATE_FILES = [
  "**/{.data,.wrangler,exports}/**",
  "*.{sqlite,sqlite3,db,csv,ics,fit,tcx,gpx}",
  "{*token*,credentials*,client_secret*}.json",
];

export default defineConfig({
  plugins: [react(), appName, ...(isTest ? [] : [cloudflare()])],
  resolve: {
    alias: [
      { find: /^#app\//, replacement: path("./src/") },
      { find: /^#shared\//, replacement: path("./shared/") },
      { find: /^#worker\//, replacement: path("./worker/") },
      { find: /^tinh-toan$/, replacement: path("./packages/tinh-toan/src/index.ts") },
      { find: /^tinh-toan\//, replacement: path("./packages/tinh-toan/src/") },
      { find: /^google-health\//, replacement: path("./packages/google-health/src/") },
    ],
  },
  server: {
    host: "127.0.0.1",
    port: Number(process.env["PORT"] ?? 8797),
    strictPort: true,
    fs: {
      allow: [path(".")],
      deny: [".env*", ".dev.vars*", "*.{pem,key,p12,crt}", "**/.git/**", ...PRIVATE_FILES],
    },
  },
  test: { include: ["{src,shared,worker,packages}/**/*.test.{ts,tsx}"] },
});
