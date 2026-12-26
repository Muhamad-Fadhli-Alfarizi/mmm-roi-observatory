/**
 * Panel wilayah: ringkasan Jakarta (atau satu kota) dan profil satu kelurahan.
 * Yang paling penting tampil langsung; rinciannya ada di bagian yang bisa dibuka.
 */

import { iconSvg } from './icons.js';
import { KLASTER_COLORS, totalBanjir } from './jakarta-map.js';
import { LAPISAN, LAPISAN_KATEGORI, KOTA, LISA_NAMA, LISA_WARNA, median, persentil } from './layers.js';
import { kategoriLapisan } from './strip.js';
import { renderSparklineSvg, renderIhprChartSvg } from './charts.js';
import { fmtInt, fmtNum, fmtPct, fmtRpM2, formatMetricValue } from './ui.js';

/** Foto pembuka panel sebelum ada kelurahan yang dipilih: Dukuh Atas, Setia Budi. */
const FOTO_PEMBUKA = '31.74.02.1001';
const NAMA_BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Bagian yang sedang dibuka diingat, jadi tetap terbuka saat pindah kelurahan. */
const terbuka = new Set();
let urutan = 'tinggi';

const tanpaM2 = (v) => fmtRpM2(v).replace('/m²', '');
const jt = (v) => fmtNum(v / 1e6, 1);
const kotaSingkat = (nm) => nm.replace('Jakarta ', 'Jak');

function lipat(kunci, judul, ringkas, isi) {
  return `<details class="lipat" data-lipat="${kunci}"${terbuka.has(kunci) ? ' open' : ''}>
    <summary><span class="lipat-judul">${judul}</span><span class="lipat-ringkas">${ringkas}</span></summary>
    <div class="lipat-isi">${isi}</div>
  </details>`;
}

function ingatLipat(host) {
  for (const d of host.querySelectorAll('[data-lipat]')) {
    d.addEventListener('toggle', () => (d.open ? terbuka.add(d.dataset.lipat) : terbuka.delete(d.dataset.lipat)));
  }
}

function fotoHtml(foto, namaKel, prioritas = false) {
  if (!foto) return `<div class="foto foto-kosong"><span>Belum ada foto untuk ${namaKel}</span></div>`;
  const asal = foto.dari_kel ? `Foto dari ${foto.dari_kel}: ` : '';
  return `<figure class="foto" style="background:${foto.warna_dominan}">
    <img src="${foto.path}" alt="${foto.keterangan}" width="640" height="360" decoding="async"${prioritas ? ' fetchpriority="high"' : ''} />
    <figcaption>
      <span>${asal}${foto.keterangan}${foto.tahun ? `, ${foto.tahun}` : ''}</span>
      <a href="${foto.sumber_url}" target="_blank" rel="noopener noreferrer" title="Foto asli di Wikimedia Commons, dipotong dan diperkecil">Foto: ${foto.pembuat}, ${foto.lisensi}</a>
    </figcaption>
  </figure>`;
}

function pasangFoto(host, namaKel) {
  const img = host.querySelector('.foto img');
  if (!img) return;
  const siap = () => img.classList.add('is-siap');
  if (img.complete && img.naturalWidth) siap();
  else img.addEventListener('load', siap, { once: true });
  img.addEventListener('error', () => { img.closest('.foto').outerHTML = fotoHtml(null, namaKel); }, { once: true });
}

function cincin(nilai, label, judul) {
  const r = 26;
  const keliling = 2 * Math.PI * r;
  const ada = nilai !== null && nilai !== undefined;
  return `<div class="cincin" title="${judul}">
    <svg viewBox="0 0 64 64" role="img" aria-label="${label}: ${ada ? nilai : 'tidak ada data'}">
      <circle cx="32" cy="32" r="${r}" class="cincin-alas"/>
      ${ada ? `<circle cx="32" cy="32" r="${r}" class="cincin-isi" stroke-dasharray="${((nilai / 100) * keliling).toFixed(1)} ${keliling.toFixed(1)}" transform="rotate(-90 32 32)"/>` : ''}
      <text x="32" y="37" text-anchor="middle">${ada ? nilai : '–'}</text>
    </svg>
    <span>${label}</span>
  </div>`;
}

