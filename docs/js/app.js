/**
 * Entrypoint Utama — Jakarta Property ROI Observatory ("CITY LIGHT")
 * Zero-dependency (tanpa Leaflet, tanpa Chart.js, tanpa CDN eksternal).
 * Seluruh logika ROI, Monte Carlo, & statistik spasial Moran/LISA tetap utuh.
 */

import { hydrateIcons } from './icons.js';
import { createCoverController } from './cover.js';
import { createCityLightMap, getMetricValue, totalBanjir } from './jakarta-map.js';
import { LAPISAN, GRUP_LAPISAN, LISA_NAMA, pembacaNilai } from './layers.js';
import { renderStrip } from './strip.js';
import { renderRingkasan, renderProfil } from './wilayah.js';
import { calculatePropertyRoi, compareAlternativeAssets, checkAssumptionWarnings, solveDecisionTargets, compareBuyVsRent, evaluateInvestmentMetrics } from './roi-engine.js';
import { runMonteCarloSimulation } from './monte-carlo.js';
import { analyzeSpatialPricing, analyzeSpatialNjop, parseUserListingCsv, buildBlankListingCsvTemplate } from './spatial-stats.js';
import { renderMonteCarloSvg, renderAssetCompareSvg, renderBuyVsRentSvg } from './charts.js';
import {
  fmtPct,
  fmtInt,
  fmtNum,
  fmtRpFull,
  fmtRpShort,
  formatMetricValue,
  formatBatas,
  renderMapLegend,
  renderCalcCosts,
  renderCalcEvalStd,
  renderCalcNjop,
  renderDataTabContent,
  renderSourcesPopover,
  buildCalcSummaryText,
  exportCalcCsv,
} from './ui.js';

const IS_DEV = new URLSearchParams(window.location.search).get('dev') === '1';
const VALID_TABS = new Set(['wilayah', 'kalkulator', 'data']);
const VALID_METRICS = new Set(Object.keys(LAPISAN));
/** Metrik yang baru terisi setelah pengguna memuat sampel harga/sewa. */
const SAMPLE_METRICS = new Set(Object.keys(LAPISAN).filter((m) => LAPISAN[m].sampel));
const SCREENER_KOSONG = { rail: '', scbd: '', amenity: '', kota: '', maxHargaJt: '', maxNjopJt: '', banjir: '' };
const LAYAR_KECIL = window.matchMedia('(max-width: 1023px)');

const state = {
  market: null,
  benchmarks: null,
  repoRegionMetrics: null,
  activeRegionMetrics: null,
  allKelMap: new Map(),
  kelGeojson: null,
  kotaGeojson: null,
  contextLines: null,
  transitAccess: null,
  amenities: null,
  demographics: null,
  official: null,
  lingkungan: null,
  screener: { ...SCREENER_KOSONG },
  sorotan: null,
  activeStation: null,
  savedScenarioA: null,
  spatialWeights: null,
  spatialAnalysis: null,
  mediaMap: {},
  mediaMeta: null,
  taxCfg: null,
  jktAvg: { njop: null, harga: null, yield: null, growth: null, roi: null },
  activeTab: 'wilayah',
  activeMetric: 'njop',
  selectedKodeKel: null,
  activeKota: null,
  isRented: false,
  map: null,
  searchMatches: [],
  searchIndex: -1,
  calcMatches: [],
  calcIndex: -1,
  usingLocalCsv: false,
  coverCtrl: null,
  inCover: true,
  updateStageSize: null,
};

function computeJakartaAverages(metrics) {
  const avg = (fn) => {
    const vals = metrics.kelurahan.map(fn).filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v))).map(Number);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  };
  const njop = metrics.kelurahan.map((k) => k.resmi?.nj[2]).filter(Boolean).sort((a, b) => a - b);
  return {
    njop: njop.length ? njop[Math.floor(njop.length / 2)] : null,
    harga: avg((k) => k.median_harga_m2_idr),
    yield: avg((k) => k.gross_yield_pct),
    growth: avg((k) => k.pertumbuhan_yoy_pct),
    roi: avg((k) => k.estimasi_roi_pct),
  };
}

/** Tempelkan data resmi (`resmi`) serta ketinggian, ruang hijau, dan tempat belanja (`ling`) ke tiap kelurahan. */
function attachContext(metrics, official, lingkungan) {
  return {
    ...metrics,
    kelurahan: metrics.kelurahan.map((k) => ({
      ...k,
      resmi: official.kelurahan[k.kode_kel] || null,
      ling: lingkungan.kelurahan[k.kode_kel] || null,
    })),
  };
}

function hasSample() {
  return Boolean(state.activeRegionMetrics?.kelurahan.some((k) => Number(k.median_harga_m2_idr) > 0));
}

function defaultMetric() {
  return hasSample() ? 'harga' : 'njop';
}

/** Sampel harga yang cukup selalu didahulukan; tanpa itu, pola spasial dihitung dari NJOP. */
function runSpatial(metrics) {
  const opt = { transitAccessibility: state.transitAccess };
  const sampel = analyzeSpatialPricing(metrics, state.spatialWeights, opt);
  return sampel.status === 'aktif' ? sampel : analyzeSpatialNjop(metrics, state.spatialWeights, opt);
}

// ---------- URL Hash State (#tab=...&metric=...&kel=...) ----------
function readHashState() {
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw) return {};
  const params = new URLSearchParams(raw);
  const tab = params.get('tab');
  const metric = params.get('metric');
  const kel = params.get('kel');
  return {
    tab: tab && VALID_TABS.has(tab) ? tab : null,
    metric: metric && VALID_METRICS.has(metric) ? metric : null,
    kel: kel && /^[0-9.]+$/.test(kel) ? kel : null,
  };
}

function writeHashState() {
  const params = new URLSearchParams();
  if (state.activeTab !== 'wilayah') params.set('tab', state.activeTab);
  if (state.activeMetric !== defaultMetric()) params.set('metric', state.activeMetric);
  if (state.selectedKodeKel) params.set('kel', state.selectedKodeKel);
  const qs = params.toString();
  const target = qs ? `#${qs}` : window.location.pathname + window.location.search;
  if ((qs ? `#${qs}` : '') !== window.location.hash) {
    window.history.replaceState(null, '', target);
  }
}

