// Local stand-in for Vercel Functions: serves api/room.ts on :8787.
// Run with: npm run dev:api   (Vite proxies /api here during `npm run dev`)
import { createServer } from 'node:http';
import { GET, POST } from '../api/room.js';

const PORT = Number(process.env.PORT ?? 8787);

createServer(async (req, res) => {
  const url = `http://localhost${req.url ?? '/'}`;
  if (!url.includes('/api/room')) {
    res.writeHead(404).end();
    return;
  }
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const request = new Request(url, {
    method: req.method,
    headers: { 'content-type': 'application/json' },
    body: req.method === 'POST' ? Buffer.concat(chunks).toString() : undefined,
  });
  const response = req.method === 'POST' ? await POST(request) : await GET(request);
  res.writeHead(response.status, { 'content-type': 'application/json' });
  res.end(await response.text());
}).listen(PORT, () => console.log(`dev api on http://localhost:${PORT}`));
