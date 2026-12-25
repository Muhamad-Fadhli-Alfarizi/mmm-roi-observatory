#!/usr/bin/env python3
"""Unduh subset latin WOFF2 self-hosted untuk Geist (400/500/600) & Geist Mono (400/500/600).
Fallback otomatis ke Inter Tight + IBM Plex Mono bila Geist tidak tersedia.
"""

from __future__ import annotations

import re
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "docs" / "fonts"
OUT_DIR.mkdir(parents=True, exist_ok=True)

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)


def fetch_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return resp.read()


def download_family(google_css_url: str, family_prefix: str, weights: list[int]) -> list[str]:
    css = fetch_bytes(google_css_url).decode("utf-8", errors="replace")
    # Cari blok @font-face subset /* latin */
    blocks = re.findall(r"/\*\s*([^*]+?)\s*\*/\s*@font-face\s*\{([^}]+)\}", css)
    saved: list[str] = []
    seen_weights: set[int] = set()
    for subset, body in blocks:
        if subset.strip() != "latin":
            continue
        wt_m = re.search(r"font-weight:\s*(\d+)", body)
        url_m = re.search(r"url\((https://[^)]+\.woff2)\)", body)
        if not wt_m or not url_m:
            continue
        wt = int(wt_m.group(1))
        if wt in weights and wt not in seen_weights:
            seen_weights.add(wt)
            out_path = OUT_DIR / f"{family_prefix}-{wt}.woff2"
            data = fetch_bytes(url_m.group(1))
            out_path.write_bytes(data)
            saved.append(f"{out_path.name} ({len(data)/1024:.1f} KB)")

    # Bila variable font mengembalikan range weight (mis. 400 700), simpan satu kali
    if not saved:
        for subset, body in blocks:
            if subset.strip() != "latin":
                continue
            url_m = re.search(r"url\((https://[^)]+\.woff2)\)", body)
            if url_m:
                data = fetch_bytes(url_m.group(1))
                out_path = OUT_DIR / f"{family_prefix}-var.woff2"
                out_path.write_bytes(data)
                saved.append(f"{out_path.name} ({len(data)/1024:.1f} KB)")
                break
    return saved


def main() -> None:
    try:
        g = download_family(
            "https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&display=swap",
            "geist",
            [400, 500, 600],
        )
        gm = download_family(
            "https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500;600&display=swap",
            "geist-mono",
            [400, 500, 600],
        )
        print("Geist:", g)
        print("Geist Mono:", gm)
    except Exception as exc:
        print("WARN Geist gagal, coba fallback Inter Tight + IBM Plex Mono:", exc)
        it = download_family(
            "https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600&display=swap",
            "inter-tight",
            [400, 500, 600],
        )
        pm = download_family(
            "https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&display=swap",
            "ibm-plex-mono",
            [400, 500, 600],
        )
        print("Inter Tight:", it)
        print("IBM Plex Mono:", pm)

    total = sum(p.stat().st_size for p in OUT_DIR.glob("*.woff2"))
    print(f"TOTAL docs/fonts: {total/1024:.1f} KB")


if __name__ == "__main__":
    main()
