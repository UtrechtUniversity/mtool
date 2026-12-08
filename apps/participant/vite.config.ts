import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";

// `vite preview`, which the e2e tests run, caches as deploy/nginx.conf does, so the performance
// measurements (#69) match the deployment. Its file server would otherwise send "no-cache".
const cacheLikeNginx: Plugin = {
  name: "cache-like-nginx",
  configurePreviewServer(server) {
    server.middlewares.use((req, res, next) => {
      const cacheControl = req.url?.startsWith("/assets/") ? "public, max-age=31536000, immutable" : req.url?.startsWith("/participant/") ? "public, max-age=3600" : null;
      if (cacheControl) {
        const setHeader = res.setHeader.bind(res);
        res.setHeader = (name, value) => setHeader(name, name.toLowerCase() === "cache-control" ? cacheControl : value);
        res.setHeader("Cache-Control", cacheControl);
      }
      next();
    });
  },
};

export default defineConfig({
  plugins: [tailwindcss(), reactRouter(), cacheLikeNginx],
  server: {
    proxy: { "/api": process.env.API_URL ?? "http://localhost:3000" },
  },
});
