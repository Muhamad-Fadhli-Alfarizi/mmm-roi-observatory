#!/usr/bin/env python3
"""Ukuran lingkungan per kelurahan: ketinggian, ruang hijau, serta tempat belanja dan makan.

Sumber:
- Ketinggian : Copernicus DEM GLO-90 lewat Open-Meteo Elevation API (CC BY 4.0, gratis untuk non-komersial).
               Median titik contoh di dalam batas kelurahan. Model ini mengukur permukaan, jadi atap dan
               pohon ikut terhitung.
- Ruang hijau: OpenStreetMap (ODbL 1.0). Persen luas kelurahan yang tertutup taman, hutan kota, tanah
               rekreasi, atau pemakaman, dihitung pada petak 40 m. Lahan dengan akses privat dilewati.
- Belanja dan makan: OpenStreetMap (ODbL 1.0). Jumlah dalam 1 km dari titik tengah kelurahan.

Hanya memakai pustaka standar. Keluaran: docs/data/lingkungan_jakarta.json
"""

from __future__ import annotations

import datetime as dt
import json
import math
import statistics
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Callable, Iterable

ROOT = Path(__file__).resolve().parent.parent
GEO_PATH = ROOT / "docs" / "data" / "kelurahan_jakarta.geojson"
OUT_PATH = ROOT / "docs" / "data" / "lingkungan_jakarta.json"
UA = "JakartaPropertyROIObservatory/1.0 (https://github.com/Muhamad-Fadhli-Alfarizi/jakarta-property-roi)"

BBOX = "-6.375,106.680,-6.080,106.975"
LAT0, LNG0, LAT1, LNG1 = -6.375, 106.680, -6.080, 106.975
PETAK_M = 40.0
D_LAT = PETAK_M / 110574.0
D_LNG = PETAK_M / (111320.0 * math.cos(math.radians(6.2)))
N_LNG = math.ceil((LNG1 - LNG0) / D_LNG)
N_LAT = math.ceil((LAT1 - LAT0) / D_LAT)
RADIUS_KM = 1.0
MIN_TITIK, MAKS_TITIK = 12, 30

OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.openstreetmap.fr/api/interpreter"]
HIJAU = [("leisure", "park|garden|nature_reserve"), ("landuse", "forest|recreation_ground|cemetery"), ("natural", "wood")]
Q_TOKO = f'[out:json][timeout:120];(nwr["shop"~"^(supermarket|convenience)$"]({BBOX});nwr["amenity"="marketplace"]({BBOX}););out center tags qt;'
Q_MAKAN = f'[out:json][timeout:120];nwr["amenity"~"^(restaurant|cafe|fast_food|food_court)$"]({BBOX});out center qt;'
Q_HIJAU = "[out:json][timeout:180];(" + "".join(
    f'{t}["{k}"~"^({v})$"]({BBOX});' for k, v in HIJAU for t in ("way", "relation")
) + ");out geom qt;"

Ring = list[tuple[float, float]]


def overpass(query: str) -> list[dict[str, Any]]:
    galat: Exception | None = None
    for percobaan in range(3):
        for url in OVERPASS:
            try:
                data = urllib.parse.urlencode({"data": query}).encode()
                req = urllib.request.Request(url, data=data, headers={"User-Agent": UA})
                with urllib.request.urlopen(req, timeout=200) as resp:
                    return json.loads(resp.read())["elements"]
            except (OSError, ValueError, KeyError) as exc:
                galat = exc
                time.sleep(5 * (percobaan + 1))
    raise SystemExit(f"Overpass gagal: {galat}")


def ketinggian(titik: list[tuple[float, float]]) -> list[float]:
    """Batas Open-Meteo dihitung per titik per menit, jadi beri jeda antarkelompok 100 titik."""
    hasil: list[float] = []
    while len(hasil) < len(titik):
        s = titik[len(hasil):len(hasil) + 100]
        url = "https://api.open-meteo.com/v1/elevation?" + urllib.parse.urlencode({
            "latitude": ",".join(f"{y:.5f}" for _, y in s),
            "longitude": ",".join(f"{x:.5f}" for x, _ in s),
        }, safe=",")
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=60) as resp:
                hasil += json.loads(resp.read())["elevation"]
            time.sleep(11)
        except urllib.error.HTTPError as exc:
            if exc.code != 429:
                raise
            time.sleep(60)
    return hasil