// ---------- Parser & Formatter Input Angka id-ID ----------
function parseIdNumber(raw) {
  if (raw === null || raw === undefined) return NaN;
  let s = String(raw).trim().replace(/\s+/g, '').replace(/[−–]/g, '-');
  if (!s) return NaN;
  if (s.includes(',') && s.includes('.')) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

function formatIdrDigits(rawStr) {
  const digits = String(rawStr || '').replace(/\D/g, '');
  if (!digits) return '';
  return Number(digits).toLocaleString('id-ID');
}

function fmtInputDec(num, maxDigits = 2) {
  if (!Number.isFinite(Number(num))) return '';
  return Number(num).toLocaleString('id-ID', { maximumFractionDigits: maxDigits, useGrouping: false });
}

function setFieldError(id, msg) {
  const el = document.getElementById(`err-${id}`);
  const inp = document.getElementById(`inp-${id}`);
  if (el) {
    el.textContent = msg || '';
    el.hidden = !msg;
  }
  if (inp) {
    if (msg) inp.setAttribute('aria-invalid', 'true');
    else inp.removeAttribute('aria-invalid');
  }
}

function syncCalcKelLabel(kode) {
  const inp = document.getElementById('calc-kel-search');
  const hid = document.getElementById('inp-kelurahan');
  if (hid) hid.value = kode || '';
  const item = kode ? state.allKelMap.get(kode) : null;
  if (inp && item) inp.value = `${item.nama_kel} · ${item.nama_kota.replace('Jakarta ', 'Jak')}`;
}

function replayAnim(el, cls) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

function switchTab(tabId) {
  const prevTab = state.activeTab;
  state.activeTab = VALID_TABS.has(tabId) ? tabId : 'wilayah';
  document.querySelectorAll('.menu-btn[data-tab]').forEach((btn) => {
    if (btn.dataset.tab === state.activeTab) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
  const viewPeta = document.getElementById('view-peta');
  const viewKalk = document.getElementById('view-kalkulator');
  const viewData = document.getElementById('view-data');
  viewPeta.hidden = state.activeTab !== 'wilayah';
  viewKalk.hidden = state.activeTab !== 'kalkulator';
  viewData.hidden = state.activeTab !== 'data';

  const activeEl = state.activeTab === 'wilayah' ? viewPeta : state.activeTab === 'kalkulator' ? viewKalk : viewData;
  if (prevTab !== state.activeTab) replayAnim(activeEl, 'is-page-entering');

  writeHashState();
  if (state.activeTab === 'wilayah') refreshWilayahPanel();
  if (state.activeTab === 'kalkulator') recomputeCalculator();
  if (state.activeTab === 'data') renderDataTab();
}

function pilihBagianData(bagian) {
  document.querySelectorAll('[data-bagian]').forEach((b) => {
    const on = b.dataset.bagian === bagian;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', String(on));
  });
  document.querySelectorAll('[data-isi]').forEach((el) => {
    const show = el.dataset.isi === bagian;
    el.hidden = !show;
    if (show) replayAnim(el, 'is-subtab-entering');
  });
}

function renderDataTab() {
  renderDataTabContent(state.market, state.benchmarks, state.activeRegionMetrics, state.spatialAnalysis, state.contextLines, state.mediaMeta, state.transitAccess, state.demographics, state.amenities, state.official, state.lingkungan);
  document.getElementById('btn-data-try-demo')?.addEventListener('click', () => enableDemoMode());
}

function setPopoverOpen(open) {
  const pop = document.getElementById('sources-popover');
  const btn = document.getElementById('btn-sources-popover');
  if (!pop || !btn) return;
  pop.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const r = Math.PI / 180;
  const p1 = lat1 * r;
  const p2 = lat2 * r;
  const dp = (lat2 - lat1) * r;
  const dl = (lng2 - lng1) * r;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(a)));
}

function isScreenerActive() {
  const s = state.screener;
  return Object.values(s).some(Boolean);
}

function computeScreenerMatches() {
  if (!state.activeRegionMetrics) return [];
  const s = state.screener;
  const trMap = state.transitAccess?.kelurahan || {};
  const amMap = state.amenities?.kelurahan || {};
  const swMap = state.spatialWeights?.kelurahan || {};

  const out = state.activeRegionMetrics.kelurahan.filter((k) => {
    if (k.wilayah_id === 'kep_seribu') return false;
    const tr = trMap[k.kode_kel];
    const am = amMap[k.kode_kel];
    const sw = swMap[k.kode_kel];
    if (s.kota && k.wilayah_id !== s.kota) return false;
    if (s.scbd && (!(sw?.jarak_scbd_km <= Number(s.scbd)))) return false;
    if (s.rail === 'mrt_1' && !(tr?.d_mrt !== null && tr?.d_mrt !== undefined && tr.d_mrt <= 1.0)) return false;
    if (s.rail === 'krl_1' && !(tr?.d_krl !== null && tr?.d_krl !== undefined && tr.d_krl <= 1.0)) return false;
    if (s.rail === 'lrt_1' && !(tr?.d_lrt !== null && tr?.d_lrt !== undefined && tr.d_lrt <= 1.0)) return false;
    if (s.rail === 'tr_70' && !(tr?.s !== null && tr?.s !== undefined && tr.s >= 70)) return false;
    if (s.amenity === 'rs_15' && !(am?.d_rs !== null && am?.d_rs !== undefined && am.d_rs <= 1.5)) return false;
    if (s.amenity === 'ml_15' && !(am?.d_ml !== null && am?.d_ml !== undefined && am.d_ml <= 1.5)) return false;
    if (s.amenity === 'am_75' && !(am?.s !== null && am?.s !== undefined && am.s >= 75)) return false;
    if (s.maxHargaJt && !(k.median_harga_m2_idr && k.median_harga_m2_idr <= Number(s.maxHargaJt) * 1e6)) return false;
    if (s.maxNjopJt && !(k.resmi && k.resmi.nj[2] <= Number(s.maxNjopJt) * 1e6)) return false;
    if (s.banjir && !(k.resmi && totalBanjir(k.resmi) <= Number(s.banjir))) return false;
    return true;
  });

  out.sort((a, b) => {
    if (a.median_harga_m2_idr && b.median_harga_m2_idr) return a.median_harga_m2_idr - b.median_harga_m2_idr;
    const sa = (trMap[a.kode_kel]?.s || 0) + (amMap[a.kode_kel]?.s || 0);
    const sb = (trMap[b.kode_kel]?.s || 0) + (amMap[b.kode_kel]?.s || 0);
    return sb - sa;
  });
  return out;
}

function applyScreener() {
  state.sorotan = null;
  state.activeStation = null;
  state.map?.clearStationRadius();
  const active = isScreenerActive();
  const matches = active ? computeScreenerMatches() : null;
  if (state.screener.kota) {
    state.activeKota = state.screener.kota;
  } else if (state.activeKota) {
    clearActiveKota();
  }
  state.map?.setFilterMatches(matches ? new Set(matches.map((k) => k.kode_kel)) : null);
  refreshWilayahPanel();
}

function resetScreener() {
  state.screener = { ...SCREENER_KOSONG };
  state.sorotan = null;
  clearActiveKota();
  state.map?.setFilterMatches(null);
  refreshWilayahPanel();
}

function activateStationRadius(station, radiusKm = 1.5) {
  if (!station || !state.kelGeojson) return;
  clearActiveKota();
  state.selectedKodeKel = null;
  const matches = [];
  for (const feat of state.kelGeojson.features) {
    const p = feat.properties;
    if (p.wilayah_id === 'kep_seribu') continue;
    const d = haversineKm(station.lat, station.lng, Number(p.lat), Number(p.lng));
    if (d <= radiusKm) {
      const item = state.allKelMap.get(p.kode_kel);
      if (item) matches.push({ item, distKm: d });
    }
  }
  matches.sort((a, b) => a.distKm - b.distKm);
  state.activeStation = { station, radiusKm, matches };
  state.map?.focusStationRadius(station, radiusKm, new Set(matches.map((m) => m.item.kode_kel)));
  syncContextControlUi();
  if (state.activeTab !== 'wilayah') switchTab('wilayah');
  else refreshWilayahPanel();
}

function clearStationMode(resetMap = false) {
  state.activeStation = null;
  document.getElementById('kel-search').value = '';
  state.map?.clearStationRadius();
  state.map?.setFilterMatches(isScreenerActive() ? new Set(computeScreenerMatches().map((k) => k.kode_kel)) : null);
  if (resetMap) state.map?.resetView(true);
  syncContextControlUi();
  refreshWilayahPanel();
}

function refreshWilayahPanel() {
  const host = document.getElementById('view-wilayah');
  if (!host || !state.activeRegionMetrics) return;
  const semua = state.activeRegionMetrics.kelurahan;
  const daratan = semua.filter((k) => k.wilayah_id !== 'kep_seribu');
  const lisaByKode = state.spatialAnalysis?.lisaByKode || {};
  const trMap = state.transitAccess?.kelurahan || {};
  const amMap = state.amenities?.kelurahan || {};
  const nilai = pembacaNilai(state.activeMetric, { lisaByKode, trMap, amMap });
  const pilih = (kode) => selectKelurahan(kode, true);
  const item = state.selectedKodeKel ? state.allKelMap.get(state.selectedKodeKel) : null;

  if (item) {
    renderProfil(host, {
      item,
      foto: state.mediaMap[item.kode_kel] || null,
      sw: state.spatialWeights?.kelurahan?.[item.kode_kel] || null,
      lisa: lisaByKode[item.kode_kel] || null,
      tr: trMap[item.kode_kel] || null,
      am: amMap[item.kode_kel] || null,
      semuaDaratan: daratan,
      allKelMap: state.allKelMap,
      trMap,
      official: state.official,
      onPilih: pilih,
      onTutup: () => selectKelurahan(null, true),
      onHitung: hitungDiSini,
    });
  } else {
    const aktif = isScreenerActive();
    renderRingkasan(host, {
      metric: state.activeMetric,
      kelurahan: daratan,
      nilai,
      official: state.official,
      spatialAnalysis: state.spatialAnalysis,
      activeKota: state.activeKota,
      sorotan: state.sorotan,
      foto: state.mediaMap,
      market: state.market,
      benchmarks: state.benchmarks,
      punyaSampel: hasSample(),
      screener: { state: state.screener, aktif, cocok: aktif ? computeScreenerMatches() : [] },
      stasiun: state.activeStation,
      onPilih: pilih,
      onSorot: toggleSorotan,
      onSaring: (key, val) => {
        state.screener[key] = val;
        applyScreener();
      },
      onResetSaring: resetScreener,
      onData: () => {
        pilihBagianData('sampel');
        switchTab('data');
      },
      onDemo: enableDemoMode,
      onRadius: (r) => activateStationRadius(state.activeStation.station, r),
      onTutupStasiun: () => clearStationMode(true),
    });
  }

  renderStrip(document.getElementById('strip'), {
    metric: state.activeMetric,
    kelurahan: daratan,
    nilai,
    scale: state.map?.getScale(),
    selectedKode: state.selectedKodeKel,
    activeKota: state.activeKota,
    sorotan: state.sorotan,
    official: state.official,
    swMap: state.spatialWeights?.kelurahan || {},
    fmt: (v) => formatMetricValue(v, state.activeMetric),
    fmtBatas: (v) => formatBatas(v, state.activeMetric),
    fmtNjop: (v) => formatMetricValue(v, 'njop'),
    onSorot: toggleSorotan,
    onKota: pilihKota,
    onPilih: pilih,
  });
}

function hitungDiSini(kel) {
  syncCalcKelLabel(kel.kode_kel);
  if (kel.median_harga_m2_idr) {
    document.getElementById('inp-harga').value = formatIdrDigits(Math.round(kel.median_harga_m2_idr * 90));
  }
  if (kel.median_sewa_tahunan_idr) {
    setRentedMode(true);
    document.getElementById('inp-sewa').value = formatIdrDigits(Math.round(kel.median_sewa_tahunan_idr / 12));
  }
  switchTab('kalkulator');
}

/** Sorot sekelompok kelurahan di peta (satu batang sebaran, klaster, atau kategori LISA); klik ulang untuk menghapus. */
function toggleSorotan(kunci, kode) {
  state.sorotan = state.sorotan === kunci ? null : kunci;
  const fokus = document.activeElement?.closest('#strip, #view-wilayah')?.id;
  clearActiveKota();
  if (state.selectedKodeKel) {
    state.selectedKodeKel = null;
    writeHashState();
    state.map?.resetView(true);
  }
  state.map?.setFilterMatches(state.sorotan === null ? null : new Set(kode));
  refreshWilayahPanel();
  if (fokus) document.querySelector(`#${fokus} :is([data-sorot="${kunci}"], [data-kategori="${kunci}"], [data-bin="${kunci.replace('bin', '')}"])`)?.focus();
}

function clearActiveKota() {
  state.activeKota = null;
}

/** Dekatkan peta ke satu kota administrasi; klik ulang untuk kembali. */
function pilihKota(wid) {
  document.getElementById('btn-kep-seribu')?.classList.remove('is-active');
  if (state.activeKota === wid) {
    clearActiveKota();
    state.map?.focusKota(null);
  } else {
    state.activeKota = wid;
    state.selectedKodeKel = null;
    writeHashState();
    state.map?.focusKota(wid);
  }
  refreshWilayahPanel();
  document.querySelector(`#strip [data-kota="${wid}"]`)?.focus();
}

function selectKelurahan(kode, animateMap = true, { preserveTab = false } = {}) {
  state.selectedKodeKel = kode || null;
  if (state.selectedKodeKel) {
    state.activeStation = null;
    state.map?.clearStationRadius();
  }
  clearActiveKota();
  if (state.selectedKodeKel) syncCalcKelLabel(state.selectedKodeKel);
  else document.getElementById('kel-search').value = '';
  writeHashState();

  if (state.map) {
    if (state.selectedKodeKel) state.map.selectKelurahan(state.selectedKodeKel, animateMap);
    else state.map.resetView(animateMap);
  }
  document.getElementById('btn-kep-seribu')?.classList.remove('is-active');
  if (!preserveTab && state.activeTab !== 'wilayah' && state.selectedKodeKel) switchTab('wilayah');
  refreshWilayahPanel();
  replayAnim(document.getElementById('view-wilayah'), 'is-panel-entering');

  document.getElementById('panel-scroll').scrollTop = 0;
  if (!preserveTab && LAYAR_KECIL.matches && state.selectedKodeKel) {
    const sp = document.getElementById('side-panel');
    if (sp && sp.dataset.snap === 'ringkas') sp.dataset.snap = 'setengah';
  }
}

/** Isi menu lapisan. Lapisan sampel baru muncul setelah sampel dimuat, LISA setelah pola spasial bisa dihitung. */
function renderMenuLapisan() {
  const lisaAda = state.spatialAnalysis?.status === 'aktif';
  const boleh = (m) => (LAPISAN[m].sampel ? hasSample() : m !== 'lisa' || lisaAda);
  if (!boleh(state.activeMetric)) setMetric(defaultMetric());
  const menu = document.getElementById('menu-lapisan');
  menu.innerHTML = GRUP_LAPISAN.map((g) => `<div class="menu-grup" role="group" aria-label="${g}"><span>${g}</span>${Object.entries(LAPISAN)
    .filter(([m, l]) => l.grup === g && boleh(m))
    .map(([m, l]) => `<button type="button" data-metric="${m}" aria-pressed="${m === state.activeMetric}">${l.nama}</button>`).join('')}</div>`).join('');
}

function syncContextControlUi() {
  const mode = state.map?.getContextMode?.() || 'off';
  const btn = document.getElementById('btn-toggle-transit');
  if (btn) {
    const active = mode === 'full';
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
    btn.title = mode === 'full' ? 'Sembunyikan jalur rel, stasiun, dan jalan utama' : 'Tampilkan jalur MRT, LRT, KRL, stasiun, dan jalan utama';
  }
  renderMapLegend(document.getElementById('map-legend'), state.activeMetric, state.map?.getScale(), mode);
}

function syncLapisanUi() {
  document.getElementById('lapisan-aktif').textContent = LAPISAN[state.activeMetric].nama;
  document.querySelectorAll('#menu-lapisan [data-metric]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.metric === state.activeMetric)));
}

function setMetric(metricKey) {
  const boleh = VALID_METRICS.has(metricKey) && (hasSample() || !SAMPLE_METRICS.has(metricKey));
  const nextMetric = boleh ? metricKey : defaultMetric();
  const changed = nextMetric !== state.activeMetric;
  state.activeMetric = nextMetric;
  if (state.sorotan !== null) {
    state.sorotan = null;
    state.map?.setFilterMatches(isScreenerActive() ? new Set(computeScreenerMatches().map((k) => k.kode_kel)) : null);
  }
  syncLapisanUi();
  state.map?.setMetric(state.activeMetric);
  syncContextControlUi();
  writeHashState();
  refreshWilayahPanel();
  if (changed) {
    replayAnim(document.getElementById('strip'), 'is-strip-swapping');
    replayAnim(document.getElementById('map-legend'), 'is-legend-swapping');
  }
}

function setDemoBadges(on) {
  document.getElementById('dev-badge').hidden = !on;
}

async function enableDemoMode() {
  const { buildDevFixture } = await import('../dev/fixture.js');
  const demoMetrics = buildDevFixture(state.repoRegionMetrics, state.spatialWeights);
  setDemoBadges(true);
  applyMetrics(demoMetrics, false);
}

function disableDemoMode() {
  setDemoBadges(false);
  applyMetrics(state.repoRegionMetrics, false);
}

function renderScaleBar(kmPerPx) {
  const el = document.getElementById('map-scale-bar');
  if (!el || !Number.isFinite(kmPerPx) || kmPerPx <= 0) return;
  const niceKm = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20];
  let chosen = niceKm[niceKm.length - 1];
  for (const step of niceKm) {
    const px = step / kmPerPx;
    if (px >= 44 && px <= 130) { chosen = step; break; }
  }
  const widthPx = Math.max(36, Math.min(136, Math.round(chosen / kmPerPx)));
  const label = chosen < 1 ? `${Math.round(chosen * 1000)} m` : `${chosen} km`;
  el.innerHTML = `<span class="scale-line" style="width:${widthPx}px;"></span><span class="scale-lbl">${label}</span>`;
}

function applyMetrics(nextMetrics, isLocalCsv = false) {
  const adaSebelumnya = hasSample();
  state.activeRegionMetrics = nextMetrics;
  state.usingLocalCsv = isLocalCsv;
  state.allKelMap = new Map(nextMetrics.kelurahan.map((k) => [k.kode_kel, k]));
  state.jktAvg = computeJakartaAverages(nextMetrics);
  state.spatialAnalysis = runSpatial(nextMetrics);

  const scale = state.map?.setData(nextMetrics, state.spatialAnalysis);
  renderMapLegend(document.getElementById('map-legend'), state.activeMetric, scale, state.map?.getContextMode());
  renderMenuLapisan();
  if (hasSample() && !adaSebelumnya) setMetric('harga');
  const resetBtn = document.getElementById('btn-reset-csv');
  if (resetBtn) resetBtn.hidden = !isLocalCsv;

  refreshWilayahPanel();
  if (state.activeTab === 'data') {
    renderDataTab();
  }
}

// ---------- Autocomplete Combobox Generik (Topbar gabungan Stasiun+Kelurahan & Kalkulator) ----------
function wireKelCombobox({ inputId, listId, idPrefix, onPick, onPickStation = null, showValue = true }) {
  const inp = document.getElementById(inputId);
  const list = document.getElementById(listId);
  if (!inp || !list) return;
  let matches = [];
  let activeIdx = -1;

  const close = () => {
    list.hidden = true;
    inp.setAttribute('aria-expanded', 'false');
    inp.removeAttribute('aria-activedescendant');
    activeIdx = -1;
  };

  const updateActive = () => {
    list.querySelectorAll('[data-opt-idx]').forEach((li) => {
      const isSel = Number(li.dataset.optIdx) === activeIdx;
      li.setAttribute('aria-selected', String(isSel));
      if (isSel) inp.setAttribute('aria-activedescendant', li.id);
    });
  };

  const render = (query) => {
    if (!state.activeRegionMetrics) return;
    const q = String(query || '').trim().toLowerCase().split('·')[0].trim();
    const stMatches = onPickStation && q.length >= 2 && state.transitAccess?.stations
      ? state.transitAccess.stations
          .filter((st) => st.n.toLowerCase().includes(q) || st.m.toLowerCase().includes(q) || `${st.m} ${st.n}`.toLowerCase().includes(q))
          .slice(0, 4)
          .map((st) => ({ kind: 'station', data: st }))
      : [];
    const kelMatches = state.activeRegionMetrics.kelurahan
      .filter((k) => !q || k.nama_kel.toLowerCase().includes(q) || k.nama_kec.toLowerCase().includes(q) || k.nama_kota.toLowerCase().includes(q))
      .slice(0, stMatches.length ? 8 : 12)
      .map((k) => ({ kind: 'kel', data: k }));

    matches = [...stMatches, ...kelMatches];
    activeIdx = matches.length ? 0 : -1;

    if (!matches.length) {
      list.innerHTML = `<li class="search-empty">Kelurahan atau stasiun tidak ditemukan</li>`;
    } else {
      const lisaByKode = state.spatialAnalysis?.lisaByKode || {};
      list.innerHTML = matches.map((entry, idx) => {
        if (entry.kind === 'station') {
          const st = entry.data;
          return `<li class="search-option" id="${idPrefix}-opt-${idx}" role="option" data-opt-idx="${idx}" aria-selected="${idx === 0}">
            <div>
              <div class="search-opt-name"><span class="search-opt-badge">${st.m}</span>${st.n}</div>
              <div class="search-opt-meta">Stasiun rel · sorot radius 1,5 km</div>
            </div>
            <span class="search-opt-val">Radius</span>
          </li>`;
        }
        const k = entry.data;
        const trItem = state.transitAccess?.kelurahan?.[k.kode_kel] || null;
        const amItem = state.amenities?.kelurahan?.[k.kode_kel] || null;
        const v = getMetricValue(k, lisaByKode[k.kode_kel], state.activeMetric, trItem, amItem);
        const valStr = v !== null && v !== undefined ? formatMetricValue(v, state.activeMetric) : 'Belum ada data';
        return `<li class="search-option" id="${idPrefix}-opt-${idx}" role="option" data-opt-idx="${idx}" aria-selected="${idx === 0}">
          <div>
            <div class="search-opt-name">${k.nama_kel}</div>
            <div class="search-opt-meta">${k.nama_kec} · ${k.nama_kota}</div>
          </div>
          ${showValue ? `<span class="search-opt-val ${v === null || v === undefined ? 'is-muted' : ''}">${valStr}</span>` : ''}
        </li>`;
      }).join('');
      list.querySelectorAll('[data-opt-idx]').forEach((li) => {
        li.addEventListener('mousedown', (e) => {
          e.preventDefault();
          const entry = matches[Number(li.dataset.optIdx)];
          if (entry) {
            if (entry.kind === 'station') onPickStation?.(entry.data);
            else onPick(entry.data);
            close();
          }
        });
      });
    }
    list.hidden = false;
    inp.setAttribute('aria-expanded', 'true');
    updateActive();
  };

  inp.addEventListener('focus', () => render(inp.value));
  inp.addEventListener('input', () => render(inp.value));
  inp.addEventListener('blur', () => setTimeout(close, 150));
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && matches.length) {
      e.preventDefault();
      activeIdx = (activeIdx + 1) % matches.length;
      updateActive();
    } else if (e.key === 'ArrowUp' && matches.length) {
      e.preventDefault();
      activeIdx = (activeIdx - 1 + matches.length) % matches.length;
      updateActive();
    } else if (e.key === 'Enter' && activeIdx >= 0 && matches[activeIdx]) {
      e.preventDefault();
      const entry = matches[activeIdx];
      if (entry.kind === 'station') onPickStation?.(entry.data);
      else onPick(entry.data);
      close();
    } else if (e.key === 'Escape') {
      close();
      inp.blur();
    }
  });
}

