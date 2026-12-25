#!/usr/bin/env python3
"""Bangun GeoJSON 267 Kelurahan DKI Jakarta (standar RFC 7946 [lng, lat])
dari sumber resmi berlisensi MIT: cahyadsn/wilayah_boundaries & cahyadsn/wilayah
(Kepmendagri No. 300.2.2-2430 Tahun 2025).

Catatan penting:
  - Format koordinat asli cahyadsn adalah [lat, lng]; skrip ini membaliknya ke [lng, lat].
  - Koordinat dibulatkan ke 4 desimal (~11 m) & titik duplikat dihapus agar ringan (< 450 KB).
"""

from __future__ import annotations

import csv
import datetime as dt
import json
import re
from pathlib import Path
from typing import Any

ROOT_DIR = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT_DIR / "data-pipeline" / "raw" / "wilayah_mit"
OUT_GEOJSON = ROOT_DIR / "docs" / "data" / "kelurahan_jakarta.geojson"
OUT_NAMES_CSV = RAW_DIR / "wilayah_dki_names.csv"

KOTA_MAP = {
    "31.01": ("kep_seribu", "Kepulauan Seribu", "Kabupaten Administrasi"),
    "31.71": ("jkt_pusat", "Jakarta Pusat", "Kota Administrasi"),
    "31.72": ("jkt_utara", "Jakarta Utara", "Kota Administrasi"),
    "31.73": ("jkt_barat", "Jakarta Barat", "Kota Administrasi"),
    "31.74": ("jkt_selatan", "Jakarta Selatan", "Kota Administrasi"),
    "31.75": ("jkt_timur", "Jakarta Timur", "Kota Administrasi"),
}

SQL_FILES = [
    "wilayah_boundaries_kel_31.01.sql",
    "wilayah_boundaries_kel_31.71.sql",
    "wilayah_boundaries_kel_31.72.sql",
    "wilayah_boundaries_kel_31.73.sql",
    "wilayah_boundaries_kel_31.74.sql",
    "wilayah_boundaries_kel_31.75.sql",
]


def read_text_auto(path: Path) -> str:
    raw = path.read_bytes()
    if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
        return raw.decode("utf-16")
    if raw.startswith(b"\xef\xbb\xbf"):
        return raw.decode("utf-8-sig")
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("latin-1")


def load_names() -> dict[str, str]:
    raw_names = RAW_DIR / "wilayah_dki_raw.sql"
    text = read_text_auto(raw_names)
    pattern = re.compile(r"\('(31(?:\.\d+)*)'\s*,\s*'([^']+)'\)")
    names: dict[str, str] = {}
    for m in pattern.finditer(text):
        names[m.group(1)] = m.group(2).strip()
    if not names:
        raise ValueError("Tidak ada kode 31.* ditemukan di wilayah_dki_raw.sql")

    with OUT_NAMES_CSV.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["kode", "nama"])
        for k in sorted(names):
            w.writerow([k, names[k]])
    return names


def round_and_flip_ring(ring: list[Any], digits: int = 4, max_pts: int = 85) -> list[list[float]] | None:
    n = len(ring)
    if n < 4:
        return None
    step = max(1, n // max_pts) if n > max_pts else 1
    indices = list(range(0, n, step))
    if indices[-1] != n - 1:
        indices.append(n - 1)

    pts: list[list[float]] = []
    for i in indices:
        lat, lng = float(ring[i][0]), float(ring[i][1])
        # Validasi bounding box DKI Jakarta (termasuk Kepulauan Seribu di utara)
        if not (106.30 <= lng <= 107.10 and -6.45 <= lat <= -5.10):
            raise ValueError(f"Koordinat di luar DKI Jakarta: lat={lat}, lng={lng}")
        p = [round(lng, digits), round(lat, digits)]
        if not pts or pts[-1] != p:
            pts.append(p)

    if len(pts) < 4:
        return None
    if pts[0] != pts[-1]:
        pts.append(pts[0][:])
    return pts


def ring_area_abs(ring: list[list[float]]) -> float:
    return abs(
        sum(ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1] for i in range(len(ring) - 1))
    ) / 2.0