def poligon(geom: dict[str, Any]) -> list[list[Ring]]:
    return [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]


def titik_contoh(geom: dict[str, Any]) -> list[tuple[float, float]]:
    """Titik kisi di dalam batas, kisi dirapatkan sampai sedikitnya MIN_TITIK titik."""
    polys = poligon(geom)
    xs = [c[0] for p in polys for c in p[0]]
    ys = [c[1] for p in polys for c in p[0]]
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    hasil: list[tuple[float, float]] = []
    for n in range(3, 25):
        hasil = []
        for i in range(n):
            for j in range(n):
                x, y = x0 + (i + 0.5) * (x1 - x0) / n, y0 + (j + 0.5) * (y1 - y0) / n
                if any(di_dalam(x, y, p[0]) for p in polys):
                    hasil.append((x, y))
        if len(hasil) >= MIN_TITIK:
            break
    return hasil[:MAKS_TITIK]


def di_dalam(x: float, y: float, ring: Ring) -> bool:
    dalam = False
    for i in range(len(ring)):
        xi, yi = ring[i][:2]
        xj, yj = ring[i - 1][:2]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            dalam = not dalam
    return dalam


def isi_petak(rings: Iterable[Ring], catat: Callable[[int], None]) -> None:
    """Panggil catat(indeks) untuk tiap petak yang titik tengahnya di dalam ring (aturan genap-ganjil)."""
    rings = [r for r in rings if len(r) >= 3]
    if not rings:
        return
    ys = [p[1] for r in rings for p in r]
    j0 = max(0, math.floor((min(ys) - LAT0) / D_LAT))
    j1 = min(N_LAT - 1, math.ceil((max(ys) - LAT0) / D_LAT))
    for j in range(j0, j1 + 1):
        y = LAT0 + (j + 0.5) * D_LAT
        potong = []
        for r in rings:
            for i in range(len(r)):
                xi, yi = r[i][:2]
                xk, yk = r[i - 1][:2]
                if (yi > y) != (yk > y):
                    potong.append((xk - xi) * (y - yi) / (yk - yi) + xi)
        potong.sort()
        for a, b in zip(potong[::2], potong[1::2]):
            for i in range(max(0, math.ceil((a - LNG0) / D_LNG - 0.5)), min(N_LNG - 1, math.floor((b - LNG0) / D_LNG - 0.5)) + 1):
                catat(j * N_LNG + i)


def sambung(ruas: list[Ring]) -> list[Ring]:
    """Satukan ruas relasi OSM menjadi ring tertutup."""
    sisa = [list(r) for r in ruas]
    hasil = []
    while sisa:
        r = sisa.pop(0)
        while r[0] != r[-1]:
            for i, s in enumerate(sisa):
                if s[0] == r[-1]:
                    r += s[1:]
                elif s[-1] == r[-1]:
                    r += s[::-1][1:]
                else:
                    continue
                sisa.pop(i)
                break
            else:
                break
        hasil.append(r)
    return hasil


def ring_osm(el: dict[str, Any]) -> list[Ring]:
    ke_ring = lambda g: [(p["lon"], p["lat"]) for p in g]  # noqa: E731
    if el["type"] == "way":
        return [ke_ring(el["geometry"])] if len(el.get("geometry") or []) >= 4 else []
    return sambung([ke_ring(m["geometry"]) for m in el.get("members") or [] if m["type"] == "way" and m.get("geometry")])


def koordinat(els: list[dict[str, Any]]) -> list[tuple[float, float]]:
    pusat = ((e.get("center") or e) for e in els)
    return [(c["lon"], c["lat"]) for c in pusat if "lon" in c]


def jarak_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    return math.hypot((lng1 - lng2) * 111.32 * math.cos(math.radians(lat1)), (lat1 - lat2) * 110.574)


