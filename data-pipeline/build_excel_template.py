#!/usr/bin/env python3
"""Bangun workbook Excel sederhana dan siap isi untuk pengumpulan data sampel
asking price jual dan sewa tahunan pada SELURUH 267 kelurahan DKI Jakarta
(4 sampel per kelurahan = 1.068 baris masing-masing).

Output: data/templates/template_sampel_jakarta.xlsx
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from openpyxl import Workbook
from openpyxl.formatting.rule import CellIsRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

ROOT = Path(__file__).resolve().parent.parent
GEO_PATH = ROOT / "docs" / "data" / "kelurahan_jakarta.geojson"
OUT_XLSX = ROOT / "data" / "templates" / "template_sampel_jakarta.xlsx"

CITY_ORDER = {
    "jkt_pusat": 1,
    "jkt_selatan": 2,
    "jkt_barat": 3,
    "jkt_utara": 4,
    "jkt_timur": 5,
    "kep_seribu": 6,
}

SAMPLES_PER_KEL = 4

# Palet rapi City Light (versi terang agar nyaman diisi di Excel/Google Sheets)
FILL_HEADER = PatternFill("solid", fgColor="0D1424")
FILL_SUBHEAD = PatternFill("solid", fgColor="1A2540")
FILL_PREFILL_EVEN = PatternFill("solid", fgColor="F1F5F9")
FILL_PREFILL_ODD = PatternFill("solid", fgColor="F8FAFC")
FILL_INPUT_EVEN = PatternFill("solid", fgColor="FFFBEB")
FILL_INPUT_ODD = PatternFill("solid", fgColor="FFFFFF")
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
GROUP_BOTTOM_SIDE = Side(style="thin", color="64748B")
BORDER_CELL = Border(left=THIN_SIDE, right=THIN_SIDE, top=THIN_SIDE, bottom=THIN_SIDE)
BORDER_GROUP_END = Border(left=THIN_SIDE, right=THIN_SIDE, top=THIN_SIDE, bottom=GROUP_BOTTOM_SIDE)

ALIGN_LEFT = Alignment(horizontal="left", vertical="center", wrap_text=False)
ALIGN_LEFT_WRAP = Alignment(horizontal="left", vertical="center", wrap_text=True)
ALIGN_RIGHT = Alignment(horizontal="right", vertical="center")
ALIGN_CENTER = Alignment(horizontal="center", vertical="center")


def load_all_267() -> list[dict[str, str]]:
    gj = json.loads(GEO_PATH.read_text(encoding="utf-8"))
    rows: list[dict[str, str]] = []
    for feat in gj["features"]:
        p = feat["properties"]
        rows.append({
            "kode_kel": p["kode_kel"],
            "nama_kel": p["nama_kel"],
            "nama_kec": p["nama_kec"],
            "wilayah_id": p["wilayah_id"],
            "nama_kota": p["nama_kota"],
        })
    rows.sort(
        key=lambda r: (
            CITY_ORDER.get(r["wilayah_id"], 99),
            r["nama_kec"].lower(),
            r["nama_kel"].lower(),
        )
    )
    if len(rows) != 267:
        raise ValueError(f"Jumlah kelurahan diharapkan 267, ditemukan {len(rows)}")
    return rows


def style_header_row(
    ws: Any,
    headers: list[str],
    col_widths: list[int],
    freeze_cell: str = "A2",
    last_row: int = 1,
) -> None:
    ws.row_dimensions[1].height = 28
    for idx, (title, width) in enumerate(zip(headers, col_widths), start=1):
        c = ws.cell(row=1, column=idx, value=title)
        c.fill = FILL_HEADER
        c.font = FONT_HEADER
        c.alignment = ALIGN_CENTER if idx > 1 else ALIGN_LEFT
        c.border = BORDER_CELL
        ws.column_dimensions[get_column_letter(idx)].width = width
    ws.freeze_panes = freeze_cell
    ws.auto_filter.ref = f"A1:{get_column_letter(len(headers))}{last_row}"


def add_list_validation(ws: Any, sqref: str, formula_csv: str, prompt: str = "") -> None:
    dv = DataValidation(type="list", formula1=f'"{formula_csv}"', allow_blank=True)
    if prompt:
        dv.promptTitle = "Pilihan valid"
        dv.prompt = prompt
    dv.errorTitle = "Nilai tidak sesuai"
    dv.error = f"Pilih salah satu nilai: {formula_csv}"
    ws.add_data_validation(dv)
    dv.add(sqref)


def build_panduan_sheet(ws: Any, n_kel: int, total_rows: int) -> None:
    last_sample_row = total_rows + 1
    last_prog_row = n_kel + 1

    ws.views.sheetView[0].showGridLines = False
    ws.column_dimensions["A"].width = 3
    ws.column_dimensions["B"].width = 36
    ws.column_dimensions["C"].width = 24
    ws.column_dimensions["D"].width = 56
    ws.column_dimensions["E"].width = 3

    ws.merge_cells("B2:D2")
    title = ws["B2"]
    title.value = "Jakarta Property ROI Observatory — Template Sampel (267 Kelurahan)"
    title.fill = FILL_HEADER
    title.font = FONT_TITLE
    title.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[2].height = 34

    ws.merge_cells("B3:D3")
    sub = ws["B3"]
    sub.value = (
        f"Sederhana & siap pakai: seluruh {n_kel} kelurahan DKI Jakarta × {SAMPLES_PER_KEL} sampel "
        f"({total_rows:,} baris jual + {total_rows:,} baris sewa). Tanpa data tiruan."
    ).replace(",", ".")
    sub.fill = FILL_SUBHEAD
    sub.font = Font(name="Calibri", size=10, italic=True, color="E2E8F0")
    sub.alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws.row_dimensions[3].height = 22

    # Ringkasan progres live
    ws["B5"].value = "RINGKASAN PROGRES (OTOMATIS)"
    ws["B5"].font = FONT_SEC
    ws.row_dimensions[5].height = 22

    for idx, h in enumerate(["Indikator", "Nilai", "Keterangan / Target"], start=2):
        c = ws.cell(row=6, column=idx, value=h)
        c.fill = FILL_HEADER
        c.font = FONT_HEADER
        c.alignment = ALIGN_LEFT if idx != 3 else ALIGN_CENTER
        c.border = BORDER_CELL
    ws.row_dimensions[6].height = 22

    metrics = [
        (
            "Listing jual valid (OK)",
            f'=COUNTIF(Listing_Jual!N2:N{last_sample_row},"OK")',
            f"Maks {total_rows:,} baris ({n_kel} kel. × {SAMPLES_PER_KEL} sampel)".replace(",", "."),
            "#,##0",
        ),
        (
            "Listing sewa valid (OK)",
            f'=COUNTIF(Sewa_Tahunan!M2:M{last_sample_row},"OK")',
            f"Maks {total_rows:,} baris ({n_kel} kel. × {SAMPLES_PER_KEL} sampel)".replace(",", "."),
            "#,##0",
        ),
        (
            "Kelurahan terisi (>=1 jual)",
            f'=COUNTIF(Progres_267_Kelurahan!F2:F{last_prog_row},">=1")',
            f"Dari {n_kel} kelurahan DKI (min. 8 kel. untuk Moran's I & LISA)",
            "#,##0",
        ),
        (
            "Kelurahan lengkap (4 jual + 4 sewa)",
            f'=COUNTIF(Progres_267_Kelurahan!H2:H{last_prog_row},"Lengkap")',
            "4 sampel jual valid + 4 sampel sewa valid",
            "#,##0",
        ),
        (
            "Status Moran's I & LISA",
            f'=IF(COUNTIF(Progres_267_Kelurahan!F2:F{last_prog_row},">=1")>=8,"Siap aktif (>=8 kel.)","Belum cukup (<8 kel.)")',
            "Otomatis aktif di dashboard setelah >=8 kelurahan valid",
            "@",
        ),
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

    # Cara pakai singkat
    ws["B13"].value = "CARA PAKAI SINGKAT"
    ws["B13"].font = FONT_SEC
    ws.row_dimensions[13].height = 22

    steps = [
        ("1. Filter per kota / kecamatan", "Buka sheet Listing_Jual atau Sewa_Tahunan; seluruh 267 kelurahan sudah urut kota → kecamatan → kelurahan (4 baris per kelurahan)."),
        ("2. Isi kolom input saja", "Isi jenis_properti (dropdown), harga/sewa penuh tanpa titik/Rp (mis. 2500000000), luas m², sumber_nama, sumber_url asli, dan tanggal YYYY-MM-DD."),
        ("3. Pastikan status = OK", "Kolom harga_per_m2_idr / sewa_per_bulan_idr dan status terhitung otomatis. Cek progres tiap kelurahan di sheet Progres_267_Kelurahan."),
        ("4. Simpan ke data/user/", "Simpan file ini di data/user/template_sampel_jakarta.xlsx (jangan hapus atau ubah nama header)."),
        ("5. Konversi & perbarui peta", "Jalankan: python data-pipeline/import_excel_to_csv.py  lalu  Rscript data-pipeline/04_aggregate_user_samples.R (atau impor CSV lewat tab Data)."),
    ]
    for idx, (s_title, s_desc) in enumerate(steps):
        r = 14 + idx
        ws.row_dimensions[r].height = 28
        c1 = ws.cell(row=r, column=2, value=s_title)
        ws.merge_cells(start_row=r, start_column=3, end_row=r, end_column=4)
        c2 = ws.cell(row=r, column=3, value=s_desc)
        c1.fill = FILL_PREFILL_EVEN
        c1.font = FONT_BOLD
        c1.alignment = ALIGN_LEFT_WRAP
        c1.border = BORDER_CELL
        c2.fill = FILL_CARD
        c2.font = FONT_BODY
        c2.alignment = ALIGN_LEFT_WRAP
        c2.border = BORDER_CELL
        ws.cell(row=r, column=4).border = BORDER_CELL

    ws.merge_cells("B20:D20")
    leg = ws["B20"]
    leg.value = "Abu = identitas otomatis | Krem/Putih = kolom input Anda | Biru = rumus otomatis"
    leg.font = FONT_MUTED
    leg.alignment = ALIGN_CENTER
    ws.row_dimensions[20].height = 22


def build_progress_sheet(ws: Any, all_267: list[dict[str, str]], total_rows: int) -> None:
    last_sample_row = total_rows + 1
    headers = ["no", "kode_kel", "kelurahan", "kecamatan", "nama_kota", "jual_ok", "sewa_ok", "status"]
    widths = [6, 16, 24, 20, 20, 11, 11, 13]
    style_header_row(ws, headers, widths, freeze_cell="A2", last_row=len(all_267) + 1)

    for idx, row in enumerate(all_267, start=1):
        r = idx + 1
        ws.row_dimensions[r].height = 19
        fill_id = FILL_PREFILL_EVEN if idx % 2 == 1 else FILL_PREFILL_ODD

        vals = [idx, row["kode_kel"], row["nama_kel"], row["nama_kec"], row["nama_kota"]]
        for c_idx, v in enumerate(vals, start=1):
            c = ws.cell(row=r, column=c_idx, value=v)
            c.fill = fill_id
            c.font = FONT_BODY
            c.border = BORDER_CELL
            c.alignment = ALIGN_CENTER if c_idx == 1 else ALIGN_LEFT

        cf = ws.cell(
            row=r,
            column=6,
            value=f'=COUNTIFS(Listing_Jual!$A$2:$A${last_sample_row},B{r},Listing_Jual!$N$2:$N${last_sample_row},"OK")',
        )
        cg = ws.cell(
            row=r,
            column=7,
            value=f'=COUNTIFS(Sewa_Tahunan!$A$2:$A${last_sample_row},B{r},Sewa_Tahunan!$M$2:$M${last_sample_row},"OK")',
        )
        ch = ws.cell(
            row=r,
            column=8,
            value=f'=IF(AND(F{r}>={SAMPLES_PER_KEL},G{r}>={SAMPLES_PER_KEL}),"Lengkap",IF(F{r}+G{r}>0,"Sebagian","Kosong"))',
        )
        for c in (cf, cg, ch):
            c.fill = FILL_FORMULA
            c.font = FONT_FORMULA
            c.border = BORDER_CELL
            c.alignment = ALIGN_CENTER
        cf.number_format = "#,##0"
        cg.number_format = "#,##0"

    last_prog_row = len(all_267) + 1
    ws.conditional_formatting.add(f"H2:H{last_prog_row}", CellIsRule(operator="equal", formula=['"Lengkap"'], fill=FILL_OK))
    ws.conditional_formatting.add(f"H2:H{last_prog_row}", CellIsRule(operator="equal", formula=['"Sebagian"'], fill=FILL_WARN))


def build_listing_sheet(ws: Any, all_267: list[dict[str, str]]) -> None:
    total_rows = len(all_267) * SAMPLES_PER_KEL
    last_row = total_rows + 1
    headers = [
        "kode_kel", "kelurahan", "wilayah", "kecamatan", "sampel_ke",
        "jenis_properti", "harga_jual_idr", "luas_bangunan_m2", "luas_tanah_m2",
        "sumber_nama", "sumber_url", "tanggal_catat",
        "harga_per_m2_idr", "status",
    ]
    widths = [15, 22, 13, 18, 10, 14, 17, 15, 14, 15, 30, 13, 16, 26]
    style_header_row(ws, headers, widths, freeze_cell="C2", last_row=last_row)

    r = 2
    for kel_idx, kel in enumerate(all_267):
        fill_id = FILL_PREFILL_EVEN if kel_idx % 2 == 0 else FILL_PREFILL_ODD
        fill_in = FILL_INPUT_EVEN if kel_idx % 2 == 0 else FILL_INPUT_ODD

        for sampel_ke in range(1, SAMPLES_PER_KEL + 1):
            ws.row_dimensions[r].height = 19
            border = BORDER_GROUP_END if sampel_ke == SAMPLES_PER_KEL else BORDER_CELL

            # Identitas otomatis (A..E)
            prefill_vals = [kel["kode_kel"], kel["nama_kel"], kel["wilayah_id"], kel["nama_kec"], sampel_ke]
            for c_idx, v in enumerate(prefill_vals, start=1):
                c = ws.cell(row=r, column=c_idx, value=v)
                c.fill = fill_id
                c.font = FONT_BODY
                c.border = border
                if c_idx == 5:
                    c.alignment = ALIGN_CENTER
                    c.number_format = "0"
                else:
                    c.alignment = ALIGN_LEFT

            # Kolom input pengguna (F..L)
            for c_idx in range(6, 13):
                c = ws.cell(row=r, column=c_idx)
                c.fill = fill_in
                c.font = FONT_BODY
                c.border = border
                if c_idx in (7, 8, 9):
                    c.number_format = "#,##0"
                    c.alignment = ALIGN_RIGHT
                elif c_idx == 12:
                    c.number_format = "yyyy-mm-dd"
                    c.alignment = ALIGN_CENTER
                else:
                    c.alignment = ALIGN_LEFT

            # Rumus otomatis (M..N)
            cm = ws.cell(
                row=r,
                column=13,
                value=f'=IF(AND(ISNUMBER(G{r}),ISNUMBER(H{r}),H{r}>=10),ROUND(G{r}/H{r},0),"")',
            )
            cm.fill = FILL_FORMULA
            cm.font = FONT_FORMULA
            cm.number_format = "#,##0"
            cm.alignment = ALIGN_RIGHT
            cm.border = border

            cn = ws.cell(
                row=r,
                column=14,
                value=(
                    f'=IF(AND(G{r}="",H{r}="",K{r}=""),"",'
                    f'IF(AND(ISNUMBER(G{r}),G{r}>10000000,ISNUMBER(H{r}),H{r}>=10,LEN(TRIM(K{r}))>5,L{r}<>""),'
                    f'"OK","Cek: harga>10jt, LB>=10, URL, tgl"))'
                ),
            )
            cn.fill = FILL_FORMULA
            cn.font = FONT_FORMULA
            cn.alignment = ALIGN_CENTER
            cn.border = border

            r += 1

    add_list_validation(ws, f"F2:F{last_row}", "rumah,apartemen,tanah")
    ws.conditional_formatting.add(f"N2:N{last_row}", CellIsRule(operator="equal", formula=['"OK"'], fill=FILL_OK))
    ws.conditional_formatting.add(
        f"N2:N{last_row}",
        CellIsRule(operator="equal", formula=['"Cek: harga>10jt, LB>=10, URL, tgl"'], fill=FILL_ERR),
    )


def build_sewa_sheet(ws: Any, all_267: list[dict[str, str]]) -> None:
    total_rows = len(all_267) * SAMPLES_PER_KEL
    last_row = total_rows + 1
    headers = [
        "kode_kel", "kelurahan", "wilayah", "kecamatan", "sampel_ke",
        "jenis_properti", "sewa_tahunan_idr", "luas_bangunan_m2",
        "sumber_nama", "sumber_url", "tanggal_catat",
        "sewa_per_bulan_idr", "status",
    ]
    widths = [15, 22, 13, 18, 10, 14, 17, 15, 15, 30, 13, 16, 26]
    style_header_row(ws, headers, widths, freeze_cell="C2", last_row=last_row)

    r = 2
    for kel_idx, kel in enumerate(all_267):
        fill_id = FILL_PREFILL_EVEN if kel_idx % 2 == 0 else FILL_PREFILL_ODD
        fill_in = FILL_INPUT_EVEN if kel_idx % 2 == 0 else FILL_INPUT_ODD

        for sampel_ke in range(1, SAMPLES_PER_KEL + 1):
            ws.row_dimensions[r].height = 19
            border = BORDER_GROUP_END if sampel_ke == SAMPLES_PER_KEL else BORDER_CELL

            # Identitas otomatis (A..E)
            prefill_vals = [kel["kode_kel"], kel["nama_kel"], kel["wilayah_id"], kel["nama_kec"], sampel_ke]
            for c_idx, v in enumerate(prefill_vals, start=1):
                c = ws.cell(row=r, column=c_idx, value=v)
                c.fill = fill_id
                c.font = FONT_BODY
                c.border = border
                if c_idx == 5:
                    c.alignment = ALIGN_CENTER
                    c.number_format = "0"
                else:
                    c.alignment = ALIGN_LEFT

            # Kolom input pengguna (F..K)
            for c_idx in range(6, 12):
                c = ws.cell(row=r, column=c_idx)
                c.fill = fill_in
                c.font = FONT_BODY
                c.border = border
                if c_idx in (7, 8):
                    c.number_format = "#,##0"
                    c.alignment = ALIGN_RIGHT
                elif c_idx == 11:
                    c.number_format = "yyyy-mm-dd"
                    c.alignment = ALIGN_CENTER
                else:
                    c.alignment = ALIGN_LEFT

            # Rumus otomatis (L..M)
            cl = ws.cell(row=r, column=12, value=f'=IF(ISNUMBER(G{r}),ROUND(G{r}/12,0),"")')
            cl.fill = FILL_FORMULA
            cl.font = FONT_FORMULA
            cl.number_format = "#,##0"
            cl.alignment = ALIGN_RIGHT
            cl.border = border

            cm = ws.cell(
                row=r,
                column=13,
                value=(
                    f'=IF(AND(G{r}="",H{r}="",J{r}=""),"",'
                    f'IF(AND(ISNUMBER(G{r}),G{r}>1000000,ISNUMBER(H{r}),H{r}>=10,LEN(TRIM(J{r}))>5,K{r}<>""),'
                    f'"OK","Cek: sewa>1jt, LB>=10, URL, tgl"))'
                ),
            )
            cm.fill = FILL_FORMULA
            cm.font = FONT_FORMULA
            cm.alignment = ALIGN_CENTER
            cm.border = border

            r += 1

    add_list_validation(ws, f"F2:F{last_row}", "rumah,apartemen,tanah")
    ws.conditional_formatting.add(f"M2:M{last_row}", CellIsRule(operator="equal", formula=['"OK"'], fill=FILL_OK))
    ws.conditional_formatting.add(
        f"M2:M{last_row}",
        CellIsRule(operator="equal", formula=['"Cek: sewa>1jt, LB>=10, URL, tgl"'], fill=FILL_ERR),
    )


def main() -> None:
    all_267 = load_all_267()
    total_rows = len(all_267) * SAMPLES_PER_KEL

    wb = Workbook()
    ws_panduan = wb.active
    ws_panduan.title = "Panduan"
    ws_prog = wb.create_sheet("Progres_267_Kelurahan")
    ws_jual = wb.create_sheet("Listing_Jual")
    ws_sewa = wb.create_sheet("Sewa_Tahunan")

    build_panduan_sheet(ws_panduan, len(all_267), total_rows)
    build_progress_sheet(ws_prog, all_267, total_rows)
    build_listing_sheet(ws_jual, all_267)
    build_sewa_sheet(ws_sewa, all_267)

    # Paksa kalkulasi ulang saat dibuka di Excel / Google Sheets
    wb.calculation.calcMode = "auto"
    wb.calculation.fullCalcOnLoad = True

    OUT_XLSX.parent.mkdir(parents=True, exist_ok=True)
    wb.save(OUT_XLSX)
    print(
        f"OK: {OUT_XLSX} ({OUT_XLSX.stat().st_size / 1024:.1f} KB, 4 sheet, "
        f"{len(all_267)} kelurahan × {SAMPLES_PER_KEL} sampel = {total_rows} baris/sheet)"
    )


if __name__ == "__main__":
    main()