const fakta = (label, nilai, ket) => `<div class="fakta"><span class="fakta-label">${label}</span><strong>${nilai}</strong><span class="fakta-ket">${ket}</span></div>`;
const baris = (label, nilai, ket = '') => `<div class="rinci"><span>${label}</span><span><strong>${nilai}</strong>${ket ? ` ${ket}` : ''}</span></div>`;

const barisKel = (k, no, nilai, ket) => `<button type="button" class="rank-row" data-pick-kel="${k.kode_kel}">
    <span class="rank-idx">${no}</span>
    <span class="rank-name">${k.nama_kel}<span class="rank-sub">${ket}</span></span>
    <span class="rank-val">${nilai}</span>
  </button>`;

// ---------------------------------------------------------------- Ringkasan

/**
 * @param {object} c metric, kelurahan (semua), nilai(k), official, spatialAnalysis, activeKota, sorotan, foto,
 *   market, benchmarks, punyaSampel, screener { state, aktif, cocok }, stasiun, trMap, dan callback on*
 */
export function renderRingkasan(host, c) {
  if (c.stasiun?.station) {
    renderStasiun(host, c);
    return;
  }
  const kota = KOTA.find(([wid]) => wid === c.activeKota);
  const lingkup = c.kelurahan.filter((k) => (kota ? k.wilayah_id === kota[0] : true));
  const def = LAPISAN[c.metric];
  const scr = c.screener;

  const utama = scr.aktif ? hasilSaring(scr.cocok, c) : LAPISAN_KATEGORI.has(c.metric) ? daftarKategori(c, lingkup) : peringkat(c, lingkup, def);
  host.innerHTML = `
    ${fotoHtml(c.foto[FOTO_PEMBUKA], 'Jakarta', true)}
    <header class="judul">
      <h1>${kota ? `Jakarta ${kota[1]}` : 'Jakarta'}</h1>
      <p>${fmtInt(lingkup.length)} kelurahan. Klik peta atau cari nama untuk membuka profilnya.</p>
    </header>
    ${utama}
    ${lipat('saring', 'Cari lokasi yang cocok', scr.aktif ? `${scr.cocok.length} cocok` : '6 saringan', saringHtml(c))}
    ${lipat('pasar', 'Pasar properti', 'Data BI dan LPS', pasarHtml(c.market, c.benchmarks))}
    ${c.punyaSampel ? '' : lipat('sampel', 'Pakai data harga sendiri', 'Impor CSV', `
      <p class="ket">Harga per m², yield, pertumbuhan, dan ROI muncul sebagai lapisan peta setelah sampel dimuat.</p>
      <div class="tombol-baris">
        <button type="button" class="btn btn-lamp" data-aksi="data">Buka halaman impor</button>
        <button type="button" class="btn btn-ghost" data-aksi="demo" title="Memakai data simulasi berlabel DATA UJI">Coba data simulasi</button>
      </div>`)}`;

  pasangFoto(host, 'Jakarta');
  ingatLipat(host);
  renderIhprChartSvg(host.querySelector('#summary-ihpr-spark'), c.market.seri_jabodebek_banten, new Map(c.market.seri_nasional.map((r) => [r.periode, r.total])));
  for (const b of host.querySelectorAll('[data-urut]')) {
    b.addEventListener('click', () => {
      urutan = b.dataset.urut;
      renderRingkasan(host, c);
      host.querySelector(`[data-urut="${urutan}"]`)?.focus();
    });
  }
  for (const b of host.querySelectorAll('[data-pick-kel]')) b.addEventListener('click', () => c.onPilih(b.dataset.pickKel));
  for (const b of host.querySelectorAll('[data-sorot]')) {
    b.addEventListener('click', () => c.onSorot(b.dataset.sorot, c.kelurahan.filter((k) => String(c.nilai(k)) === b.dataset.sorot).map((k) => k.kode_kel)));
  }
  for (const s of host.querySelectorAll('[data-scr]')) s.addEventListener('change', () => c.onSaring(s.dataset.scr, s.value));
  for (const b of host.querySelectorAll('[data-aksi="reset"]')) b.addEventListener('click', c.onResetSaring);
  host.querySelector('[data-aksi="data"]')?.addEventListener('click', c.onData);
  host.querySelector('[data-aksi="demo"]')?.addEventListener('click', c.onDemo);
}

