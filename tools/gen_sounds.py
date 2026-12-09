"""Генератор звуков CHAOS CHESS (без зависимостей, только stdlib).
Пишет WAV 44.1 кГц 16 бит моно в public/sounds/.
Запуск: python tools/gen_sounds.py
"""
import math
import os
import random
import struct
import wave

SR = 44100
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "sounds")
os.makedirs(OUT, exist_ok=True)
random.seed(7)


def sine(f, t):
    return math.sin(2 * math.pi * f * t)


def saw(f, t):
    x = (f * t) % 1.0
    return 2 * x - 1


def square(f, t):
    return 1.0 if (f * t) % 1.0 < 0.5 else -1.0


def noise():
    return random.uniform(-1, 1)


def env(t, dur, a=0.005, d=0.1, s=0.6, r=0.2):
    if t < a:
        return t / a
    if t < a + d:
        k = (t - a) / d
        return 1 - (1 - s) * k
    if t < dur - r:
        return s
    k = max(0.0, (dur - t) / max(r, 0.001))
    return s * k


def render(dur, fn, gain=0.6):
    n = int(SR * dur)
    buf = bytearray()
    peak = 0.0
    for i in range(n):
        t = i / SR
        v = fn(t, dur)
        v = max(-1.0, min(1.0, v))
        peak = max(peak, abs(v))
        buf += struct.pack("<h", int(v * gain * 32000))
    return bytes(buf), peak


def save(name, data):
    path = os.path.join(OUT, name)
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data)
    return path


def write(name, dur, fn, gain=0.6):
    data, peak = render(dur, fn, gain)
    p = save(name, data)
    print(f"{name:22} {dur:4.2f}s  peak={peak:.2f}  {os.path.getsize(p)//1024} KB")


# --- взятие: короткий удар с низким телом ---
def capture(t, dur):
    n = noise() * math.exp(-t * 55) * 0.7
    thump = sine(95 - t * 120, t) * math.exp(-t * 22)
    click = noise() * math.exp(-t * 300) * 0.5
    return (n + thump * 0.9 + click) * env(t, dur, 0.002, 0.05, 0.25, 0.05)


# --- шах: два высоких сигнала ---
def check(t, dur):
    if t < 0.12:
        return sine(880, t) * env(t, 0.12, 0.004, 0.03, 0.7, 0.06)
    if t < 0.26:
        tt = t - 0.12
        return (sine(1180, tt) + 0.3 * sine(2360, tt)) * env(tt, 0.14, 0.004, 0.03, 0.7, 0.08)
    return 0.0


# --- общий ивент: подъём ---
def event(t, dur):
    f = 180 + 420 * (t / dur) ** 1.4
    v = saw(f, t) * 0.35 + sine(f * 2, t) * 0.15
    return v * env(t, dur, 0.01, 0.08, 0.7, 0.25)


# --- босс: низкий рокот ---
def event_boss(t, dur):
    f = 42 + 18 * math.sin(2 * math.pi * 2.2 * t)
    rumble = saw(f, t) * 0.55 + sine(f * 1.5, t) * 0.25
    grit = noise() * 0.22 * (0.5 + 0.5 * math.sin(2 * math.pi * 7 * t))
    return (rumble + grit) * env(t, dur, 0.06, 0.15, 0.75, 0.45)


# --- политика: фанфара ---
def event_politics(t, dur):
    notes = [(0.0, 392.0), (0.16, 523.25), (0.32, 659.25)]
    for start, f in notes:
        if start <= t < start + 0.16:
            tt = t - start
            v = square(f, tt) * 0.22 + sine(f, tt) * 0.38
            return v * env(tt, 0.16, 0.005, 0.04, 0.65, 0.08)
    return 0.0


# --- мутация: восходящий вой ---
def event_mutation(t, dur):
    f = 240 * (1 + 1.6 * t / dur) * (1 + 0.04 * math.sin(2 * math.pi * 18 * t))
    v = sine(f, t) * 0.4 + saw(f * 0.5, t) * 0.18
    return v * env(t, dur, 0.02, 0.1, 0.7, 0.2)


# --- глитч интерфейса ---
def event_glitch(t, dur):
    step = int(t * 24)
    random.seed(100 + step)
    f = random.choice([180, 260, 420, 700, 1100])
    on = random.random() > 0.25
    if not on:
        return 0.0
    return square(f, t) * 0.28 * env(t, dur, 0.002, 0.02, 0.6, 0.05)


# --- мемный «боинг» ---
def event_meme(t, dur):
    f = 620 * math.exp(-t * 3.1)
    v = sine(f, t) * (0.75 + 0.25 * math.sin(2 * math.pi * 9 * t))
    return v * env(t, dur, 0.006, 0.06, 0.55, 0.18)


# --- превращение: арпеджио вверх ---
def promote(t, dur):
    notes = [523.25, 659.25, 783.99, 1046.5]
    for i, f in enumerate(notes):
        start = i * 0.09
        if start <= t < start + 0.18:
            tt = t - start
            return (sine(f, tt) * 0.55 + sine(f * 2, tt) * 0.12) * env(tt, 0.18, 0.004, 0.04, 0.6, 0.12)
    return 0.0


# --- победа ---
def win(t, dur):
    seq = [(0.0, 523.25), (0.14, 659.25), (0.28, 783.99), (0.42, 1046.5)]
    for start, f in seq:
        if start <= t:
            tt = t - start
            v = (sine(f, tt) * 0.42 + sine(f * 1.5, tt) * 0.12) * math.exp(-tt * 1.6)
            return v
    return 0.0


# --- поражение ---
def lose(t, dur):
    seq = [(0.0, 392.0), (0.18, 329.63), (0.36, 261.63)]
    for start, f in seq:
        if start <= t:
            tt = t - start
            v = (sine(f, tt) * 0.4 + saw(f * 0.5, tt) * 0.12) * math.exp(-tt * 1.4)
            return v
    return 0.0


# --- ядерка ---
def nuke(t, dur):
    if t < 0.55:
        f = 300 + 500 * (t / 0.55)
        return (saw(f, t) * 0.35 + sine(f, t) * 0.25) * env(t, 0.55, 0.02, 0.1, 0.8, 0.15)
    tt = t - 0.55
    boom = sine(60 * math.exp(-tt * 2), tt) * math.exp(-tt * 3.2) * 1.1
    crash = noise() * math.exp(-tt * 5) * 0.5
    return boom + crash


def click(t, dur):
    return noise() * math.exp(-t * 400) * 0.7


def tick(t, dur):
    return (sine(1800, t) * 0.4 + noise() * 0.2) * math.exp(-t * 120)


write("capture.wav", 0.20, capture, 0.7)
write("check.wav", 0.28, check, 0.5)
write("event.wav", 0.52, event, 0.5)
write("event_boss.wav", 0.95, event_boss, 0.65)
write("event_politics.wav", 0.50, event_politics, 0.55)
write("event_mutation.wav", 0.58, event_mutation, 0.5)
write("event_glitch.wav", 0.42, event_glitch, 0.45)
write("event_meme.wav", 0.46, event_meme, 0.55)
write("promote.wav", 0.55, promote, 0.55)
write("win.wav", 0.95, win, 0.55)
write("lose.wav", 0.90, lose, 0.55)
write("nuke.wav", 1.20, nuke, 0.7)
write("click.wav", 0.06, click, 0.4)
write("tick.wav", 0.07, tick, 0.5)
print("готово:", OUT)
