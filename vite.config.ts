import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  root: "web",
  plugins: [react()],
  build: { outDir: "../dist", emptyOutDir: true },
  server: {
    port: 5173,
    allowedHosts: ["c42821aac4208191acf9f919180cbe1b--3000--preview.chatgpt.site"],
    proxy: { "/api": "http://127.0.0.1:8000" },
  },
});
