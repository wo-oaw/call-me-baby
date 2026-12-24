import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  resolve:
    mode === "e2e"
      ? {
          alias: {
            "@livekit/components-react": fileURLToPath(
              new URL("./e2e/mocks/livekit-components-react.tsx", import.meta.url),
            ),
            "livekit-client": fileURLToPath(
              new URL("./e2e/mocks/livekit-client.ts", import.meta.url),
            ),
          },
        }
      : undefined,
  build: {
    rollupOptions: {
      input: {
        main: "index.html",
        parentVideoCall: "parent-video-call.html",
      },
    },
  },
}));