// ---------- Kalkulator ROI ----------
function setRentedMode(rented) {
  state.isRented = Boolean(rented);
  document.getElementById('btn-rent-yes')?.classList.toggle('is-active', state.isRented);
  document.getElementById('btn-rent-yes')?.setAttribute('aria-pressed', String(state.isRented));
  document.getElementById('btn-rent-no')?.classList.toggle('is-active', !state.isRented);
  document.getElementById('btn-rent-no')?.setAttribute('aria-pressed', String(!state.isRented));
  document.querySelectorAll('[data-rent-only]').forEach((el) => { el.hidden = !state.isRented; });
  if (!state.isRented) {
    setFieldError('sewa', '');
    setFieldError('vacancy', '');
  }
}

function readAndValidateCalcInputs() {
  const pakaiKpr = document.getElementById('inp-skema').value === 'kpr';
  const kodeKel = document.getElementById('inp-kelurahan').value;
  const kelItem = state.allKelMap.get(kodeKel);

  const rawHarga = document.getElementById('inp-harga').value.trim();
  const hargaBeli = parseIdNumber(rawHarga);
  const luasM2 = parseIdNumber(document.getElementById('inp-luas').value);
  const dpPct = pakaiKpr ? parseIdNumber(document.getElementById('inp-dp').value) : 100;
  const bungaKprPct = pakaiKpr ? parseIdNumber(document.getElementById('inp-bunga').value) : 0;
  const tenorKprTahun = pakaiKpr ? parseIdNumber(document.getElementById('inp-tenor').value) : 1;
  const tahunFixedKpr = pakaiKpr ? parseIdNumber(document.getElementById('inp-fixed-yr')?.value || '0') : 0;
  const bungaFloatingPct = pakaiKpr ? parseIdNumber(document.getElementById('inp-bunga-float')?.value || '10,5') : null;
  const sewaBulanan = state.isRented ? parseIdNumber(document.getElementById('inp-sewa').value || '0') : 0;
  const vacancyPct = state.isRented ? parseIdNumber(document.getElementById('inp-vacancy').value || '0') : 0;
  const iplBulanan = parseIdNumber(document.getElementById('inp-ipl').value || '0');
  const periodeTahun = parseIdNumber(document.getElementById('inp-periode').value);
  const pertumbuhanHargaPct = parseIdNumber(document.getElementById('inp-growth').value);
  const inflasiPct = parseIdNumber(document.getElementById('inp-inflasi').value);
  const rasioNjopPct = parseIdNumber(document.getElementById('inp-rasio-njop').value);
  const komisiJualPct = parseIdNumber(document.getElementById('inp-komisi').value);
  const sdGrowthPct = parseIdNumber(document.getElementById('inp-sd').value);

  const errors = [];
  const check = (id, cond, msg) => {
    setFieldError(id, cond ? msg : '');
    if (cond) errors.push(msg);
  };

  if (!rawHarga) {
    setFieldError('harga', '');
    return { empty: true, errors: [], inputs: null };
  }

  check('harga', !Number.isFinite(hargaBeli) || hargaBeli <= 0, 'Harga beli harus lebih dari Rp 0');
  check('luas', !Number.isFinite(luasM2) || luasM2 <= 0, 'Luas harus lebih dari 0 m²');
  if (pakaiKpr) {
    check('dp', !Number.isFinite(dpPct) || dpPct < 0 || dpPct > 100, 'DP harus 0–100%');
    check('bunga', !Number.isFinite(bungaKprPct) || bungaKprPct < 0, 'Bunga tidak boleh negatif');
    check('tenor', !Number.isFinite(tenorKprTahun) || tenorKprTahun < 1, 'Tenor minimal 1 tahun');
  } else {
    setFieldError('dp', '');
    setFieldError('bunga', '');
    setFieldError('tenor', '');
  }
  if (state.isRented) {
    check('sewa', !Number.isFinite(sewaBulanan) || sewaBulanan < 0, 'Sewa tidak boleh negatif');
    check('vacancy', !Number.isFinite(vacancyPct) || vacancyPct < 0 || vacancyPct > 100, 'Vacancy harus 0–100%');
  }
  check('ipl', !Number.isFinite(iplBulanan) || iplBulanan < 0, 'IPL tidak boleh negatif');
  check('periode', !Number.isFinite(periodeTahun) || periodeTahun < 1 || periodeTahun > 30, 'Periode 1–30 tahun');
  check('inflasi', !Number.isFinite(inflasiPct) || inflasiPct < 0 || inflasiPct > 30, 'Inflasi harus 0–30%');

  if (errors.length) {
    return { empty: false, errors, inputs: null };
  }

  return {
    empty: false,
    errors: [],
    inputs: {
      kodeKel,
      wilayah: kelItem?.wilayah_id || 'jkt_pusat',
      hargaBeli,
      jenisProperti: document.getElementById('inp-jenis').value,
      luasM2,
      statusPerolehan: document.getElementById('inp-status-bphtb').value,
      rasioNjopPct: Number.isFinite(rasioNjopPct) ? rasioNjopPct : 70,
      pakaiKpr,
      dpPct: Number.isFinite(dpPct) ? dpPct : 20,
      bungaKprPct: Number.isFinite(bungaKprPct) ? bungaKprPct : 0,
      tenorKprTahun: Number.isFinite(tenorKprTahun) ? Math.round(tenorKprTahun) : 15,
      tahunFixedKpr: Number.isFinite(tahunFixedKpr) ? Math.max(0, Math.round(tahunFixedKpr)) : 0,
      bungaFloatingPct: Number.isFinite(bungaFloatingPct) ? bungaFloatingPct : null,
      sewaBulanan: Number.isFinite(sewaBulanan) ? sewaBulanan : 0,
      vacancyPct: Number.isFinite(vacancyPct) ? vacancyPct : 0,
      iplBulanan: Number.isFinite(iplBulanan) ? iplBulanan : 0,
      periodeTahun: Math.round(periodeTahun),
      pertumbuhanHargaPct: Number.isFinite(pertumbuhanHargaPct) ? pertumbuhanHargaPct : 0,
      inflasiPct: Number.isFinite(inflasiPct) ? inflasiPct : 2.5,
      komisiJualPct: Number.isFinite(komisiJualPct) ? komisiJualPct : 2.5,
      sdGrowthPct: Number.isFinite(sdGrowthPct) ? sdGrowthPct : 2.5,
    },
  };
}

