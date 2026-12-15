"""Expands testsuite/fixtures_src/Txx.py into testsuite/fixtures/Txx/Vn.json (full extraction schema + second reads)."""
import importlib, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
OUT = os.path.join(HERE, "..", "fixtures")
for f in sorted(os.listdir(HERE)):
    if not (f.startswith("T") and f.endswith(".py")): continue
    ev = f[:-3]; mod = importlib.import_module(ev)
    os.makedirs(os.path.join(OUT, ev), exist_ok=True)
    for vk, fx in mod.FIX.items():
        json.dump({"extraction": fx["extraction"], "second_reads": {str(k): v for k, v in fx.get("second_reads", {}).items()}}, open(os.path.join(OUT, ev, f"{vk}.json"), "w"), indent=1, ensure_ascii=False)
    print(ev, len(mod.FIX), "fixtures")
