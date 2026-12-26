#!/usr/bin/env python3
"""Gabungkan data resmi tingkat kelurahan (NJOP 2026, banjir, kepadatan 2019) menjadi
docs/data/official_context_jakarta.json, lalu kelompokkan 261 kelurahan daratan dengan K-Means.

Masukan (sudah diringkas per kelurahan, kode Kepmendagri):
- raw/njop/njop_kelurahan_2026.csv        : Lampiran Keputusan Gubernur DKI Jakarta No. 27 Tahun 2026
- raw/satudata/banjir_bulanan_kelurahan.csv : Satu Data Jakarta, Jan-Sep 2025 dan Jan-Mar 2026
- raw/satudata/kepadatan_kelurahan_2019.csv : Satu Data Jakarta, 2019

Butuh: numpy, scikit-learn. Jalankan setelah fetch_transit_stations.py dan build_spatial_weights.py.
"""

from __future__ import annotations

import csv
import json
import math
from pathlib import Path

import numpy as np
from sklearn.cluster import AgglomerativeClustering, KMeans
from sklearn.metrics import adjusted_rand_score, silhouette_score

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data-pipeline" / "raw"
DATA = ROOT / "docs" / "data"
OUT_PATH = DATA / "official_context_jakarta.json"

SEED = 2026
N_BOOT = 100
K_RANGE = range(2, 9)
K_TERPILIH = 4
FITUR = ["nilai_tanah", "keragaman", "kepadatan", "banjir", "jarak_stasiun"]
# Luas sumber berbeda lebih dari 5 kali lipat dari luas poligon (salah skala): kepadatan dihitung ulang.
BATAS_RASIO_LUAS = 5.0


def read_csv(path: Path) -> dict[str, dict[str, str]]:
    with path.open(encoding="utf-8", newline="") as f:
        return {row["kode_kel"]: row for row in csv.DictReader(f)}


