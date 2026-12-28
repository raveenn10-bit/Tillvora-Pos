var _a;
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
export default defineConfig({
    plugins: [react()],
    clearScreen: false,
    server: { port: 1420, strictPort: true, watch: { ignored: ["**/src-tauri/**"] }, proxy: { "/ipc": "http://127.0.0.1:".concat((_a = process.env.BRIDGE_PORT) !== null && _a !== void 0 ? _a : 1430) } },
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    build: { target: "chrome110", sourcemap: false },
});
