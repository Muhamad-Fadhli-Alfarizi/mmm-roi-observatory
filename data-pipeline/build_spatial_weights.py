#!/usr/bin/env python3
"""Bangun matriks bobot spasial nyata (Queen contiguity + fallback k-NN)
untuk 267 kelurahan Provinsi DKI Jakarta dari docs/data/kelurahan_jakarta.geojson.

Komputasi 100% berbasis geometri nyata (NOL harga/data karangan):
  - Centroid (lng, lat) dari properti GeoJSON
  - Jarak Haversine (km) ke Monas dan Sudirman-SCBD
  - Estimasi luas poligon (km2) menggunakan proyeksi equirectangular lokal + Shoelace
  - Tetangga Queen contiguity antar poligon daratan (toleransi <= 0.00055 deg ~ 60 m)
  - Fallback k-NN (k=3) berbasis jarak Haversine untuk kelurahan tanpa tetangga Queen
    (terutama Kepulauan Seribu)
"""

from __future__ import annotations

import datetime as dt
import json
import math
from pathlib import Path
from typing import Any

import numpy as np
from scipy.spatial import cKDTree

ROOT_DIR = Path(__file__).resolve().parent.parent
IN_GEOJSON = ROOT_DIR / "docs" / "data" / "kelurahan_jakarta.geojson"
OUT_JSON = ROOT_DIR / "docs" / "data" / "spatial_weights_jakarta.json"

MONAS = (-6.17539, 106.82715)  # (lat, lng)
SCBD = (-6.22460, 106.80970)   # (lat, lng)
EARTH_RADIUS_KM = 6371.0088
QUEEN_PAD_DEG = 0.0006
QUEEN_TOL_DEG = 0.00055
KNN_FALLBACK = 3


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    rlat1, rlat2 = math.radians(lat1), math.radians(lat2)
    dlat = math.radians(lat2 - lat1)
    dlng = math.radians(lng2 - lng1)
    a = (
        math.sin(dlat / 2.0) ** 2
        + math.cos(rlat1) * math.cos(rlat2) * math.sin(dlng / 2.0) ** 2
    )
    return 2.0 * EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(a)))


def ring_area_km2(ring: list[list[float]], ref_lat_rad: float) -> float:
    if len(ring) < 3:
        return 0.0
    km_per_deg_lat = 111.13292
    km_per_deg_lng = 111.41284 * math.cos(ref_lat_rad)
    s = 0.0
    for i in range(len(ring) - 1):
        x1 = ring[i][0] * km_per_deg_lng
        y1 = ring[i][1] * km_per_deg_lat
        x2 = ring[i + 1][0] * km_per_deg_lng
        y2 = ring[i + 1][1] * km_per_deg_lat
        s += x1 * y2 - x2 * y1
    return abs(s) / 2.0


def geometry_area_km2(geom: dict[str, Any]) -> float:
    ref_lat_rad = math.radians(-6.2)
    total = 0.0
    gtype = geom.get("type")
    coords = geom.get("coordinates", [])
    if gtype == "Polygon":
        if coords:
            total += ring_area_km2(coords[0], ref_lat_rad)
            for hole in coords[1:]:
                total -= ring_area_km2(hole, ref_lat_rad)
    elif gtype == "MultiPolygon":
        for poly in coords:
            if poly:
                total += ring_area_km2(poly[0], ref_lat_rad)
                for hole in poly[1:]:
                    total -= ring_area_km2(hole, ref_lat_rad)
    return max(0.0, total)


def collect_vertices(geom: dict[str, Any]) -> np.ndarray:
    pts: list[list[float]] = []

    def walk(node: Any) -> None:
        if isinstance(node, list) and node:
            if isinstance(node[0], (int, float)):
                pts.append([float(node[0]), float(node[1])])
            else:
                for child in node:
                    walk(child)

    walk(geom.get("coordinates", []))
    return np.asarray(pts, dtype=np.float64)


def bbox_overlaps(a: tuple[float, float, float, float], b: tuple[float, float, float, float], pad: float) -> bool:
    return not (
        a[2] + pad < b[0]
        or b[2] + pad < a[0]
        or a[3] + pad < b[1]
        or b[3] + pad < a[1]
    )