function resetCalcDefaults() {
  const histCagr = state.market.statistik_historis.jabodebek_banten_2022_2026.cagr_total_pct;
  const ac = state.benchmarks.acuan_suku_bunga;
  const sp = state.benchmarks.seri_pasar;
  syncCalcKelLabel(state.selectedKodeKel || '31.71.06.1001');
  document.getElementById('inp-harga').value = '';
  document.getElementById('inp-jenis').value = 'rumah';
  document.getElementById('inp-luas').value = '90';
  document.getElementById('inp-status-bphtb').value = 'pertama';
  document.getElementById('inp-rasio-njop').value = '70';
  document.getElementById('inp-skema').value = 'kpr';
  document.getElementById('inp-dp').value = '20';
  document.getElementById('inp-bunga').value = fmtInputDec(ac.suku_bunga_kpr_bi.nilai_pct, 2);
  document.getElementById('inp-tenor').value = '15';
  const fy = document.getElementById('inp-fixed-yr'); if (fy) fy.value = '0';
  const bf = document.getElementById('inp-bunga-float'); if (bf) bf.value = '10,5';
  setRentedMode(false);
  document.getElementById('inp-sewa').value = '0';
  document.getElementById('inp-vacancy').value = '10';
  document.getElementById('inp-ipl').value = '500.000';
  document.getElementById('inp-periode').value = '10';
  document.getElementById('inp-growth').value = fmtInputDec(histCagr, 2);
  document.getElementById('inp-inflasi').value = fmtInputDec(ac.inflasi_acuan.nilai_pct, 1);
  document.getElementById('inp-komisi').value = fmtInputDec(state.taxCfg.komisi_agen_jual.tarif * 100, 1);
  document.getElementById('inp-sd').value = '2,5';
  document.getElementById('bench-dep').value = fmtInputDec(ac.deposito_lps.nilai_pct, 2);
  document.getElementById('bench-sbn').value = fmtInputDec(ac.sbn_10y.nilai_pct, 2);
  document.getElementById('bench-emas').value = fmtInputDec(sp.emas_idr.cagr_tahunan_pct ?? 0, 2);
  document.getElementById('bench-ihsg').value = fmtInputDec(sp.ihsg.cagr_tahunan_pct ?? 0, 2);
  ['harga', 'luas', 'dp', 'bunga', 'tenor', 'sewa', 'vacancy', 'ipl', 'periode', 'inflasi'].forEach((id) => setFieldError(id, ''));
}

