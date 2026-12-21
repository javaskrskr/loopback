import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react(), {
    name: 'loopback-local-api',
    configureServer(server) {
      if (server.config.server.host === undefined || server.config.server.host === 'localhost') {
        process.env.LOOPBACK_LOCAL_DEV = 'true';
      }
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next();
        const { api } = await server.ssrLoadModule('/server/http.ts');
        await api(req, res);
      });
    },
  }],
  server: { port: 5173 },
});
