"""Build the offline app.

Reads src/index.html (the same page as the Claude artifact) and writes www/:
  - index.html with every font and library packed inside, so it runs with no internet
  - the web-app manifest, service worker and icons, so it installs from GitHub Pages
The same index.html is what the Android app ships, and what the release offers as a single file.

Run `npm ci` first (it fetches the fonts and libraries), then `python3 tools/build.py`.
"""
import base64, os, re, shutil, subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NM = os.path.join(ROOT, "node_modules")
OUT = os.path.join(ROOT, "www")

with open(os.path.join(ROOT, "src", "index.html"), encoding="utf-8") as fh:
    s = fh.read()


def one(old, new):
    global s
    assert s.count(old) == 1, f"expected once: {old[:70]!r}"
    s = s.replace(old, new)


# Fonts: Google Fonts link -> embedded @font-face (Latin)
FONTS = [("Bungee", "bungee", [400]),
         ("IBM Plex Mono", "ibm-plex-mono", [500, 600]),
         ("Lexend", "lexend", [400, 500, 600, 700])]
faces = []
for family, pkg, weights in FONTS:
    for w in weights:
        path = os.path.join(NM, "@fontsource", pkg, "files", f"{pkg}-latin-{w}-normal.woff2")
        with open(path, "rb") as fh:
            data = base64.b64encode(fh.read()).decode()
        faces.append(f"@font-face{{font-family:'{family}';font-style:normal;font-weight:{w};font-display:swap;"
                     f"src:url(data:font/woff2;base64,{data}) format('woff2')}}")
s = re.sub(r'<link rel="preconnect"[^>]*>\n', "", s)
s, n = re.subn(r'<link href="https://fonts\.googleapis\.com[^>]*>\n', "<style>" + "".join(faces) + "</style>\n", s)
assert n == 1, "font link not found"

# Libraries: packed as inert text and started on first use (the app's loadLib understands "embedded:<name>")
LIBS = {"jszip": "jszip/dist/jszip.min.js", "sql": "sql.js/dist/sql-asm.js",
        "zstd": "fzstd/umd/index.js", "lame": "lamejs/lame.min.js", "mathjax": "mathjax/es5/tex-svg-full.js"}
blocks = []
for name, rel in LIBS.items():
    s, n = re.subn(r'(\n    %s: )"https://[^"]+"' % name, r'\1"embedded:%s"' % name, s, count=1)
    assert n == 1, f"library {name} not found in LIBS"
    with open(os.path.join(NM, rel), encoding="utf-8") as fh:
        code = fh.read()
    assert "</script" not in code.lower(), name
    blocks.append(f'<script type="text/plain" id="lib-{name}">{code}</script>\n')

# Installable web app: manifest, icons, theme colour, service worker (not inside the Android app or a local file)
s = re.sub(r'<meta name="claude:search"[^>]*>\n', "", s)
one("<title>Rapid Recall</title>",
    '<title>Rapid Recall</title>\n'
    '<meta name="theme-color" content="#10163c">\n'
    '<link rel="manifest" href="manifest.webmanifest">\n'
    '<link rel="icon" href="icon-192.png">\n'
    '<link rel="apple-touch-icon" href="apple-touch-icon.png">')
sw = ('<script>if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol) && !window.Capacitor)'
      ' navigator.serviceWorker.register("sw.js").catch(() => {});</script>\n')
one("</body>", "".join(blocks) + sw + "</body>")

try:
    build = subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, text=True, stderr=subprocess.DEVNULL).strip()
except Exception:
    build = "dev"

shutil.rmtree(OUT, ignore_errors=True)
os.makedirs(OUT)
with open(os.path.join(OUT, "index.html"), "w", encoding="utf-8") as fh:
    fh.write(s)
for f in os.listdir(os.path.join(ROOT, "web")):
    src = os.path.join(ROOT, "web", f)
    if f == "sw.js":
        with open(src, encoding="utf-8") as rfh, open(os.path.join(OUT, f), "w", encoding="utf-8") as wfh:
            wfh.write(rfh.read().replace("__BUILD__", build))
    else:
        shutil.copy(src, OUT)
with open(os.path.join(OUT, ".nojekyll"), "w", encoding="utf-8"):
    pass
print(f"www/index.html  {len(s.encode()) / 1e6:.2f} MB  (build {build})")