let lastCalc = null;
function recomputeCalculator() {
  if (!state.taxCfg || !state.market || !state.benchmarks) return;
  const isKpr = document.getElementById('inp-skema').value === 'kpr';
  document.querySelectorAll('[data-kpr-only]').forEach((el) => { el.style.display = isKpr ? '' : 'none'; });
  const fixedYrNow = isKpr ? (parseIdNumber(document.getElementById('inp-fixed-yr')?.value || '0') || 0) : 0;
  document.querySelectorAll('[data-kpr-float-only]').forEach((el) => { el.hidden = !(isKpr && fixedYrNow > 0); });

  const { empty, errors, inputs } = readAndValidateCalcInputs();
  const emptyBox = document.getElementById('calc-empty-state');
  const resWrap = document.getElementById('calc-result-wrap');
  const costsHost = document.getElementById('calc-costs');
  const assetsChart = document.getElementById('calc-assets-chart');
  const bvrChart = document.getElementById('calc-bvr-chart');

  if (empty || errors.length || !inputs) {
    lastCalc = null;
    if (emptyBox) {
      emptyBox.hidden = false;
      emptyBox.querySelector('span').textContent = errors.length
        ? 'Periksa input yang ditandai merah'
        : 'Isi harga beli untuk menghitung';
    }
    if (resWrap) resWrap.hidden = true;
    const dSecEmpty = document.getElementById('calc-decision-sec');
    if (dSecEmpty) dSecEmpty.hidden = true;
    const evalEmpty = document.getElementById('calc-eval-std');
    if (evalEmpty) evalEmpty.hidden = true;
    if (assetsChart) assetsChart.innerHTML = '';
    if (bvrChart) bvrChart.innerHTML = '';
    if (costsHost) costsHost.innerHTML = '<div class="cost-row"><span>Belum ada perhitungan aktif.</span><strong>—</strong></div>';
    return;
  }

  if (emptyBox) emptyBox.hidden = true;
  if (resWrap) resWrap.hidden = false;

  const rates = {
    depositoPct: parseIdNumber(document.getElementById('bench-dep').value) || 0,
    sbnPct: parseIdNumber(document.getElementById('bench-sbn').value) || 0,
    emasPct: parseIdNumber(document.getElementById('bench-emas').value) || 0,
    ihsgPct: parseIdNumber(document.getElementById('bench-ihsg').value) || 0,
  };
  const roi = calculatePropertyRoi(inputs, state.taxCfg);
  const mc = runMonteCarloSimulation(inputs, state.taxCfg, {
    iterations: 2000, seed: 2026, sdGrowthPct: inputs.sdGrowthPct, sdInflationPct: 1.0, sdVacancyPct: 8.0,
  });
  const assets = compareAlternativeAssets(inputs.periodeTahun, inputs.inflasiPct, rates, state.taxCfg);
  const warnings = checkAssumptionWarnings(inputs, state.market, state.benchmarks);
  const kelObj = state.allKelMap.get(inputs.kodeKel);
  lastCalc = { inputs, roi, mc, assets, kelName: kelObj ? `${kelObj.nama_kel} · ${kelObj.nama_kota}` : inputs.kodeKel };

  const p = mc.roiRiilTahunan;
  const pt = mc.roiRiilTotal;
  const dep = assets[0];

  document.getElementById('calc-kpis').innerHTML = `
    <div class="calc-kpi-item is-utama"><span class="metric-label">Imbal hasil riil per tahun</span><span class="metric-val ${p.p50 < 0 ? 'is-cyan' : 'is-lamp'}">${fmtPct(p.p50, 1, true)}</span></div>
    <div class="calc-kpi-item"><span class="metric-label">IRR per tahun</span><span class="metric-val">${roi.irrTahunanPct !== null ? fmtPct(roi.irrTahunanPct, 1, true) : '—'}</span></div>
    <div class="calc-kpi-item"><span class="metric-label">Yield bersih</span><span class="metric-val">${fmtPct(roi.netYieldPct, 1)}</span></div>`;

  document.getElementById('calc-sentence').innerHTML =
    `Selama <strong>${inputs.periodeTahun} tahun</strong>, setelah inflasi, hasilnya sekitar <strong>${fmtPct(p.p50, 1, true)} per tahun</strong>. Dalam 80% simulasi hasilnya ada di antara ${fmtPct(p.p10, 1, true)} dan ${fmtPct(p.p90, 1, true)}. Deposito setelah pajak dan inflasi: ${fmtPct(dep.tahunanRiilPct, 1, true)} per tahun.`;

  const totalLine = document.getElementById('calc-total-line');
  if (totalLine) {
    const cf1 = fmtRpShort(roi.arusKasBulananTahun1);
    const cfFloat = roi.arusKasBulananFloating !== null ? `, lalu ${fmtRpShort(roi.arusKasBulananFloating)} saat bunga floating` : '';
    totalLine.textContent = `Total ${inputs.periodeTahun} tahun: properti ${fmtPct(pt.p50, 1, true)}, deposito ${fmtPct(dep.totalRiilPct, 1, true)}. Arus kas ${cf1} per bulan${cfFloat}.`;
  }

  const rentNote = document.getElementById('calc-rent-note');
  if (rentNote) rentNote.hidden = inputs.sewaBulanan > 0;

  // Target keputusan (reverse solver setara Deposito riil)
  const dtEl = document.getElementById('calc-decision-targets');
  const dSec = document.getElementById('calc-decision-sec');
  if (dtEl) {
    dtEl.hidden = false;
    const tgt = solveDecisionTargets(inputs, state.taxCfg, dep.tahunanRiilPct);
    if (tgt.sudahMelampaui) {
      dtEl.innerHTML = `<div class="dt-head is-ok">Sudah melampaui deposito (${fmtPct(tgt.targetRealAnnualPct, 1, true)} per tahun)</div>`;
    } else {
      const nego = tgt.hargaBeliMaksIdr !== null
        ? `<span>Harga beli paling tinggi</span><strong>${fmtRpShort(tgt.hargaBeliMaksIdr)} (${fmtPct(tgt.diskonNegoPct, 1, true)})</strong>`
        : '';
      const minSewa = tgt.sewaBulananMinIdr !== null
        ? `<span>Sewa per bulan paling rendah</span><strong>${fmtRpShort(tgt.sewaBulananMinIdr)}/bln</strong>`
        : '';
      const minG = tgt.pertumbuhanMinPct !== null
        ? `<span>Kenaikan harga paling rendah</span><strong>${fmtPct(tgt.pertumbuhanMinPct, 1, true)}/thn</strong>`
        : '';
      dtEl.innerHTML = `<div class="dt-head">Pilih salah satu agar setara deposito (${fmtPct(tgt.targetRealAnnualPct, 1, true)} per tahun)</div>
        <div class="dt-rows">${nego ? `<div>${nego}</div>` : ''}${minSewa ? `<div>${minSewa}</div>` : ''}${minG ? `<div>${minG}</div>` : ''}</div>`;
    }
  }
  if (dSec) dSec.hidden = false;

  const evalStd = evaluateInvestmentMetrics(inputs, roi, mc, dep.tahunanRiilPct, {
    transitScore: state.transitAccess?.kelurahan?.[inputs.kodeKel]?.s ?? null,
    amenityScore: state.amenities?.kelurahan?.[inputs.kodeKel]?.s ?? null,
  });
  renderCalcEvalStd(document.getElementById('calc-eval-std'), evalStd, inputs);
  const njEl = document.getElementById('calc-njop');
  renderCalcNjop(njEl, inputs, kelObj);
  njEl.closest('details').hidden = njEl.hidden;

  // Perbandingan Skenario A vs B (jika A tersimpan)
  renderCompareBox();

  // Kurva Beli vs Sewa
  const bvr = compareBuyVsRent(inputs, roi, dep.tahunanNominalPct, state.taxCfg);
  renderBuyVsRentSvg(bvrChart, bvr);

  renderMonteCarloSvg(document.getElementById('calc-mc-chart'), mc, { depositoRiilPct: dep.tahunanRiilPct });
  renderAssetCompareSvg(assetsChart, p.p50, p.p10, p.p90, assets);
  renderCalcCosts(costsHost, roi, inputs);

  document.getElementById('calc-warnings').innerHTML = warnings
    .slice(0, 2)
    .map((w) => `<div class="warn-line">${w}</div>`)
    .join('');
}

