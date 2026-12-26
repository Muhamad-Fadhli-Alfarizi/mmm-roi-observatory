#!/usr/bin/env python3
"""Unduh dan perkecil foto asli tiap kelurahan dari Wikimedia Commons.

- Daftar foto ada di data/templates/kelurahan_media_sources.csv. Tiap foto dipilih karena titik
  koordinatnya berada di dalam batas kelurahan, lalu diperiksa satu per satu dengan mata.
- Hanya menerima lisensi bebas yang jelas (CC0, CC BY, CC BY-SA, domain publik).
- Disimpan lokal sebagai WebP 640x360 (dipotong 16:9), tanpa hotlink.
- Kelurahan tanpa foto yang layak memakai foto kelurahan terdekat di kecamatan yang sama, dan
  asalnya ditulis di kolom `dari_kel`.

Butuh: Pillow. Keluaran: docs/assets/kelurahan/*.webp dan docs/data/kelurahan-media.json
"""

from __future__ import annotations

import csv
import datetime as dt
import html
import io
import json
import math
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
CSV_PATH = ROOT / "data" / "templates" / "kelurahan_media_sources.csv"
GEO_PATH = ROOT / "docs" / "data" / "kelurahan_jakarta.geojson"
IMG_DIR = ROOT / "docs" / "assets" / "kelurahan"
OUT_JSON = ROOT / "docs" / "data" / "kelurahan-media.json"

UA = "JakartaPropertyROIObservatory/1.0 (https://github.com/Muhamad-Fadhli-Alfarizi/jakarta-property-roi)"
ALLOWED_LICENSE_RE = re.compile(r"^(cc0|cc[- ]by|public domain|pdm|no restrictions)", re.IGNORECASE)
TAG_RE = re.compile(r"<[^>]+>")
UKURAN = (640, 360)
MAKS_KB = 34.0


def strip_html(text: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(TAG_RE.sub(" ", text or ""))).strip()


def fetch(url: str) -> bytes:
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=30) as resp:
        return resp.read()


def get_file_info(title: str) -> dict[str, str] | None:
    data = json.loads(fetch("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode({
        "action": "query", "titles": title, "prop": "imageinfo", "iiprop": "url|extmetadata",
        "iiurlwidth": "960", "format": "json",
    })))
    for page in (data.get("query") or {}).get("pages", {}).values():
        for ii in page.get("imageinfo") or []:
            meta = {k: strip_html(v.get("value", "")) for k, v in (ii.get("extmetadata") or {}).items() if isinstance(v.get("value"), str)}
            return {
                "dl_url": ii.get("thumburl") or ii.get("url"),
                "pembuat": meta.get("Artist", ""),
                "lisensi": meta.get("LicenseShortName", ""),
                "tanggal": meta.get("DateTimeOriginal", ""),
            }
    return None


def process_to_webp(img_bytes: bytes, out_path: Path) -> str:
    im = ImageOps.fit(Image.open(io.BytesIO(img_bytes)).convert("RGB"), UKURAN,
                      method=Image.Resampling.LANCZOS, centering=(0.5, 0.42))
    for quality in range(66, 30, -8):
        im.save(out_path, format="WEBP", quality=quality, method=6)
        if out_path.stat().st_size / 1024 <= MAKS_KB:
            break
    return "#" + "".join(f"{int(c * 0.45):02x}" for c in im.resize((1, 1), Image.Resampling.BOX).getpixel((0, 0)))


def buat_item(kode: str, title: str, keterangan: str, info: dict[str, str], warna: str) -> dict[str, Any]:
    pembuat = info["pembuat"] or "Kontributor Wikimedia Commons"
    tahun = re.search(r"(?:19|20)\d\d", info["tanggal"])
    return {
        "path": f"assets/kelurahan/{kode}.webp",
        "keterangan": keterangan,
        "tahun": int(tahun.group()) if tahun else None,
        "dari_kel": None,
        "pembuat": pembuat if len(pembuat) <= 48 else pembuat[:45].rstrip() + "...",
        "lisensi": info["lisensi"],
        "sumber_url": "https://commons.wikimedia.org/wiki/" + urllib.parse.quote(title.replace(" ", "_"), safe=":(),'!"),
        "warna_dominan": warna,
    }


def tulis(items: dict[str, dict[str, Any]], tanggal: str) -> None:
    kel = {f["properties"]["kode_kel"]: f["properties"] for f in json.loads(GEO_PATH.read_text(encoding="utf-8"))["features"]}
    asli = dict(items)
    for kode, p in kel.items():
        sekecamatan = [k for k in asli if kel[k]["kode_kec"] == p["kode_kec"]]
        if kode in asli or not sekecamatan:
            continue
        dekat = min(sekecamatan, key=lambda k: math.hypot(float(kel[k]["lat"]) - float(p["lat"]), float(kel[k]["lng"]) - float(p["lng"])))
        items[kode] = {**asli[dekat], "dari_kel": kel[dekat]["nama_kel"]}
    out = {
        "metadata": {
            "sumber": "Wikimedia Commons, foto asli berlisensi bebas (CC0, CC BY, CC BY-SA, domain publik)",
            "url": "https://commons.wikimedia.org/",
            "tanggal_pengambilan": tanggal,
            "jumlah_foto": len(asli),
            "jumlah_pinjaman": len(items) - len(asli),
            "cakupan": f"{len(asli)} dari {len(kel)} kelurahan punya foto sendiri, {len(items) - len(asli)} memakai foto kelurahan terdekat di kecamatan yang sama",
            "perubahan": "Dipotong 16:9 dan diperkecil menjadi 640x360",
            "keterbatasan": "Lokasi mengikuti koordinat yang ditulis pengunggah. Tahun foto berbeda-beda, jadi keadaan sekarang bisa sudah berubah.",
        },
        "items": dict(sorted(items.items())),
    }
    OUT_JSON.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print("SELESAI:", OUT_JSON.name, out["metadata"]["cakupan"])


def main() -> None:
    IMG_DIR.mkdir(parents=True, exist_ok=True)
    items: dict[str, dict[str, Any]] = {}
    with CSV_PATH.open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    for row in rows:
        kode, title = row["kode_kel"], row["commons_title"]
        try:
            info = get_file_info(title)
            if not info or not ALLOWED_LICENSE_RE.search(info["lisensi"]):
                print("LEWAT", kode, title, "(tidak ada atau lisensi tidak bebas)")
                continue
            warna = process_to_webp(fetch(info["dl_url"]), IMG_DIR / f"{kode}.webp")
            items[kode] = buat_item(kode, title, row["keterangan"], info, warna)
            time.sleep(0.35)
        except (OSError, ValueError) as exc:
            print("GAGAL", kode, title, exc)
    tulis(items, dt.date.today().isoformat())


if __name__ == "__main__":
    main()
