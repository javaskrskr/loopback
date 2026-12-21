import type { IncomingMessage, ServerResponse } from 'node:http';
import { handler, routes } from './routes.ts';

export async function api(req: IncomingMessage, res: ServerResponse) {
  const name = (req.url || '').split('?')[0].slice('/api/'.length);
  const reply = {
    status(code: number) {
      res.statusCode = code;
      return reply;
    },
    json(body: unknown) {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.end(JSON.stringify(body));
    },
  };
  if (!routes.includes(name)) return reply.status(404).json({ error: 'Unknown API route.' });
  try {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 4000000) return reply.status(413).json({ error: 'Request too large.' });
      chunks.push(chunk);
    }
    const raw = Buffer.concat(chunks).toString('utf8');
    const body = JSON.parse(raw || '{}');
    await handler(name)({ method: req.method, body, raw, headers: req.headers }, reply);
  } catch {
    reply.status(400).json({ error: 'Invalid JSON request.' });
  }
}
