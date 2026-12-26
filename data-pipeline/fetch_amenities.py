#!/usr/bin/env python3
"""Ambil fasilitas publik Jakarta (RS, Mal, Universitas/Kampus, Sekolah) dari OpenStreetMap
(Overpass API, ODbL 1.0, exact tags tanpa regex) lalu hitung jarak Haversine, kepadatan lokal,
dan skor fasilitas 0-100 untuk seluruh 267 kelurahan DKI Jakarta.
"""

from __future__ import annotations

import datetime as dt
import json
import math
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
GEO_PATH = ROOT / "docs" / "data" / "kelurahan_jakarta.geojson"
OUT_PATH = ROOT / "docs" / "data" / "amenities_jakarta.json"

QUERY = (
    "[out:json][timeout:25];("
    'nwr["amenity"="hospital"](-6.38,106.68,-6.08,106.98);'
    'nwr["shop"="mall"](-6.38,106.68,-6.08,106.98);'
    'nwr["amenity"="university"](-6.38,106.68,-6.08,106.98);'
    'node["amenity"="school"](-6.38,106.68,-6.08,106.98);'
    'way["amenity"="school"](-6.38,106.68,-6.08,106.98);'
    ");out center tags;"
)

OVERPASS_MIRRORS = [
    "https://overpass.openstreetmap.fr/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]

EARTH_RADIUS_KM = 6371.0088


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = math.pi / 180.0
    p1, p2 = lat1 * r, lat2 * r
    dp, dl = (lat2 - lat1) * r, (lng2 - lng1) * r
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2.0 * EARTH_RADIUS_KM * math.asin(min(1.0, math.sqrt(a)))


def fetch_overpass(query: str) -> tuple[dict[str, Any], str]:
    qs = urllib.parse.urlencode({"data": query})
    last_err: Exception | None = None
    for base in OVERPASS_MIRRORS:
        try:
            req = urllib.request.Request(f"{base}?{qs}", headers={"User-Agent": "curl/8.4.0"})
            with urllib.request.urlopen(req, timeout=30) as r:
                raw = r.read().decode("utf-8", errors="replace")
                if raw.lstrip().startswith("{"):
                    return json.loads(raw), base
        except Exception as e:
            last_err = e
            print("Mirror gagal:", base, e)
    raise RuntimeError(f"Semua mirror Overpass gagal: {last_err}")


def dedupe_items(items: list[dict[str, Any]], radius_km: float) -> list[dict[str, Any]]:
    by_name: dict[str, list[list[dict[str, Any]]]] = {}
    unnamed: list[dict[str, Any]] = []
    for it in items:
        nm = (it.get("n") or "").strip()
        if not nm:
            unnamed.append(it)
            continue
        key = nm.lower()
        groups = by_name.setdefault(key, [])
        placed = False
        for grp in groups:
            if haversine_km(grp[0]["lat"], grp[0]["lng"], it["lat"], it["lng"]) <= radius_km:
                grp.append(it)
                placed = True
                break
        if not placed:
            groups.append([it])

    out: list[dict[str, Any]] = []
    for groups in by_name.values():
        for grp in groups:
            avg_lat = sum(x["lat"] for x in grp) / len(grp)
            avg_lng = sum(x["lng"] for x in grp) / len(grp)
            out.append({"n": grp[0]["n"], "lat": avg_lat, "lng": avg_lng})
    for it in unnamed:
        out.append({"n": None, "lat": it["lat"], "lng": it["lng"]})
    return out


def main() -> None:
    payload, used_url = fetch_overpass(QUERY)
    raw_by_cat: dict[str, list[dict[str, Any]]] = {
        "hospital": [],
        "mall": [],
        "university": [],
        "school": [],
    }
    for el in payload.get("elements", []):
        tags = el.get("tags") or {}
        cat = None
        if tags.get("amenity") == "hospital":
            cat = "hospital"
        elif tags.get("shop") == "mall":
            cat = "mall"
        elif tags.get("amenity") == "university":
            cat = "university"
        elif tags.get("amenity") == "school":
            cat = "school"
        if not cat:
            continue
        if el.get("type") == "node":
            lat, lng = float(el["lat"]), float(el["lon"])
        elif "center" in el:
            lat, lng = float(el["center"]["lat"]), float(el["center"]["lon"])
        else:
            continue
        nm = (tags.get("name") or "").strip() or None
        raw_by_cat[cat].append({"n": nm, "lat": lat, "lng": lng})

    hospitals = dedupe_items(raw_by_cat["hospital"], radius_km=0.25)
    malls = dedupe_items(raw_by_cat["mall"], radius_km=0.25)
    universities = dedupe_items(raw_by_cat["university"], radius_km=0.25)
    schools = dedupe_items(raw_by_cat["school"], radius_km=0.15)

    # Utamakan fasilitas bernama untuk RS & Mal terdekat
    hospitals_named = [x for x in hospitals if x["n"]]
    malls_named = [x for x in malls if x["n"]]
    if len(hospitals_named) < 100 or len(malls_named) < 50 or len(universities) < 50 or len(schools) < 1000:
        raise RuntimeError(
            f"Jumlah fasilitas terlalu sedikit: rs={len(hospitals_named)}, mal={len(malls_named)}, "
            f"kp={len(universities)}, sk={len(schools)}"
        )

    geo = json.loads(GEO_PATH.read_text(encoding="utf-8"))
    kel_out: dict[str, Any] = {}
    scores: list[int] = []

    for feat in geo["features"]:
        p = feat["properties"]
        kode = p["kode_kel"]
        if p["wilayah_id"] == "kep_seribu":
            kel_out[kode] = {
                "rs": None,
                "d_rs": None,
                "n_rs2": 0,
                "ml": None,
                "d_ml": None,
                "n_ml2": 0,
                "n_kp2": 0,
                "n_sk1": 0,
                "s": None,
            }
            continue

        klat, klng = float(p["lat"]), float(p["lng"])

        best_rs = (float("inf"), None)
        n_rs2 = 0
        for it in hospitals:
            d = haversine_km(klat, klng, it["lat"], it["lng"])
            if d <= 2.0:
                n_rs2 += 1
            if it["n"] and d < best_rs[0]:
                best_rs = (d, it["n"])

        best_ml = (float("inf"), None)
        n_ml2 = 0
        for it in malls:
            d = haversine_km(klat, klng, it["lat"], it["lng"])
            if d <= 2.0:
                n_ml2 += 1
            if it["n"] and d < best_ml[0]:
                best_ml = (d, it["n"])

        n_kp2 = sum(1 for it in universities if haversine_km(klat, klng, it["lat"], it["lng"]) <= 2.0)
        n_sk1 = sum(1 for it in schools if haversine_km(klat, klng, it["lat"], it["lng"]) <= 1.0)

        d_rs = round(best_rs[0], 2)
        d_ml = round(best_ml[0], 2)
        s_rs = 100.0 * math.exp(-d_rs / 2.0)
        s_ml = 100.0 * math.exp(-d_ml / 2.2)
        s_ed = min(100.0, 100.0 * (1.0 - math.exp(-(n_sk1 + 2 * n_kp2) / 6.0)))
        score = max(0, min(100, round(0.35 * s_rs + 0.35 * s_ml + 0.30 * s_ed)))
        scores.append(score)

        kel_out[kode] = {
            "rs": best_rs[1],
            "d_rs": d_rs,
            "n_rs2": n_rs2,
            "ml": best_ml[1],
            "d_ml": d_ml,
            "n_ml2": n_ml2,
            "n_kp2": n_kp2,
            "n_sk1": n_sk1,
            "s": score,
        }

    today = dt.date.today().isoformat()
    doc = {
        "metadata": {
            "sumber": "OpenStreetMap contributors (Overpass API) — Fasilitas Publik (RS, Mal, Kampus, Sekolah)",
            "url": used_url,
            "lisensi": "ODbL 1.0",
            "tanggal_pengambilan": today,
            "rincian_fasilitas": {
                "hospital": len(hospitals),
                "mall": len(malls),
                "university": len(universities),
                "school": len(schools),
            },
            "cakupan_wilayah": "261 kelurahan daratan DKI Jakarta; 6 kelurahan Kepulauan Seribu berstatus akses laut",
            "rumus_skor": "skor = round(0,35*100*exp(-d_rs/2,0) + 0,35*100*exp(-d_ml/2,2) + 0,30*min(100, 100*(1-exp(-(n_sk1+2*n_kp2)/6,0))))",
            "median_skor": sorted(scores)[len(scores) // 2],
            "keterbatasan": "Jarak dihitung lurus (Haversine) dari sentroid kelurahan ke titik fasilitas OSM (deduplikasi 250 m RS/Mal/Kampus, 150 m Sekolah). Kelengkapan label bergantung kontributor OSM.",
        },
        "kelurahan": kel_out,
    }

    text = json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
    OUT_PATH.write_text(text, encoding="utf-8")
    print(
        f"OK: {doc['metadata']['rincian_fasilitas']}, {len(kel_out)} kelurahan, "
        f"median_skor={doc['metadata']['median_skor']}, size={len(text.encode('utf-8'))/1024:.1f} KB"
    )
    for sid in ("31.71.01.1001", "31.74.07.1006", "31.74.02.1008", "31.01.01.1001"):
        print(" ", sid, kel_out.get(sid))


if __name__ == "__main__":
    main()
