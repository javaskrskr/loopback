import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    {
      name: 'loopback-local-api',
      transformIndexHtml(html, ctx) {
        if (ctx.server || mode !== 'demo') return html;
        return {
          html,
          tags: [
            {
              tag: 'meta',
              attrs: {
                property: 'og:image',
                content: 'https://loopback-qa.vercel.app/loopback-preview.jpg',
              },
            },
          ],
        };
      },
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
    },
  ],
  server: { port: 5173 },
}));
