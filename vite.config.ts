import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  base: "./",
  plugins: [react()],
  optimizeDeps: { exclude: ["@imgly/background-removal", "onnxruntime-web"] },
  worker: { format: "es" },
  build: { target: "es2022" },
});