function peringkat(c, lingkup, def) {
  const urut = lingkup.map((k) => ({ k, v: c.nilai(k) })).filter((d) => d.v !== null && d.v !== undefined).sort((a, b) => b.v - a.v);
  if (!urut.length) return `<section class="blok"><p class="ket">Belum ada data ${def.nama.toLowerCase()} di sini.</p></section>`;
  const nol = c.metric === 'banjir' ? urut.filter((d) => d.v === 0).length : 0;
  const rendah = urutan === 'rendah';
  const lima = rendah ? urut.slice(-5).reverse() : urut.slice(0, 5);
  const ringkas = (v) => formatMetricValue(v, c.metric).replace(/^Skor |\/m²| jiwa\/km²| tempat| mdpl/g, '');
  return `<section class="blok">
    ${c.metric === 'banjir'
      ? `<div class="utama"><span>Pernah tercatat banjir</span><strong>${fmtInt(urut.length - nol)} dari ${fmtInt(urut.length)}</strong></div>`
      : `<div class="utama"><span>${def.nama}, nilai tengah</span><strong>${formatMetricValue(median(urut.map((d) => d.v)), c.metric)}</strong></div>`}
    <p class="ket">${def.ket}</p>
    <div class="seg seg-penuh" role="group" aria-label="Urutan peringkat">
      <button type="button" class="seg-btn${rendah ? '' : ' is-active'}" data-urut="tinggi" aria-pressed="${!rendah}">Tertinggi</button>
      <button type="button" class="seg-btn${rendah ? ' is-active' : ''}" data-urut="rendah" aria-pressed="${rendah}">Terendah</button>
    </div>
    ${rendah && nol > 5
      ? `<p class="ket ket-kotak"><strong>${fmtInt(nol)} kelurahan</strong> tidak punya catatan banjir pada bulan yang tersedia.</p>`
      : `<div class="rank-list">${lima.map((d, i) => barisKel(d.k, rendah ? urut.length - i : i + 1, ringkas(d.v), kotaSingkat(d.k.nama_kota))).join('')}</div>`}
  </section>`;
}

function daftarKategori(c, lingkup) {
  const isKl = c.metric === 'klaster';
  const ket = isKl ? LAPISAN.klaster.ket : `Pola ${c.spatialAnalysis?.basis === 'njop' ? 'NJOP' : 'harga'} dibanding kelurahan yang berbatasan.`;
  return `<section class="blok">
    <div class="utama"><span>${LAPISAN[c.metric].nama}</span></div>
    <p class="ket">${ket} Klik satu baris untuk menyorotnya di peta.</p>
    <div class="rank-list">${kategoriLapisan(c.metric, c.official).map(([key, nm, warna]) => {
      const n = lingkup.filter((k) => String(c.nilai(k)) === key).length;
      return `<button type="button" class="rank-row" data-sorot="${key}" aria-pressed="${c.sorotan === key}"${n ? '' : ' disabled'}>
        <i class="titik" style="background:${warna}"></i><span class="rank-name">${nm}</span><span class="rank-val">${n}</span></button>`;
    }).join('')}</div>
  </section>`;
}

function hasilSaring(cocok, c) {
  return `<section class="blok">
    <div class="utama"><span>Lokasi yang cocok</span><strong>${fmtInt(cocok.length)} kelurahan</strong></div>
    ${cocok.length ? `<p class="ket">${cocok.length > 10 ? 'Sepuluh teratas, d' : 'D'}iurutkan dari ${c.punyaSampel ? 'harga terendah' : 'skor transit dan fasilitas tertinggi'}. Angka di kanan: NJOP per m².</p>
      <div class="rank-list">${cocok.slice(0, 10).map((k, i) => barisKel(k, i + 1, k.resmi ? tanpaM2(k.resmi.nj[2]) : '–', kotaSingkat(k.nama_kota))).join('')}</div>`
      : '<p class="ket ket-kotak">Tidak ada kelurahan yang memenuhi semua saringan. Longgarkan salah satunya.</p>'}
    <button type="button" class="btn btn-ghost" data-aksi="reset">Hapus saringan</button>
  </section>`;
}

