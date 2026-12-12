// Serves a recorded Playwright HAR (unzipped dir with har.har + content files) as a fake dev server. Unknown paths -> 404; SPA routes -> the recorded index HTML.
// Usage: node serve-har.cjs <dir> [port=8096]
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const dir = process.argv[2], port = +(process.argv[3] ?? 8096);
const map = new Map(); let html = null;
for (const e of JSON.parse(fs.readFileSync(path.join(dir, 'har.har'), 'utf8')).log.entries) {
  const u = new URL(e.request.url); if (u.hostname !== 'localhost' || e.response.status <= 0) continue;
  const c = e.response.content; const file = c._file && path.join(dir, c._file);
  const body = file ? fs.readFileSync(file) : Buffer.from(c.text ?? '', c.encoding === 'base64' ? 'base64' : 'utf8');
  const v = {status: e.response.status, type: c.mimeType, body};
  map.set(u.pathname + u.search, v); if (!map.has(u.pathname)) map.set(u.pathname, v);
  if (/text\/html/.test(c.mimeType) && e.response.status === 200) html = v;
}
http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x');
  const v = map.get(u.pathname + u.search) ?? map.get(u.pathname) ?? (/^\/(r|search|home|settings)\b/.test(u.pathname) || u.pathname === '/' ? html : null);
  if (!v) { r.writeHead(404); r.end(); console.log('404', q.url.slice(0, 120)); return; }
  r.writeHead(v.status, {'Content-Type': v.type || 'application/octet-stream', 'Cache-Control': 'no-store'}); r.end(v.body);
}).listen(port, () => console.log(`serving ${map.size} urls on :${port}`));
