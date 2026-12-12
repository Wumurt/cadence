import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const base = process.env.CADENCE_BASE || '/';
const port = Number(process.env.CADENCE_PORT || 4174);
const files = new Map([
  ['index.html', 'text/html; charset=utf-8'],
  ['assets/styles.css', 'text/css; charset=utf-8'],
  ['assets/app.js', 'text/javascript; charset=utf-8'],
  ['assets/model.js', 'text/javascript; charset=utf-8'],
  ['assets/icon.svg', 'image/svg+xml'],
  ['assets/icon-192.png', 'image/png'],
  ['assets/icon-512.png', 'image/png'],
  ['manifest.webmanifest', 'application/manifest+json'],
  ['sw.js', 'text/javascript; charset=utf-8'],
]);

const server = createServer(async (request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  const file = pathname === base ? 'index.html' : pathname.startsWith(base) ? pathname.slice(base.length) : '';
  const mime = files.get(file);
  if (!mime || !['HEAD', 'GET'].includes(request.method)) {
    response.writeHead(404).end('Not found');
    return;
  }
  try {
    const content = await readFile(new URL(file, root));
    response.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-cache' });
    response.end(request.method === 'HEAD' ? undefined : content);
  } catch (error) {
    response.writeHead(500).end('Unable to read application file');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Cadence http://127.0.0.1:${server.address().port}${base}`);
});
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.once(signal, () => server.close());
}
