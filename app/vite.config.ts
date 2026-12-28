import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    target: "es2020",
    chunkSizeWarningLimit: 850,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/three")) {
            return "vendor-three";
          }
          if (id.includes("node_modules/react") || id.includes("node_modules/scheduler")) {
            return "vendor-react";
          }
          if (id.includes("/src/woodworking/") || id.includes("\\src\\woodworking\\")) {
            return "woodworking-suite";
          }
          if (id.includes("/src/cad/") || id.includes("\\src\\cad\\")) {
            return "fusion-cad";
          }
        },
      },
    },
  },
});
