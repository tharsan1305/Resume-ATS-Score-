import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:3000",
        changeOrigin: true,
      },
    },
  },
  // Unit tests only. Browser flows in e2e/ run under Playwright.
  test: {
    include: ["src/**/*.test.{js,jsx}"],
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