function saringHtml(c) {
  const s = c.screener.state;
  const pilih = (kunci, label, opsi) => `<div class="field"><label for="scr-${kunci}">${label}</label>
    <select id="scr-${kunci}" class="clean-select" data-scr="${kunci}">${opsi.map(([v, t]) => `<option value="${v}"${s[kunci] === v ? ' selected' : ''}>${t}</option>`).join('')}</select></div>`;
  return `<div class="form-grid">
    ${pilih('rail', 'Akses rel', [['', 'Semua'], ['mrt_1', '≤ 1 km MRT'], ['krl_1', '≤ 1 km KRL'], ['lrt_1', '≤ 1 km LRT'], ['tr_70', 'Skor transit ≥ 70']])}
    ${pilih('scbd', 'Jarak SCBD', [['', 'Semua'], ['3', '≤ 3 km'], ['5', '≤ 5 km'], ['10', '≤ 10 km']])}
    ${pilih('amenity', 'Fasilitas', [['', 'Semua'], ['rs_15', 'RS ≤ 1,5 km'], ['ml_15', 'Mal ≤ 1,5 km'], ['am_75', 'Skor fasilitas ≥ 75']])}
    ${pilih('kota', 'Kota', [['', 'Semua kota'], ...KOTA.map(([wid, nm]) => [wid, `Jakarta ${nm}`])])}
    ${pilih('maxNjopJt', 'NJOP per m²', [['', 'Semua'], ['5', '≤ Rp 5 jt'], ['10', '≤ Rp 10 jt'], ['20', '≤ Rp 20 jt']])}
    ${pilih('banjir', 'Banjir tercatat', [['', 'Semua'], ['0', 'Tanpa catatan'], ['2', '≤ 2 kejadian'], ['5', '≤ 5 kejadian']])}
    ${c.punyaSampel ? pilih('maxHargaJt', 'Harga per m²', [['', 'Semua'], ['15', '≤ Rp 15 jt'], ['25', '≤ Rp 25 jt'], ['40', '≤ Rp 40 jt']]) : ''}
  </div>`;
}

function pasarHtml(market, benchmarks) {
  const ex = market.ringkasan_eksekutif;
  const hist = market.statistik_historis.jabodebek_banten_2022_2026;
  const dep = benchmarks.acuan_suku_bunga.deposito_lps;
  return `
    ${baris('Harga rumah baru, Jabodebek-Banten', fmtPct(ex.ihpr_jabodebek_yoy_pct, 2, true), 'setahun')}
    ${baris('Rata-rata kenaikan 2022–2026', fmtPct(hist.cagr_total_pct, 2, true), 'per tahun')}
    ${baris('Penjualan rumah baru, 18 kota', fmtPct(ex.penjualan_primer_yoy_pct, 2, true), 'setahun')}
    ${baris('Bunga KPR nasional', fmtPct(ex.suku_bunga_kpr_bi_pct, 2))}
    ${baris('Deposito LPS', fmtPct(dep.nilai_pct, 2), `(${fmtPct(dep.nilai_bersih_pct, 2)} setelah pajak)`)}
    <p class="ket" style="margin-top:12px">Indeks harga rumah baru, 2018 = 100</p>
    <div class="svg-chart" id="summary-ihpr-spark"></div>
    <p class="ket">Survei Bank Indonesia triwulan II 2026 untuk rumah baru dari pengembang, bukan rumah bekas.</p>`;
}

