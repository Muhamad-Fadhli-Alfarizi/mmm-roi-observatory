/**
 * Tiga grafik kecil di bawah peta: sebaran nilai, perbandingan kota, dan hubungan dengan nilai tanah.
 * Semuanya mengikuti lapisan peta yang aktif dan bisa diklik.
 */

import { colorForValue, COOL_METRICS, KLASTER_COLORS, LOG_METRICS } from './jakarta-map.js';
import { LAPISAN, LAPISAN_KATEGORI, KOTA, LISA_NAMA, LISA_WARNA, median, spearman } from './layers.js';

const JUMLAH_BIN = 14;
/** Banjir berupa hitungan kecil, jadi batas kelompoknya ditentukan sendiri. */
const BATAS_BANJIR = [0, 1, 2, 3, 5, 9, 17];

function buatBin(nilai, metric) {
  const maks = Math.max(...nilai);
  if (metric === 'banjir') {
    return BATAS_BANJIR.filter((b) => b <= maks).map((b, i) => {
      const atas = (BATAS_BANJIR[i + 1] ?? maks + 1) - 1;
      return { dari: b, sampai: Math.min(atas, maks), muat: (v) => v >= b && v <= atas, tengah: (b + Math.min(atas, maks)) / 2 };
    });
  }
  const f = LOG_METRICS.has(metric) ? Math.log1p : (v) => v;
  const g = LOG_METRICS.has(metric) ? Math.expm1 : (v) => v;
  const a = f(Math.min(...nilai));
  const lebar = (f(maks) - a) / JUMLAH_BIN || 1;
  return Array.from({ length: JUMLAH_BIN }, (_, i) => ({
    dari: g(a + i * lebar),
    sampai: g(a + (i + 1) * lebar),
    tengah: g(a + (i + 0.5) * lebar),
    muat: (v) => Math.min(JUMLAH_BIN - 1, Math.max(0, Math.floor((f(v) - a) / lebar + 1e-9))) === i,
  }));
}

/** Kategori pada lapisan klaster dan LISA. */
export function kategoriLapisan(metric, official) {
  return metric === 'klaster'
    ? official.klaster.label.map((nama, i) => [String(i), nama, KLASTER_COLORS[i]])
    : Object.entries(LISA_NAMA).map(([k, nama]) => [k, nama, LISA_WARNA[k]]);
}

function kekuatan(r) {
  const a = Math.abs(r);
  return a < 0.2 ? 'hampir tidak ada hubungan' : a < 0.4 ? 'hubungan lemah' : a < 0.6 ? 'hubungan sedang' : 'hubungan kuat';
}

const kartu = (id, judul, catatan, isi) => `<figure class="grafik" id="${id}">
    <figcaption><span class="grafik-judul">${judul}</span><span class="grafik-catatan" data-asli="${catatan}">${catatan}</span></figcaption>
    ${isi}
  </figure>`;

/**
 * @param {HTMLElement} host
 * @param {object} c konteks: metric, kelurahan (daratan), nilai(k), scale, selectedKode, activeKota, sorotan,
 *   official, swMap, fmt(v), fmtBatas(v), onSorot(kunci, kode[]), onKota(wid), onPilih(kode)
 */
