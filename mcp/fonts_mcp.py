#!/usr/bin/env python3
"""Motive Fonts MCP Server — stdio JSON-RPC 2.0 MCP for Google Fonts & free open-license fonts."""

from __future__ import annotations

import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

SERVER_INFO = {"name": "motive-fonts", "version": "1.0.0"}
PROTOCOL_VERSION = "2024-11-05"
DEFAULT_OUT_DIR = os.environ.get("MOTIVE_FONTS_OUT", "motive-out/fonts")

# Curated catalog of free, commercial-safe open-license fonts (OFL-1.1 / Apache-2.0 / Public Domain).
FONT_CATALOG: list[dict[str, Any]] = [
    {
        "family": "Bebas Neue",
        "source": "google",
        "category": "display",
        "license": "OFL-1.1",
        "weights": [400],
        "tags": ["poster", "condensed", "bold", "headline"],
        "ttf_url": "https://github.com/google/fonts/raw/main/ofl/bebasneue/BebasNeue-Regular.ttf",
    },
    {
        "family": "Syne",
        "source": "google",
        "category": "display",
        "license": "OFL-1.1",
        "weights": [400, 600, 700, 800],
        "tags": ["avant-garde", "poster", "editorial", "wide"],
        "ttf_url": "https://github.com/google/fonts/raw/main/ofl/syne/Syne%5Bwght%5D.ttf",
    },
    {
        "family": "Space Grotesk",
        "source": "google",
        "category": "sans-serif",
        "license": "OFL-1.1",
        "weights": [400, 500, 700],
        "tags": ["tech", "geometric", "modern", "ui"],
        "ttf_url": "https://github.com/google/fonts/raw/main/ofl/spacegrotesk/SpaceGrotesk%5Bwght%5D.ttf",
    },
    {
        "family": "Inter",
        "source": "google",
        "category": "sans-serif",
        "license": "OFL-1.1",
        "weights": [400, 500, 600, 700],
        "tags": ["ui", "clean", "body", "legible"],
        "ttf_url": "https://github.com/google/fonts/raw/main/ofl/inter/Inter%5Bopsz%2Cwght%5D.ttf",
    },
    {
        "family": "Outfit",
        "source": "google",
        "category": "sans-serif",
        "license": "OFL-1.1",
        "weights": [400, 600, 700, 800],
        "tags": ["geometric", "brand", "clean"],
        "ttf_url": "https://github.com/google/fonts/raw/main/ofl/outfit/Outfit%5Bwght%5D.ttf",
    },
    {
        "family": "Playfair Display",
        "source": "google",
        "category": "serif",
        "license": "OFL-1.1",
        "weights": [400, 600, 700],
        "tags": ["editorial", "luxury", "jazz", "poster"],
        "ttf_url": "https://github.com/google/fonts/raw/main/ofl/playfairdisplay/PlayfairDisplay%5Bwght%5D.ttf",
    },
    {
        "family": "Fraunces",
        "source": "google",
        "category": "serif",
        "license": "OFL-1.1",
        "weights": [400, 600, 700],
        "tags": ["soft-serif", "retro", "warm", "expressive"],
        "ttf_url": "https://github.com/google/fonts/raw/main/ofl/fraunces/Fraunces%5BSOFT%2CWONK%2Copsz%2Cwght%5D.ttf",
    },
    {
        "family": "Anton",
        "source": "google",
        "category": "display",
        "license": "OFL-1.1",
        "weights": [400],
        "tags": ["impact", "poster", "condensed", "heavy"],
        "ttf_url": "https://github.com/google/fonts/raw/main/ofl/anton/Anton-Regular.ttf",
    },
    {
        "family": "Archivo Black",
        "source": "google",
        "category": "display",
        "license": "OFL-1.1",
        "weights": [400],
        "tags": ["heavy", "grotesque", "banner"],
        "ttf_url": "https://github.com/google/fonts/raw/main/ofl/archivoblack/ArchivoBlack-Regular.ttf",
    },
    {
        "family": "JetBrains Mono",
        "source": "google",
        "category": "monospace",
        "license": "OFL-1.1",
        "weights": [400, 500, 700],
        "tags": ["code", "technical", "mono"],
        "ttf_url": "https://github.com/google/fonts/raw/main/ofl/jetbrainsmono/JetBrainsMono%5Bwght%5D.ttf",
    },
    {
        "family": "Bricolage Grotesque",
        "source": "google",
        "category": "display",
        "license": "OFL-1.1",
        "weights": [400, 600, 700, 800],
        "tags": ["quirky", "editorial", "poster"],
        "ttf_url": "https://github.com/google/fonts/raw/main/ofl/bricolagegrotesque/BricolageGrotesque%5Bopsz%2Cwdth%2Cwght%5D.ttf",
    },
    {
        "family": "Oswald",
        "source": "google",
        "category": "display",
        "license": "OFL-1.1",
        "weights": [400, 500, 700],
        "tags": ["condensed", "headline", "poster"],
        "ttf_url": "https://github.com/google/fonts/raw/main/ofl/oswald/Oswald%5Bwght%5D.ttf",
    },
    {
        "family": "Cormorant Garamond",
        "source": "google",
        "category": "serif",
        "license": "OFL-1.1",
        "weights": [400, 600, 700],
        "tags": ["classic", "high-contrast", "editorial"],
        "ttf_url": "https://github.com/google/fonts/raw/main/ofl/cormorantgaramond/CormorantGaramond-Regular.ttf",
    },
    {
        "family": "Cooper Hewitt",
        "source": "open-foundry",
        "category": "sans-serif",
        "license": "Public Domain",
        "weights": [400, 600, 700],
        "tags": ["museum", "public-domain", "no-copyright", "geometric"],
        "ttf_url": "https://github.com/cooperhewitt/cooperhewitt-typeface/raw/master/CooperHewitt-OTF-public/CooperHewitt-Medium.otf",
    },
    {
        "family": "League Spartan",
        "source": "google",
        "category": "display",
        "license": "OFL-1.1",
        "weights": [400, 600, 700, 800],
        "tags": ["geometric", "bold", "public-use"],
        "ttf_url": "https://github.com/google/fonts/raw/main/ofl/leaguespartan/LeagueSpartan%5Bwght%5D.ttf",
    },
]

