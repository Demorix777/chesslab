"""Добавляет машинные переводы в public/i18n.js (только недостающие ключи)."""
import io, json, os, re, sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(BASE, "public", "i18n.js")
OUT = os.path.join(BASE, "data", "mt")
LANGS = [l for l in sys.argv[1:]] or ["en", "es", "de", "fr", "pt", "it", "tr", "pl", "uk", "zh", "ja", "ko"]


def esc(t):
    t = t.replace("\\", "\\\\").replace("'", "\\'").replace("\r", "").replace("\n", " ")
    return t


def block_span(text, lang):
    i = text.index("\n  %s: {" % lang)
    j = text.index("{", i)
    depth = 0
    k = j
    while True:
        ch = text[k]
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                break
        k += 1
    return i, k


s = io.open(P, encoding="utf-8").read()
total = 0
for lang in LANGS:
    path = os.path.join(OUT, lang + ".json")
    if not os.path.exists(path):
        print("нет кэша:", lang)
        continue
    cache = json.load(io.open(path, encoding="utf-8"))
    i, k = block_span(s, lang)
    block = s[i:k]
    lines = []
    for ru, tr in cache.items():
        if not tr or not ru.strip():
            continue
        if ("'%s'" % esc(ru)) in block:
            continue
        lines.append("    '%s': '%s'," % (esc(ru), esc(tr)))
    if lines:
        s = s[:k] + "\n" + "\n".join(lines) + "\n  " + s[k:]
        total += len(lines)
    print("%s: +%d" % (lang, len(lines)))
io.open(P, "w", encoding="utf-8", newline="\n").write(s)
print("всего добавлено:", total)