def hitung(fitur: list[dict[str, Any]], toko: list[tuple[float, float]], makan: list[tuple[float, float]],
           hijau: list[dict[str, Any]], tinggi: dict[str, list[float]]) -> dict[str, dict[str, Any]]:
    petak = bytearray(N_LNG * N_LAT)
    for el in hijau:
        if (el.get("tags") or {}).get("access") != "private":
            isi_petak(ring_osm(el), lambda i: petak.__setitem__(i, 1))

    hasil: dict[str, dict[str, Any]] = {}
    for f in fitur:
        p = f["properties"]
        kode = p["kode_kel"]
        kel: dict[str, Any] = {"el": round(statistics.median(tinggi[kode])), "hj": None, "bl": None, "mk": None}
        if p["wilayah_id"] != "kep_seribu":
            hitungan = [0, 0]

            def catat(i: int) -> None:
                hitungan[0] += 1
                hitungan[1] += petak[i]

            for poly in poligon(f["geometry"]):
                isi_petak(poly, catat)
            lat, lng = float(p["lat"]), float(p["lng"])
            kel["hj"] = round(hitungan[1] / hitungan[0] * 100, 1)
            kel["bl"] = sum(jarak_km(lat, lng, y, x) <= RADIUS_KM for x, y in toko)
            kel["mk"] = sum(jarak_km(lat, lng, y, x) <= RADIUS_KM for x, y in makan)
        hasil[kode] = kel
    return hasil


def main() -> None:
    fitur = json.loads(GEO_PATH.read_text(encoding="utf-8"))["features"]
    toko, makan = koordinat(overpass(Q_TOKO)), koordinat(overpass(Q_MAKAN))
    hijau = overpass(Q_HIJAU)
    contoh = [(f["properties"]["kode_kel"], t) for f in fitur for t in titik_contoh(f["geometry"])]
    tinggi: dict[str, list[float]] = {}
    for (kode, _), m in zip(contoh, ketinggian([t for _, t in contoh])):
        tinggi.setdefault(kode, []).append(m)
    tulis(fitur, toko, makan, hijau, tinggi, dt.date.today().isoformat())


def tulis(fitur, toko, makan, hijau, tinggi, tanggal: str) -> None:
    kel = hitung(fitur, toko, makan, hijau, tinggi)
    out = {
        "metadata": {
            "sumber": [
                "Ketinggian: Copernicus DEM GLO-90 lewat Open-Meteo Elevation API",
                "Ruang hijau, toko, pasar, dan tempat makan: kontributor OpenStreetMap (Overpass API)",
            ],
            "url": "https://overpass-api.de/api/interpreter",
            "url_ketinggian": "https://open-meteo.com/en/docs/elevation-api",
            "lisensi": "OpenStreetMap ODbL 1.0; Copernicus DEM GLO-90 lewat Open-Meteo CC BY 4.0",
            "tanggal_pengambilan": tanggal,
            "cakupan_wilayah": "Ketinggian 267 kelurahan; ruang hijau, toko, dan makan 261 kelurahan daratan",
            "jumlah": {"toko_pasar": len(toko), "tempat_makan": len(makan), "bidang_hijau": len(hijau),
                       "titik_ketinggian": sum(len(v) for v in tinggi.values())},
            "satuan": {"el": "meter di atas permukaan laut (median)", "hj": "persen luas kelurahan",
                       "bl": "minimarket, supermarket, pasar dalam 1 km", "mk": "restoran, kafe, gerai makan dalam 1 km"},
            "keterbatasan": (
                "Ketinggian mengukur permukaan, jadi atap gedung dan pohon ikut terhitung. Kelengkapan "
                "OpenStreetMap berbeda antarwilayah: angka kecil bisa berarti belum dipetakan."
            ),
        },
        "kelurahan": kel,
    }
    OUT_PATH.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("BERHASIL:", OUT_PATH.name, f"{OUT_PATH.stat().st_size / 1024:.1f} KB", out["metadata"]["jumlah"])


if __name__ == "__main__":
    main()