TOOLS = [
    {
        "name": "search_fonts",
        "description": "Search Google Fonts and free commercial-safe (OFL-1.1 / Public Domain) fonts by keyword, category, or license.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Search keyword (family name, style, or tag like 'poster', 'serif', 'mono')"},
                "category": {
                    "type": "string",
                    "enum": ["all", "display", "sans-serif", "serif", "monospace"],
                    "description": "Font category filter",
                },
                "license_filter": {
                    "type": "string",
                    "description": "Optional license filter, e.g. 'OFL-1.1' or 'Public Domain'",
                },
            },
        },
    },
    {
        "name": "get_font_css",
        "description": "Get the Google Fonts CSS stylesheet URL, <link> tag, and @import snippet for any Google Font family.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "family": {"type": "string", "description": "Font family name, e.g. 'Bebas Neue' or 'Space Grotesk'"},
                "weights": {
                    "type": "array",
                    "items": {"type": "integer"},
                    "description": "Optional weights list, e.g. [400, 700]",
                },
            },
            "required": ["family"],
        },
    },
    {
        "name": "download_font",
        "description": "Download a free open-license font file into the local workspace fonts directory with a license note.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "family": {"type": "string", "description": "Font family name from search_fonts"},
            },
            "required": ["family"],
        },
    },
]


def _safe_family(family: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9 _-]", "", family).strip()
    if not cleaned or len(cleaned) > 64:
        raise ValueError("Invalid font family name")
    return cleaned


def _search_fonts(args: dict[str, Any]) -> dict[str, Any]:
    q = str(args.get("query") or "").strip().lower()
    cat = str(args.get("category") or "all").strip().lower()
    lic = str(args.get("license_filter") or "").strip().lower()

    results = []
    for f in FONT_CATALOG:
        if cat != "all" and f["category"] != cat:
            continue
        if lic and lic not in f["license"].lower():
            continue
        if q:
            hay = " ".join([f["family"], f["category"], f["license"], *f["tags"]]).lower()
            if q not in hay:
                continue
        results.append(
            {
                "family": f["family"],
                "source": f["source"],
                "category": f["category"],
                "license": f["license"],
                "weights": f["weights"],
                "tags": f["tags"],
            }
        )
    return {"count": len(results), "fonts": results}


