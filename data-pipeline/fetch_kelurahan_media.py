#!/usr/bin/env python3
"""Unduh & optimalkan foto ikonik kelurahan Jakarta (Fase 1) dari Wikimedia Commons.
- Hanya menerima lisensi bebas yang jelas (CC0 / CC BY / CC BY-SA / Public Domain).
- Mengonversi lokal ke WebP 16:9 (lebar 960px, target < 120 KB), TANPA hotlink.
- Menghasilkan docs/data/kelurahan-media.json lengkap dengan atribusi & sumber_url.
- Membaca daftar kandidat dari data/templates/kelurahan_media_sources.csv agar mudah diperluas.
"""

from __future__ import annotations

import csv
import datetime as dt
import html
import io
import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
CSV_PATH = ROOT / "data" / "templates" / "kelurahan_media_sources.csv"
IMG_DIR = ROOT / "docs" / "assets" / "kelurahan"
OUT_JSON = ROOT / "docs" / "data" / "kelurahan-media.json"

IMG_DIR.mkdir(parents=True, exist_ok=True)
UA = "JakartaPropertyROIObservatory/1.0 (https://github.com/Muhamad-Fadhli-Alfarizi/jakarta-property-roi)"
ALLOWED_LICENSE_RE = re.compile(r"(cc0|cc[- ]by|public domain|pdm|no restrictions)", re.IGNORECASE)
TAG_RE = re.compile(r"<[^>]+>")


def strip_html(text: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(TAG_RE.sub("", text or ""))).strip()


def api_get(params: dict[str, str]) -> dict[str, Any]:
    url = "https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return json.loads(resp.read().decode("utf-8"))


def download_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read()


def search_commons_file(query: str, must_match: str = "") -> str | None:
    data = api_get({
        "action": "query",
        "generator": "search",
        "gsrnamespace": "6",
        "gsrlimit": "12",
        "gsrsearch": f"{query} filetype:bitmap",
        "prop": "imageinfo",
        "iiprop": "url|size|mime|extmetadata",
        "iiurlwidth": "1280",
        "format": "json",
    })
    pages = list((data.get("query") or {}).get("pages", {}).values())
    pages.sort(key=lambda p: p.get("index", 999))
    req_re = re.compile(must_match, re.IGNORECASE) if must_match else None

    for p in pages:
        title = p.get("title", "")
        if re.search(r"(map|logo|flag|coat_of_arms|diagram|icon|stamp|sketch|route|chart)", title, re.IGNORECASE):
            continue
        if req_re and not req_re.search(title):
            continue
        ii_list = p.get("imageinfo") or []
        if not ii_list:
            continue
        ii = ii_list[0]
        w, h = int(ii.get("width", 0)), int(ii.get("height", 0))
        mime = ii.get("mime", "")
        if mime not in ("image/jpeg", "image/png", "image/webp"):
            continue
        # Utamakan lanskap & resolusi layak
        if w < 800 or h < 450 or (w / max(h, 1)) < 1.1:
            continue
        meta = ii.get("extmetadata") or {}
        lic = strip_html((meta.get("LicenseShortName") or {}).get("value", ""))
        if not ALLOWED_LICENSE_RE.search(lic):
            continue
        return title
    return None


def get_file_info(title: str) -> dict[str, Any] | None:
    data = api_get({
        "action": "query",
        "titles": title,
        "prop": "imageinfo",
        "iiprop": "url|size|mime|extmetadata",
        "iiurlwidth": "1280",
        "format": "json",
    })
    pages = (data.get("query") or {}).get("pages", {})
    for p in pages.values():
        ii_list = p.get("imageinfo") or []
        if not ii_list:
            return None
        ii = ii_list[0]
        meta = ii.get("extmetadata") or {}
        lic = strip_html((meta.get("LicenseShortName") or {}).get("value", ""))
        if not ALLOWED_LICENSE_RE.search(lic):
            return None
        artist = strip_html((meta.get("Artist") or {}).get("value", "")) or "Wikimedia Commons contributor"
        if len(artist) > 64:
            artist = artist[:61].rstrip() + "..."
        desc_url = ii.get("descriptionurl") or f"https://commons.wikimedia.org/wiki/{urllib.parse.quote(title.replace(' ', '_'))}"
        dl_url = ii.get("thumburl") or ii.get("url")
        return {
            "title": p.get("title", title),
            "dl_url": dl_url,
            "sumber_url": desc_url,
            "pembuat": artist,
            "lisensi": lic,
        }
    return None


