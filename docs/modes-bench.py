# The sample film session behind docs/modes.md: the same 20 steps an agent takes on a 20-second film, in every mode,
# over Linnea's MCP server. It counts what the agent reads (characters of text, and picture tokens by Claude's rule:
# width x height / 750 after fitting the long side into 1568 px) and how long Linnea takes. The film is the template
# with a look, slowed to about 60 ms a frame, like a busy motion-graphics film.
#
#   python docs/modes-bench.py            (LINNEA_BIN=path/to/linnea, default target/release/linnea; needs Pillow,
#                                          ffmpeg and Chrome or Chromium, like Linnea itself)
import glob, json, os, shutil, subprocess, sys, tempfile, time
from PIL import Image

BIN = os.environ.get("LINNEA_BIN", "target/release/linnea")
OUT = tempfile.mkdtemp(prefix="linnea-modes-")
MODES = {
    "turbo-off": {"preset": "turbo", "checks": {"on": False}},
    "turbo": {"preset": "turbo"},
    "fast": {"preset": "fast"},
    "linnea": {"preset": "linnea"},
    "xhigh": {"preset": "xhigh"},
    "max": {"preset": "max"},
    "turbo-films": {"preset": "turbo", "tools": "films"},
}


def picture_tokens(path):
    w, h = Image.open(path).size
    s = min(1.0, 1568 / max(w, h))
    return round(w * s * h * s / 750)


def session(name, mode):
    home = os.path.join(OUT, name)
    os.makedirs(home)
    json.dump({"workspace": os.path.join(home, "ws"), "mode": mode}, open(os.path.join(home, "config.json"), "w"))
    p = subprocess.Popen([BIN, "mcp"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=dict(os.environ, LINNEA_HOME=home), text=True, bufsize=1)
    n = [0]
    steps = {}

    def call(method, params=None):
        n[0] += 1
        t = time.time()
        p.stdin.write(json.dumps({"jsonrpc": "2.0", "id": n[0], "method": method, "params": params or {}}) + "\n")
        p.stdin.flush()
        while True:
            m = json.loads(p.stdout.readline())
            if m.get("id") == n[0]:
                return m["result"], time.time() - t

    def add(k, chars, pic, dt):
        s = steps.setdefault(k, [0, 0, 0, 0.0])
        s[0] += 1; s[1] += chars; s[2] += pic; s[3] += dt

    r, dt = call("initialize")
    add("instructions", len(r["instructions"]), 0, dt)
    r, dt = call("tools/list")
    add("tools/list", len(json.dumps(r["tools"], separators=(",", ":"), ensure_ascii=False)), 0, dt)

    def tool(name, args, look=None):
        r, dt = call("tools/call", {"name": name, "arguments": args})
        text, pic = r["content"][0]["text"], 0
        if look and not r["isError"]:
            v = json.loads(text)
            pic = picture_tokens(v["sheet"] if look == "sheet" and v.get("sheet") else v["frames"][0]["file"])
        add(f"{name} ({look})" if look else name, len(text), pic, dt)
        return text

    film = json.loads(tool("hub_new_film", {"title": "Coffee in 20 seconds", "width": 1080, "height": 1920, "dur": 20, "look": "marker-board"}))["film"]
    js = glob.glob(os.path.join(home, "ws", "films", "*", "film.js"))[0]
    with open(js, "a") as f:
        f.write("\n;(() => { const r = window.renderOut; window.renderOut = (t) => { const e = performance.now() + 60; while (performance.now() < e) {} return r(t); }; })();\n")
    for k in range(5):
        tool("hub_live", {"film": film})
        tool("hub_frame", {"film": film}, look="sheet")
        tool("hub_frame", {"film": film, "t": 2 + 3 * k}, look="frame")
        if k in (1, 3):
            tool("hub_elements", {"film": film})
            tool("hub_notes", {"film": film})
    p.stdin.close()
    p.wait()
    return steps


results = {k: session(k, v) for k, v in MODES.items()}
json.dump(results, open(os.path.join(OUT, "session.json"), "w"), indent=1)
for k, s in results.items():
    chars = sum(v[1] for v in s.values())
    pics = sum(v[2] for v in s.values())
    print(f"{k:12} text ~{round(chars / 4):6d} tok  pictures {pics:6d} tok  total ~{round(chars / 4) + pics:6d}  hub_live x5 {s['hub_live'][3]:5.1f} s")
print("details:", os.path.join(OUT, "session.json"))
