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
            text = (node.get('label') or node.get('title') or '').replace('\xa0', ' ')  # names carry a non-breaking space
            if text and frame.get('Width') and frame.get('Height'):
                found.append((text, frame['X'] + frame['Width'] / 2, frame['Y'] + frame['Height'] / 2, frame['Height']))
            for child in node.get('children') or []:
                walk(child)

        walk(json.loads(call('viewHierarchy', {'appIds': [APP], 'excludeKeyboardElements': False}))['axElement'])
        return found

    def find(self, pattern, below=0):
        hits = [e for e in self.labels() if re.fullmatch(pattern, e[0]) and below < e[2] < self.h]
        return (round(hits[-1][1], 1), round(hits[-1][2], 1)) if hits else None

    def has(self, row):
        """Is the menu row there, even below the fold?"""
        return any(e[0] == row or e[0].startswith(row + ',') for e in self.labels())

    def sees(self, pattern):
        return any(re.fullmatch(pattern, e[0]) and 0 < e[2] < self.h for e in self.labels())


class Quick:
    """Touches closer together than the test driver allows (it needs about 0.4 s for each): clicks into the window of the Simulator app, see taps.swift."""

    def __init__(self, p, out):
        self.p, self.out, self.tool, self.top = p, out, '/tmp/h2-taps3', 52.0
        if not os.path.exists(self.tool):
            subprocess.run(['swiftc', '-O', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'taps.swift'), '-o', self.tool], check=True, timeout=300)
        subprocess.run(['defaults', 'write', 'com.apple.iphonesimulator', 'ShowChrome', '-bool', 'false'], check=True)
        xcode = subprocess.run(['xcode-select', '-p'], capture_output=True, text=True).stdout.strip()
        subprocess.run(['open', '-a', xcode + '/Applications/Simulator.app'], check=True)
        for _ in range(60):
            where = subprocess.run([self.tool, 'where'], capture_output=True, text=True)
            if where.returncode == 0:
                break
            time.sleep(1)
        time.sleep(5)
        text = self.where()
        p.note('simulator window', where=text)
        left, top, self.wide, self.high = (float(x) for x in text.split()[:4])
        # macOS asks about local networks in the middle of the screen, on top of the phone, and swallows every quick touch there
        aside = 1024 - self.wide - 4
        if left < aside - 20:
            subprocess.run([self.tool, 'aside', str(aside)], capture_output=True, timeout=30)
            if float(self.where().split()[0]) < aside - 20:
                done = subprocess.run(['osascript', '-e', f'tell application "System Events" to tell process "Simulator" to set position of window 1 to {{{aside:.0f}, {top:.0f}}}'], capture_output=True, text=True, timeout=30)
                p.note('osascript', problem=done.stderr[:300])
            time.sleep(1)
            p.note('simulator window moved', where=self.where())

    def where(self):
        return subprocess.run([self.tool, 'where'], capture_output=True, text=True).stdout.strip()

    def picture(self, name):
        subprocess.run(['screencapture', '-x', '-t', 'jpg', f'{self.out}/desktop-{name}.jpg'], capture_output=True, timeout=30)

    def aim(self, place, name, hit, back):
        """Finds out where the phone's screen sits in the window: clicks the button with several guesses for the bar above it until the menu opens."""
        exact = self.high - self.p.h * self.wide / self.p.w  # nothing but a bar above the screen
        for top in dict.fromkeys(round(x, 1) for x in (exact, 52, exact - 12, 28, exact - 24, 64, 40)):
            self.top = top
            subprocess.run([self.tool, 'front'], capture_output=True, timeout=30)
            self.play((0, place, name))
            time.sleep(1.5)
            self.picture(f'top{top}')
            if hit():
                self.p.note('quick touches work', top=top)
                back()
                return True
        self.p.note('quick touches miss', wide=self.wide, high=self.high, exact=round(exact, 1))
        return False

    def play(self, *steps):
        """steps = (ms, place, name). Answers with the time of the first touch."""
        done = subprocess.run([self.tool, 'play', str(self.p.w), str(self.top)] + [f'{ms}:{xy[0]}:{xy[1]}' for ms, xy, _ in steps], capture_output=True, text=True, timeout=120)
        stamps = [float(x) for x in done.stdout.split()]
        for (_, xy, name), at in zip(steps, stamps):
            self.p.log.write(json.dumps({'t': at, 'what': 'tap ' + name, 'xy': xy, 'quick': True}) + '\n')
        return stamps


