import { defineConfig } from "vite";
import path from "node:path";
import tailwindcss from "@tailwindcss/postcss";
export default defineConfig({ root: __dirname, css: { postcss: { plugins: [tailwindcss()] } }, esbuild: { jsx: "automatic" }, resolve: { alias: { "@": path.resolve(__dirname, "../../src"), "convex/react": path.resolve(__dirname, "convex.ts"), "next/navigation": path.resolve(__dirname, "navigation.ts") } }, server: { host: "127.0.0.1", port: 6798, strictPort: true, fs: { allow: [path.resolve(__dirname, "../.."), path.resolve(__dirname, "../../node_modules")] } } });
