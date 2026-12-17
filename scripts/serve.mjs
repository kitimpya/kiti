// Minimal production static server for the built site (dist/). No dependencies.
// Used when a host needs a long-running start command (e.g. HCode). Cloudflare Pages does not need it.
// - listens on $PORT (default 8080) and 0.0.0.0
// - clean URLs: /counties/nairobi -> /counties/nairobi/ -> index.html
// - applies the global headers from dist/_headers and the redirects from dist/_redirects
// - serves dist/404.html for unknown paths
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const PORT = Number(process.env.PORT) || 8080;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.topojson': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.webmanifest': 'application/manifest+json' };

if (!fs.existsSync(path.join(ROOT, 'index.html'))) {
  console.error(`dist/index.html not found. Run "npm run build" first (or set it as the build command).`);
  process.exit(1);
}

// Global headers from the "/*" block of _headers.
const headers = {};
try {
  let inGlobal = false;
  for (const line of fs.readFileSync(path.join(ROOT, '_headers'), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    if (!/^\s/.test(line)) { inGlobal = line.trim() === '/*'; continue; }
    if (inGlobal) { const i = line.indexOf(':'); if (i > 0) headers[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
  }
} catch {}

// Redirects: "/from/:slug /to/:slug/ 301" or exact paths.
const redirects = [];
try {
  for (const line of fs.readFileSync(path.join(ROOT, '_redirects'), 'utf8').split('\n')) {
    const [from, to, code] = line.trim().split(/\s+/); if (!from || !to || from.startsWith('#')) continue;
    const keys = []; const re = new RegExp('^' + from.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }).replace(/\*/g, '(.*)') + '$');
    redirects.push({ re, keys, to, code: Number(code) || 301 });
  }
} catch {}

function send(res, status, file, extra = {}) {
  const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const cache = /\/(assets|media|fonts|data)\//.test(file) ? 'public, max-age=3600' : 'public, max-age=300';
  res.writeHead(status, { ...headers, 'Content-Type': type, 'Cache-Control': cache, ...extra });
  fs.createReadStream(file).pipe(res);
}

http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  for (const r of redirects) {
    const m = p.match(r.re);
    if (m && r.code >= 300 && r.code < 400) {
      let to = r.to; r.keys.forEach((k, i) => { to = to.replace(':' + k, m[i + 1]); });
      if (to !== p) { res.writeHead(r.code, { Location: to }).end(); return; }
    }
  }
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
  let st = null; try { st = fs.statSync(file); } catch {}
  if (st?.isFile()) return send(res, 200, file);
  if (st?.isDirectory()) {
    if (!p.endsWith('/')) { res.writeHead(301, { Location: p + '/' }).end(); return; }
    const idx = path.join(file, 'index.html'); if (fs.existsSync(idx)) return send(res, 200, idx);
  }
  if (!path.extname(p) && fs.existsSync(path.join(file, 'index.html'))) { res.writeHead(301, { Location: p + '/' }).end(); return; }
  const nf = path.join(ROOT, '404.html');
  if (fs.existsSync(nf)) return send(res, 404, nf);
  res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
}).listen(PORT, '0.0.0.0', () => console.log(`KITI.CO.KE serving dist/ on port ${PORT}`));
