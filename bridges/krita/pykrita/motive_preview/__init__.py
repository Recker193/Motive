"""Krita: Tools > Scripts > Send to Motive. Untested here (needs Krita); keep it small."""

import os
import sys
import tempfile

from krita import Extension, InfoObject, Krita

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import motive_push  # noqa: E402  (copy bridges/motive_push.py next to this file)


class MotivePreview(Extension):
    def setup(self):
        pass

    def createActions(self, window):
        window.createAction("motive_preview", "Send to Motive", "tools/scripts").triggered.connect(self.send)

    def send(self):
        doc = Krita.instance().activeDocument()
        if doc is None:
            return
        path = os.path.join(tempfile.gettempdir(), "motive-krita.png")
        doc.exportImage(path, InfoObject())
        motive_push.push(path, "krita", os.path.basename(doc.fileName() or "") or "untitled")


Krita.instance().addExtension(MotivePreview(Krita.instance()))
