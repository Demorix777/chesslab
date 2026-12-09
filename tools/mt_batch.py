"""Машинный перевод строк игры через публичный эндпоинт Google (client=gtx).
Пачками по BATCH строк с разделителем-пустой строкой; если число кусков не совпало —
переводим построчно. Кэш в data/mt/<lang>.json, прогресс не теряется."""
import json, os, sys, time, urllib.error, urllib.parse, urllib.request

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(BASE, "data", "mt_src.json")
OUT = os.path.join(BASE, "data", "mt")
LANGS = ["en", "es", "de", "fr", "pt", "it", "tr", "pl", "uk", "zh", "ja", "ko"]
URL = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=ru&tl=%s&dt=t&q=%s"
BATCH = 8
os.makedirs(OUT, exist_ok=True)
src = json.load(open(SRC, encoding="utf-8"))


def call(text, lang):
    q = urllib.parse.quote(text)
    for attempt in range(3):
        try:
            req = urllib.request.Request(URL % (lang, q), headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
            with urllib.request.urlopen(req, timeout=25) as r:
                data = json.loads(r.read().decode("utf-8"))
            return "".join(seg[0] for seg in data[0] if seg and seg[0])
        except urllib.error.HTTPError as e:
            time.sleep((25 + attempt * 20) if e.code == 429 else (2 + attempt * 2))
        except Exception:
            time.sleep(2 + attempt * 2)
    return None


def translate_chunk(chunk, lang):
    tr = call("\n\n".join(chunk), lang)
    if tr:
        parts = [p.strip() for p in tr.split("\n\n")]
        if len(parts) == len(chunk) and all(parts):
            return dict(zip(chunk, parts))
    out = {}
    for t in chunk:
        r = call(t, lang)
        if r:
            out[t] = r.strip()
        time.sleep(0.35)
    return out


def run(lang):
    path = os.path.join(OUT, lang + ".json")
    cache = {}
    if os.path.exists(path):
        try:
            cache = json.load(open(path, encoding="utf-8"))
        except Exception:
            cache = {}
    todo = [t for t in src if t not in cache]
    print("%s: осталось %d" % (lang, len(todo)), flush=True)
    chunks = [todo[i:i + BATCH] for i in range(0, len(todo), BATCH)]
    for idx, ch in enumerate(chunks):
        cache.update(translate_chunk(ch, lang))
        if idx % 10 == 0:
            json.dump(cache, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
            print("%s: ~%d/%d (кэш %d)" % (lang, idx * BATCH, len(todo), len(cache)), flush=True)
        time.sleep(1.2)
    json.dump(cache, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print("%s: готово %d" % (lang, len(cache)), flush=True)


if __name__ == "__main__":
    for lang in (sys.argv[1:] or LANGS):
        run(lang)
    print("ВСЁ ГОТОВО", flush=True)
