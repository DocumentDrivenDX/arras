// SPDX-License-Identifier: MIT OR Apache-2.0

import { copyFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { scopeCss } from "./scripts/scope-css.ts";

// The static read-only host (ADR-031, CONTRACT-012): the Graph Browser over files, in dist-static, with
// relative asset URLs so any static file host and any path prefix works. `npm run build:static`; then
// `npm run stage:static -- OUT MODULE.umf.json GRAPH.graph.json` puts a module and its graph beside it.
// The pinned Lini runtime that `umf-visual` draws diagrams with (a fenced `umf-visual` block): its two files go
// beside the page as `lini-runtime/`, where the renderer fetches them and checks their SHA-256 (ADR-032).
const LINI_FILES = ["lini_wasm.js", "lini_wasm_bg.wasm"];
const liniRuntime = (): Plugin => ({
  name: "arras-lini-runtime",
  apply: "build",
  closeBundle() {
    const from = resolve(
      import.meta.dirname,
      "node_modules/@documentdrivendx/umf-visual/dist/lini-runtime",
    );
    const to = resolve(import.meta.dirname, "dist-static/lini-runtime");
    mkdirSync(to, { recursive: true });
    for (const f of LINI_FILES) copyFileSync(resolve(from, f), resolve(to, f));
  },
});

export default defineConfig({
  css: { postcss: { plugins: [scopeCss()] } },
  base: "./",
  plugins: [react(), tailwindcss(), liniRuntime()],
  build: {
    outDir: resolve(import.meta.dirname, "dist-static"),
    emptyOutDir: true,
    rollupOptions: { input: { index: resolve(import.meta.dirname, "static.html") } },
  },
});
