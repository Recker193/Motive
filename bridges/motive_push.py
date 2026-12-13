#!/usr/bin/env python3
"""Send a picture to the Motive creative suite's live previews (engine on 127.0.0.1:8787).

  python motive_push.py --app krita --name "poster v2" export.png
  python motive_push.py --app resolve --watch /tmp/frame.png     # re-send whenever the file changes

Standard library only. The engine accepts loopback connections only; the default URL cannot be
pointed elsewhere by an environment variable on purpose (set --url if you really run it elsewhere).
"""

import argparse
import base64
import json
import os
import time
import urllib.request

URL = "http://127.0.0.1:8787"


def push(path: str, app: str, name: str = "", url: str = URL) -> dict:
    with open(path, "rb") as f:
        image = base64.b64encode(f.read()).decode()
    body = json.dumps({"app": app, "name": name, "image": image}).encode()
    req = urllib.request.Request(
        f"{url}/v1/previews", body, {"Content-Type": "application/json"}, method="POST"
    )
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.load(r)


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("file")
    p.add_argument("--app", required=True, help="short label such as krita, inkscape, resolve")
    p.add_argument("--name", default="", help="same app+name replaces the earlier preview")
    p.add_argument("--url", default=URL)
    p.add_argument("--watch", action="store_true", help="keep running and re-send when the file changes")
    a = p.parse_args()
    last = None
    while True:
        try:
            m = os.path.getmtime(a.file)
            if m != last:
                last = m
                print(push(a.file, a.app, a.name, a.url))
        except (OSError, urllib.error.URLError) as e:
            print(f"waiting: {e}")
        if not a.watch:
            break
        time.sleep(1)


if __name__ == "__main__":
    main()
