#!/usr/bin/env python3
"""Coba beberapa mirror Overpass untuk jalur MRT/LRT & tol/arteri Jakarta (ODbL)."""

from __future__ import annotations

import datetime as dt
import json
import math
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
OUT_PATH = ROOT / "docs" / "data" / "jakarta_context_lines.geojson"

QUERY = (
    "[out:json][timeout:25];("
    'way["railway"="subway"](-6.38,106.68,-6.07,106.98);'
    'way["railway"="light_rail"](-6.38,106.68,-6.07,106.98);'
    'way["highway"="motorway"](-6.38,106.68,-6.07,106.98);'
    ");out geom;"
)

MIRRORS = [
    ("https://overpass.openstreetmap.fr/api/interpreter", "GET"),
    ("https://overpass.private.coffee/api/interpreter", "GET"),
    ("https://maps.mail.ru/osm/tools/overpass/api/interpreter", "GET"),
    ("https://overpass.kumi.systems/api/interpreter", "POST"),
]


def perp(pt: list[float], a: list[float], b: list[float]) -> float:
    dx, dy = b[0] - a[0], b[1] - a[1]
    if dx == 0 and dy == 0:
        return math.hypot(pt[0] - a[0], pt[1] - a[1])
    t = max(0.0, min(1.0, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / (dx * dx + dy * dy)))
    return math.hypot(pt[0] - (a[0] + t * dx), pt[1] - (a[1] + t * dy))


def dp(pts: list[list[float]], tol: float) -> list[list[float]]:
    if len(pts) <= 2:
        return pts
    md, idx = -1.0, 0
    for i in range(1, len(pts) - 1):
        d = perp(pts[i], pts[0], pts[-1])
        if d > md:
            md, idx = d, i
    if md > tol:
        return dp(pts[: idx + 1], tol)[:-1] + dp(pts[idx:], tol)
    return [pts[0], pts[-1]]


def fetch() -> tuple[dict[str, Any] | None, str]:
    qs = urllib.parse.urlencode({"data": QUERY})
    for base, method in MIRRORS:
        try:
            if method == "GET":
                req = urllib.request.Request(f"{base}?{qs}", headers={"User-Agent": "curl/8.4.0"})
            else:
                req = urllib.request.Request(base, data=qs.encode("utf-8"), headers={"User-Agent": "curl/8.4.0"})
            with urllib.request.urlopen(req, timeout=22) as r:
                raw = r.read().decode("utf-8", errors="replace")
                if raw.lstrip().startswith("{"):
                    return json.loads(raw), base
                print("Non-JSON:", base, raw[:120])
        except Exception as e:
            print("FAIL:", base, e)
    return None, ""


def main() -> None:
    payload, used = fetch()
    today = dt.date.today().isoformat()
    if not payload:
        print("All Overpass mirrors failed; keeping empty GeoJSON.")
        return

    feats: list[dict[str, Any]] = []
    seen = set()
    for el in payload.get("elements", []):
        if el.get("type") != "way":
            continue
        geom = el.get("geometry") or []
        if len(geom) < 2:
            continue
        tags = el.get("tags") or {}
        if tags.get("railway") in ("subway", "light_rail"):
            k, tol = "t", 0.0004
        elif tags.get("highway") == "motorway":
            k, tol = "a", 0.0009
        else:
            continue
        raw_pts = [[float(p["lon"]), float(p["lat"])] for p in geom]
        simp = dp(raw_pts, tol)
        pts = []
        for lng, lat in simp:
            p = [round(lng, 4), round(lat, 4)]
            if not pts or pts[-1] != p:
                pts.append(p)
        if len(pts) < 2:
            continue
        sig = (k, tuple(pts[0]), tuple(pts[-1]), len(pts))
        if sig in seen:
            continue
        seen.add(sig)
        feats.append({"type": "Feature", "properties": {"k": k}, "geometry": {"type": "LineString", "coordinates": pts}})

    def pack(fs: list[dict[str, Any]]) -> str:
        return json.dumps({
            "type": "FeatureCollection",
            "metadata": {
                "sumber": "OpenStreetMap contributors (Overpass API)",
                "url": used,
                "lisensi": "ODbL 1.0",
                "tanggal_pengambilan": today,
                "status": "tersedia",
                "cakupan_wilayah": "DKI Jakarta daratan (MRT/LRT & jaringan tol/arteri utama)",
                "keterbatasan": "Disederhanakan (Douglas-Peucker) untuk konteks visual ringan.",
            },
            "features": fs,
        }, ensure_ascii=False, separators=(",", ":"))

    text = pack(feats)
    if len(text.encode("utf-8")) > 44 * 1024:
        tr = [f for f in feats if f["properties"]["k"] == "t"]
        ar = sorted([f for f in feats if f["properties"]["k"] == "a"], key=lambda f: len(f["geometry"]["coordinates"]), reverse=True)
        kept = list(tr)
        for f in ar:
            if len(f["geometry"]["coordinates"]) >= 3:
                kept.append(f)
                if len(pack(kept).encode("utf-8")) > 43 * 1024:
                    kept.pop()
                    break
        feats = kept
        text = pack(feats)

    OUT_PATH.write_text(text, encoding="utf-8")
    nt = sum(1 for f in feats if f["properties"]["k"] == "t")
    na = sum(1 for f in feats if f["properties"]["k"] == "a")
    print(f"BERHASIL: transit={nt}, artery={na}, size={len(text.encode('utf-8'))/1024:.1f} KB via {used}")


if __name__ == "__main__":
    main()
