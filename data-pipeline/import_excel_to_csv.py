#!/usr/bin/env python3
"""Konversi workbook Excel sampel pengguna (`template_sampel_jakarta.xlsx`)
menjadi file CSV terstandar di `data/user/` agar siap diproses oleh
`data-pipeline/04_aggregate_user_samples.R` atau diimpor ke tab Data.

Penggunaan:
  python data-pipeline/import_excel_to_csv.py [path_xlsx] [--out-dir path_dir]
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
from pathlib import Path
from typing import Any

from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_XLSX = ROOT / "data" / "user" / "template_sampel_jakarta.xlsx"
DEFAULT_OUT = ROOT / "data" / "user"

LISTING_COLS = [
    "kode_kel", "kelurahan", "wilayah", "kecamatan", "jenis_properti",
    "harga_jual_idr", "luas_tanah_m2", "luas_bangunan_m2", "sertifikat",
    "kondisi", "sumber_nama", "sumber_url", "tanggal_catat", "catatan",
]

SEWA_COLS = [
    "kode_kel", "kelurahan", "wilayah", "kecamatan", "jenis_properti",
    "sewa_tahunan_idr", "luas_bangunan_m2", "furnish", "sumber_nama",
    "sumber_url", "tanggal_catat", "catatan",
]

REQUIRED_LISTING_COLS = [
    "kode_kel", "kelurahan", "wilayah", "kecamatan", "jenis_properti",
    "harga_jual_idr", "luas_bangunan_m2", "sumber_nama", "sumber_url", "tanggal_catat",
]

REQUIRED_SEWA_COLS = [
    "kode_kel", "kelurahan", "wilayah", "kecamatan", "jenis_properti",
    "sewa_tahunan_idr", "luas_bangunan_m2", "sumber_nama", "sumber_url", "tanggal_catat",
]

NJOP_COLS = [
    "kode_kel", "kelurahan", "wilayah", "kecamatan",
    "njop_bumi_min_idr_m2", "njop_bumi_max_idr_m2", "tahun_njop",
    "sumber_resmi", "sumber_url", "tanggal_catat",
]


def fmt_cell(val: Any) -> str:
    if val is None:
        return ""
    if isinstance(val, (dt.datetime, dt.date)):
        return val.strftime("%Y-%m-%d")
    if isinstance(val, float):
        if val.is_integer():
            return str(int(val))
        return str(val).rstrip("0").rstrip(".")
    return str(val).strip()


def extract_sheet(
    ws: Any,
    cols: list[str],
    required_numeric_col: str,
    dedupe_cols: list[str],
    required_cols: list[str] | None = None,
) -> tuple[list[dict[str, str]], int, set[str]]:
    headers = [fmt_cell(ws.cell(row=1, column=c).value) for c in range(1, ws.max_column + 1)]
    col_idx = {h: i + 1 for i, h in enumerate(headers) if h}
    req = required_cols if required_cols is not None else cols
    missing = [c for c in req if c not in col_idx]
    if missing:
        raise ValueError(f"Sheet '{ws.title}' kekurangan kolom wajib: {missing}")

    rows: list[dict[str, str]] = []
    seen: set[tuple[str, ...]] = set()
    dupes = 0
    kels: set[str] = set()

    for r in range(2, ws.max_row + 1):
        rec = {
            c: (fmt_cell(ws.cell(row=r, column=col_idx[c]).value) if c in col_idx else "")
            for c in cols
        }
        if not rec.get(required_numeric_col):
            continue
        key = tuple(rec.get(c, "").lower() for c in dedupe_cols)
        if key in seen:
            dupes += 1
            continue
        seen.add(key)
        if rec.get("kode_kel"):
            kels.add(rec["kode_kel"])
        rows.append(rec)
    return rows, dupes, kels


def write_csv(path: Path, cols: list[str], rows: list[dict[str, str]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        w.writerows(rows)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("xlsx", nargs="?", default=str(DEFAULT_XLSX), help="Path file Excel .xlsx")
    ap.add_argument("--out-dir", default=str(DEFAULT_OUT), help="Direktori output CSV")
    args = ap.parse_args()

    xlsx_path = Path(args.xlsx)
    if not xlsx_path.exists():
        raise FileNotFoundError(f"File tidak ditemukan: {xlsx_path}")

    out_dir = Path(args.out_dir)
    wb = load_workbook(xlsx_path, data_only=True)

    jual_rows, jual_dup, jual_kels = extract_sheet(
        wb["Listing_Jual"],
        LISTING_COLS,
        "harga_jual_idr",
        ["kode_kel", "harga_jual_idr", "luas_bangunan_m2", "sumber_url"],
        required_cols=REQUIRED_LISTING_COLS,
    )
    sewa_rows, sewa_dup, sewa_kels = extract_sheet(
        wb["Sewa_Tahunan"],
        SEWA_COLS,
        "sewa_tahunan_idr",
        ["kode_kel", "sewa_tahunan_idr", "luas_bangunan_m2", "sumber_url"],
        required_cols=REQUIRED_SEWA_COLS,
    )
    if "NJOP_Opsional" in wb.sheetnames:
        njop_rows, njop_dup, _ = extract_sheet(
            wb["NJOP_Opsional"],
            NJOP_COLS,
            "njop_bumi_min_idr_m2",
            ["kode_kel", "njop_bumi_min_idr_m2", "njop_bumi_max_idr_m2", "tahun_njop"],
        )
    else:
        njop_rows, njop_dup = [], 0

    write_csv(out_dir / "listing_samples.csv", LISTING_COLS, jual_rows)
    write_csv(out_dir / "rental_samples.csv", SEWA_COLS, sewa_rows)
    if njop_rows:
        write_csv(out_dir / "njop_wilayah.csv", NJOP_COLS, njop_rows)

    print(
        f"OK: Listing_Jual={len(jual_rows)} baris ({len(jual_kels)} kel., {jual_dup} duplikat dibuang) | "
        f"Sewa_Tahunan={len(sewa_rows)} baris ({len(sewa_kels)} kel., {sewa_dup} duplikat dibuang) | "
        f"NJOP_Opsional={len(njop_rows)} baris ({njop_dup} duplikat dibuang) -> {out_dir}"
    )


if __name__ == "__main__":
    main()