function renderCompareBox() {
  const box = document.getElementById('calc-compare-box');
  if (!box) return;
  const a = state.savedScenarioA;
  if (!a || !lastCalc) {
    box.hidden = true;
    return;
  }
  const b = lastCalc;
  box.hidden = false;
  box.innerHTML = `<div class="cmp-head"><span>Perbandingan A vs Saat Ini (B)</span><button type="button" class="link-inline" id="btn-clear-a">Hapus A</button></div>
    <table class="compact-table cmp-table">
      <thead><tr><th>Metrik</th><th class="num">A · ${a.shortName}</th><th class="num">B · ${b.kelName.split(' · ')[0]}</th></tr></thead>
      <tbody>
        <tr><td>Harga beli</td><td class="num">${fmtRpShort(a.inputs.hargaBeli)}</td><td class="num">${fmtRpShort(b.inputs.hargaBeli)}</td></tr>
        <tr><td>ROI riil/thn</td><td class="num">${fmtPct(a.mc.roiRiilTahunan.p50, 1, true)}</td><td class="num">${fmtPct(b.mc.roiRiilTahunan.p50, 1, true)}</td></tr>
        <tr><td>Yield net</td><td class="num">${fmtPct(a.roi.netYieldPct, 1)}</td><td class="num">${fmtPct(b.roi.netYieldPct, 1)}</td></tr>
        <tr><td>Kas/bln thn 1</td><td class="num">${fmtRpShort(a.roi.arusKasBulananTahun1)}</td><td class="num">${fmtRpShort(b.roi.arusKasBulananTahun1)}</td></tr>
      </tbody>
    </table>`;
  box.querySelector('#btn-clear-a')?.addEventListener('click', () => {
    state.savedScenarioA = null;
    renderCompareBox();
  });
}

// ---------- Bottom Sheet Mobile (3 snaps: ringkas / setengah / penuh) ----------
function wireBottomSheet() {
  const sheet = document.getElementById('side-panel');
  const handle = document.getElementById('sheet-handle');
  if (!sheet || !handle) return;
  const order = ['ringkas', 'setengah', 'penuh'];
  let startY = 0;
  let dragging = false;

  handle.addEventListener('pointerdown', (e) => {
    if (window.innerWidth >= 1024) return;
    startY = e.clientY;
    dragging = true;
    handle.setPointerCapture(e.pointerId);
    sheet.classList.add('is-dragging');
  });

  handle.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false;
    sheet.classList.remove('is-dragging');
    const dy = e.clientY - startY;
    const curIdx = Math.max(0, order.indexOf(sheet.dataset.snap || 'setengah'));
    let nextIdx = curIdx;
    if (Math.abs(dy) < 12) nextIdx = (curIdx + 1) % order.length;
    else if (dy < -30) nextIdx = Math.min(order.length - 1, curIdx + 1);
    else if (dy > 30) nextIdx = Math.max(0, curIdx - 1);
    sheet.dataset.snap = order[nextIdx];
  });
}