def _get_font_css(args: dict[str, Any]) -> dict[str, Any]:
    family = _safe_family(str(args.get("family") or ""))
    weights = args.get("weights")
    if isinstance(weights, list) and weights:
        valid_w = [str(int(w)) for w in weights if isinstance(w, int) and 100 <= w <= 900]
        weight_param = f":wght@{';'.join(sorted(set(valid_w)))}" if valid_w else ""
    else:
        weight_param = ""
    encoded = urllib.parse.quote_plus(family)
    css_url = f"https://fonts.googleapis.com/css2?family={encoded}{weight_param}&display=swap"
    catalog_entry = next((f for f in FONT_CATALOG if f["family"].lower() == family.lower()), None)
    return {
        "family": family,
        "css_url": css_url,
        "link_tag": f'<link rel="stylesheet" href="{css_url}" />',
        "css_import": f'@import url("{css_url}");',
        "license": catalog_entry["license"] if catalog_entry else "Verify on fonts.google.com (typically OFL-1.1 or Apache-2.0)",
    }


def _download_font(args: dict[str, Any]) -> dict[str, Any]:
    family = _safe_family(str(args.get("family") or ""))
    entry = next((f for f in FONT_CATALOG if f["family"].lower() == family.lower()), None)
    if entry is None:
        raise ValueError(f"Font '{family}' is not in the curated open-license catalog; call search_fonts first.")

    out_dir = os.path.abspath(DEFAULT_OUT_DIR)
    os.makedirs(out_dir, exist_ok=True)
    ext = os.path.splitext(urllib.parse.urlparse(entry["ttf_url"]).path)[1] or ".ttf"
    slug = re.sub(r"[^A-Za-z0-9_-]+", "_", entry["family"]).strip("_")
    dest = os.path.join(out_dir, f"{slug}{ext}")
    license_note = os.path.join(out_dir, f"{slug}.LICENSE.txt")

    req = urllib.request.Request(entry["ttf_url"], headers={"User-Agent": "MotiveFontsMCP/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = resp.read()
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Download failed ({exc}); use get_font_css for CSS embedding.") from exc

    with open(dest, "wb") as f:
        f.write(data)
    with open(license_note, "w", encoding="utf-8") as f:
        f.write(f"Font: {entry['family']}\nLicense: {entry['license']}\nSource: {entry['ttf_url']}\n")

    return {
        "family": entry["family"],
        "license": entry["license"],
        "file": dest,
        "bytes": len(data),
        "license_file": license_note,
    }


def _handle_request(req: dict[str, Any]) -> dict[str, Any] | None:
    req_id = req.get("id")
    method = req.get("method")
    params = req.get("params") or {}

    if method == "notifications/initialized":
        return None
    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": PROTOCOL_VERSION,
                "capabilities": {"tools": {}},
                "serverInfo": SERVER_INFO,
            },
        }
    if method == "ping":
        return {"jsonrpc": "2.0", "id": req_id, "result": {}}
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": req_id, "result": {"tools": TOOLS}}
    if method == "tools/call":
        name = params.get("name")
        args = params.get("arguments") or {}
        try:
            if name == "search_fonts":
                payload = _search_fonts(args)
            elif name == "get_font_css":
                payload = _get_font_css(args)
            elif name == "download_font":
                payload = _download_font(args)
            else:
                return {
                    "jsonrpc": "2.0",
                    "id": req_id,
                    "error": {"code": -32601, "message": f"Unknown tool: {name}"},
                }
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {"content": [{"type": "text", "text": json.dumps(payload, indent=2)}]},
            }
        except Exception as exc:
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {"content": [{"type": "text", "text": str(exc)}], "isError": True},
            }

    if req_id is None:
        return None
    return {
        "jsonrpc": "2.0",
        "id": req_id,
        "error": {"code": -32601, "message": f"Method not found: {method}"},
    }


def main() -> int:
    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError:
            continue
        resp = _handle_request(req)
        if resp is not None:
            sys.stdout.write(json.dumps(resp) + "\n")
            sys.stdout.flush()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
