"""Taps with exact timing: posts touches straight to the running Maestro test driver, so nothing reads the screen while an animation runs.
run(seq, out) plays one sequence and writes drive.jsonl (host time of every touch, and what was on screen after it)."""
import glob
import json
import os
import re
import subprocess
import time
import urllib.request

APP = 'com.expensify.chat.dev'
PORT = None


def call(path, body=None, timeout=60, port=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(f'http://127.0.0.1:{port or PORT}/{path}', data=data, headers={'Content-Type': 'application/json'})
    return urllib.request.urlopen(req, timeout=timeout).read()


def find_port(out):
    """22087 when run.sh fixed the port; else what is listening, or the port Maestro wrote in its log."""
    text = subprocess.run(['lsof', '-nP', '-iTCP', '-sTCP:LISTEN'], capture_output=True, text=True).stdout
    ports = ['22087'] + re.findall(r':(\d+) \(LISTEN\)', text)
    for root in (out, os.path.expanduser('~/.maestro/tests')):
        for log in sorted(glob.glob(root + '/**/*.log', recursive=True), key=os.path.getmtime)[-3:]:
            ports += re.findall(r'(?:using port |starting server 127\.0\.0\.1:)(\d+)', open(log, errors='replace').read())[-1:]
    for port in dict.fromkeys(ports):
        try:
            if b'ok' in call('status', timeout=3, port=port):
                return port
        except Exception:
            pass
    raise RuntimeError(f'no test driver on {ports}\n{text}')


class Player:
    def __init__(self, out):
        self.log = open(out + '/drive.jsonl', 'a', buffering=1)
        size = json.loads(call('deviceInfo'))
        self.w, self.h = size['widthPoints'], size['heightPoints']
        self.note('device', **size)

    def note(self, what, **more):
        self.log.write(json.dumps({'t': round(time.time(), 3), 'what': what, **more}) + '\n')

    def tap(self, xy, name):
        self.note('tap ' + name, xy=xy)
        call('touch', {'x': xy[0], 'y': xy[1]})

    def scroll_menu(self):
        """A short flick up inside the bottom sheet, to its end."""
        self.note('scroll menu')
        call('swipeV2', {'startX': self.w / 2, 'startY': self.h * 0.85, 'endX': self.w / 2, 'endY': self.h * 0.55, 'duration': 0.15})

    def labels(self):
        """Every labelled element on screen, in tree order (the top window comes last)."""
        found = []

        def walk(node):
            frame = node.get('frame') or {}
            text = node.get('label') or node.get('title') or ''
            if text and frame.get('Width') and frame.get('Height'):
                found.append((text, frame['X'] + frame['Width'] / 2, frame['Y'] + frame['Height'] / 2, frame['Height']))
            for child in node.get('children') or []:
                walk(child)

        walk(json.loads(call('viewHierarchy', {'appIds': [APP], 'excludeKeyboardElements': False}))['axElement'])
        return found

    def find(self, pattern, below=0):
        hits = [e for e in self.labels() if re.fullmatch(pattern, e[0]) and below < e[2] < self.h]
        return (round(hits[-1][1], 1), round(hits[-1][2], 1)) if hits else None

    def sees(self, pattern):
        return any(re.fullmatch(pattern, e[0]) and 0 < e[2] < self.h for e in self.labels())


SEQS = {
    # name: (menu row, a text only the window has, its close button)
    'report': ('Delete', 'Delete report', 'Cancel'),
    'expense': ('Delete', 'Delete expense', 'Cancel'),
    'paid': ('Cancel payment', 'Are you sure that you want to cancel this payment.*', 'Dismiss'),
}


def wait_for(p, pattern, below=0, seconds=25):
    """Only used outside the measured rounds: reading the screen costs the app time."""
    end = time.time() + seconds
    while True:
        spot = p.find(pattern, below)
        if spot or time.time() > end:
            assert spot, (pattern, [e[0] for e in p.labels()][-50:])
            return spot
        time.sleep(0.5)


def learn(p, row, window, close):
    """One slow, unmeasured round that finds the places to tap."""
    spots = {'more': wait_for(p, 'More')}
    p.tap(spots['more'], 'More')
    end = time.time() + 25
    while row not in [e[0] for e in p.labels()] and time.time() < end:  # it may still be below the fold
        time.sleep(0.5)
    time.sleep(1)
    p.scroll_menu()
    time.sleep(2)
    spots['row'] = wait_for(p, row, below=p.h * 0.3)
    p.tap(spots['row'], row)
    wait_for(p, window)
    time.sleep(1)
    spots['close'] = wait_for(p, close, below=p.h * 0.3)
    p.tap(spots['close'], close)
    time.sleep(3)
    p.note('learned', **spots)
    return spots


def run(name, out, rounds=5, quick=True, slow_open=2.6, pace=1.0):
    global PORT
    PORT = find_port(out)
    row, window, close = SEQS[name]
    p = Player(out)
    spots = learn(p, row, window, close)
    results = []
    for i in range(rounds):
        p.note(f'round {i + 1}')
        p.tap(spots['more'], 'More')
        time.sleep(1.2 * pace)
        p.scroll_menu()
        time.sleep(1.2 * pace)
        p.tap(spots['row'], row)
        time.sleep(slow_open)
        ok = p.sees(window)
        results.append(ok)
        p.note(f'round {i + 1} window', ok=ok)
        time.sleep(0.4)
        p.tap(spots['close'], close)
        time.sleep(1.5)
    if quick:
        # The next try starts right after the close button: 0 to 0.8 s later. A tap that falls on the still closing window opens no menu,
        # so a missed menu is told apart from a missing window by the app's own marks ("press Delete" without "native onShow").
        for gap in (0.8, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1, 0.0):
            p.note(f'quick gap {gap}')
            p.tap(spots['more'], 'More')
            time.sleep(0.4 * pace)
            p.scroll_menu()
            time.sleep(0.25 * pace)
            p.tap(spots['row'], row)
            time.sleep(slow_open - 0.6)
            ok = p.sees(window)
            p.note(f'quick gap {gap} window', ok=ok)
            results.append(ok)
            if not ok:
                time.sleep(1.5)
                p.note('late look', ok=p.sees(window), texts=[e[0] for e in p.labels()][-12:])
                if p.sees(row):  # the menu is still open
                    p.tap((p.w / 2, 90), 'outside')
                    time.sleep(1.5)
                    continue
            p.tap(spots['close'], close)
            time.sleep(gap)
        time.sleep(1.5)
    p.note('done', results=results)
    return json.dumps(results)
