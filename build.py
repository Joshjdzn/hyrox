#!/usr/bin/env python3
"""Build the single self-contained app: src/* + data/*.json -> index.html"""
import json, os

ROOT = os.path.dirname(os.path.abspath(__file__))
ORDER = ["yyz26", "yyz25", "yyz24"]  # first = default comparison field


def read(p):
    return open(os.path.join(ROOT, p), encoding="utf-8").read()


data = [json.load(open(os.path.join(ROOT, "data", i + ".json"), encoding="utf-8")) for i in ORDER]
blob = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
html = read("src/index.html")
html = html.replace("/*__CSS__*/", read("src/style.css"))
html = html.replace("/*__DATA__*/[]", blob)
html = html.replace("/*__JS__*/", read("src/data.js") + "\n" + read("src/model.js") + "\n" + read("src/app.js"))
open(os.path.join(ROOT, "index.html"), "w", encoding="utf-8").write(html)
print(f"index.html: {len(html.encode()) // 1024} KB")
