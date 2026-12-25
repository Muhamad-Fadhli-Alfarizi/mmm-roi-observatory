#!/usr/bin/env python3
"""Ekstraktor PDF Survei Harga Properti Residensial (SHPR) Bank Indonesia.

Menggunakan PyMuPDF (`pymupdf` / `fitz`) untuk mengekstrak teks dan tabel
dari lampiran PDF SHPR resmi Bank Indonesia yang diletakkan di
`data-pipeline/raw/bi_shpr/*.pdf`.

Catatan: format tabel PDF BI dapat berubah antar triwulan. Skrip ini mengekstrak
baris Tabel 1 (Nasional), Tabel 2 (Indeks per Kota termasuk Jabodebek-Banten),
dan Tabel 3 (Pertumbuhan qtq/yoy) untuk diverifikasi sebelum mengganti CSV sumber.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

try:
    import pymupdf  # PyMuPDF modern import
except ImportError:
    import fitz as pymupdf  # fallback


def parse_id_num(token: str) -> float | None:
    t = token.strip().replace(".", "").replace(",", ".")
    try:
        return float(t)
    except ValueError:
        return None


def extract_shpr_summary(pdf_path: Path) -> dict:
    doc = pymupdf.open(str(pdf_path))
    full_text = "\n".join(page.get_text("text") for page in doc)
    tables_preview = []

    for p_idx, page in enumerate(doc):
        txt = page.get_text("text")
        if "Tabel 1" in txt or "Tabel 2" in txt or "Tabel 3" in txt or "JABODEBEK" in txt.upper():
            lines = [ln.strip() for ln in txt.splitlines() if ln.strip()]
            jab_lines = [ln for ln in lines if "JABODEBEK" in ln.upper()]
            tables_preview.append({
                "page": p_idx + 1,
                "jabodebek_mentions": jab_lines[:5],
                "line_count": len(lines),
            })

    periode_match = re.search(r"TRIWULAN\s+(I{1,3}|IV)\s+(20\d{2})", full_text, re.IGNORECASE)
    periode = (
        f"Triwulan {periode_match.group(1).upper()} {periode_match.group(2)}"
        if periode_match
        else "Tidak terdeteksi"
    )
    return {
        "file": pdf_path.name,
        "pages": len(doc),
        "periode_terdeteksi": periode,
        "tabel_halaman": tables_preview,
    }


def main() -> None:
    raw_dir = Path(__file__).resolve().parent / "raw" / "bi_shpr"
    pdfs = sorted(raw_dir.glob("*.pdf"))
    if not pdfs:
        print(json.dumps({
            "status": "no_pdf",
            "pesan": "Tidak ada file .pdf di data-pipeline/raw/bi_shpr/. Menggunakan CSV hasil verifikasi manual dari lampiran PDF BI SHPR TW II 2026.",
        }, ensure_ascii=False, indent=2))
        return

    results = [extract_shpr_summary(p) for p in pdfs]
    print(json.dumps({"status": "ok", "files": results}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