function renderStasiun(host, c) {
  const { station: st, radiusKm: rad, matches: list = [] } = c.stasiun;
  const km = (v) => String(v).replace('.', ',');
  host.innerHTML = `
    <header class="judul judul-tutup">
      <div><h1>Stasiun ${st.n}</h1><p>${st.m}. ${list.length} titik tengah kelurahan dalam radius ${km(rad)} km.</p></div>
      <button type="button" class="icon-btn" data-aksi="tutup" aria-label="Tutup radius stasiun">${iconSvg('x', 16)}</button>
    </header>
    <section class="blok">
      <div class="seg seg-penuh" role="group" aria-label="Radius stasiun">${[1, 1.5, 2].map((r) => `<button type="button" class="seg-btn${Number(rad) === r ? ' is-active' : ''}" data-radius="${r}" aria-pressed="${Number(rad) === r}">${km(r)} km</button>`).join('')}</div>
      ${list.length
        ? `<div class="rank-list">${list.map((m, i) => barisKel(m.item, i + 1, m.item.resmi ? tanpaM2(m.item.resmi.nj[2]) : '–', `${fmtNum(m.distKm, 1)} km`)).join('')}</div><p class="ket">Angka di kanan: NJOP per m². Jarak garis lurus.</p>`
        : `<p class="ket ket-kotak">Tidak ada titik tengah kelurahan dalam radius ${km(rad)} km. Coba radius yang lebih besar.</p>`}
    </section>`;
  host.querySelector('[data-aksi="tutup"]').addEventListener('click', c.onTutupStasiun);
  for (const b of host.querySelectorAll('[data-radius]')) b.addEventListener('click', () => c.onRadius(Number(b.dataset.radius)));
  for (const b of host.querySelectorAll('[data-pick-kel]')) b.addEventListener('click', () => c.onPilih(b.dataset.pickKel));
}

// ---------------------------------------------------------------- Profil kelurahan

const posNjop = (v) => Math.min(100, Math.max(0, (Math.log(v / 5e5) / Math.log(440)) * 100));

function nilaiTanahHtml(item, medJkt) {
  const [min, q1, med, q3, maks] = item.resmi.nj;
  return `<div class="njop-strip" role="img" aria-label="NJOP per m² di ${item.nama_kel}: terendah ${fmtRpM2(min)}, tengah ${fmtRpM2(med)}, tertinggi ${fmtRpM2(maks)}">
      <i class="ns-line" style="left:${posNjop(min)}%;width:${posNjop(maks) - posNjop(min)}%"></i>
      <i class="ns-box" style="left:${posNjop(q1)}%;width:${Math.max(1, posNjop(q3) - posNjop(q1))}%"></i>
      <i class="ns-med" style="left:${posNjop(med)}%"></i>
      ${[1, 5, 20, 100].map((v) => `<span style="left:${posNjop(v * 1e6)}%">${v} jt</span>`).join('')}
    </div>
    ${baris('Terendah dan tertinggi', `${tanpaM2(min)} sampai ${jt(maks)} jt`)}
    ${baris('Separuh jalan dan blok ada di', q1 === q3 ? tanpaM2(q1) : `${tanpaM2(q1)} sampai ${jt(q3)} jt`)}
    ${baris('Nilai tengah Jakarta', tanpaM2(medJkt))}
    ${baris('Zona nilai tanah', fmtInt(item.resmi.nz))}
    <p class="ket">NJOP adalah nilai untuk pajak. Harga pasar biasanya berbeda.</p>`;
}

function banjirHtml(r, bulan) {
  const top = Math.max(4, ...r.bj);
  const kolom = bulan.map((b, i) => {
    const nm = NAMA_BLN[Number(b.slice(5)) - 1];
    return `<div class="fl-col${b === '2026-01' ? ' is-gap' : ''}" title="${nm} ${b.slice(0, 4)}: ${r.bj[i]} kejadian"><span class="fl-n">${r.bj[i] || ''}</span><i style="height:${r.bj[i] ? Math.max(4, (r.bj[i] / top) * 44) : 2}px"${r.bj[i] ? '' : ' class="is-nol"'}></i><span class="fl-m">${nm}</span></div>`;
  }).join('');
  return `<div class="fl-chart" role="img" aria-label="Kejadian banjir per bulan: ${bulan.map((b, i) => `${b} ${r.bj[i]}`).join(', ')}">${kolom}</div>
    ${totalBanjir(r) ? baris('Terbanyak dalam sebulan', `${r.rw} RW`, 'terdampak') : ''}
    <p class="ket">Data Oktober sampai Desember 2025 tidak tersedia. Yang dihitung kejadian, bukan tinggi air.</p>`;
}

