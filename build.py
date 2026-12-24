#!/usr/bin/env python3
"""Rebuild index.html: inline voices + art as data URIs, then the bundled JS."""
import base64
import io
import json
import os
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
HTML = os.path.join(ROOT, 'index.html')
BUNDLE = '/tmp/game.js'

VOICE_FILES = [(f'a{i:02d}', os.path.join(ROOT, 'audio', f'a{i:02d}.mp3')) for i in range(1, 7)]
VOICE_FILES += [(f'v{i:02d}', os.path.join(ROOT, 'audio2', f'v{i:02d}.mp3')) for i in range(1, 13)]

ART_FILES = [
    ('street', '/tmp/street.webp'),
    ('sky', '/tmp/sky.webp'),
    ('bus', '/tmp/bus.webp'),
    ('tuktuk', '/tmp/tuktuk.webp'),
    ('car', '/tmp/car.webp'),
    ('p1', '/tmp/p1.webp'),
    ('p2', '/tmp/p2.webp'),
    ('p3', '/tmp/p3.webp'),
    ('p4', '/tmp/p4.webp'),
]


def data_uri(path, mime):
    with open(path, 'rb') as fh:
        return 'data:%s;base64,%s' % (mime, base64.b64encode(fh.read()).decode('ascii'))


def main():
    with io.open(BUNDLE, encoding='utf-8') as fh:
        js = fh.read()
    voices = {k: data_uri(p, 'audio/mpeg') for k, p in VOICE_FILES if os.path.exists(p)}
    art = {k: data_uri(p, 'image/webp') for k, p in ART_FILES if os.path.exists(p)}
    if len(voices) != 18 or len(art) != 9:
        sys.exit('missing assets: %d voices, %d art' % (len(voices), len(art)))

    with io.open(HTML, encoding='utf-8') as fh:
        html = fh.read()
    start = html.index('<script>') + len('<script>')
    end = html.index('</script>', start)
    body = 'window.__VOICES=' + json.dumps(voices) + ';\nwindow.__ART=' + json.dumps(art) + ';\n' + js
    out = html[:start] + body + html[end:]
    with io.open(HTML, 'w', encoding='utf-8') as fh:
        fh.write(out)
    print('index.html', len(out), 'bytes,', len(voices), 'voices,', len(art), 'art')


if __name__ == '__main__':
    main()