let eventsWired = false;
function wireEvents() {
  if (eventsWired) return;
  eventsWired = true;

  document.getElementById('btn-home')?.addEventListener('click', (e) => {
    e.preventDefault();
    enterCover();
  });
  document.getElementById('btn-to-cover')?.addEventListener('click', () => enterCover());

  document.querySelectorAll('.menu-btn[data-tab]').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
  document.querySelectorAll('[data-bagian]').forEach((b) => b.addEventListener('click', () => pilihBagianData(b.dataset.bagian)));

  const menu = document.getElementById('menu-lapisan');
  menu.addEventListener('click', (e) => {
    const b = e.target.closest('[data-metric]');
    if (!b) return;
    setMetric(b.dataset.metric);
    menu.hidePopover();
  });
  // Menu diletakkan tepat di bawah tombolnya; di layar kecil CSS menaruhnya di bawah layar.
  menu.addEventListener('beforetoggle', (e) => {
    if (e.newState !== 'open') return;
    const r = document.getElementById('btn-lapisan').getBoundingClientRect();
    menu.style.setProperty('--x', `${Math.round(r.left)}px`);
    menu.style.setProperty('--y', `${Math.round(r.bottom + 6)}px`);
  });

  // Toggle jalur MRT/LRT/KRL & tol (override manual atas smart layering)
  document.getElementById('btn-toggle-transit')?.addEventListener('click', () => {
    const curMode = state.map?.getContextMode?.() || 'off';
    const nextOn = curMode !== 'full';

    state.map?.setShowContext(nextOn);
    syncContextControlUi();
  });

  document.getElementById('btn-zoom-in')?.addEventListener('click', () => state.map?.zoomBy(1.45));
  document.getElementById('btn-zoom-out')?.addEventListener('click', () => state.map?.zoomBy(1 / 1.45));
  document.getElementById('btn-reset-map')?.addEventListener('click', () => {
    document.getElementById('btn-kep-seribu')?.classList.remove('is-active');
    state.activeStation = null;
    state.screener = { ...SCREENER_KOSONG };
    state.sorotan = null;
    state.map?.clearStationRadius();
    state.map?.setFilterMatches(null);
    selectKelurahan(null, true);
  });
  document.getElementById('btn-kep-seribu')?.addEventListener('click', (e) => {
    e.currentTarget.classList.add('is-active');
    state.selectedKodeKel = null;
    clearActiveKota();
    writeHashState();
    state.map?.focusKepSeribu();
    refreshWilayahPanel();
  });

  // Popover Sumber & catatan
  document.getElementById('btn-sources-popover')?.addEventListener('click', () => {
    const pop = document.getElementById('sources-popover');
    setPopoverOpen(pop.hidden);
  });
  document.getElementById('btn-close-popover')?.addEventListener('click', () => setPopoverOpen(false));
  document.addEventListener('click', (e) => {
    const pop = document.getElementById('sources-popover');
    const btn = document.getElementById('btn-sources-popover');
    if (pop && !pop.hidden && !pop.contains(e.target) && !btn.contains(e.target)) setPopoverOpen(false);
  });

  // Di layar kecil, grafik ikut di dalam panel geser
  const tataLetak = () => {
    const strip = document.getElementById('strip');
    if (LAYAR_KECIL.matches) document.getElementById('panel-scroll').append(strip);
    else document.getElementById('side-panel').before(strip);
    refreshWilayahPanel();
  };
  LAYAR_KECIL.addEventListener('change', tataLetak);
  if (LAYAR_KECIL.matches) tataLetak();
  let jeda = null;
  window.addEventListener('resize', () => {
    clearTimeout(jeda);
    jeda = setTimeout(refreshWilayahPanel, 200);
  }, { passive: true });

  // Combobox topbar (stasiun + kelurahan) & kalkulator
  wireKelCombobox({
    inputId: 'kel-search',
    listId: 'kel-listbox',
    idPrefix: 'top',
    showValue: true,
    onPick: (item) => {
      document.getElementById('kel-search').value = item.nama_kel;
      selectKelurahan(item.kode_kel, true);
    },
    onPickStation: (station) => {
      document.getElementById('kel-search').value = `${station.m} ${station.n}`;
      activateStationRadius(station, 1.5);
    },
  });
  wireKelCombobox({
    inputId: 'calc-kel-search',
    listId: 'calc-kel-listbox',
    idPrefix: 'calc',
    showValue: false,
    onPick: (item) => {
      syncCalcKelLabel(item.kode_kel);
      selectKelurahan(item.kode_kel, true, { preserveTab: true });
      recomputeCalculator();
    },
  });

  // Keyboard shortcuts: "/" fokus cari, Escape tutup popover / reset kamera
  const searchInp = document.getElementById('kel-search');
  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (e.key === '/' && tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
      e.preventDefault();
      searchInp?.focus();
    } else if (e.key === 'Escape' && !document.querySelector('#menu-lapisan:popover-open')) {
      const pop = document.getElementById('sources-popover');
      if (pop && !pop.hidden) { setPopoverOpen(false); return; }
      if (state.activeStation) {
        clearStationMode(true);
        return;
      }
      if (state.activeTab === 'wilayah' && (state.selectedKodeKel || state.activeKota || state.sorotan)) {
        state.sorotan = null;
        state.map?.setFilterMatches(isScreenerActive() ? new Set(computeScreenerMatches().map((k) => k.kode_kel)) : null);
        selectKelurahan(null, true);
      }
    }
  });

  // Impor CSV lokal
  const fileInp = document.getElementById('inp-upload-csv');
  document.getElementById('btn-upload-csv')?.addEventListener('click', () => fileInp?.click());
  fileInp?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const fb = document.getElementById('csv-feedback');
      try {
        const { regionMetrics, laporan } = parseUserListingCsv(String(reader.result || ''), state.repoRegionMetrics);
        if (!laporan.barisValid) {
          fb.innerHTML = `<div class="feedback-msg is-err">0 baris valid di ${file.name}.</div>`;
          return;
        }
        applyMetrics(regionMetrics, true);
        fb.innerHTML = `<div class="feedback-msg is-ok">${fmtInt(laporan.barisValid)} baris valid · ${laporan.kelurahanTerisi} kelurahan${laporan.barisDitolak ? ` (${laporan.barisDitolak} ditolak)` : ''}.</div>`;
      } catch (err) {
        fb.innerHTML = `<div class="feedback-msg is-err">${err.message}</div>`;
      } finally {
        fileInp.value = '';
      }
    };
    reader.readAsText(file, 'utf-8');
  });

  document.getElementById('btn-download-template')?.addEventListener('click', () => {
    const blob = new Blob([buildBlankListingCsvTemplate()], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'template_listing_jakarta.csv';
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('btn-exit-demo')?.addEventListener('click', () => disableDemoMode());

  document.getElementById('btn-reset-csv')?.addEventListener('click', () => {
    applyMetrics(state.repoRegionMetrics, false);
    document.getElementById('csv-feedback').innerHTML = '';
  });

  // Format pemisah ribuan live pada input mata uang
  document.querySelectorAll('#view-kalkulator input[data-fmt="idr"]').forEach((inp) => {
    inp.addEventListener('input', () => {
      const lenBefore = inp.value.length;
      const posBefore = inp.selectionStart ?? lenBefore;
      const fromRight = lenBefore - posBefore;
      inp.value = formatIdrDigits(inp.value);
      const nextPos = Math.max(0, inp.value.length - fromRight);
      try { inp.setSelectionRange(nextPos, nextPos); } catch { /* abaikan */ }
    });
  });

  // Toggle Disewakan? Ya / Tidak
  document.getElementById('btn-rent-yes')?.addEventListener('click', () => { setRentedMode(true); recomputeCalculator(); });
  document.getElementById('btn-rent-no')?.addEventListener('click', () => { setRentedMode(false); recomputeCalculator(); });

  // Tombol Isi contoh
  document.getElementById('btn-calc-sample')?.addEventListener('click', () => {
    document.getElementById('inp-harga').value = '1.500.000.000';
    recomputeCalculator();
  });

  // Kalkulator events
  document.getElementById('view-kalkulator')?.addEventListener('input', (e) => {
    if (e.target.id === 'calc-kel-search') return;
    recomputeCalculator();
  });
  document.getElementById('view-kalkulator')?.addEventListener('change', recomputeCalculator);
  document.getElementById('btn-calc-reset')?.addEventListener('click', () => {
    resetCalcDefaults();
    recomputeCalculator();
  });
  document.getElementById('btn-calc-csv')?.addEventListener('click', () => {
    if (lastCalc) exportCalcCsv(lastCalc.inputs, lastCalc.roi, lastCalc.mc, lastCalc.assets);
  });
  document.getElementById('btn-calc-save-a')?.addEventListener('click', () => {
    if (!lastCalc) return;
    state.savedScenarioA = {
      inputs: { ...lastCalc.inputs },
      roi: lastCalc.roi,
      mc: lastCalc.mc,
      shortName: lastCalc.kelName.split(' · ')[0],
    };
    renderCompareBox();
  });
  document.getElementById('btn-calc-copy')?.addEventListener('click', async (e) => {
    if (!lastCalc) return;
    const btn = e.currentTarget;
    const txt = buildCalcSummaryText(lastCalc.inputs, lastCalc.roi, lastCalc.mc, lastCalc.assets, lastCalc.kelName);
    try {
      await navigator.clipboard.writeText(txt);
      const lbl = btn.querySelector('span:last-child');
      if (lbl) lbl.textContent = 'Tersalin';
      setTimeout(() => { if (lbl) lbl.textContent = 'Salin ringkasan'; }, 1600);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = txt;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch { /* abaikan */ }
      ta.remove();
    }
  });

  window.addEventListener('hashchange', () => {
    const rawHash = window.location.hash.replace(/^#/, '');
    if (rawHash === 'cover') {
      enterCover();
      return;
    }
    const h = readHashState();
    if (state.inCover && (rawHash === 'dashboard' || h.tab || h.metric || h.kel)) {
      enterDashboard({ tab: h.tab || 'wilayah', metric: h.metric || state.activeMetric, kodeKel: h.kel || null });
      return;
    }
    if (h.metric && h.metric !== state.activeMetric && (h.metric !== 'lisa' || state.spatialAnalysis?.status === 'aktif')) {
      setMetric(h.metric);
    }
    if (h.kel !== state.selectedKodeKel) {
      selectKelurahan(h.kel && state.allKelMap.has(h.kel) ? h.kel : null, true, { preserveTab: Boolean(h.tab) });
    }
    if (h.tab && h.tab !== state.activeTab) {
      switchTab(h.tab);
    }
  });

  wireBottomSheet();
}

function enterDashboard({ tab = 'wilayah', metric = null, kodeKel = null, station = null } = {}) {
  const shell = document.getElementById('app-shell');
  const finish = () => {
    state.inCover = false;
    if (shell) shell.hidden = false;
    if (metric && VALID_METRICS.has(metric) && (hasSample() || !SAMPLE_METRICS.has(metric))) {
      setMetric(metric);
    }
    switchTab(tab || 'wilayah');
    replayAnim(document.getElementById('app-shell'), 'is-page-entering');
    requestAnimationFrame(() => {
      state.updateStageSize?.();
      state.map?.resize?.();
      if (station) {
        document.getElementById('kel-search').value = `${station.m} ${station.n}`;
        activateStationRadius(station, 1.5);
      } else if (kodeKel && state.allKelMap.has(kodeKel)) {
        selectKelurahan(kodeKel, true, { preserveTab: tab !== 'wilayah' });
      }
      refreshWilayahPanel();
    });
  };
  if (state.coverCtrl && state.inCover) {
    state.coverCtrl.hideAnimated(finish);
  } else {
    document.getElementById('view-cover')?.setAttribute('hidden', '');
    finish();
  }
}

function enterCover() {
  if (!state.coverCtrl) return;
  setPopoverOpen(false);
  state.inCover = true;
  document.getElementById('app-shell')?.setAttribute('hidden', '');
  state.coverCtrl.show();
  if (window.location.hash !== '#cover') {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
}

async function boot() {
  hydrateIcons();
  const rawHash = window.location.hash.replace(/^#/, '');
  const initHash = readHashState();
  const startInDashboard = IS_DEV || rawHash === 'dashboard' || Boolean(initHash.tab || initHash.metric || initHash.kel);

  const [marketRes, benchRes, regRes, kelGeoRes, kotaGeoRes, ctxRes, trRes, amRes, demoRes, swRes, taxRes, mediaRes, offRes, lingRes, coverMediaRes] = await Promise.all([
    fetch('data/market_summary.json'),
    fetch('data/benchmarks.json'),
    fetch('data/region_metrics.json'),
    fetch('data/kelurahan_jakarta.geojson'),
    fetch('data/regions_jakarta.geojson'),
    fetch('data/jakarta_context_lines.geojson'),
    fetch('data/transit_accessibility.json'),
    fetch('data/amenities_jakarta.json'),
    fetch('data/demographics_jakarta.json'),
    fetch('data/spatial_weights_jakarta.json'),
    fetch('config/tax.json'),
    fetch('data/kelurahan-media.json'),
    fetch('data/official_context_jakarta.json'),
    fetch('data/lingkungan_jakarta.json'),
    fetch('data/cover-media.json'),
  ]);
  for (const r of [marketRes, benchRes, regRes, kelGeoRes, kotaGeoRes, ctxRes, trRes, amRes, demoRes, swRes, taxRes, mediaRes, offRes, lingRes]) {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
  }
  const coverMediaJson = coverMediaRes.ok ? await coverMediaRes.json() : { items: [] };

  state.market = await marketRes.json();
  state.benchmarks = await benchRes.json();
  state.official = await offRes.json();
  state.lingkungan = await lingRes.json();
  state.repoRegionMetrics = attachContext(await regRes.json(), state.official, state.lingkungan);
  state.kelGeojson = await kelGeoRes.json();
  state.kotaGeojson = await kotaGeoRes.json();
  state.contextLines = await ctxRes.json();
  state.transitAccess = await trRes.json();
  state.amenities = await amRes.json();
  state.demographics = await demoRes.json();
  state.spatialWeights = await swRes.json();
  state.taxCfg = await taxRes.json();
  const mediaJson = await mediaRes.json();
  state.mediaMap = mediaJson.items || {};
  state.mediaMeta = mediaJson.metadata || null;

  let initialMetrics = state.repoRegionMetrics;
  if (IS_DEV) {
    const { buildDevFixture } = await import('../dev/fixture.js');
    initialMetrics = buildDevFixture(state.repoRegionMetrics, state.spatialWeights);
    setDemoBadges(true);
  }

  state.activeRegionMetrics = initialMetrics;
  state.allKelMap = new Map(initialMetrics.kelurahan.map((k) => [k.kode_kel, k]));
  state.jktAvg = computeJakartaAverages(initialMetrics);
  state.spatialAnalysis = runSpatial(initialMetrics);

  const hashOk = initHash.metric && (hasSample() || !SAMPLE_METRICS.has(initHash.metric));
  state.activeMetric = hashOk ? initHash.metric : defaultMetric();
  state.selectedKodeKel = initHash.kel && state.allKelMap.has(initHash.kel) ? initHash.kel : null;

  // Inisialisasi Page 1 Cover
  state.coverCtrl = createCoverController({
    rootEl: document.getElementById('view-cover'),
    coverMediaItems: coverMediaJson.items || [],
    onEnterDashboard: enterDashboard,
  });
  state.coverCtrl?.setData(
    state.activeRegionMetrics.kelurahan.filter((k) => k.wilayah_id !== 'kep_seribu'),
    state.transitAccess?.stations || []
  );

  // Tampilkan view awal sesuai URL
  const shell = document.getElementById('app-shell');
  if (startInDashboard) {
    state.inCover = false;
    document.getElementById('view-cover')?.setAttribute('hidden', '');
    if (shell) shell.hidden = false;
  } else {
    state.inCover = true;
    if (shell) shell.hidden = true;
    state.coverCtrl?.show();
  }

  const tooltip = document.getElementById('map-tooltip');
  let lastTipKey = '';
  let cachedStageW = 0;
  let cachedStageH = 0;
  const updateStageSize = () => {
    if (!tooltip?.parentElement) return;
    cachedStageW = tooltip.parentElement.clientWidth;
    cachedStageH = tooltip.parentElement.clientHeight;
  };
  state.updateStageSize = updateStageSize;
  updateStageSize();
  window.addEventListener('resize', updateStageSize, { passive: true });

  state.map = createCityLightMap({
    canvas: document.getElementById('city-map-canvas'),
    kelurahanGeojson: state.kelGeojson,
    kotaOverlayGeojson: state.kotaGeojson,
    contextLinesGeojson: state.contextLines,
    transitAccessibility: state.transitAccess,
    amenitiesData: state.amenities,
    regionMetrics: state.activeRegionMetrics,
    spatialWeights: state.spatialWeights,
    spatialAnalysis: state.spatialAnalysis,
    metricKey: state.activeMetric,
    selectedKodeKel: state.selectedKodeKel,
    formatValue: formatMetricValue,
    onSelect: (kode) => selectKelurahan(kode, true),
    onHover: (item, sx, sy, valText, extra = null) => {
      if (!tooltip) return;
      if (!item) {
        if (!tooltip.hidden) tooltip.hidden = true;
        lastTipKey = '';
        return;
      }
      const m = state.activeMetric;
      let shortLine = valText;
      let isEmpty = valText === 'Data belum tersedia';
      if (m === 'njop') {
        shortLine = `NJOP ${valText}`;
      } else if (m === 'banjir') {
        shortLine = `Banjir ${valText}`;
      } else if (m === 'padat') {
        shortLine = `${valText} (2019)`;
      } else if (m === 'tinggi') {
        shortLine = `Sekitar ${valText}`;
      } else if (m === 'hijau' && !isEmpty) {
        shortLine = `Ruang hijau ${valText}`;
      } else if (m === 'harian' && !isEmpty) {
        shortLine = `${valText} dalam 1 km`;
      } else if (m === 'lisa' && !isEmpty) {
        shortLine = LISA_NAMA[state.spatialAnalysis.lisaByKode[item.kode_kel].klaster];
      } else if (m === 'klaster') {
        shortLine = item.resmi?.k === null ? 'Tidak ikut klaster' : state.official.klaster.label[item.resmi.k];
        isEmpty = item.resmi?.k === null;
      } else if (m === 'harga') {
        shortLine = item.median_harga_m2_idr ? valText : 'Harga belum tersedia';
        isEmpty = !item.median_harga_m2_idr;
      } else if (m === 'yield') {
        const hasY = item.gross_yield_pct !== null && item.gross_yield_pct !== undefined;
        shortLine = hasY ? `Yield ${valText}` : 'Yield belum tersedia';
        isEmpty = !hasY;
      } else if (m === 'growth') {
        const hasG = item.pertumbuhan_yoy_pct !== null && item.pertumbuhan_yoy_pct !== undefined;
        shortLine = hasG ? `Tumbuh ${valText} YoY` : 'Pertumbuhan belum tersedia';
        isEmpty = !hasG;
      } else if (m === 'roi') {
        const hasR = item.estimasi_roi_pct !== null && item.estimasi_roi_pct !== undefined;
        shortLine = hasR ? `ROI ${valText}/thn` : 'ROI belum tersedia';
        isEmpty = !hasR;
      } else if (m === 'transit') {
        if (extra?.transit?.st) {
          shortLine = `Transit ${extra.transit.s}/100 · ${extra.transit.st} ${fmtNum(extra.transit.d, 1)} km`;
          isEmpty = false;
        } else {
          shortLine = 'Akses laut';
          isEmpty = true;
        }
      } else if (m === 'amenities') {
        if (extra?.amenity?.s !== null && extra?.amenity?.s !== undefined) {
          shortLine = `Fasilitas ${extra.amenity.s}/100 · Mal ${fmtNum(extra.amenity.d_ml, 1)} km`;
          isEmpty = false;
        } else {
          shortLine = 'Akses laut';
          isEmpty = true;
        }
      }
      const tipKey = `${item.kode_kel}|${m}|${shortLine}`;
      if (tipKey !== lastTipKey) {
        lastTipKey = tipKey;
        tooltip.innerHTML = `<div class="map-tooltip-name">${item.nama_kel}</div>
          <div class="map-tooltip-val ${isEmpty ? 'is-muted' : ''}">${shortLine}</div>`;
      }
      if (tooltip.hidden) tooltip.hidden = false;
      const wMax = cachedStageW || 800;
      const hMax = cachedStageH || 600;
      const tx = Math.min(wMax - 220, Math.max(10, sx + 14));
      const ty = Math.min(hMax - 54, Math.max(10, sy - 10));
      tooltip.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
    },
    onScaleChange: renderScaleBar,
  });

  renderMenuLapisan();
  syncLapisanUi();
  syncContextControlUi();
  resetCalcDefaults();
  renderSourcesPopover(document.getElementById('sources-popover-body'), state.taxCfg, () => {
    setPopoverOpen(false);
    switchTab('data');
  });
  refreshWilayahPanel();
  wireEvents();

  if (initHash.tab) switchTab(initHash.tab);
  else switchTab('wilayah');
}

function showBootError(err) {
  console.error('Boot gagal:', err);
  const host = document.getElementById('view-wilayah');
  if (!host) return;
  host.innerHTML = `<div class="panel-sec">
    <div class="empty-block">
      <span>Gagal memuat data lokal (${err?.message || 'jaringan'}).</span>
      <button type="button" class="btn btn-lamp btn-sm" id="btn-retry-boot">Coba lagi</button>
    </div>
  </div>`;
  host.querySelector('#btn-retry-boot')?.addEventListener('click', () => {
    host.innerHTML = '<div class="panel-sec"><div class="skeleton-line h-lg w-60"></div></div>';
    boot().catch(showBootError);
  });
}

boot().catch(showBootError);