function aksesHtml(tr, am, ling) {
  const jarak = (d) => `${fmtNum(d, 1)} km`;
  return `
    ${tr?.st ? baris('Stasiun', tr.st, `${tr.m}, ${jarak(tr.d)}`) : ''}
    ${tr?.tj ? baris('Halte Transjakarta', tr.tj, jarak(tr.d_tj)) : ''}
    ${am?.rs ? baris('Rumah sakit', String(am.rs).replace(/^RS\.?\s+/i, ''), jarak(am.d_rs)) : ''}
    ${am?.ml ? baris('Mal', am.ml, jarak(am.d_ml)) : ''}
    ${am?.n_sk1 !== undefined ? baris('Sekolah dalam 1 km', fmtInt(am.n_sk1)) : ''}
    ${ling?.bl !== null && ling?.bl !== undefined ? baris('Toko dan pasar dalam 1 km', fmtInt(ling.bl)) + baris('Tempat makan dalam 1 km', fmtInt(ling.mk)) : ''}
    <p class="ket">Jarak garis lurus dari titik tengah kelurahan. Jumlah mengikuti kelengkapan OpenStreetMap.</p>`;
}

/** @param {object} c item, foto, sw, lisa, tr, am, semuaDaratan (kelurahan), allKelMap, trMap, official, on* */
export function renderProfil(host, c) {
  const { item, tr, am, sw, lisa } = c;
  const r = item.resmi;
  const ling = item.ling;
  const laut = item.wilayah_id === 'kep_seribu';
  const adaHarga = Number(item.median_harga_m2_idr) > 0;
  const nj = r.nj[2];
  const pct = persentil(nj, c.semuaDaratan.map((k) => k.resmi.nj[2]));
  const medNjop = median(c.semuaDaratan.map((k) => k.resmi.nj[2]));
  const beda = nj / medNjop;
  const nBanjir = totalBanjir(r);
  const medLing = (f) => median(c.semuaDaratan.map((k) => f(k)).filter((v) => v !== null && v !== undefined));
  const tetangga = (sw?.tetangga || []).slice(0, 6).map(([kode]) => c.allKelMap.get(kode)).filter(Boolean);

  host.innerHTML = `
    ${fotoHtml(c.foto, item.nama_kel, true)}
    <header class="judul judul-tutup">
      <div><h1>${item.nama_kel}</h1><p>${laut ? '' : 'Kec. '}${item.nama_kec}, ${item.nama_kota}</p></div>
      <button type="button" class="icon-btn" data-aksi="tutup" aria-label="Tutup profil ${item.nama_kel}">${iconSvg('x', 16)}</button>
    </header>

    <section class="blok">
      ${adaHarga ? `
        <div class="utama"><span>Harga sampel per m²</span><strong>${tanpaM2(item.median_harga_m2_idr)}</strong></div>
        <div class="tiga">
          <div><span>Yield</span><strong>${item.gross_yield_pct !== null ? fmtPct(item.gross_yield_pct, 1) : '–'}</strong></div>
          <div><span>Tumbuh</span><strong>${item.pertumbuhan_yoy_pct != null ? fmtPct(item.pertumbuhan_yoy_pct, 1, true) : '–'}</strong></div>
          <div><span>ROI</span><strong>${item.estimasi_roi_pct != null ? fmtPct(item.estimasi_roi_pct, 1, true) : '–'}</strong></div>
        </div>
        ${item.trend_harga_m2_jt ? '<div class="svg-chart" id="kel-spark"></div>' : ''}
        ${baris('NJOP per m²', tanpaM2(nj))}` : `
        <div class="utama"><span>Nilai tanah per m² (NJOP 2026)</span><strong>${tanpaM2(nj)}</strong></div>
        <p class="ket">${beda >= 1.05 ? `${fmtNum(beda, 1)} kali nilai tengah Jakarta` : beda <= 0.95 ? `${fmtPct((1 - beda) * 100, 0)} di bawah nilai tengah Jakarta` : 'Kurang lebih sama dengan nilai tengah Jakarta'}.</p>`}
      <div class="cincin-baris">
        ${cincin(pct, 'Nilai tanah', `NJOP lebih tinggi dari ${pct}% kelurahan daratan Jakarta`)}
        ${cincin(tr?.s ?? null, 'Transit', LAPISAN.transit.ket)}
        ${cincin(am?.s ?? null, 'Fasilitas', LAPISAN.amenities.ket)}
      </div>
      <p class="ket ket-tengah">Skala 0 sampai 100, makin penuh makin tinggi.</p>
    </section>

    <section class="fakta-grid" aria-label="Fakta singkat">
      ${fakta('Banjir tercatat', nBanjir ? `${fmtInt(nBanjir)} kali` : 'Nihil', 'dalam 12 bulan data')}
      ${fakta('Ketinggian', ling ? `${fmtInt(ling.el)} m` : '–', `tengah Jakarta ${fmtInt(medLing((k) => k.ling?.el))} m`)}
      ${fakta('Ruang hijau', ling?.hj != null ? fmtPct(ling.hj, 1) : '–', `tengah Jakarta ${fmtPct(medLing((k) => k.ling?.hj), 1)}`)}
      ${fakta('Penduduk per km²', fmtInt(r.pd), r.pk ? '2019, luas dihitung ulang' : 'tahun 2019')}
    </section>

    ${lipat('nilai', 'Rincian nilai tanah', `${jt(r.nj[1])}–${jt(r.nj[3])} jt`, nilaiTanahHtml(item, medNjop))}
    ${lipat('banjir', 'Banjir per bulan', nBanjir ? `${fmtInt(nBanjir)} kejadian` : 'Tanpa catatan', banjirHtml(r, c.official.metadata.bulan_banjir))}
    ${laut ? '' : lipat('akses', 'Akses dan fasilitas', tr?.st ? `${tr.st}, ${fmtNum(tr.d, 1)} km` : '', aksesHtml(tr, am, ling))}
    ${r.k === null && !lisa ? '' : lipat('pola', 'Pola wilayah', r.k !== null ? c.official.klaster.label[r.k] : '', `
      ${r.k !== null ? baris('Klaster', `<i class="titik" style="background:${KLASTER_COLORS[r.k]}"></i>${c.official.klaster.label[r.k]}`) : ''}
      ${lisa ? baris(`Dibanding tetangga (${lisa.basis === 'njop' ? 'NJOP' : 'harga'})`, `<i class="titik" style="background:${LISA_WARNA[lisa.klaster]}"></i>${LISA_NAMA[lisa.klaster]}`) + baris('Rata-rata tetangga', tanpaM2(lisa.lagHargaM2)) : ''}
      ${sw ? baris('Jarak ke SCBD', `${fmtNum(sw.jarak_scbd_km, 1)} km`) : ''}
      <p class="ket">Klaster hanya ringkasan ciri wilayah, bukan penilaian layak beli.</p>`)}
    ${tetangga.length ? lipat('sekitar', 'Bandingkan dengan sekitar', `${tetangga.length} kelurahan`, `
      <table class="compact-table"><thead><tr><th>Kelurahan</th>${adaHarga ? '<th class="num">Harga</th>' : ''}<th class="num">NJOP</th><th class="num">Banjir</th><th class="num">Stasiun</th></tr></thead>
      <tbody>${tetangga.map((k) => `<tr><td><button type="button" class="link-inline" data-pick-kel="${k.kode_kel}">${k.nama_kel}</button></td>
        ${adaHarga ? `<td class="num">${Number(k.median_harga_m2_idr) > 0 ? `${jt(k.median_harga_m2_idr)} jt` : '–'}</td>` : ''}
        <td class="num">${jt(k.resmi.nj[2])} jt</td><td class="num">${totalBanjir(k.resmi)}</td><td class="num">${c.trMap[k.kode_kel]?.d != null ? `${fmtNum(c.trMap[k.kode_kel].d, 1)} km` : '–'}</td></tr>`).join('')}</tbody></table>`) : ''}
    <div class="aksi-bawah"><button type="button" class="btn btn-lamp btn-full" data-aksi="hitung">Hitung ROI di ${item.nama_kel}</button></div>`;

  pasangFoto(host, item.nama_kel);
  ingatLipat(host);
  if (adaHarga && item.trend_harga_m2_jt) {
    renderSparklineSvg(host.querySelector('#kel-spark'), item.trend_harga_m2_jt, { labels: ['T−7', 'Kini'], color: '#FFB547', height: 48, suffix: ' jt' });
  }
  host.querySelector('[data-aksi="tutup"]').addEventListener('click', c.onTutup);
  host.querySelector('[data-aksi="hitung"]').addEventListener('click', () => c.onHitung(item));
  for (const b of host.querySelectorAll('[data-pick-kel]')) b.addEventListener('click', () => c.onPilih(b.dataset.pickKel));
}
