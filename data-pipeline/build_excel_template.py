#!/usr/bin/env python3
"""Bangun workbook Excel siap isi untuk pengumpulan data sampel harga jual, sewa,
dan NJOP (40 kelurahan prioritas DKI Jakarta) dengan rumus otomatis, validasi dropdown,
dan sheet referensi 267 kelurahan.

Output: data/templates/template_sampel_jakarta.xlsx
"""

from __future__ import annotations

import csv
import json
from pathlib import Path
from typing import Any

from openpyxl import Workbook
from openpyxl.formatting.rule import CellIsRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

ROOT = Path(__file__).resolve().parent.parent
PRIORITY_CSV = ROOT / "data" / "templates" / "priority_40_kelurahan.csv"
GEO_PATH = ROOT / "docs" / "data" / "kelurahan_jakarta.geojson"
OUT_XLSX = ROOT / "data" / "templates" / "template_sampel_jakarta.xlsx"

# Palet rapi City Light (versi cetak terang agar nyaman diisi di Excel/Sheets)
FILL_HEADER = PatternFill("solid", fgColor="0D1424")
FILL_SUBHEAD = PatternFill("solid", fgColor="1A2540")
FILL_PREFILL = PatternFill("solid", fgColor="F1F5F9")
FILL_INPUT = PatternFill("solid", fgColor="FFFBEB")
FILL_FORMULA = PatternFill("solid", fgColor="EEF2FF")
FILL_OK = PatternFill("solid", fgColor="DCFCE7")
FILL_WARN = PatternFill("solid", fgColor="FEF3C7")
FILL_ERR = PatternFill("solid", fgColor="FEE2E2")
FILL_CARD = PatternFill("solid", fgColor="F8FAFC")

FONT_HEADER = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
FONT_TITLE = Font(name="Calibri", size=14, bold=True, color="FFFFFF")
FONT_SEC = Font(name="Calibri", size=11, bold=True, color="0D1424")
FONT_BODY = Font(name="Calibri", size=10, color="1E293B")
FONT_MUTED = Font(name="Calibri", size=9.5, color="475569")
FONT_FORMULA = Font(name="Calibri", size=10, color="1E3A8A")
FONT_BOLD = Font(name="Calibri", size=10, bold=True, color="0D1424")

THIN_SIDE = Side(style="thin", color="CBD5E1")
BORDER_CELL = Border(left=THIN_SIDE, right=THIN_SIDE, top=THIN_SIDE, bottom=THIN_SIDE)

ALIGN_LEFT = Alignment(horizontal="left", vertical="center", wrap_text=False)
ALIGN_LEFT_WRAP = Alignment(horizontal="left", vertical="center", wrap_text=True)
ALIGN_RIGHT = Alignment(horizontal="right", vertical="center")
ALIGN_CENTER = Alignment(horizontal="center", vertical="center")

WILAYAH_CODES = "jkt_pusat,jkt_selatan,jkt_barat,jkt_timur,jkt_utara,kep_seribu"


