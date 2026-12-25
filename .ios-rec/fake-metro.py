"""Stands in for Metro on :8081 so the Debug simulator app loads a prebuilt bundle.
Usage: python3 fake-metro.py <dir with main.hbc|main.jsbundle and assets/> <log file>
Also: GET /h2-mode (which version runs), POST /h2-log (timing marks), GET /drive?seq=<name> (starts a tap sequence), GET /drive-wait (its answer, or "running")."""
import http.server
import importlib
import json
import os
import subprocess
import sys
import threading
import time
import traceback
import urllib.parse

ROOT = os.path.abspath(sys.argv[1])
LOG = open(sys.argv[2], 'a', buffering=1)
OUT = os.path.dirname(os.path.abspath(sys.argv[2]))
BUNDLE = next(os.path.join(ROOT, n) for n in ('main.hbc', 'main.jsbundle') if os.path.exists(os.path.join(ROOT, n)))
# Repack nests assets (assets/assets/...), so try the URL path under a few roots.
ASSET_ROOTS = [os.path.join(ROOT, 'assets'), ROOT, os.path.join(ROOT, 'assets', 'assets')]

ANSWER = []


def task_dir():
    return open(os.path.join(OUT, 'task-dir.txt')).read().strip()


def prepare_phone():
    """Links to the app open without the question "Open in ...?", and an old question is taken off the screen by restarting the home screen."""
    for command in (
        ['defaults', 'write', 'com.apple.launchservices.schemeapproval', 'com.apple.CoreSimulator.CoreSimulatorBridge-->new-expensify', '-string', 'com.expensify.chat.dev'],
        ['launchctl', 'stop', 'com.apple.SpringBoard'],
    ):
        try:
            done = subprocess.run(['xcrun', 'simctl', 'spawn', 'booted', *command], capture_output=True, text=True, timeout=40)
            LOG.write(f'{command[0]} {command[1]}: {done.returncode} {done.stderr.strip()[:200]}\n')
        except Exception as problem:
            LOG.write(f'{command[0]} {command[1]}: {problem!r}\n')
    time.sleep(6)


class Handler(http.server.BaseHTTPRequestHandler):
    def _send(self, code, body, ctype):
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        body = self.rfile.read(int(self.headers.get('Content-Length') or 0))
        if self.path == '/h2-log':
            with open(os.path.join(task_dir(), 'marks.log'), 'ab') as f:
                f.write(body + b'\n')
        self._send(200, b'ok', 'text/plain')

    def do_GET(self):
        url = urllib.parse.urlparse(self.path)
        path = urllib.parse.unquote(url.path)
        if path == '/status':
            return self._send(200, b'packager-status:running', 'text/plain')
        if path == '/h2-mode':
            return self._send(200, open(os.path.join(OUT, 'mode.txt'), 'rb').read().strip(), 'text/plain')
        if path == '/drive':
            import drive
            importlib.reload(drive)  # a later package may have replaced the file
            query = {k: v[0] for k, v in urllib.parse.parse_qs(url.query).items()}
            ANSWER.clear()

            def play():
                try:
                    options = {k: json.loads(v) for k, v in query.items() if k != 'seq'}
                    answer = 'ok ' + drive.run(query['seq'], task_dir(), **options)
                except Exception:
                    answer = 'failed ' + traceback.format_exc()
                with open(os.path.join(task_dir(), 'drive.txt'), 'a') as f:
                    f.write(answer + '\n')
                ANSWER.append(answer)

            threading.Thread(target=play).start()
            return self._send(200, b'started', 'text/plain')
        if path == '/drive-wait':  # Maestro gives up on a request after 5 minutes, so it asks again every minute
            for _ in range(60):
                if ANSWER:
                    break
                time.sleep(1)
            return self._send(200, (ANSWER[0] if ANSWER else 'running').encode(), 'text/plain')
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


prepare_phone()
http.server.ThreadingHTTPServer(('0.0.0.0', 8081), Handler).serve_forever()
