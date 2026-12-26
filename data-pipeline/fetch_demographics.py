#!/usr/bin/env python3
"""Ambil data resmi penduduk & luas wilayah 6 kota/kabupaten administrasi DKI Jakarta
dari cahyadsn/wilayah (MIT License — Kepmendagri No. 300.2.2-2138 Tahun 2025 & BIG 2024)
lalu hasilkan docs/data/demographics_jakarta.json (< 5 KB).
"""

from __future__ import annotations

import datetime as dt
import json
import os
import re
import tempfile
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
OUT_PATH = ROOT / "docs" / "data" / "demographics_jakarta.json"

URL_PENDUDUK = "https://raw.githubusercontent.com/cahyadsn/wilayah/master/db/wilayah_penduduk.sql"
URL_LUAS = "https://raw.githubusercontent.com/cahyadsn/wilayah/master/db/wilayah_luas.sql"

KOTA_ORDER = [
    ("31.71", "jkt_pusat", "Jakarta Pusat"),
    ("31.72", "jkt_utara", "Jakarta Utara"),
    ("31.73", "jkt_barat", "Jakarta Barat"),
    ("31.74", "jkt_selatan", "Jakarta Selatan"),
    ("31.75", "jkt_timur", "Jakarta Timur"),
    ("31.01", "kep_seribu", "Kepulauan Seribu"),
]


def download_or_cached(url: str, cache_name: str) -> tuple[str, str]:
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "curl/8.4.0"})
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.read().decode("utf-8", errors="replace"), url
    except Exception as e:
        cache_path = Path(tempfile.gettempdir()) / cache_name
        if cache_path.exists():
            print(f"Unduh gagal ({e}), memakai cache lokal: {cache_path}")
            return cache_path.read_text(encoding="utf-8", errors="replace"), f"cache:{cache_path.name}"
        raise


def parse_penduduk(sql_text: str) -> dict[str, dict[str, int]]:
    pat = re.compile(
        r"\('(31\.(?:01|7[1-5]))'\s*,\s*'[^']*'\s*,\s*'?(\d+)'?\s*,\s*'?(\d+)'?\s*,\s*'?(\d+)'?\)"
    )
    out: dict[str, dict[str, int]] = {}
    for m in pat.finditer(sql_text):
        kode, pria, wanita, total = m.group(1), int(m.group(2)), int(m.group(3)), int(m.group(4))
        out[kode] = {"laki_laki": pria, "perempuan": wanita, "penduduk": total}
    return out


def parse_luas(sql_text: str) -> dict[str, float]:
    pat = re.compile(
        r"\('(31\.(?:01|7[1-5]))'\s*,\s*'[^']*'\s*,\s*([0-9]+(?:\.[0-9]+)?)\)"
    )
    out: dict[str, float] = {}
    for m in pat.finditer(sql_text):
        out[m.group(1)] = float(m.group(2))
    return out


def main() -> None:
    sql_p, src_p = download_or_cached(URL_PENDUDUK, "wp.sql")
    sql_l, src_l = download_or_cached(URL_LUAS, "wl.sql")

    penduduk_map = parse_penduduk(sql_p)
    luas_map = parse_luas(sql_l)

    missing = [kode for kode, _, _ in KOTA_ORDER if kode not in penduduk_map or kode not in luas_map]
    if missing:
        raise RuntimeError(f"Kode wilayah DKI tidak ditemukan di SQL: {missing}")

    total_penduduk = sum(penduduk_map[k]["penduduk"] for k, _, _ in KOTA_ORDER)
    total_pria = sum(penduduk_map[k]["laki_laki"] for k, _, _ in KOTA_ORDER)
    total_wanita = sum(penduduk_map[k]["perempuan"] for k, _, _ in KOTA_ORDER)
    total_luas = round(sum(luas_map[k] for k, _, _ in KOTA_ORDER), 3)

    kota_list: list[dict[str, Any]] = []
    by_wilayah: dict[str, dict[str, Any]] = {}
    for kode, wid, nama in KOTA_ORDER:
        p = penduduk_map[kode]
        luas = round(luas_map[kode], 3)
        kepadatan = round(p["penduduk"] / luas)
        pangsa = round(p["penduduk"] / total_penduduk * 100.0, 2)
        item = {
            "kode_kota": kode,
            "wilayah_id": wid,
            "nama": nama,
            "penduduk": p["penduduk"],
            "laki_laki": p["laki_laki"],
            "perempuan": p["perempuan"],
            "luas_km2": luas,
            "kepadatan_km2": kepadatan,
            "pangsa_penduduk_pct": pangsa,
        }
        kota_list.append(item)
        by_wilayah[wid] = item

    today = dt.date.today().isoformat()
    doc = {
        "metadata": {
            "sumber": "Kepmendagri No. 300.2.2-2138 Tahun 2025 via cahyadsn/wilayah",
            "sumber_luas": "Badan Informasi Geospasial (B-16.10/DIGD-BIG/IGD.04.04/12/2024, 16 Des 2024)",
            "url": "https://github.com/cahyadsn/wilayah",
            "url_penduduk": src_p,
            "url_luas": src_l,
            "lisensi": "MIT License",
            "tanggal_pengambilan": today,
            "periode": "2025",
            "cakupan_wilayah": "6 kota/kabupaten administrasi Provinsi DKI Jakarta",
            "keterbatasan": "Data tersedia pada tingkat kota/kabupaten administrasi, bukan per kelurahan; digunakan sebagai konteks kepadatan pasar.",
        },
        "dki_total": {
            "penduduk": total_penduduk,
            "laki_laki": total_pria,
            "perempuan": total_wanita,
            "luas_km2": round(total_luas, 2),
            "kepadatan_km2": round(total_penduduk / total_luas),
        },
        "kota": kota_list,
        "by_wilayah": by_wilayah,
    }

    text = json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
    OUT_PATH.write_text(text, encoding="utf-8")
    print(
        f"OK: 6 kota, total={total_penduduk:,} jiwa, luas={total_luas:.2f} km2, "
        f"kepadatan={doc['dki_total']['kepadatan_km2']:,}/km2, size={len(text.encode('utf-8'))/1024:.2f} KB"
    )
    for k in kota_list:
        print(f"  {k['kode_kota']} {k['nama']}: {k['penduduk']:,} jiwa, {k['luas_km2']:.3f} km2, {k['kepadatan_km2']:,}/km2 ({k['pangsa_penduduk_pct']}%)")


if __name__ == "__main__":
    main()
