import { defineConfig } from "vite";

// Builds the interactive playground (not the library: that's `npm run build`).
export default defineConfig({
  root: "playground",
  base: "./", // works from any path, e.g. GitHub Pages
  build: { outDir: "../playground-dist", emptyOutDir: true },
});
