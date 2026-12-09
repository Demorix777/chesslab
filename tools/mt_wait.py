import time, subprocess, sys
LANGS = ["fr", "pt", "it", "tr", "pl", "uk", "zh", "ja", "ko"]
for attempt in range(40):
    r = subprocess.run([sys.executable, "tools/mt_batch.py"] + LANGS, capture_output=True, text=True)
    print("попытка", attempt, "код", r.returncode, flush=True)
    if "ERROR" not in r.stdout and "Traceback" not in r.stderr:
        pass
    time.sleep(300)
