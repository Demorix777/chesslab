"""Машинный перевод строк игры через публичный эндпоинт Google (client=gtx).

Читает data/mt_src.json (список русских строк), переводит в 12 языков,
кладёт кэш в data/mt/<lang>.json. Запуск можно прерывать — прогресс не теряется.
"""
import json, os, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(BASE, "data", "mt_src.json")
OUT = os.path.join(BASE, "data", "mt")
LANGS = ["en", "es", "de", "fr", "pt", "it", "tr", "pl", "uk", "zh", "ja", "ko"]
URL = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=ru&tl=%s&dt=t&q=%s"
os.makedirs(OUT, exist_ok=True)

src = json.load(open(SRC, encoding="utf-8"))


def fetch(text, lang, tries=4):
    q = urllib.parse.quote(text)
    for i in range(tries):
        try:
            req = urllib.request.Request(URL % (lang, q), headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=20) as r:
                data = json.loads(r.read().decode("utf-8"))
            parts = [seg[0] for seg in data[0] if seg and seg[0]]
            out = "".join(parts).strip()
            if out:
                return out
        except Exception as e:
            time.sleep(0.6 * (i + 1))
    return None


def run(lang):
    path = os.path.join(OUT, lang + ".json")
    cache = {}
    if os.path.exists(path):
        try:
            cache = json.load(open(path, encoding="utf-8"))
        except Exception:
            cache = {}
    todo = [t for t in src if t not in cache]
    print("%s: осталось %d из %d" % (lang, len(todo), len(src)), flush=True)
    if not todo:
        return lang, len(cache)

    def work(t):
        return t, fetch(t, lang)

    done = 0
    with ThreadPoolExecutor(max_workers=8) as ex:
        for t, tr in ex.map(work, todo):
            if tr:
                cache[t] = tr
            done += 1
            if done % 50 == 0:
                json.dump(cache, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
                print("%s: %d/%d, в кэше %d" % (lang, done, len(todo), len(cache)), flush=True)
    json.dump(cache, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=0)
    print("%s: готово, %d строк" % (lang, len(cache)), flush=True)
    return lang, len(cache)


if __name__ == "__main__":
    langs = sys.argv[1:] or LANGS
    with ThreadPoolExecutor(max_workers=3) as pool:
        for res in pool.map(run, langs):
            print("RESULT", res[0], res[1], flush=True)
    print("ВСЁ ГОТОВО", flush=True)
