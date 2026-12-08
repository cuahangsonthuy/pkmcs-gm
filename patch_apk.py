#!/usr/bin/env python3
"""patch_apk.py IN.apk OUT.apk gmtool.js
Adds assets/public/js/gmtool.js and one <script> tag to assets/public/index.html.
Everything else is copied byte-for-byte (same compression, same order); old signatures are dropped.
Run zipalign + apksigner on OUT.apk afterwards."""
import sys, zipfile, re

IDX = "assets/public/index.html"
JS = "assets/public/js/gmtool.js"
TAG = '<script defer src="js/gmtool.js"></script>\n'

def main(src, dst, js):
    zin = zipfile.ZipFile(src)
    names = zin.namelist()
    if IDX not in names:
        sys.exit("index.html not found in APK: %s" % IDX)
    code = open(js, "rb").read()
    with zipfile.ZipFile(dst, "w") as zout:
        for info in zin.infolist():
            n = info.filename
            if n == JS:
                continue                                           # replaced below
            if re.match(r"META-INF/[^/]+\.(SF|RSA|DSA|EC)$", n) or n == "META-INF/MANIFEST.MF":
                continue                                           # old signature
            data = zin.read(n)
            if n == IDX:
                html = data.decode("utf-8")
                if "js/gmtool.js" not in html:
                    if html.count("</body>") != 1:
                        sys.exit("index.html: expected exactly one </body>")
                    html = html.replace("</body>", TAG + "</body>")
                data = html.encode("utf-8")
            zi = zipfile.ZipInfo(n, date_time=info.date_time)
            zi.compress_type = info.compress_type                  # keep resources.arsc etc. STORED
            zi.external_attr = info.external_attr
            zout.writestr(zi, data)
        zi = zipfile.ZipInfo(JS, date_time=(2026, 1, 1, 0, 0, 0))
        zi.compress_type = zipfile.ZIP_DEFLATED
        zout.writestr(zi, code)
    print("patched:", dst)

if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(*sys.argv[1:])
