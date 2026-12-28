"""Stands in for Metro on :8081 so the Debug simulator app loads a prebuilt bundle.
Usage: python3 fake-metro.py <dir with main.hbc|main.jsbundle and assets/> <log file>"""
import http.server
import os
import sys
import urllib.parse

ROOT = os.path.abspath(sys.argv[1])
LOG = open(sys.argv[2], 'a', buffering=1)
BUNDLE = next(os.path.join(ROOT, n) for n in ('main.hbc', 'main.jsbundle') if os.path.exists(os.path.join(ROOT, n)))
# Repack nests assets (assets/assets/...), so try the URL path under a few roots.
ASSET_ROOTS = [os.path.join(ROOT, 'assets'), ROOT, os.path.join(ROOT, 'assets', 'assets')]


class Handler(http.server.BaseHTTPRequestHandler):
    def _send(self, code, body, ctype):
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urllib.parse.unquote(urllib.parse.urlparse(self.path).path)
        if path == '/status':
            return self._send(200, b'packager-status:running', 'text/plain')
        if path.endswith('.bundle'):
            with open(BUNDLE, 'rb') as f:
                return self._send(200, f.read(), 'application/javascript')
        for root in ASSET_ROOTS:
            p = os.path.normpath(os.path.join(root, path.lstrip('/')))
            if p.startswith(ROOT) and os.path.isfile(p):
                with open(p, 'rb') as f:
                    return self._send(200, f.read(), 'application/octet-stream')
        LOG.write(f'404 {self.path}\n')
        self._send(404, b'', 'text/plain')

    def log_message(self, fmt, *args):
        LOG.write((fmt % args) + '\n')


http.server.ThreadingHTTPServer(('0.0.0.0', 8081), Handler).serve_forever()
