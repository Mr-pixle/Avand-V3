import path from "path";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['PORT', 'AVAND_DEV_API_TARGET', 'AVAND_TLS_CERT_FILE']);
  const protocol = env.AVAND_TLS_CERT_FILE ? 'https' : 'http';
  const target = env.AVAND_DEV_API_TARGET || `${protocol}://127.0.0.1:${env.PORT || '8080'}`;
  return {
    server: {
      proxy: { '/api': { target, changeOrigin: false } },
    },
    plugins: [react()],
    resolve: {
      alias: { "@": path.resolve(import.meta.dirname, "./src") },
    },
  };
});