export function renderStrip(host, c) {
  if (!host) return;
  const { metric, kelurahan, nilai } = c;
  const kategori = LAPISAN_KATEGORI.has(metric) ? kategoriLapisan(metric, c.official) : null;
  const data = kelurahan.map((k) => ({ k, v: nilai(k) })).filter((d) => d.v !== null && d.v !== undefined);
  if (!data.length) {
    host.innerHTML = '<p class="grafik-kosong">Belum ada data untuk lapisan ini.</p>';
    return;
  }
  const dipilih = data.find((d) => d.k.kode_kel === c.selectedKode) || null;
  const nama = LAPISAN[metric].nama;

  // 1. Sebaran
  let sebaran;
  let bins = null;
  if (kategori) {
    const terbanyak = Math.max(...kategori.map(([key]) => data.filter((d) => String(d.v) === key).length), 1);
    sebaran = kartu('g-sebaran', 'Jumlah kelurahan', 'Klik untuk menyorot di peta', `<div class="baris-list">${kategori.map(([key, nm, warna]) => {
      const n = data.filter((d) => String(d.v) === key).length;
      return `<button type="button" class="baris${dipilih && String(dipilih.v) === key ? ' is-pilih' : ''}" data-kategori="${key}" aria-pressed="${c.sorotan === key}"${n ? '' : ' disabled'}>
        <span class="baris-nama">${nm}</span><span class="baris-jalur"><i style="width:${(n / terbanyak) * 100}%;background:${warna}"></i></span><span class="baris-nilai">${n}</span></button>`;
    }).join('')}</div>`);
  } else {
    bins = buatBin(data.map((d) => d.v), metric).map((b) => ({ ...b, isi: data.filter((d) => b.muat(d.v)) }));
    const tertinggi = Math.max(...bins.map((b) => b.isi.length));
    const med = median(data.map((d) => d.v));
    const teks = (b) => (metric === 'banjir' && b.dari === b.sampai ? c.fmtBatas(b.dari) : `${c.fmtBatas(b.dari)} sampai ${c.fmtBatas(b.sampai)}`);
    sebaran = kartu('g-sebaran', `Sebaran ${nama.toLowerCase().replace('njop', 'NJOP').replace('roi', 'ROI')}`, metric === 'banjir' ? `${data.filter((d) => d.v > 0).length} dari ${data.length} kelurahan punya catatan` : `Tengah: ${c.fmt(med)}`, `<div class="histo">${bins.map((b, i) => {
      const pilih = dipilih && b.isi.includes(dipilih);
      const lbl = `${teks(b)}: ${b.isi.length} kelurahan`;
      return `<button type="button" class="histo-bar${pilih ? ' is-pilih' : ''}" data-bin="${i}" data-info="${lbl}" aria-label="${lbl}" aria-pressed="${c.sorotan === `bin${i}`}"${b.isi.length ? '' : ' disabled'}><i style="height:${b.isi.length ? Math.max(3, (b.isi.length / tertinggi) * 100) : 0}%;background:${colorForValue(b.tengah, c.scale, metric)}"></i></button>`;
    }).join('')}</div>
    <div class="histo-sumbu"><span>${c.fmtBatas(bins[0].dari)}</span><span>${c.fmtBatas(bins[bins.length - 1].sampai)}</span></div>`);
  }

  // 2. Perbandingan kota
  const perKota = KOTA.map(([wid, nm]) => ({ wid, nm, isi: data.filter((d) => d.k.wilayah_id === wid) })).filter((x) => x.isi.length);
  // Lebih dari separuh kelurahan tanpa catatan banjir, jadi nilai tengahnya 0 dan rata-rata lebih berguna
  const rata = metric === 'banjir';
  const medKota = kategori ? [] : perKota.map((x) => (rata ? x.isi.reduce((a, d) => a + d.v, 0) / x.isi.length : median(x.isi.map((d) => d.v))));
  const maksKota = Math.max(...medKota.map(Math.abs), 1e-9);
  const kota = kartu('g-kota', kategori ? 'Isi tiap kota' : rata ? 'Rata-rata kejadian tiap kota' : 'Nilai tengah tiap kota', 'Klik untuk mendekat', `<div class="baris-list">${perKota.map((x, i) => {
    const jalur = kategori
      ? kategori.map(([key, nmK, warna]) => {
        const n = x.isi.filter((d) => String(d.v) === key).length;
        return n ? `<i style="width:${(n / x.isi.length) * 100}%;background:${warna}" title="${nmK}: ${n} kelurahan"></i>` : '';
      }).join('')
      : `<i style="width:${(Math.abs(medKota[i]) / maksKota) * 100}%"${medKota[i] < 0 || COOL_METRICS.has(metric) ? ' class="is-neg"' : ''}></i>`;
    const val = kategori ? `${x.isi.length} kel.` : rata ? medKota[i].toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : c.fmtBatas(medKota[i]);
    return `<button type="button" class="baris${dipilih?.k.wilayah_id === x.wid ? ' is-pilih' : ''}" data-kota="${x.wid}" aria-pressed="${c.activeKota === x.wid}">
      <span class="baris-nama">${x.nm}</span><span class="baris-jalur">${jalur}</span><span class="baris-nilai">${val}</span></button>`;
  }).join('')}</div>`);

  // 3. Hubungan dengan nilai tanah
  const pakaiJarak = metric === 'njop' || kategori;
  const titik = kelurahan.map((k) => ({
    k,
    x: pakaiJarak ? c.swMap[k.kode_kel]?.jarak_scbd_km ?? null : nilai(k),
    y: k.resmi?.nj[2] ?? null,
    warna: kategori ? colorForValue(nilai(k), c.scale, metric) : null,
  })).filter((t) => t.x !== null && t.x !== undefined && t.y !== null);
  const rho = spearman(titik.map((t) => t.x), titik.map((t) => t.y));
  const namaX = pakaiJarak ? 'Jarak ke SCBD (km)' : nama;
  const hubungan = kartu(
    'g-hubungan',
    pakaiJarak ? 'Nilai tanah dan jarak ke SCBD' : `Nilai tanah dan ${nama.toLowerCase().replace('roi', 'ROI')}`,
    rho === null ? 'Data belum cukup' : `ρ ${rho.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace('-', '−')}, ${kekuatan(rho)}`,
    `<div class="sebar" role="img" aria-label="Diagram sebar ${titik.length} kelurahan: NJOP terhadap ${namaX}. Korelasi Spearman ${rho?.toFixed(2)}."></div>
     <div class="histo-sumbu"><span>${namaX}</span><span>sumbu tegak: NJOP, skala log</span></div>`,
  );

  host.innerHTML = sebaran + kota + hubungan;
  gambarSebar(host.querySelector('.sebar'), titik, { log: !pakaiJarak && LOG_METRICS.has(metric), pilih: c.selectedKode });

  // Interaksi
  const catat = (el, teks) => {
    const n = el.closest('.grafik').querySelector('.grafik-catatan');
    n.textContent = teks ?? n.dataset.asli;
  };
  for (const b of host.querySelectorAll('[data-info]')) {
    for (const ev of ['pointerenter', 'focus']) b.addEventListener(ev, () => catat(b, b.dataset.info));
    for (const ev of ['pointerleave', 'blur']) b.addEventListener(ev, () => catat(b, null));
  }
  for (const b of host.querySelectorAll('[data-bin]')) {
    b.addEventListener('click', () => c.onSorot(`bin${b.dataset.bin}`, bins[Number(b.dataset.bin)].isi.map((d) => d.k.kode_kel)));
  }
  for (const b of host.querySelectorAll('[data-kategori]')) {
    b.addEventListener('click', () => c.onSorot(b.dataset.kategori, data.filter((d) => String(d.v) === b.dataset.kategori).map((d) => d.k.kode_kel)));
  }
  for (const b of host.querySelectorAll('[data-kota]')) b.addEventListener('click', () => c.onKota(b.dataset.kota));

  const area = host.querySelector('.sebar');
  let dekat = null;
  area.addEventListener('pointermove', (e) => {
    const r = area.getBoundingClientRect();
    const [mx, my] = [e.clientX - r.left, e.clientY - r.top];
    let jarak = 18;
    dekat = null;
    for (const t of titik) {
      const d = Math.hypot(t.px - mx, t.py - my);
      if (d < jarak) { jarak = d; dekat = t; }
    }
    const tanda = area.querySelector('.sebar-tanda');
    tanda.setAttribute('visibility', dekat ? 'visible' : 'hidden');
    if (dekat) {
      tanda.setAttribute('cx', dekat.px);
      tanda.setAttribute('cy', dekat.py);
    }
    area.classList.toggle('is-dekat', Boolean(dekat));
    catat(area, dekat ? `${dekat.k.nama_kel}: ${c.fmtNjop(dekat.y)}, ${pakaiJarak ? `${dekat.x.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km` : c.fmtBatas(dekat.x)}` : null);
  });
  area.addEventListener('pointerleave', () => {
    dekat = null;
    area.querySelector('.sebar-tanda').setAttribute('visibility', 'hidden');
    catat(area, null);
  });
  area.addEventListener('click', () => { if (dekat) c.onPilih(dekat.k.kode_kel); });
}

function gambarSebar(area, titik, { log, pilih }) {
  const w = Math.max(120, area.clientWidth);
  const h = Math.max(60, area.clientHeight);
  const fx = log ? Math.log1p : (v) => v;
  const xs = titik.map((t) => fx(t.x));
  const ys = titik.map((t) => Math.log(t.y));
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  titik.forEach((t, i) => {
    t.px = 6 + ((xs[i] - x0) / (x1 - x0 || 1)) * (w - 12);
    t.py = h - 6 - ((ys[i] - y0) / (y1 - y0 || 1)) * (h - 12);
  });
  const bulat = (t, r, cls) => `<circle cx="${t.px.toFixed(1)}" cy="${t.py.toFixed(1)}" r="${r}" class="${cls}"${t.warna && cls === 'sebar-titik' ? ` style="fill:${t.warna};fill-opacity:.9"` : ''}/>`;
  const terpilih = titik.find((t) => t.k.kode_kel === pilih);
  area.innerHTML = `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">
    <path d="M.5 0V${h - 0.5}H${w}" class="sebar-sumbu"/>
    ${titik.map((t) => bulat(t, 2.5, 'sebar-titik')).join('')}
    ${terpilih ? bulat(terpilih, 5, 'sebar-pilih') : ''}
    <circle r="6" class="sebar-tanda" visibility="hidden"/>
  </svg>`;
}