def main() -> None:
    njop = read_csv(RAW / "njop" / "njop_kelurahan_2026.csv")
    banjir = read_csv(RAW / "satudata" / "banjir_bulanan_kelurahan.csv")
    padat = read_csv(RAW / "satudata" / "kepadatan_kelurahan_2019.csv")
    bobot = json.loads((DATA / "spatial_weights_jakarta.json").read_text(encoding="utf-8"))["kelurahan"]
    transit = json.loads((DATA / "transit_accessibility.json").read_text(encoding="utf-8"))["kelurahan"]
    if not (set(njop) == set(banjir) == set(padat) == set(bobot) and len(njop) == 267):
        raise SystemExit("Kode kelurahan antar sumber tidak cocok (harus tepat 267).")

    bulan = [c for c in next(iter(banjir.values())) if c[:2] == "20"]
    kel: dict[str, dict] = {}
    dikoreksi: list[str] = []
    for kode in sorted(njop):
        n, b, p = njop[kode], banjir[kode], padat[kode]
        luas, luas_peta = float(p["luas_km2"]), float(bobot[kode]["luas_km2"])
        kepadatan = float(p["kepadatan_jiwa_per_km2"])
        daratan = not kode.startswith("31.01")
        koreksi = daratan and max(luas / luas_peta, luas_peta / luas) > BATAS_RASIO_LUAS
        if koreksi:
            kepadatan = kepadatan * luas / luas_peta
            dikoreksi.append(n["kelurahan"])
        kel[kode] = {
            "nj": [int(n[f"njop_{s}_idr_m2"]) for s in ("min", "q1", "median", "q3", "maks")],
            "nz": int(n["jumlah_znt"]),
            "pd": round(kepadatan),
            "pk": int(koreksi),
            "bj": [int(b[m]) for m in bulan],
            "rw": int(b["rw_terdampak_maks"]),
            "k": None,
        }

    kode_darat = [k for k in kel if not k.startswith("31.01")]
    x = np.array([
        [
            math.log(kel[k]["nj"][2]),
            math.log(kel[k]["nj"][3] / kel[k]["nj"][1]),
            math.log(kel[k]["pd"]),
            math.log1p(sum(kel[k]["bj"])),
            float(transit[k]["d"]),
        ]
        for k in kode_darat
    ])
    z = (x - x.mean(0)) / x.std(0)

    rng = np.random.default_rng(SEED)
    uji = []
    for k in K_RANGE:
        km = KMeans(k, n_init=50, random_state=SEED).fit(z)
        ari = []
        for b in range(N_BOOT):
            idx = rng.choice(len(z), len(z))
            ari.append(adjusted_rand_score(km.labels_, KMeans(k, n_init=5, random_state=b).fit(z[idx]).predict(z)))
        ward = AgglomerativeClustering(k).fit_predict(z)
        uji.append({
            "k": k,
            "silhouette": round(float(silhouette_score(z, km.labels_)), 3),
            "stabilitas": round(float(np.median(ari)), 3),
            "ari_ward": round(float(adjusted_rand_score(km.labels_, ward)), 3),
        })
        print(uji[-1], "anggota", np.bincount(km.labels_).tolist())

    label = KMeans(K_TERPILIH, n_init=50, random_state=SEED).fit_predict(z)
    pusat = np.array([z[label == c].mean(0) for c in range(K_TERPILIH)])
    # Nama klaster mengikuti ciri terkuatnya, bukan nomor acak K-Means.
    tinggi, banjir_c, jauh = (int(pusat[:, i].argmax()) for i in (0, 3, 4))
    sisa = ({*range(K_TERPILIH)} - {tinggi, banjir_c, jauh})
    if len(sisa) != 1:
        raise SystemExit("Ciri klaster tumpang tindih, periksa ulang penamaan klaster.")
    urutan = [tinggi, sisa.pop(), banjir_c, jauh]
    for k, c in zip(kode_darat, label):
        kel[k]["k"] = urutan.index(int(c))

    out = {
        "metadata": {
            "sumber": [
                "NJOP bumi 2026: Lampiran Keputusan Gubernur DKI Jakarta No. 27 Tahun 2026 (244.686 baris jalan/blok)",
                "Kejadian banjir per kelurahan: Satu Data Jakarta",
                "Kepadatan penduduk per kelurahan 2019: Satu Data Jakarta",
            ],
            "url_njop": "https://dpp.jakarta.go.id/peraturan-perpajakan",
            "url_satudata": "https://satudata.jakarta.go.id",
            "lisensi": "Publikasi resmi Pemprov DKI Jakarta (penggunaan informasi dengan atribusi)",
            "tanggal_pengambilan": "2026-12-26",
            "periode": "NJOP 2026; banjir Jan-Sep 2025 dan Jan-Mar 2026; kepadatan 2019",
            "cakupan_wilayah": "267 kelurahan Provinsi DKI Jakarta (klaster: 261 kelurahan daratan)",
            "keterbatasan": (
                "NJOP adalah nilai pajak, bukan harga pasar; median memberi bobot sama untuk tiap baris jalan/blok. "
                "Banjir menghitung kejadian tercatat, bukan tinggi air, dan Okt-Des 2025 tidak tersedia."
            ),
            "kepadatan_dikoreksi": dikoreksi,
            "bulan_banjir": bulan,
        },
        "klaster": {
            "metode": "K-Means pada 5 ukuran terstandar",
            "fitur": FITUR,
            "k": K_TERPILIH,
            "uji_k": uji,
            "label": ["Nilai tanah tinggi", "Umumnya padat", "Ada catatan banjir", "Jauh dari stasiun"],
            "jumlah": [sum(1 for k in kode_darat if kel[k]["k"] == c) for c in range(K_TERPILIH)],
            "profil_z": [[round(float(v), 2) for v in pusat[c]] for c in urutan],
        },
        "kelurahan": kel,
    }
    OUT_PATH.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print("BERHASIL:", OUT_PATH.name, f"{OUT_PATH.stat().st_size / 1024:.1f} KB", out["klaster"]["jumlah"], out["klaster"]["profil_z"], dikoreksi)


if __name__ == "__main__":
    main()
