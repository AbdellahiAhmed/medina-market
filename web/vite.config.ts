import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
    plugins: [react(), tailwindcss()],
    // React, Radix et TanStack Query forment le socle commun (~170 ko gzip).
    build: { chunkSizeWarningLimit: 600 },
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    // En développement, l'API Express tourne sur le port 3000.
    server: { proxy: { "/api": "http://localhost:3000" } },
});