def process_to_webp(img_bytes: bytes, out_path: Path) -> tuple[str, float]:
    im = Image.open(io.BytesIO(img_bytes)).convert("RGB")
    target = (960, 540)
    cropped = ImageOps.fit(im, target, method=Image.Resampling.LANCZOS, centering=(0.5, 0.45))

    # Hitung warna dominan rata-rata (sedikit digelapkan agar menyatu dengan tema)
    tiny = cropped.resize((16, 9), Image.Resampling.BILINEAR)
    px = list(tiny.get_flattened_data() if hasattr(tiny, "get_flattened_data") else tiny.getdata())
    r = int(sum(p[0] for p in px) / len(px) * 0.45)
    g = int(sum(p[1] for p in px) / len(px) * 0.45)
    b = int(sum(p[2] for p in px) / len(px) * 0.45)
    dom_hex = f"#{r:02x}{g:02x}{b:02x}"

    # Pastikan < 120 KB
    quality = 78
    while quality >= 48:
        cropped.save(out_path, format="WEBP", quality=quality, method=6)
        size_kb = out_path.stat().st_size / 1024.0
        if size_kb <= 118.0:
            return dom_hex, size_kb
        quality -= 8
    return dom_hex, out_path.stat().st_size / 1024.0


def main() -> None:
    if not CSV_PATH.exists():
        raise FileNotFoundError(f"Template sumber foto tidak ditemukan: {CSV_PATH}")

    items: dict[str, dict[str, Any]] = {}
    with CSV_PATH.open("r", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))

    for row in rows:
        kode = row["kode_kel"].strip()
        nama_kel = row["nama_kel"].strip()
        keterangan = row["keterangan"].strip()
        explicit_file = row.get("commons_title", "").strip()
        query = row.get("commons_query", "").strip()
        must_match = row.get("must_match", "").strip()

        print(f"-> {kode} ({nama_kel}): ", end="", flush=True)
        try:
            title = explicit_file or search_commons_file(query, must_match)
            if not title:
                print("skip (tidak ada kandidat lisensi bebas)")
                continue
            info = get_file_info(title)
            if not info or not info["dl_url"]:
                print(f"skip (lisensi/URL gagal: {title})")
                continue
            raw = download_bytes(info["dl_url"])
            out_file = IMG_DIR / f"{kode}.webp"
            dom_hex, kb = process_to_webp(raw, out_file)
            items[kode] = {
                "kode_kel": kode,
                "nama_kel": nama_kel,
                "path": f"assets/kelurahan/{kode}.webp",
                "keterangan": keterangan,
                "pembuat": info["pembuat"],
                "lisensi": info["lisensi"],
                "sumber_url": info["sumber_url"],
                "warna_dominan": dom_hex,
            }
            print(f"OK {info['title']} | {info['lisensi']} | {kb:.1f} KB")
            time.sleep(0.35)
        except Exception as exc:
            print(f"ERR {exc}")

    out_obj = {
        "metadata": {
            "sumber": "Wikimedia Commons (lisensi bebas terverifikasi: CC0 / CC BY / CC BY-SA / Public Domain)",
            "url": "https://commons.wikimedia.org/",
            "tanggal_pengambilan": dt.date.today().isoformat(),
            "cakupan_fase_1": f"{len(items)} dari {len(rows)} kandidat kelurahan landmark berhasil diunduh & dioptimalkan ke WebP 960×540 (<120 KB)",
            "keterbatasan": "Kelurahan tanpa foto terverifikasi menampilkan fallback SVG siluet skyline satu warna + nama kecamatan.",
        },
        "items": items,
    }
    OUT_JSON.write_text(json.dumps(out_obj, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"SELESAI: {OUT_JSON} -> {len(items)} foto tersimpan.")


if __name__ == "__main__":
    main()