def convert_path_to_geojson(path_obj: Any, is_kep_seribu: bool = False) -> dict[str, Any]:
    """Deteksi kedalaman nesting: Polygon (depth 3) atau MultiPolygon (depth 4)."""
    def depth(o: Any) -> int:
        if isinstance(o, list) and len(o) > 0:
            return 1 + depth(o[0])
        return 0

    d = depth(path_obj)
    if d == 3:
        rings_out = []
        for r in path_obj:
            sr = round_and_flip_ring(r, digits=4, max_pts=60 if is_kep_seribu else 80)
            if sr:
                rings_out.append(sr)
        if not rings_out:
            raise ValueError("Polygon kosong setelah penyederhanaan")
        return {"type": "Polygon", "coordinates": rings_out}

    if d == 4:
        polys = []
        for poly in path_obj:
            outer = round_and_flip_ring(poly[0], digits=4, max_pts=32 if is_kep_seribu else 70)
            if not outer:
                continue
            rings = [outer]
            if not is_kep_seribu:
                for hole in poly[1:]:
                    sh = round_and_flip_ring(hole, digits=4, max_pts=40)
                    if sh:
                        rings.append(sh)
            polys.append((ring_area_abs(outer), rings))
        if not polys:
            raise ValueError("MultiPolygon kosong setelah penyederhanaan")
        # Untuk Kep. Seribu simpan hingga 10 pulau terbesar per kelurahan agar ringan
        polys.sort(key=lambda t: t[0], reverse=True)
        if is_kep_seribu and len(polys) > 10:
            polys = polys[:10]
        rings_list = [p[1] for p in polys]
        if len(rings_list) == 1:
            return {"type": "Polygon", "coordinates": rings_list[0]}
        return {"type": "MultiPolygon", "coordinates": rings_list}

    raise ValueError(f"Kedalaman koordinat tidak dikenal: {d}")


def parse_sql_rows(sql_path: Path) -> list[tuple[str, str, float, float, str]]:
    txt = read_text_auto(sql_path)
    # Match: ('31.71.01.1001','Gambir',-6.176,106.826,'[[...]]')
    row_re = re.compile(
        r"\('(31\.\d{2}\.\d{2}\.\d{4})'\s*,\s*'((?:[^']|'')*)'\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*'(\[.*?\])'\)"
    )
    rows = []
    for m in row_re.finditer(txt):
        kode = m.group(1)
        nama = m.group(2).replace("''", "'").strip()
        lat = float(m.group(3))
        lng = float(m.group(4))
        path_json = m.group(5)
        rows.append((kode, nama, lat, lng, path_json))
    return rows


def main() -> None:
    names = load_names()
    features = []
    seen_codes: set[str] = set()

    for fname in SQL_FILES:
        fpath = RAW_DIR / fname
        if not fpath.exists():
            raise FileNotFoundError(f"File tidak ditemukan: {fpath}")
        rows = parse_sql_rows(fpath)
        print(f"{fname}: {len(rows)} kelurahan")
        for kode, nama, lat, lng, path_json in rows:
            if kode in seen_codes:
                continue
            seen_codes.add(kode)
            kode_kota = kode[:5]
            kode_kec = kode[:8]
            wilayah_id, nama_kota, tipe_kota = KOTA_MAP[kode_kota]
            nama_kec = names.get(kode_kec, kode_kec)
            nama_resmi = names.get(kode, nama)
            is_kep = kode_kota == "31.01"
            raw_obj = json.loads(path_json)
            geom = convert_path_to_geojson(raw_obj, is_kep_seribu=is_kep)

            features.append({
                "type": "Feature",
                "properties": {
                    "kode_kel": kode,
                    "nama_kel": nama_resmi,
                    "kode_kec": kode_kec,
                    "nama_kec": nama_kec,
                    "kode_kota": kode_kota,
                    "wilayah_id": wilayah_id,
                    "nama_kota": nama_kota,
                    "tipe_kota": tipe_kota,
                    "lat": round(lat, 5),
                    "lng": round(lng, 5),
                },
                "geometry": geom,
            })

    features.sort(key=lambda f: f["properties"]["kode_kel"])
    kec_set = {f["properties"]["kode_kec"] for f in features}
    kota_set = {f["properties"]["kode_kota"] for f in features}

    if len(features) != 267:
        raise AssertionError(f"Diharapkan 267 kelurahan DKI Jakarta, didapat {len(features)}")

    out_obj = {
        "type": "FeatureCollection",
        "metadata": {
            "sumber": "cahyadsn/wilayah_boundaries & cahyadsn/wilayah (berdasarkan Kepmendagri No. 300.2.2-2430 Tahun 2025)",
            "url": "https://github.com/cahyadsn/wilayah_boundaries",
            "lisensi": "MIT License",
            "atribusi": "cahyadsn/wilayah_boundaries (MIT License · Kepmendagri 2025)",
            "tanggal_pengambilan": dt.date.today().isoformat(),
            "periode": "Pemutakhiran batas 2025–2026 (267 kelurahan, 44 kecamatan, 6 wilayah)",
            "cakupan_wilayah": f"Provinsi DKI Jakarta: {len(kota_set)} wilayah administrasi, {len(kec_set)} kecamatan, {len(features)} kelurahan",
            "keterbatasan": "Batas poligon merupakan digitalisasi administratif untuk visualisasi makro, bukan batas kadastral BPN untuk keperluan hukum/sertifikat. Koordinat dibulatkan ke 4 desimal (~11 m) agar ringan di web statis.",
        },
        "features": features,
    }

    OUT_GEOJSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_GEOJSON.write_text(json.dumps(out_obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    kb = OUT_GEOJSON.stat().st_size / 1024.0
    print(f"BERHASIL: {OUT_GEOJSON} -> {len(features)} kelurahan, {len(kec_set)} kecamatan, {len(kota_set)} kota ({kb:.1f} KB)")


if __name__ == "__main__":
    main()
