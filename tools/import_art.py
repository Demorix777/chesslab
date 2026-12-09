"""Раскладывает присланные ассеты в public/ (картинки → webp с прозрачностью, звуки → mp3).
Запуск: python tools/import_art.py
"""
import io
import os
import subprocess
from PIL import Image

SRC = os.path.expanduser('~/Downloads')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB = os.path.join(ROOT, 'public')


def ensure(*parts):
    p = os.path.join(PUB, *parts)
    os.makedirs(p, exist_ok=True)
    return p


def trim(im):
    """Обрезает прозрачные поля."""
    bbox = im.getbbox()
    return im.crop(bbox) if bbox else im


def save_webp(im, path, max_side, square=False, pad=0.04, up=True):
    im = trim(im.convert('RGBA'))
    w, h = im.size
    if square:
        side = int(max(w, h) * (1 + pad * 2))
        canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
        canvas.paste(im, ((side - w) // 2, (side - h) // 2), im)
        im = canvas
        w, h = im.size
    if max(w, h) > max_side or (up and max(w, h) < max_side * 0.9):
        k = max_side / max(w, h)
        im = im.resize((max(1, int(w * k)), max(1, int(h * k))), Image.LANCZOS)
    im.save(path, 'WEBP', quality=92, method=6)
    print('  %-46s %s' % (os.path.relpath(path, ROOT), im.size))


def img(src, out, max_side, square=False):
    path = os.path.join(SRC, src)
    if not os.path.exists(path):
        print('!! нет файла', path)
        return
    save_webp(Image.open(path), os.path.join(PUB, out), max_side, square)


def snd(src, out, ss=None, t=None, fade=None, gain=None, rate=None):
    path = os.path.join(SRC, src)
    if not os.path.exists(path):
        print('!! нет файла', path)
        return
    dst = os.path.join(PUB, out)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    af = []
    if gain:
        af.append('volume=%s' % gain)
    if fade:
        af.append('afade=t=in:st=0:d=%s' % fade)
        dur = t or 0
        if dur:
            af.append('afade=t=out:st=%s:d=%s' % (max(0, dur - fade), fade))
    cmd = ['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error']
    if ss:
        cmd += ['-ss', str(ss)]
    cmd += ['-i', path]
    if t:
        cmd += ['-t', str(t)]
    if af:
        cmd += ['-af', ','.join(af)]
    cmd += ['-ac', '2', '-ar', '44100', '-b:a', '128k', dst]
    subprocess.run(cmd, check=True)
    print('  %-46s %s' % (os.path.relpath(dst, ROOT), os.path.getsize(dst)))


def svg(name, text):
    dst = os.path.join(PUB, 'art', 'bosses', name)
    with io.open(dst, 'w', encoding='utf-8') as f:
        f.write(text)
    print('  %-46s %s' % (os.path.relpath(dst, ROOT), os.path.getsize(dst)))


def tank_svgs():
    """Танк сверху: вертикальный (3x5, ствол вверх) и горизонтальный (5x3, ствол вправо)."""
    treads = []
    for y in range(24, 480, 24):
        treads.append('<line x1="12" y1="%d" x2="66" y2="%d"/>' % (y, y))
        treads.append('<line x1="234" y1="%d" x2="288" y2="%d"/>' % (y, y))
    deck = []
    for y in range(344, 432, 14):
        deck.append('<line x1="98" y1="%d" x2="202" y2="%d"/>' % (y, y))
    body = '''
  <defs>
    <linearGradient id="hull" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#6a7458"/><stop offset="0.45" stop-color="#4d5742"/><stop offset="1" stop-color="#333a2b"/>
    </linearGradient>
    <linearGradient id="tur" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#7b8664"/><stop offset="1" stop-color="#4a5340"/>
    </linearGradient>
  </defs>
  <rect x="8" y="10" width="54" height="480" rx="10" fill="#1d211a"/>
  <rect x="238" y="10" width="54" height="480" rx="10" fill="#1d211a"/>
  <g stroke="#0c0e08" stroke-width="5" stroke-linecap="round">%s</g>
  <rect x="76" y="36" width="148" height="428" rx="16" fill="url(#hull)" stroke="#20251b" stroke-width="5"/>
  <rect x="136" y="0" width="28" height="118" fill="#39402f" stroke="#20251b" stroke-width="3"/>
  <rect x="126" y="0" width="48" height="30" rx="5" fill="#262c20"/>
  <circle cx="150" cy="196" r="64" fill="url(#tur)" stroke="#20251b" stroke-width="5"/>
  <circle cx="150" cy="196" r="38" fill="#5b6549" stroke="#2b3124" stroke-width="3"/>
  <circle cx="150" cy="196" r="15" fill="#39412f"/>
  <rect x="94" y="322" width="112" height="112" rx="8" fill="#414a38" stroke="#20251b" stroke-width="3"/>
  <g stroke="#2a3125" stroke-width="3">%s</g>
  <circle cx="108" cy="120" r="12" fill="#3b4332" stroke="#20251b" stroke-width="2"/>
  <circle cx="192" cy="120" r="12" fill="#3b4332" stroke="#20251b" stroke-width="2"/>
  <rect x="96" y="250" width="18" height="46" rx="4" fill="#2f3529"/>
  <rect x="186" y="250" width="18" height="46" rx="4" fill="#2f3529"/>
''' % ('\n    '.join(treads), '\n    '.join(deck))
    svg('tank-v.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 500" width="300" height="500">%s</svg>\n' % body)
    svg('tank-h.svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 300" width="500" height="300">'
        '<g transform="translate(500,0) rotate(90)">%s</g></svg>\n' % body)


ensure('art', 'bosses')
ensure('art', 'fx')
ensure('sounds', 'events')

print('Картинки:')
img('image-removebg-preview (6).png', 'art/bosses/bottle.webp', 520, square=True)
img('image-removebg-preview (8).png', 'art/fx/tank-explosion.webp', 520, square=True)
img('image-removebg-preview (9).png', 'art/bosses/ufo.webp', 560, square=False)
img('pngtree-japanese-tank-gun-projectile-png-image_13305535.png', 'art/fx/tank-shell.webp', 260, square=True)

print('Звуки:')
snd('the-fall-of-a-huge-object-and-split-into-smithereens.mp3', 'sounds/events/1-bottle-fall.mp3', gain='0.85')
snd('15780_1460487610.mp3', 'sounds/events/2-tank-drive.mp3', ss=4, t=12, fade=0.35, gain='1.9')
snd('tank-shot.mp3', 'sounds/events/2-tank-shot.mp3', gain='0.9')
snd('b17bd4aa31da534.mp3', 'sounds/events/2-tank-explode.mp3', t=3.9, gain='1.0', fade=0.25)
snd('scary-alien-action-sound.mp3', 'sounds/events/3-ufo.mp3', t=18, fade=0.5, gain='0.75')
snd('alien-device-button.mp3', 'sounds/events/3-ufo-abduct.mp3', gain='1.0')
print('Готово.')

print('Модельки:')
tank_svgs()
print('Всё.')
