// Tiny static server. PREFIX serves the game from a subpath, as GitHub Pages does.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('../../', import.meta.url)), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
export function serve(prefix = '/the-last-shop/') {
  return new Promise(done => { const s = createServer(async (q, r) => { const path = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (!path.startsWith(prefix)) { r.writeHead(404).end(); return; } const file = normalize(join(ROOT, path.slice(prefix.length) || 'index.html')); try { if (!file.startsWith(ROOT)) throw 0; const b = await readFile(file); r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(b); } catch { r.writeHead(404).end(); } }).listen(0, '127.0.0.1', () => done({ url: `http://127.0.0.1:${s.address().port}${prefix}`, close: () => s.close() })); });
}
