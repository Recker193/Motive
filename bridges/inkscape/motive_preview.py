#!/usr/bin/env python3
"""Inkscape 1.x extension: Extensions > Motive > Send to Motive. Untested here (needs Inkscape).

Install: copy this file, motive_preview.inx and ../motive_push.py into Inkscape's user extensions folder.
"""

import os
import subprocess
import sys
import tempfile

import inkex

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import motive_push  # noqa: E402


class SendToMotive(inkex.EffectExtension):
    def effect(self):
        tmp = tempfile.mkdtemp()
        svg, png = os.path.join(tmp, "doc.svg"), os.path.join(tmp, "doc.png")
        self.document.write(svg)
        subprocess.run(["inkscape", svg, "--export-type=png", f"--export-filename={png}"], check=True)
        motive_push.push(png, "inkscape", self.svg.get("sodipodi:docname") or "drawing")


if __name__ == "__main__":
    SendToMotive().run()
