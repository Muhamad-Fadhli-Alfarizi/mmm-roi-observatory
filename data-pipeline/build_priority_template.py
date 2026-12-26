#!/usr/bin/env python3
"""Bangun daftar kurasi prioritas 40 kelurahan investasi & hunian utama di 5 kota DKI Jakarta."""

from __future__ import annotations

import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GEO_PATH = ROOT / "docs" / "data" / "kelurahan_jakarta.geojson"
SW_PATH = ROOT / "docs" / "data" / "spatial_weights_jakarta.json"
TR_PATH = ROOT / "docs" / "data" / "transit_accessibility.json"
OUT_CSV = ROOT / "data" / "templates" / "priority_40_kelurahan.csv"

# 8 kelurahan prioritas per kota administrasi daratan = 40 kelurahan
TARGETS = [
    # Jakarta Pusat (8)
    ("Menteng", "Jakarta Pusat"),
    ("Kebon Sirih", "Jakarta Pusat"),
    ("Gambir", "Jakarta Pusat"),
    ("Gondangdia", "Jakarta Pusat"),
    ("Gelora", "Jakarta Pusat"),
    ("Bendungan Hilir", "Jakarta Pusat"),
    ("Karet Tengsin", "Jakarta Pusat"),
    ("Cempaka Putih Timur", "Jakarta Pusat"),
    # Jakarta Selatan (8)
    ("Senayan", "Jakarta Selatan"),
    ("Karet Semanggi", "Jakarta Selatan"),
    ("Kuningan Timur", "Jakarta Selatan"),
    ("Selong", "Jakarta Selatan"),
    ("Gandaria Utara", "Jakarta Selatan"),
    ("Bangka", "Jakarta Selatan"),
    ("Cilandak Barat", "Jakarta Selatan"),
    ("Tebet Timur", "Jakarta Selatan"),
    # Jakarta Barat (8)
    ("Tanjung Duren Selatan", "Jakarta Barat"),
    ("Tomang", "Jakarta Barat"),
    ("Kembangan Selatan", "Jakarta Barat"),
    ("Kedoya Selatan", "Jakarta Barat"),
    ("Meruya Utara", "Jakarta Barat"),
    ("Duri Kepa", "Jakarta Barat"),
    ("Palmerah", "Jakarta Barat"),
    ("Grogol", "Jakarta Barat"),
    # Jakarta Utara (8)
    ("Pluit", "Jakarta Utara"),
    ("Kamal Muara", "Jakarta Utara"),
    ("Kelapa Gading Barat", "Jakarta Utara"),
    ("Kelapa Gading Timur", "Jakarta Utara"),
    ("Pegangsaan Dua", "Jakarta Utara"),
    ("Sunter Agung", "Jakarta Utara"),
    ("Ancol", "Jakarta Utara"),
    ("Penjaringan", "Jakarta Utara"),
    # Jakarta Timur (8)
    ("Rawamangun", "Jakarta Timur"),
    ("Pulo Gadung", "Jakarta Timur"),
    ("Jatinegara", "Jakarta Timur"),
    ("Bidara Cina", "Jakarta Timur"),
    ("Duren Sawit", "Jakarta Timur"),
    ("Pondok Bambu", "Jakarta Timur"),
    ("Ceger", "Jakarta Timur"),
    ("Cibubur", "Jakarta Timur"),
]


def main() -> None:
    geo = json.loads(GEO_PATH.read_text(encoding="utf-8"))
    sw = json.loads(SW_PATH.read_text(encoding="utf-8"))["kelurahan"]
    tr = json.loads(TR_PATH.read_text(encoding="utf-8"))["kelurahan"]

    lookup = {
        (f["properties"]["nama_kel"].lower(), f["properties"]["nama_kota"].lower()): f["properties"]
        for f in geo["features"]
    }

    rows = []
    missing = []
    for idx, (nama, kota) in enumerate(TARGETS, start=1):
        p = lookup.get((nama.lower(), kota.lower()))
        if not p:
            missing.append((nama, kota))
            continue
        kode = p["kode_kel"]
        sw_i = sw.get(kode, {})
        tr_i = tr.get(kode, {})
        rows.append({
            "prioritas": idx,
            "kode_kel": kode,
            "kelurahan": p["nama_kel"],
            "kecamatan": p["nama_kec"],
            "wilayah": p["wilayah_id"],
            "nama_kota": p["nama_kota"],
            "jarak_scbd_km": sw_i.get("jarak_scbd_km", ""),
            "stasiun_terdekat": tr_i.get("st", ""),
            "moda_stasiun": tr_i.get("m", ""),
            "jarak_stasiun_km": tr_i.get("d", ""),
            "target_min_listing": 3,
            "target_min_sewa": 2,
        })

    if missing:
        raise RuntimeError(f"Kelurahan tidak cocok di GeoJSON: {missing}")

    fields = [
        "prioritas", "kode_kel", "kelurahan", "kecamatan", "wilayah", "nama_kota",
        "jarak_scbd_km", "stasiun_terdekat", "moda_stasiun", "jarak_stasiun_km",
        "target_min_listing", "target_min_sewa",
    ]
    with OUT_CSV.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(rows)
    print(f"OK: {len(rows)} kelurahan prioritas -> {OUT_CSV}")


if __name__ == "__main__":
    main()
