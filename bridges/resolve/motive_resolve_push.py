#!/usr/bin/env python3
"""DaVinci Resolve: send the frame under the playhead to Motive.

Run from Resolve's Workspace > Scripts menu (put this file and ../motive_push.py in Resolve's Scripts/Utility
folder), or from a terminal while Resolve is open. Resolve only allows external scripting in the paid Studio
edition; the free edition lets you run it from the Scripts menu. Untested here (needs Resolve).
"""

import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import motive_push  # noqa: E402

try:
    resolve  # provided when launched from the Scripts menu
except NameError:
    import DaVinciResolveScript as dvr  # on PYTHONPATH when scripting is enabled

    resolve = dvr.scriptapp("Resolve")

project = resolve.GetProjectManager().GetCurrentProject()
path = os.path.join(tempfile.gettempdir(), "motive-resolve.png")
if not project.ExportCurrentFrameAsStill(path):
    sys.exit("Resolve could not export the current frame (open a timeline and park the playhead on a clip).")
print(motive_push.push(path, "resolve", project.GetName() or "timeline"))
