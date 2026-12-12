import { fileURLToPath, URL } from "node:url";

import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    port: 5173,
    strictPort: false,
    // Both local services are reached through this dev server, so the browser
    // never makes a cross-origin request and no CORS configuration is needed.
    proxy: {
      // Python FastAPI backend (routes under /api/v1).
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
      // Rust engine on 127.0.0.1:8787; the /engine prefix is stripped.
      "/engine": {
        target: "http://127.0.0.1:8787",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/engine/, ""),
      },
      // Local Blender bridge on 127.0.0.1:8788; the /blender prefix is stripped.
      "/blender": {
        target: "http://127.0.0.1:8788",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/blender/, ""),
      },
    },
  },
  preview: {
    port: 4173,
    strictPort: false,
  },
});
