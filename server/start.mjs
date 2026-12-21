import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { api } from './http.ts';

const mime = {
  html: 'text/html; charset=utf-8',
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  wav: 'audio/wav',
  svg: 'image/svg+xml',
  png: 'image/png',
  ico: 'image/x-icon',
  jpg: 'image/jpeg',
};
const port = Number(process.env.PORT || 8080);
const server = createServer(async (req, res) => {
  const path = (req.url || '/').split('?')[0];
  if (path.startsWith('/api/')) return api(req, res);
  const file = path === '/' ? '/index.html' : path;
  if (
    ['GET', 'HEAD'].includes(req.method) &&
    /^\/(?:index\.html|mc-wrapup\.wav|favicon\.(?:svg|ico)|favicon-32\.png|apple-touch-icon\.png|loopback-preview\.jpg|assets\/[\w.-]+\.(?:css|js|mjs))$/.test(
      file,
    )
  ) {
    try {
      const data = await readFile('dist' + file);
      res.writeHead(200, { 'Content-Type': mime[file.split('.').pop()], 'Content-Length': data.length });
      res.end(data);
      return;
    } catch {
      /* Missing build asset. */
    }
  }
  res.writeHead(404).end();
});
server.listen(port, process.env.LOOPBACK_BIND || '0.0.0.0', () =>
  console.log('Loopback listening on port', server.address().port),
);