def main() -> None:
    if not IN_GEOJSON.exists():
        raise FileNotFoundError(f"GeoJSON tidak ditemukan: {IN_GEOJSON}")

    gj = json.loads(IN_GEOJSON.read_text(encoding="utf-8"))
    features = gj["features"]
    n = len(features)
    if n != 267:
        raise AssertionError(f"Diharapkan 267 kelurahan, didapat {n}")

    records: list[dict[str, Any]] = []
    bboxes: list[tuple[float, float, float, float]] = []
    trees: list[cKDTree] = []
    verts_list: list[np.ndarray] = []

    for f in features:
        p = f["properties"]
        verts = collect_vertices(f["geometry"])
        min_x, min_y = verts[:, 0].min(), verts[:, 1].min()
        max_x, max_y = verts[:, 0].max(), verts[:, 1].max()
        bboxes.append((float(min_x), float(min_y), float(max_x), float(max_y)))
        verts_list.append(verts)
        trees.append(cKDTree(verts))

        lat = float(p["lat"])
        lng = float(p["lng"])
        records.append({
            "kode_kel": p["kode_kel"],
            "wilayah_id": p["wilayah_id"],
            "nama_kota": p["nama_kota"],
            "lat": lat,
            "lng": lng,
            "jarak_scbd_km": round(haversine_km(lat, lng, SCBD[0], SCBD[1]), 2),
            "jarak_monas_km": round(haversine_km(lat, lng, MONAS[0], MONAS[1]), 2),
            "luas_km2": round(geometry_area_km2(f["geometry"]), 2),
        })

    # Precompute pairwise centroid distance matrix
    dist_km = np.zeros((n, n), dtype=np.float64)
    for i in range(n):
        for j in range(i + 1, n):
            d = haversine_km(records[i]["lat"], records[i]["lng"], records[j]["lat"], records[j]["lng"])
            dist_km[i, j] = d
            dist_km[j, i] = d

    # 1. Queen contiguity for mainland kelurahan (wilayah_id != "kep_seribu")
    adj: list[dict[int, str]] = [{} for _ in range(n)]
    for i in range(n):
        if records[i]["wilayah_id"] == "kep_seribu":
            continue
        for j in range(i + 1, n):
            if records[j]["wilayah_id"] == "kep_seribu":
                continue
            if not bbox_overlaps(bboxes[i], bboxes[j], QUEEN_PAD_DEG):
                continue
            # Query smaller tree against larger tree for speed
            if len(verts_list[i]) <= len(verts_list[j]):
                dists, _ = trees[j].query(verts_list[i], k=1, distance_upper_bound=QUEEN_TOL_DEG)
            else:
                dists, _ = trees[i].query(verts_list[j], k=1, distance_upper_bound=QUEEN_TOL_DEG)
            if np.any(np.isfinite(dists)):
                adj[i][j] = "q"
                adj[j][i] = "q"

    # Cek kelurahan terisolasi sebelum fallback k-NN
    isolated_mainland = [
        records[i]["kode_kel"]
        for i in range(n)
        if records[i]["wilayah_id"] != "kep_seribu" and len(adj[i]) == 0
    ]
    print(f"Kelurahan daratan tanpa tetangga Queen sebelum fallback: {len(isolated_mainland)} -> {isolated_mainland}")

    # 2. Fallback k-NN (k=3) untuk kelurahan dengan 0 tetangga Queen
    kelurahan_queen = 0
    kelurahan_knn_fallback = 0
    tipe_bobot_list: list[str] = []
    for i in range(n):
        if len(adj[i]) > 0:
            kelurahan_queen += 1
            tipe_bobot_list.append("queen")
        else:
            kelurahan_knn_fallback += 1
            tipe_bobot_list.append("knn")
            order = np.argsort(dist_km[i])
            picked = 0
            for j in order:
                j_int = int(j)
                if j_int == i:
                    continue
                adj[i][j_int] = "k"
                picked += 1
                if picked >= KNN_FALLBACK:
                    break

    # Build compact output dictionary
    kel_out: dict[str, dict[str, Any]] = {}
    deg_list: list[int] = []
    per_kota_acc: dict[str, dict[str, Any]] = {}

    for i, rec in enumerate(records):
        nbrs = sorted(
            [(records[j]["kode_kel"], round(float(dist_km[i, j]), 2), t) for j, t in adj[i].items()],
            key=lambda x: (x[1], x[0]),
        )
        n_nbr = len(nbrs)
        deg_list.append(n_nbr)
        kel_out[rec["kode_kel"]] = {
            "lng": round(rec["lng"], 5),
            "lat": round(rec["lat"], 5),
            "jarak_scbd_km": rec["jarak_scbd_km"],
            "jarak_monas_km": rec["jarak_monas_km"],
            "luas_km2": rec["luas_km2"],
            "tipe_bobot": tipe_bobot_list[i],
            "n_tetangga": n_nbr,
            "tetangga": [[k, d, t] for k, d, t in nbrs],
        }

        wid = rec["wilayah_id"]
        if wid not in per_kota_acc:
            per_kota_acc[wid] = {
                "id": wid,
                "nama": rec["nama_kota"],
                "jumlah_kelurahan": 0,
                "sum_tetangga": 0,
                "sum_jarak_scbd": 0.0,
                "sum_luas": 0.0,
            }
        acc = per_kota_acc[wid]
        acc["jumlah_kelurahan"] += 1
        acc["sum_tetangga"] += n_nbr
        acc["sum_jarak_scbd"] += rec["jarak_scbd_km"]
        acc["sum_luas"] += rec["luas_km2"]

    kota_order = ["jkt_pusat", "jkt_selatan", "jkt_barat", "jkt_timur", "jkt_utara", "kep_seribu"]
    per_kota = []
    for wid in kota_order:
        if wid not in per_kota_acc:
            continue
        acc = per_kota_acc[wid]
        cnt = acc["jumlah_kelurahan"]
        per_kota.append({
            "id": acc["id"],
            "nama": acc["nama"],
            "jumlah_kelurahan": cnt,
            "rata_tetangga": round(acc["sum_tetangga"] / cnt, 2),
            "rata_jarak_scbd_km": round(acc["sum_jarak_scbd"] / cnt, 2),
            "rata_luas_km2": round(acc["sum_luas"] / cnt, 2),
        })

    scbd_dists = [r["jarak_scbd_km"] for r in records]
    out_obj = {
        "metadata": {
            "sumber": "Diturunkan langsung dari batas 267 kelurahan cahyadsn/wilayah_boundaries (MIT)",
            "url": "https://github.com/cahyadsn/wilayah_boundaries",
            "lisensi": "MIT License",
            "tanggal_pengambilan": dt.date.today().isoformat(),
            "periode": "Pemutakhiran batas 2025–2026",
            "cakupan_wilayah": "267 kelurahan Provinsi DKI Jakarta",
            "metode_bobot": "Queen contiguity (toleransi ~60 m) + fallback k-NN (k=3) untuk pulau Kepulauan Seribu; baris-ternormalisasi (row-standardized W)",
            "titik_referensi_cbd": {
                "scbd": [SCBD[0], SCBD[1]],
                "monas": [MONAS[0], MONAS[1]],
            },
            "keterbatasan": "Tetangga Queen diturunkan dari poligon administratif 4 desimal; Kepulauan Seribu menggunakan fallback k-NN jarak Haversine karena dipisahkan perairan.",
        },
        "ringkasan_topologi": {
            "jumlah_kelurahan": n,
            "kelurahan_queen": kelurahan_queen,
            "kelurahan_knn_fallback": kelurahan_knn_fallback,
            "isolated_mainland_sebelum_fallback": len(isolated_mainland),
            "rata_rata_tetangga": round(float(np.mean(deg_list)), 2),
            "min_tetangga": int(min(deg_list)),
            "maks_tetangga": int(max(deg_list)),
            "median_jarak_scbd_km": round(float(np.median(scbd_dists)), 2),
            "per_kota": per_kota,
        },
        "kelurahan": kel_out,
    }

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(out_obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    kb = OUT_JSON.stat().st_size / 1024.0
    print(
        f"BERHASIL: {OUT_JSON} -> {n} kelurahan | Queen={kelurahan_queen}, k-NN fallback={kelurahan_knn_fallback} "
        f"| avg_deg={out_obj['ringkasan_topologi']['rata_rata_tetangga']} | min={min(deg_list)} max={max(deg_list)} ({kb:.1f} KB)"
    )


if __name__ == "__main__":
    main()
