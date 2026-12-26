#!/usr/bin/env python3
"""Ambil stasiun MRT, LRT, dan KRL Jabodetabek serta halte TransJakarta dari OpenStreetMap
(Overpass API, ODbL 1.0) lalu hitung jarak Haversine & skor aksesibilitas transit gabungan
untuk seluruh 267 kelurahan DKI Jakarta.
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
OUT_PATH = ROOT / "docs" / "data" / "transit_accessibility.json"

QUERY = (
    "[out:json][timeout:30];("
    'node["railway"="station"](-6.42,106.64,-6.07,107.02);'
    'way["railway"="station"](-6.42,106.64,-6.07,107.02);'
    ");out center tags;"
)

TJ_QUERY = (
    "[out:json][timeout:25];("
    'node["network"="Transjakarta"](-6.38,106.68,-6.08,106.98);'
    'node["operator"="Transjakarta"](-6.38,106.68,-6.08,106.98);'
    'node["network"="TransJakarta"](-6.38,106.68,-6.08,106.98);'
    ");out body;"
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


def classify_mode(tags: dict[str, str]) -> str | None:
    name = (tags.get("name") or "").strip()
    if not name:
        return None
    low = name.lower()
    net = (tags.get("network") or "").lower()
    op = (tags.get("operator") or "").lower()
    st = (tags.get("station") or "").lower()
    # Skip high-speed intercity Whoosh/freight depots
    if "whoosh" in net or "kcic" in op or "halim" == low and "whoosh" in net:
        return None
    if st == "subway" or "mrt" in net or "mrt" in op or "mrt" in low:
        return "MRT"
    if st == "light_rail" or "lrt" in net or "lrt" in op or "lrt" in low:
        return "LRT"
    if "commuter" in net or "commuter" in op or "krl" in net or tags.get("railway") == "station":
        return "KRL"
    return None


def fetch_overpass(query: str) -> tuple[dict[str, Any], str]:
    qs = urllib.parse.urlencode({"data": query})
    last_err: Exception | None = None
    for base in OVERPASS_MIRRORS:
        try:
            req = urllib.request.Request(f"{base}?{qs}", headers={"User-Agent": "curl/8.4.0"})
            with urllib.request.urlopen(req, timeout=28) as r:
                raw = r.read().decode("utf-8", errors="replace")
                if raw.lstrip().startswith("{"):
                    return json.loads(raw), base
        except Exception as e:
            last_err = e
            print("Mirror gagal:", base, e)
    raise RuntimeError(f"Semua mirror Overpass gagal: {last_err}")


def dedupe_stations(raw_stations: list[dict[str, Any]]) -> list[dict[str, Any]]:
    groups: list[list[dict[str, Any]]] = []
    for st in raw_stations:
        key_name = st["n"].lower().replace("stasiun ", "").strip()
        placed = False
        for grp in groups:
            g0 = grp[0]
            g_name = g0["n"].lower().replace("stasiun ", "").strip()
            if g0["m"] == st["m"] and g_name == key_name and haversine_km(g0["lat"], g0["lng"], st["lat"], st["lng"]) <= 0.45:
                grp.append(st)
                placed = True
                break
        if not placed:
            groups.append([st])

    out = []
    for grp in groups:
        avg_lat = sum(x["lat"] for x in grp) / len(grp)
        avg_lng = sum(x["lng"] for x in grp) / len(grp)
        out.append({
            "n": grp[0]["n"],
            "m": grp[0]["m"],
            "lat": round(avg_lat, 5),
            "lng": round(avg_lng, 5),
        })
    out.sort(key=lambda x: (x["m"], x["n"]))
    return out


def dedupe_tj_stops(raw_stops: list[dict[str, Any]], radius_km: float = 0.25) -> list[dict[str, Any]]:
    # Indeks bucket sederhana berdasarkan grid ~0.005 deg & nama lowercase agar deduplikasi cepat
    by_name: dict[str, list[list[dict[str, Any]]]] = {}
    for st in raw_stops:
        key = st["n"].lower().strip()
        groups = by_name.setdefault(key, [])
        placed = False
        for grp in groups:
            g0 = grp[0]
            if haversine_km(g0["lat"], g0["lng"], st["lat"], st["lng"]) <= radius_km:
                grp.append(st)
                placed = True
                break
        if not placed:
            groups.append([st])

    out: list[dict[str, Any]] = []
    for groups in by_name.values():
        for grp in groups:
            avg_lat = sum(x["lat"] for x in grp) / len(grp)
            avg_lng = sum(x["lng"] for x in grp) / len(grp)
            out.append({
                "n": grp[0]["n"],
                "lat": avg_lat,
                "lng": avg_lng,
            })
    return out


def main() -> None:
    payload, used_url = fetch_overpass(QUERY)
    raw_stations: list[dict[str, Any]] = []
    for el in payload.get("elements", []):
        tags = el.get("tags") or {}
        mode = classify_mode(tags)
        if not mode:
            continue
        if el.get("type") == "node":
            lat, lng = float(el["lat"]), float(el["lon"])
        elif "center" in el:
            lat, lng = float(el["center"]["lat"]), float(el["center"]["lon"])
        else:
            continue
        clean_name = tags["name"].strip()
        for prefix in ("Stasiun ", "MRT ", "LRT "):
            if clean_name.startswith(prefix) and len(clean_name) > len(prefix) + 2:
                if prefix == "Stasiun ":
                    clean_name = clean_name[len(prefix):].strip()
        raw_stations.append({"n": clean_name, "m": mode, "lat": lat, "lng": lng})

    stations = dedupe_stations(raw_stations)
    if len(stations) < 50:
        raise RuntimeError(f"Jumlah stasiun terlalu sedikit ({len(stations)})")

    tj_payload, tj_url = fetch_overpass(TJ_QUERY)
    raw_tj: list[dict[str, Any]] = []
    for el in tj_payload.get("elements", []):
        if el.get("type") != "node":
            continue
        tags = el.get("tags") or {}
        name = (tags.get("name") or "").strip()
        if not name:
            continue
        for prefix in ("Halte Transjakarta ", "Halte TransJakarta ", "Halte TJ ", "Halte "):
            if name.startswith(prefix) and len(name) > len(prefix) + 2:
                name = name[len(prefix):].strip()
                break
        raw_tj.append({"n": name, "lat": float(el["lat"]), "lng": float(el["lon"])})

    tj_stops = dedupe_tj_stops(raw_tj, radius_km=0.25)
    if len(tj_stops) < 100:
        raise RuntimeError(f"Jumlah halte TransJakarta terdeduplikasi terlalu sedikit ({len(tj_stops)})")

    by_mode = {"MRT": [], "LRT": [], "KRL": []}
    for st in stations:
        by_mode[st["m"]].append(st)

    geo = json.loads(GEO_PATH.read_text(encoding="utf-8"))
    kel_out: dict[str, Any] = {}
    scores: list[int] = []
    dists_all: list[float] = []
    dists_tj_all: list[float] = []

    for feat in geo["features"]:
        p = feat["properties"]
        kode = p["kode_kel"]
        if p["wilayah_id"] == "kep_seribu":
            kel_out[kode] = {
                "st": None,
                "m": None,
                "d": None,
                "d_mrt": None,
                "d_lrt": None,
                "d_krl": None,
                "n2km": 0,
                "tj": None,
                "d_tj": None,
                "ntj1": 0,
                "s": None,
            }
            continue

        klat, klng = float(p["lat"]), float(p["lng"])
        best_overall = (float("inf"), None, None)
        mode_min = {}
        n_2km = 0
        for st in stations:
            d = haversine_km(klat, klng, st["lat"], st["lng"])
            if d <= 2.0:
                n_2km += 1
            if d < best_overall[0]:
                best_overall = (d, st["n"], st["m"])
            prev = mode_min.get(st["m"])
            if prev is None or d < prev:
                mode_min[st["m"]] = d

        best_tj = (float("inf"), None)
        n_tj_1km = 0
        for tj in tj_stops:
            dtj = haversine_km(klat, klng, tj["lat"], tj["lng"])
            if dtj <= 1.0:
                n_tj_1km += 1
            if dtj < best_tj[0]:
                best_tj = (dtj, tj["n"])

        d_best = round(best_overall[0], 2)
        d_tj_best = round(best_tj[0], 2)
        s_rel = 100.0 * math.exp(-d_best / 2.2)
        s_tj = 100.0 * math.exp(-d_tj_best / 0.85)
        score = max(0, min(100, round(0.70 * s_rel + 0.30 * s_tj)))

        scores.append(score)
        dists_all.append(d_best)
        dists_tj_all.append(d_tj_best)
        kel_out[kode] = {
            "st": best_overall[1],
            "m": best_overall[2],
            "d": d_best,
            "d_mrt": round(mode_min["MRT"], 2) if "MRT" in mode_min else None,
            "d_lrt": round(mode_min["LRT"], 2) if "LRT" in mode_min else None,
            "d_krl": round(mode_min["KRL"], 2) if "KRL" in mode_min else None,
            "n2km": n_2km,
            "tj": best_tj[1],
            "d_tj": d_tj_best,
            "ntj1": n_tj_1km,
            "s": score,
        }

    today = dt.date.today().isoformat()
    doc = {
        "metadata": {
            "sumber": "OpenStreetMap contributors (Overpass API) — Stasiun MRT/LRT/KRL & Halte TransJakarta",
            "url": used_url,
            "url_transjakarta": tj_url,
            "lisensi": "ODbL 1.0",
            "tanggal_pengambilan": today,
            "jumlah_stasiun": len(stations),
            "rincian_moda": {k: len(v) for k, v in by_mode.items()},
            "jumlah_halte_transjakarta": len(tj_stops),
            "jumlah_node_transjakarta_mentah": len(raw_tj),
            "cakupan_wilayah": "261 kelurahan daratan DKI Jakarta (bbox stasiun rel Jabodetabek & halte TransJakarta DKI); 6 kelurahan Kepulauan Seribu berstatus akses laut",
            "rumus_skor": "skor = round(0,70 * 100 * exp(-d_rel_km / 2,2) + 0,30 * 100 * exp(-d_tj_km / 0,85)) pada rentang 0–100 (70% stasiun rel + 30% halte TransJakarta)",
            "rata_rata_jarak_km": round(sum(dists_all) / len(dists_all), 2),
            "rata_rata_jarak_tj_km": round(sum(dists_tj_all) / len(dists_tj_all), 2),
            "median_skor": sorted(scores)[len(scores) // 2],
            "keterbatasan": "Jarak dihitung lurus (Haversine) dari sentroid poligon kelurahan ke titik stasiun rel & halte TransJakarta OSM (deduplikasi peron 250 m); belum memperhitungkan waktu tempuh jalan kaki atau membedakan koridor BRT utama vs pengumpan.",
        },
        "stations": stations,
        "kelurahan": kel_out,
    }

    text = json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
    OUT_PATH.write_text(text, encoding="utf-8")
    print(
        f"OK: {len(stations)} stasiun ({doc['metadata']['rincian_moda']}), "
        f"{len(tj_stops)} halte TJ (dari {len(raw_tj)} node mentah), "
        f"{len(kel_out)} kelurahan, size={len(text.encode('utf-8'))/1024:.1f} KB"
    )
    for sample_id in ("31.71.01.1001", "31.71.06.1005", "31.71.07.1001", "31.74.02.1002", "31.01.01.1001"):
        print(" ", sample_id, kel_out.get(sample_id))


if __name__ == "__main__":
    main()