def load_priority_40() -> list[dict[str, str]]:
    with PRIORITY_CSV.open("r", encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def load_all_267() -> list[dict[str, str]]:
    gj = json.loads(GEO_PATH.read_text(encoding="utf-8"))
    rows = []
    for feat in gj["features"]:
        p = feat["properties"]
        rows.append({
            "kode_kel": p["kode_kel"],
            "nama_kel": p["nama_kel"],
            "nama_kec": p["nama_kec"],
            "wilayah_id": p["wilayah_id"],
            "nama_kota": p["nama_kota"],
        })
    rows.sort(key=lambda r: r["kode_kel"])
    return rows


def style_header_row(ws: Any, headers: list[str], col_widths: list[int]) -> None:
    ws.row_dimensions[1].height = 28
    for idx, (title, width) in enumerate(zip(headers, col_widths), start=1):
        c = ws.cell(row=1, column=idx, value=title)
        c.fill = FILL_HEADER
        c.font = FONT_HEADER
        c.alignment = ALIGN_CENTER if idx > 1 else ALIGN_LEFT
        c.border = BORDER_CELL
        ws.column_dimensions[get_column_letter(idx)].width = width
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = f"A1:{get_column_letter(len(headers))}1"


def add_list_validation(ws: Any, sqref: str, formula_csv: str, prompt: str = "") -> None:
    dv = DataValidation(type="list", formula1=f'"{formula_csv}"', allow_blank=True)
    if prompt:
        dv.promptTitle = "Pilihan valid"
        dv.prompt = prompt
    dv.errorTitle = "Nilai tidak sesuai"
    dv.error = f"Pilih salah satu nilai: {formula_csv}"
    ws.add_data_validation(dv)
    dv.add(sqref)


def build_panduan_sheet(ws: Any) -> None:
    ws.views.sheetView[0].showGridLines = False
    ws.column_dimensions["A"].width = 3
    ws.column_dimensions["B"].width = 34
    ws.column_dimensions["C"].width = 22
    ws.column_dimensions["D"].width = 56
    ws.column_dimensions["E"].width = 3

    ws.merge_cells("B2:D2")
    title = ws["B2"]
    title.value = "Jakarta Property ROI Observatory — Template Sampel Asking Price"
    title.fill = FILL_HEADER
    title.font = FONT_TITLE
    title.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[2].height = 34

    ws.merge_cells("B3:D3")
    sub = ws["B3"]
    sub.value = "Lembar kerja terstruktur untuk 40 kelurahan prioritas DKI Jakarta (tanpa scraping & tanpa data tiruan)."
    sub.fill = FILL_SUBHEAD
    sub.font = Font(name="Calibri", size=10, italic=True, color="E2E8F0")
    sub.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[3].height = 22

    # Ringkasan progres live
    ws["B5"].value = "RINGKASAN PROGRES (OTOMATIS)"
    ws["B5"].font = FONT_SEC
    ws.row_dimensions[5].height = 22

    hdrs = ["Indikator", "Nilai", "Keterangan / Target"]
    for idx, h in enumerate(hdrs, start=2):
        c = ws.cell(row=6, column=idx, value=h)
        c.fill = FILL_HEADER
        c.font = FONT_HEADER
        c.alignment = ALIGN_LEFT if idx != 3 else ALIGN_CENTER
        c.border = BORDER_CELL
    ws.row_dimensions[6].height = 22

    metrics = [
        ("Listing jual valid (OK)", '=COUNTIF(Listing_Jual!P2:P501,"OK")', "Target awal: 24–30 baris (8–10 kel.) | Ideal: 120 baris (40 kel.)", "#,##0"),
        ("Listing sewa valid (OK)", '=COUNTIF(Sewa_Tahunan!N2:N401,"OK")', "Target awal: 16–20 baris (8–10 kel.) | Ideal: 80 baris (40 kel.)", "#,##0"),
        ("Kelurahan terisi (>=1 jual)", '=COUNTIF(Referensi_40_Kelurahan!M2:M41,">=1")', "Minimum 8 kelurahan agar Moran's I & LISA aktif", "#,##0"),
        ("Kelurahan lengkap (jual+sewa)", '=COUNTIF(Referensi_40_Kelurahan!O2:O41,"Lengkap")', "Sesuai target_min_listing & target_min_sewa (3 jual + 2 sewa)", "#,##0"),
        ("Status Moran's I & LISA", '=IF(COUNTIF(Referensi_40_Kelurahan!M2:M41,">=1")>=8,"Siap aktif (>=8 kel.)","Belum cukup (<8 kel.)")', "Otomatis menyala di dashboard setelah >=8 kelurahan valid", "@"),
        ("Baris NJOP opsional terisi", '=COUNTIF(NJOP_Opsional!E2:E201,">0")', "Opsional: rujukan rentang NJOP bumi resmi (Rp/m²)", "#,##0"),
    ]
    for offset, (lbl, formula, note, num_fmt) in enumerate(metrics):
        r = 7 + offset
        ws.row_dimensions[r].height = 21
        c1 = ws.cell(row=r, column=2, value=lbl)
        c2 = ws.cell(row=r, column=3, value=formula)
        c3 = ws.cell(row=r, column=4, value=note)
        for c in (c1, c2, c3):
            c.border = BORDER_CELL
        c1.fill = FILL_CARD
        c1.font = FONT_BOLD
        c1.alignment = ALIGN_LEFT
        c2.fill = FILL_FORMULA
        c2.font = Font(name="Calibri", size=11, bold=True, color="1E3A8A")
        c2.alignment = ALIGN_CENTER
        c2.number_format = num_fmt
        c3.fill = FILL_CARD
        c3.font = FONT_MUTED
        c3.alignment = ALIGN_LEFT

    # Cara pengisian
    ws["B15"].value = "LANGKAH PENGISIAN"
    ws["B15"].font = FONT_SEC
    ws.row_dimensions[15].height = 22

    steps = [
        ("1. Mulai dari sheet Listing_Jual & Sewa_Tahunan", "40 kelurahan prioritas sudah disiapkan (3 baris jual + 2 baris sewa per kelurahan). Isi kolom berwarna krem saja."),
        ("2. Isi angka penuh tanpa titik/Rp", "Contoh harga jual: 2500000000 (Rp2,5 M). Contoh luas bangunan: 120 (m²). Contoh sewa setahun: 120000000."),
        ("3. Tempel sumber_url & tanggal_catat", "Wajib isi URL iklan/brosur asli agar dapat diaudit, serta tanggal format YYYY-MM-DD (mis. 2026-12-26)."),
        ("4. Cek kolom status_validasi", "Jika semua syarat terpenuhi, kolom paling kanan otomatis menampilkan OK dan progres di atas bertambah."),
        ("5. Ekspor ke CSV & dashboard", "Simpan file ke data/user/template_sampel_jakarta.xlsx, lalu jalankan: python data-pipeline/import_excel_to_csv.py"),
        ("6. Agregasi & perbarui peta", "Jalankan: Rscript data-pipeline/04_aggregate_user_samples.R (atau impor file CSV langsung lewat tab Data di browser)."),
    ]
    for idx, (s_title, s_desc) in enumerate(steps):
        r = 16 + idx
        ws.row_dimensions[r].height = 28
        c1 = ws.cell(row=r, column=2, value=s_title)
        ws.merge_cells(start_row=r, start_column=3, end_row=r, end_column=4)
        c2 = ws.cell(row=r, column=3, value=s_desc)
        c1.fill = FILL_PREFILL
        c1.font = FONT_BOLD
        c1.alignment = ALIGN_LEFT_WRAP
        c1.border = BORDER_CELL
        c2.fill = FILL_CARD
        c2.font = FONT_BODY
        c2.alignment = ALIGN_LEFT_WRAP
        c2.border = BORDER_CELL
        ws.cell(row=r, column=4).border = BORDER_CELL

    # Protokol anti-bias
    ws["B24"].value = "PROTOKOL SAMPLING ANTI-BIAS"
    ws["B24"].font = FONT_SEC
    ws.row_dimensions[24].height = 22

    rules = [
        ("Asking price ≠ harga transaksi", "Seluruh iklan dicatat jujur sebagai harga penawaran (biasanya 5–15% di atas harga deal)."),
        ("Seragamkan tipe properti", "Utamakan rumah tapak SHM (LB 60–250 m²) atau pisahkan jelas rumah vs apartemen di kolom jenis_properti."),
        ("Hindari duplikat agen & pancingan", "Jangan catat rumah yang sama dari beberapa agen. Lewati iklan ekstrem/salah ketik (mis. Rp1 juta)."),
        ("Jendela waktu rapat", "Kumpulkan sampel dalam 1–2 minggu agar perbandingan antar-kelurahan tetap sebanding."),
    ]
    for idx, (rt, rd) in enumerate(rules):
        r = 25 + idx
        ws.row_dimensions[r].height = 26
        c1 = ws.cell(row=r, column=2, value=rt)
        ws.merge_cells(start_row=r, start_column=3, end_row=r, end_column=4)
        c2 = ws.cell(row=r, column=3, value=rd)
        c1.fill = FILL_WARN
        c1.font = FONT_BOLD
        c1.alignment = ALIGN_LEFT_WRAP
        c1.border = BORDER_CELL
        c2.fill = FILL_CARD
        c2.font = FONT_BODY
        c2.alignment = ALIGN_LEFT_WRAP
        c2.border = BORDER_CELL
        ws.cell(row=r, column=4).border = BORDER_CELL

    ws.merge_cells("B30:D30")
    leg = ws["B30"]
    leg.value = "Legenda warna sel:   Abu muda = Data referensi otomatis   |   Krem = Kolom yang Anda isi   |   Biru muda = Rumus otomatis (jangan diubah)"
    leg.font = FONT_MUTED
    leg.alignment = ALIGN_CENTER
    ws.row_dimensions[30].height = 22


def build_ref_40_sheet(ws: Any, priority: list[dict[str, str]]) -> None:
    headers = [
        "prioritas", "kode_kel", "kelurahan", "kecamatan", "wilayah", "nama_kota",
        "jarak_scbd_km", "stasiun_terdekat", "moda_stasiun", "jarak_stasiun_km",
        "target_min_listing", "target_min_sewa", "jual_valid_ok", "sewa_valid_ok", "status_kel",
    ]
    widths = [10, 16, 22, 18, 13, 16, 13, 24, 12, 14, 14, 14, 13, 13, 12]
    style_header_row(ws, headers, widths)
    ws.auto_filter.ref = f"A1:O{len(priority) + 1}"

    for idx, row in enumerate(priority, start=2):
        ws.row_dimensions[idx].height = 19
        vals = [
            int(row["prioritas"]),
            row["kode_kel"],
            row["kelurahan"],
            row["kecamatan"],
            row["wilayah"],
            row["nama_kota"],
            float(row["jarak_scbd_km"]),
            row["stasiun_terdekat"],
            row["moda_stasiun"],
            float(row["jarak_stasiun_km"]),
            int(row["target_min_listing"]),
            int(row["target_min_sewa"]),
        ]
        for c_idx, v in enumerate(vals, start=1):
            c = ws.cell(row=idx, column=c_idx, value=v)
            c.fill = FILL_PREFILL
            c.font = FONT_BODY
            c.border = BORDER_CELL
            c.alignment = ALIGN_CENTER if c_idx in (1, 9, 11, 12) else (ALIGN_RIGHT if c_idx in (7, 10) else ALIGN_LEFT)
            if c_idx in (7, 10):
                c.number_format = "0.00"

        cm = ws.cell(row=idx, column=13, value=f'=COUNTIFS(Listing_Jual!$A$2:$A$501,B{idx},Listing_Jual!$P$2:$P$501,"OK")')
        cn = ws.cell(row=idx, column=14, value=f'=COUNTIFS(Sewa_Tahunan!$A$2:$A$401,B{idx},Sewa_Tahunan!$N$2:$N$401,"OK")')
        co = ws.cell(row=idx, column=15, value=f'=IF(AND(M{idx}>=K{idx},N{idx}>=L{idx}),"Lengkap",IF(M{idx}+N{idx}>0,"Sebagian","Kosong"))')
        for c in (cm, cn, co):
            c.fill = FILL_FORMULA
            c.font = FONT_FORMULA
            c.border = BORDER_CELL
            c.alignment = ALIGN_CENTER
        cm.number_format = "#,##0"
        cn.number_format = "#,##0"

    ws.conditional_formatting.add(f"O2:O{len(priority)+1}", CellIsRule(operator="equal", formula=['"Lengkap"'], fill=FILL_OK))
    ws.conditional_formatting.add(f"O2:O{len(priority)+1}", CellIsRule(operator="equal", formula=['"Sebagian"'], fill=FILL_WARN))


def build_listing_sheet(ws: Any, priority: list[dict[str, str]]) -> None:
    headers = [
        "kode_kel", "kelurahan", "wilayah", "kecamatan", "jenis_properti",
        "harga_jual_idr", "luas_tanah_m2", "luas_bangunan_m2", "sertifikat",
        "kondisi", "sumber_nama", "sumber_url", "tanggal_catat", "catatan",
        "harga_per_m2_idr", "status_validasi",
    ]
    widths = [16, 22, 13, 18, 15, 17, 13, 15, 13, 15, 16, 32, 13, 24, 16, 28]
    style_header_row(ws, headers, widths)
    max_row = 501
    ws.auto_filter.ref = f"A1:P{max_row}"

    # Pre-isi 120 baris (3 per kelurahan prioritas)
    prefill_rows: list[dict[str, str]] = []
    for p in priority:
        for _ in range(3):
            prefill_rows.append(p)

    for r in range(2, max_row + 1):
        ws.row_dimensions[r].height = 19
        p = prefill_rows[r - 2] if (r - 2) < len(prefill_rows) else None
        if p:
            vals_ad = [p["kode_kel"], p["kelurahan"], p["wilayah"], p["kecamatan"]]
            for c_idx, v in enumerate(vals_ad, start=1):
                c = ws.cell(row=r, column=c_idx, value=v)
                c.fill = FILL_PREFILL
                c.font = FONT_BODY
                c.alignment = ALIGN_LEFT
                c.border = BORDER_CELL
        else:
            for c_idx in range(1, 5):
                c = ws.cell(row=r, column=c_idx)
                c.fill = FILL_INPUT
                c.font = FONT_BODY
                c.border = BORDER_CELL

        for c_idx in range(5, 15):
            c = ws.cell(row=r, column=c_idx)
            c.fill = FILL_INPUT
            c.font = FONT_BODY
            c.border = BORDER_CELL
            if c_idx in (6, 7, 8):
                c.number_format = "#,##0"
                c.alignment = ALIGN_RIGHT
            elif c_idx == 13:
                c.number_format = "yyyy-mm-dd"
                c.alignment = ALIGN_CENTER
            else:
                c.alignment = ALIGN_LEFT

        co = ws.cell(row=r, column=15, value=f'=IF(AND(ISNUMBER(F{r}),ISNUMBER(H{r}),H{r}>=10),ROUND(F{r}/H{r},0),"")')
        co.fill = FILL_FORMULA
        co.font = FONT_FORMULA
        co.number_format = "#,##0"
        co.alignment = ALIGN_RIGHT
        co.border = BORDER_CELL

        cp = ws.cell(
            row=r,
            column=16,
            value=(
                f'=IF(AND(F{r}="",H{r}="",L{r}=""),"",'
                f'IF(AND(ISNUMBER(F{r}),F{r}>10000000,ISNUMBER(H{r}),H{r}>=10,LEN(TRIM(L{r}))>5,M{r}<>""),'
                f'"OK","Cek: harga>10jt, LB>=10, URL, tgl"))'
            ),
        )
        cp.fill = FILL_FORMULA
        cp.font = FONT_FORMULA
        cp.alignment = ALIGN_CENTER
        cp.border = BORDER_CELL

    add_list_validation(ws, f"C2:C{max_row}", WILAYAH_CODES)
    add_list_validation(ws, f"E2:E{max_row}", "rumah,apartemen,tanah")
    add_list_validation(ws, f"I2:I{max_row}", "SHM,HGB,Strata Title,AJB,Girik")
    add_list_validation(ws, f"J2:J{max_row}", "baru,siap_huni,butuh_renovasi,kavling")

    ws.conditional_formatting.add(f"P2:P{max_row}", CellIsRule(operator="equal", formula=['"OK"'], fill=FILL_OK))
    ws.conditional_formatting.add(f"P2:P{max_row}", CellIsRule(operator="equal", formula=['"Cek: harga>10jt, LB>=10, URL, tgl"'], fill=FILL_ERR))


def build_sewa_sheet(ws: Any, priority: list[dict[str, str]]) -> None:
    headers = [
        "kode_kel", "kelurahan", "wilayah", "kecamatan", "jenis_properti",
        "sewa_tahunan_idr", "luas_bangunan_m2", "furnish", "sumber_nama",
        "sumber_url", "tanggal_catat", "catatan",
        "sewa_per_bulan_idr", "status_validasi",
    ]
    widths = [16, 22, 13, 18, 15, 17, 15, 15, 16, 32, 13, 24, 16, 28]
    style_header_row(ws, headers, widths)
    max_row = 401
    ws.auto_filter.ref = f"A1:N{max_row}"

    prefill_rows: list[dict[str, str]] = []
    for p in priority:
        for _ in range(2):
            prefill_rows.append(p)

    for r in range(2, max_row + 1):
        ws.row_dimensions[r].height = 19
        p = prefill_rows[r - 2] if (r - 2) < len(prefill_rows) else None
        if p:
            vals_ad = [p["kode_kel"], p["kelurahan"], p["wilayah"], p["kecamatan"]]
            for c_idx, v in enumerate(vals_ad, start=1):
                c = ws.cell(row=r, column=c_idx, value=v)
                c.fill = FILL_PREFILL
                c.font = FONT_BODY
                c.alignment = ALIGN_LEFT
                c.border = BORDER_CELL
        else:
            for c_idx in range(1, 5):
                c = ws.cell(row=r, column=c_idx)
                c.fill = FILL_INPUT
                c.font = FONT_BODY
                c.border = BORDER_CELL

        for c_idx in range(5, 13):
            c = ws.cell(row=r, column=c_idx)
            c.fill = FILL_INPUT
            c.font = FONT_BODY
            c.border = BORDER_CELL
            if c_idx in (6, 7):
                c.number_format = "#,##0"
                c.alignment = ALIGN_RIGHT
            elif c_idx == 11:
                c.number_format = "yyyy-mm-dd"
                c.alignment = ALIGN_CENTER
            else:
                c.alignment = ALIGN_LEFT

        cm = ws.cell(row=r, column=13, value=f'=IF(ISNUMBER(F{r}),ROUND(F{r}/12,0),"")')
        cm.fill = FILL_FORMULA
        cm.font = FONT_FORMULA
        cm.number_format = "#,##0"
        cm.alignment = ALIGN_RIGHT
        cm.border = BORDER_CELL

        cn = ws.cell(
            row=r,
            column=14,
            value=(
                f'=IF(AND(F{r}="",G{r}="",J{r}=""),"",'
                f'IF(AND(ISNUMBER(F{r}),F{r}>1000000,ISNUMBER(G{r}),G{r}>=10,LEN(TRIM(J{r}))>5,K{r}<>""),'
                f'"OK","Cek: sewa>1jt, LB>=10, URL, tgl"))'
            ),
        )
        cn.fill = FILL_FORMULA
        cn.font = FONT_FORMULA
        cn.alignment = ALIGN_CENTER
        cn.border = BORDER_CELL

    add_list_validation(ws, f"C2:C{max_row}", WILAYAH_CODES)
    add_list_validation(ws, f"E2:E{max_row}", "rumah,apartemen,tanah")
    add_list_validation(ws, f"H2:H{max_row}", "unfurnished,semi_furnished,full_furnished")

    ws.conditional_formatting.add(f"N2:N{max_row}", CellIsRule(operator="equal", formula=['"OK"'], fill=FILL_OK))
    ws.conditional_formatting.add(f"N2:N{max_row}", CellIsRule(operator="equal", formula=['"Cek: sewa>1jt, LB>=10, URL, tgl"'], fill=FILL_ERR))


def build_njop_sheet(ws: Any, priority: list[dict[str, str]]) -> None:
    headers = [
        "kode_kel", "kelurahan", "wilayah", "kecamatan",
        "njop_bumi_min_idr_m2", "njop_bumi_max_idr_m2", "tahun_njop",
        "sumber_resmi", "sumber_url", "tanggal_catat",
    ]
    widths = [16, 22, 13, 18, 20, 20, 12, 20, 32, 13]
    style_header_row(ws, headers, widths)
    max_row = 201
    ws.auto_filter.ref = f"A1:J{max_row}"

    for r in range(2, max_row + 1):
        ws.row_dimensions[r].height = 19
        p = priority[r - 2] if (r - 2) < len(priority) else None
        if p:
            for c_idx, v in enumerate([p["kode_kel"], p["kelurahan"], p["wilayah"], p["kecamatan"]], start=1):
                c = ws.cell(row=r, column=c_idx, value=v)
                c.fill = FILL_PREFILL
                c.font = FONT_BODY
                c.alignment = ALIGN_LEFT
                c.border = BORDER_CELL
        else:
            for c_idx in range(1, 5):
                c = ws.cell(row=r, column=c_idx)
                c.fill = FILL_INPUT
                c.font = FONT_BODY
                c.border = BORDER_CELL

        for c_idx in range(5, 11):
            c = ws.cell(row=r, column=c_idx)
            c.fill = FILL_INPUT
            c.font = FONT_BODY
            c.border = BORDER_CELL
            if c_idx in (5, 6):
                c.number_format = "#,##0"
                c.alignment = ALIGN_RIGHT
            elif c_idx == 7:
                c.number_format = "0"
                c.alignment = ALIGN_CENTER
            elif c_idx == 10:
                c.number_format = "yyyy-mm-dd"
                c.alignment = ALIGN_CENTER
            else:
                c.alignment = ALIGN_LEFT

    add_list_validation(ws, f"C2:C{max_row}", WILAYAH_CODES)


def build_all_267_sheet(ws: Any, all_267: list[dict[str, str]]) -> None:
    headers = ["kode_kel", "nama_kel", "nama_kec", "wilayah_id", "nama_kota"]
    widths = [16, 26, 22, 14, 22]
    style_header_row(ws, headers, widths)
    ws.auto_filter.ref = f"A1:E{len(all_267) + 1}"

    for idx, row in enumerate(all_267, start=2):
        ws.row_dimensions[idx].height = 18
        for c_idx, key in enumerate(headers, start=1):
            c = ws.cell(row=idx, column=c_idx, value=row[key])
            c.fill = FILL_PREFILL if idx % 2 == 0 else FILL_CARD
            c.font = FONT_BODY
            c.alignment = ALIGN_LEFT
            c.border = BORDER_CELL


def main() -> None:
    priority = load_priority_40()
    all_267 = load_all_267()

    wb = Workbook()
    ws_panduan = wb.active
    ws_panduan.title = "Panduan"
    ws_ref = wb.create_sheet("Referensi_40_Kelurahan")
    ws_jual = wb.create_sheet("Listing_Jual")
    ws_sewa = wb.create_sheet("Sewa_Tahunan")
    ws_njop = wb.create_sheet("NJOP_Opsional")
    ws_all = wb.create_sheet("Daftar_267_Kelurahan")

    build_panduan_sheet(ws_panduan)
    build_ref_40_sheet(ws_ref, priority)
    build_listing_sheet(ws_jual, priority)
    build_sewa_sheet(ws_sewa, priority)
    build_njop_sheet(ws_njop, priority)
    build_all_267_sheet(ws_all, all_267)

    # Paksa kalkulasi ulang saat dibuka di Excel / Google Sheets
    wb.calculation.calcMode = "auto"
    wb.calculation.fullCalcOnLoad = True

    OUT_XLSX.parent.mkdir(parents=True, exist_ok=True)
    wb.save(OUT_XLSX)
    print(f"OK: {OUT_XLSX} ({OUT_XLSX.stat().st_size / 1024:.1f} KB, 6 sheet, 40 prioritas, 267 kelurahan)")


if __name__ == "__main__":
    main()