SEQS = {
    # name: (the button that opens the menu, menu row, a text only the window has, its close button, is the row below the fold)
    'report': ('More', 'Delete', 'Delete report', 'Cancel', True),
    'expense': ('More', 'Delete', 'Delete expense', 'Cancel', True),
    'spend': ('1 selected.*', 'Delete', 'Delete expense', 'Cancel', True),  # bulk Delete in Spend, one expense already selected
    'paid': ('More', 'Cancel payment', 'Are you sure that you want to cancel this payment.*', 'Dismiss', False),
    # The next two run their option at the press and wait for the menu themselves (shouldPassMenuHidden)
    'unapprove': ('More', 'Unapprove', 'Unapprove report', 'Cancel', False),
    'switch': ('Switch', 'Jamie Reed', 'GPS tracking in progress', 'Cancel', False),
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


def learn(p, opener, row, window, close, scroll):
    """One slow, unmeasured round that finds the places to tap."""
    spots = {'more': wait_for(p, opener)}
    for _ in range(5):  # a touch right after the page appeared can get lost
        p.tap(spots['more'], 'More')
        end = time.time() + 5
        while not p.has(row) and time.time() < end:
            time.sleep(0.5)
        if p.has(row):
            break
    time.sleep(1)
    if scroll:
        p.scroll_menu()
    time.sleep(2)
    spots['row'] = wait_for(p, re.escape(row) + '(,.*)?', below=p.h * 0.3)
    p.tap(spots['row'], row)
    wait_for(p, window)
    time.sleep(1)
    spots['close'] = wait_for(p, close, below=p.h * 0.3)
    p.tap(spots['close'], close)
    time.sleep(3)
    p.note('learned', **spots)
    return spots


PEOPLE = ('Morgan Baker', 'Robin Carpenter', 'Taylor Rivers', 'Jordan Woods', 'Casey Fields')


def chat(p, settle=4.0, rounds=5):
    """Inbox list > plus button > Start chat > a person with a stored chat > look > Back, with another person each time."""
    results = []
    for name in PEOPLE[:rounds]:
        p.note('round ' + name)
        p.tap(wait_for(p, 'Open actions menu'), 'plus button')
        wait_for(p, 'Start chat')
        time.sleep(0.8)
        p.tap(wait_for(p, 'Start chat'), 'Start chat')
        wait_for(p, name + '.*')
        time.sleep(2.5)  # the slide and the keyboard are done
        row = wait_for(p, name + '.*')
        time.sleep(0.8)
        p.tap(row, name)
        time.sleep(settle)
        texts = [e[0] for e in p.labels()]
        ok = 'Start chat' not in texts and any(name in x for x in texts)
        p.note('round ' + name + ' window', ok=ok, texts=texts[:14])
        results.append(ok)
        p.tap(wait_for(p, 'Back'), 'Back')
        time.sleep(2.5)
    p.note('done', results=results)
    return json.dumps(results)


def until(p, test, seconds=90):
    end = time.time() + seconds
    while time.time() < end:
        if test():
            return True
        time.sleep(1)
    return False


def patient(p, name, rounds, again):
    """For slow Macs: every tap waits until the thing to tap is on screen and rests. Timings come from the app's own marks."""
    opener, row, window, close, scroll = SEQS[name]
    row_text = re.escape(row) + '(,.*)?'
    if name == 'switch':
        time.sleep(25)

    def rest(pattern, below):
        """The place of a text once two readings in a row agree."""
        last = None
        for _ in range(60):
            spot = p.find(pattern, below)
            if spot and spot == last:
                return spot
            last = spot
            time.sleep(0.7)
        raise AssertionError((pattern, [e[0] for e in p.labels()][-30:]))

    def open_menu():
        for _ in range(3):
            p.tap(rest(opener, 0), 'More')
            if until(p, lambda: p.has(row), 40):
                break
        if scroll:
            time.sleep(2)
            for _ in range(4):
                p.scroll_menu()
                time.sleep(2)
                if p.find(row_text, p.h * 0.3):
                    break
        spot = rest(row_text, p.h * 0.3)
        time.sleep(1.5)
        return spot

    results = []
    for i in range(1, rounds + 1):
        p.note(f'patient {i}')
        p.tap(open_menu(), row)
        ok = until(p, lambda: p.sees(window), 40)
        p.note(f'patient {i} window', ok=ok)
        results.append(ok)
        if ok:
            p.tap(rest(close, p.h * 0.3), close)
            until(p, lambda: not p.sees(window), 40)
        time.sleep(3)
    if again:
        quick = Quick(p, p.out)
        more = rest(opener, 0)
        quick.aim(more, 'More', lambda: until(p, lambda: p.has(row), 15), lambda: (p.tap((p.w / 2, 90), 'outside'), until(p, lambda: not p.has(row), 40), time.sleep(2)))
        for i, gap in enumerate((1500, 2000, 2500)[:again], 1):  # nothing seems to happen, so the user presses More again
            spot = open_menu()
            p.note(f'more again {i}', gap=gap)
            quick.play((0, spot, row), (gap, more, 'More'))
            time.sleep(12)
            p.note(f'more again {i} screen', window=p.sees(window), menu=p.has(row))
            for _ in range(3):
                if p.sees(window):
                    p.tap(rest(close, p.h * 0.3), close)
                elif p.has(row):
                    p.tap((p.w / 2, 90), 'outside')
                else:
                    break
                time.sleep(6)
            p.tap(more, 'More')
            alive = until(p, lambda: p.has(row), 30)
            p.note(f'more again {i} page reacts', alive=alive)
            if not alive:
                break
            p.tap((p.w / 2, 90), 'outside')
            until(p, lambda: not p.has(row), 40)
            time.sleep(3)
    p.note('done', results=results)
    return json.dumps(results)


def run(name, out, rounds=5, fast=3, hard=5, hammer=10, keyboard=2, impatient=3, sweep=0, slow=0, again=0):
    global PORT
    PORT = find_port(out)
    p = Player(out)
    if name == 'chat':
        return chat(p)
    if slow:
        p.out = out
        return patient(p, name, rounds, again)
    opener, row, window, close, scroll = SEQS[name]
    if name == 'switch':
        time.sleep(20)  # until the made-up GPS trip runs
    main_version = open(os.path.join(os.path.dirname(out), 'mode.txt')).read().strip() in ('one', 'four')
    quick = None
    try:
        quick = Quick(p, out)
    except Exception as problem:
        p.note('no quick touches', problem=repr(problem)[:600])
    spots = learn(p, opener, row, window, close, scroll)
    results = {}

    def look(kind, i):
        """Is the window there about 3 s after the press?"""
        ok = p.sees(window)
        p.note(f'{kind} {i} window', ok=ok)
        results.setdefault(kind, []).append(ok)
        if not ok:
            time.sleep(1.5)
            p.note(f'{kind} {i} late look', late=p.sees(window), texts=[e[0] for e in p.labels()][-14:])
        return ok

    def tidy(settle):
        """Back to the plain page, whatever is open."""
        for _ in range(4):
            if p.sees(window):
                p.tap(spots['close'], close)
            elif p.has(row):
                p.tap((p.w / 2, 90), 'outside')
            else:
                break
            time.sleep(1.2)
        else:
            p.note('not tidy', texts=[e[0] for e in p.labels()][-14:])
        time.sleep(settle)

    def open_menu(settle):
        p.tap(spots['more'], 'More')
        time.sleep(1.2)
        if scroll:
            p.scroll_menu()
            time.sleep(settle)

    for i in range(1, rounds + 1):  # calm: every step has come to rest before the next one
        p.note(f'calm {i}')
        open_menu(2.2)  # the scroll bar has faded, so the film rests until the press
        p.tap(spots['row'], row)
        time.sleep(2.6)
        look('calm', i)
        time.sleep(0.4)
        p.tap(spots['close'], close)
        time.sleep(1.5)

    for i, more_time in enumerate((0.25, 0.1, 0.0)[:fast], 1):  # as fast as the test driver can: 0.45 s from touch to touch, plus this
        p.note(f'fast {i}', gap=round(0.45 + more_time, 2))
        p.tap(spots['more'], 'More')
        time.sleep(more_time)
        if scroll:
            p.scroll_menu()
            time.sleep(0.35)  # a touch on a list that still rolls only stops it
        p.tap(spots['row'], row)
        time.sleep(2.6)
        look('fast', i)
        tidy(0.8)

    if quick and not quick.aim(spots['more'], 'More', lambda: p.has(row), lambda: tidy(1)):
        quick = None

    if quick:
        for i, gap in enumerate((90, 140, 200, 260, 340)[:hard], 1):
            p.note(f'twice {i}', gap=gap)
            open_menu(1.2)
            quick.play((0, spots['row'], row), (gap, spots['row'], row))
            time.sleep(2.6)
            look('twice', i)
            tidy(1.8)
            p.note(f'twice {i} second window', second=p.sees(window))

        # Close the window and go for the menu again at once
        open_menu(1.2)
        p.tap(spots['row'], row)
        time.sleep(3)
        for i, gap in enumerate((550, 420, 320, 220, 120)[:hard], 1):
            p.note(f'again {i}', gap=gap)
            if scroll:
                quick.play((0, spots['close'], close), (gap, spots['more'], 'More'))
                time.sleep(0.5)
                p.scroll_menu()
                time.sleep(0.8)
                p.tap(spots['row'], row)
            else:
                quick.play((0, spots['close'], close), (gap, spots['more'], 'More'), (gap + 1100, spots['row'], row))  # the menu needs about 0.8 s to stand still on these Macs
            time.sleep(2.6)
            if not look('again', i):  # the touch on More fell on the window that was still closing: start over for the next gap
                tidy(0.8)
                open_menu(1.2)
                p.tap(spots['row'], row)
                time.sleep(3)
        tidy(1.2)

        if not scroll and hammer:  # menu, row, window, close, again and again without a pause
            stay = 2600 if main_version else 1600
            steps, notes = [], []
            for i in range(hammer):
                begin = i * (1000 + stay + 600)
                steps += [(begin, spots['more'], 'More'), (begin + 1000, spots['row'], row), (begin + 1000 + stay, spots['close'], close)]
            before = time.time()
            stamps = quick.play(*steps)
            for i in range(hammer):
                p.log.write(json.dumps({'t': stamps[i * 3] - 0.02, 'what': f'hammer {i + 1}'}) + '\n')
            p.note('hammer over', seconds=round(time.time() - before, 1))
            tidy(1.2)

        composer = p.find('Ask Concierge.*|Message.*|Try .*|Write something.*', below=p.h * 0.7)
        for i in range(1, (keyboard if composer else 0) + 1):  # the user was typing a message, then went to the menu
            p.note(f'keyboard {i}')
            p.tap(composer, 'composer')
            time.sleep(1.8)
            p.note(f'keyboard {i} typing', open=any('space' == e[0].lower() or e[0] == 'Return' or e[0] == 'return' for e in p.labels()))
            open_menu(1.2)
            p.tap(spots['row'], row)
            time.sleep(2.6)
            look('keyboard', i)
            p.note(f'keyboard {i} over the window', open=any('space' == e[0].lower() for e in p.labels()))
            tidy(1.5)

        for i in range(1, impatient + 1):  # nothing seems to happen, so the user presses More again
            p.note(f'impatient {i}')
            open_menu(1.2)
            quick.play((0, spots['row'], row), (800, spots['more'], 'More'))
            time.sleep(3)
            p.note(f'impatient {i} screen', window=p.sees(window), menu=p.has(row), texts=[e[0] for e in p.labels()][-14:])
            time.sleep(1.5)
            tidy(1)
            # does the normal way still work after that?
            open_menu(1.2)
            p.tap(spots['row'], row)
            time.sleep(2.6)
            look('after impatient', i)
            tidy(1)
    if quick and sweep:  # More pressed again at every moment after the press on the row, until the page stops working
        for gap in (900, 750, 600, 540, 500, 470, 440, 410, 380, 350, 320, 290, 455, 425, 395, 365):
            p.note(f'sweep {gap}')
            open_menu(1.2)
            quick.play((0, spots['row'], row), (gap, spots['more'], 'More'))
            time.sleep(2.6)
            p.note(f'sweep {gap} screen', window=p.sees(window), menu=p.has(row))
            tidy(1)
            open_menu(1.2)
            p.tap(spots['row'], row)
            time.sleep(2.6)
            works = p.sees(window)
            p.note(f'sweep {gap} then the normal way', works=works)
            results.setdefault('normal way after sweep', []).append([gap, works])
            tidy(0.8)
            if not works:
                p.tap(spots['more'], 'More')
                time.sleep(2)
                p.note('page dead' if not p.has(row) else 'page alive', texts=[e[0] for e in p.labels()][:12])
                break
    p.note('done', results=results)
    return json.dumps(results)
