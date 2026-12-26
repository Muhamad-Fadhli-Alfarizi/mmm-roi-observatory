/**
 * Entrypoint Utama — Jakarta Property ROI Observatory ("CITY LIGHT")
 * Zero-dependency (tanpa Leaflet, tanpa Chart.js, tanpa CDN eksternal).
 * Seluruh logika ROI, Monte Carlo, & statistik spasial Moran/LISA tetap utuh.
 */

import { hydrateIcons } from './icons.js';
import { createCityLightMap, getMetricValue, totalBanjir } from './jakarta-map.js';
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
  renderMapLegend,
  renderJakartaSummaryView,
  renderKelurahanDetailView,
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
const VALID_METRICS = new Set(['njop', 'banjir', 'padat', 'klaster', 'harga', 'yield', 'growth', 'roi', 'transit', 'amenities', 'lisa']);
/** Metrik yang baru terisi setelah pengguna memuat sampel harga/sewa. */
const SAMPLE_METRICS = new Set(['harga', 'yield', 'growth', 'roi']);
const SCREENER_KOSONG = { rail: '', scbd: '', amenity: '', kota: '', maxHargaJt: '', maxNjopJt: '', banjir: '' };
const ONBOARD_KEY = 'jkt_roi_onboard_dismissed_v1';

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
  showContext: true,
  map: null,
  searchMatches: [],
  searchIndex: -1,
  calcMatches: [],
  calcIndex: -1,
  usingLocalCsv: false,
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

/** Tempelkan data resmi (NJOP, banjir, kepadatan, klaster) ke tiap kelurahan sebagai `resmi`. */
function attachOfficial(metrics, official) {
  return { ...metrics, kelurahan: metrics.kelurahan.map((k) => ({ ...k, resmi: official.kelurahan[k.kode_kel] || null })) };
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

// ---------- Safe localStorage helpers ----------
function readStorage(key) {
  try { return window.localStorage.getItem(key); } catch { return null; }
}
function writeStorage(key, val) {
  try { window.localStorage.setItem(key, val); } catch { /* abaikan mode privat */ }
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

function switchTab(tabId) {
  state.activeTab = VALID_TABS.has(tabId) ? tabId : 'wilayah';
  document.querySelectorAll('.panel-tab').forEach((btn) => {
    const active = btn.dataset.tab === state.activeTab;
    btn.setAttribute('aria-selected', String(active));
    btn.tabIndex = active ? 0 : -1;
  });
  document.getElementById('view-wilayah').hidden = state.activeTab !== 'wilayah';
  document.getElementById('view-kalkulator').hidden = state.activeTab !== 'kalkulator';
  document.getElementById('view-data').hidden = state.activeTab !== 'data';
  document.getElementById('panel-scroll').scrollTop = 0;

  writeHashState();
  if (state.activeTab === 'kalkulator') recomputeCalculator();
  if (state.activeTab === 'data') {
    renderDataTab();
  }
}

function renderDataTab() {
  renderDataTabContent(state.market, state.benchmarks, state.activeRegionMetrics, state.spatialAnalysis, state.spatialWeights, state.contextLines, state.mediaMeta, state.transitAccess, state.demographics, state.amenities, state.official);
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
    document.querySelectorAll('.city-chip').forEach((c) => {
      const on = c.dataset.kota === state.activeKota;
      c.classList.toggle('is-active', on);
      c.setAttribute('aria-pressed', String(on));
    });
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
  state.map?.clearStationRadius();
  state.map?.setFilterMatches(isScreenerActive() ? new Set(computeScreenerMatches().map((k) => k.kode_kel)) : null);
  if (resetMap) state.map?.resetView(true);
  syncContextControlUi();
  refreshWilayahPanel();
}

function refreshWilayahPanel() {
  const host = document.getElementById('view-wilayah');
  if (!host) return;
  const item = state.selectedKodeKel ? state.allKelMap.get(state.selectedKodeKel) : null;
  if (!item) {
    const scrActive = isScreenerActive();
    renderJakartaSummaryView(
      host,
      state.market,
      state.benchmarks,
      state.activeRegionMetrics,
      (kode) => selectKelurahan(kode, true),
      () => setPopoverOpen(true),
      () => enableDemoMode(),
      {
        amenities: state.amenities,
        transitAccess: state.transitAccess,
        screenerState: state.screener,
        screenerMatches: scrActive ? computeScreenerMatches() : null,
        isScreenerActive: scrActive,
        stationState: state.activeStation,
        activeMetric: state.activeMetric,
        official: state.official,
        spatialAnalysis: state.spatialAnalysis,
        sorotan: state.sorotan,
        onSorot: (grup) => toggleSorotan(grup),
        onOpenData: () => switchTab('data'),
        onScreenerChange: (key, val) => {
          state.screener[key] = val;
          applyScreener();
        },
        onScreenerReset: () => resetScreener(),
        onStationRadiusChange: (r) => {
          if (state.activeStation?.station) activateStationRadius(state.activeStation.station, r);
        },
        onStationClear: () => clearStationMode(true),
      }
    );
    return;
  }
  const swItem = state.spatialWeights?.kelurahan?.[item.kode_kel] || null;
  const lisaItem = state.spatialAnalysis?.lisaByKode?.[item.kode_kel] || null;
  const mediaItem = state.mediaMap[item.kode_kel] || null;
  const transitItem = state.transitAccess?.kelurahan?.[item.kode_kel] || null;
  const amenityItem = state.amenities?.kelurahan?.[item.kode_kel] || null;
  const demoKota = state.demographics?.by_wilayah?.[item.wilayah_id] || null;

  renderKelurahanDetailView(host, item, swItem, lisaItem, mediaItem, transitItem, amenityItem, demoKota, state.jktAvg, state.allKelMap, {
    spatialWeights: state.spatialWeights,
    transitAccess: state.transitAccess,
    amenitiesData: state.amenities,
    official: state.official,
    onClose: () => selectKelurahan(null, true),
    onSelectNeighbor: (nbrKode) => selectKelurahan(nbrKode, true),
    onCalcHere: (kelItem) => {
      syncCalcKelLabel(kelItem.kode_kel);
      if (kelItem.median_harga_m2_idr) {
        document.getElementById('inp-harga').value = formatIdrDigits(Math.round(kelItem.median_harga_m2_idr * 90));
      }
      if (kelItem.median_sewa_tahunan_idr) {
        setRentedMode(true);
        document.getElementById('inp-sewa').value = formatIdrDigits(Math.round(kelItem.median_sewa_tahunan_idr / 12));
      }
      switchTab('kalkulator');
    },
    onOpenSources: () => setPopoverOpen(true),
  });
}

/** Sorot satu klaster wilayah atau satu kategori LISA di peta; klik ulang untuk menghapus. */
function toggleSorotan(grup) {
  state.sorotan = state.sorotan === grup ? null : grup;
  const lisaByKode = state.spatialAnalysis?.lisaByKode || {};
  const cocok = state.sorotan === null ? null : state.activeRegionMetrics.kelurahan
    .filter((k) => String(getMetricValue(k, lisaByKode[k.kode_kel], state.activeMetric)) === state.sorotan)
    .map((k) => k.kode_kel);
  clearActiveKota();
  state.map?.setFilterMatches(cocok ? new Set(cocok) : null);
  refreshWilayahPanel();
  document.querySelector(`[data-sorot="${grup}"]`)?.focus();
}

function clearActiveKota() {
  state.activeKota = null;
  document.querySelectorAll('.city-chip').forEach((c) => {
    c.classList.remove('is-active');
    c.setAttribute('aria-pressed', 'false');
  });
}

function selectKelurahan(kode, animateMap = true, { preserveTab = false } = {}) {
  state.selectedKodeKel = kode || null;
  if (state.selectedKodeKel) {
    state.activeStation = null;
    state.map?.clearStationRadius();
  }
  clearActiveKota();
  if (state.selectedKodeKel) syncCalcKelLabel(state.selectedKodeKel);
  writeHashState();

  if (state.map) {
    if (state.selectedKodeKel) state.map.selectKelurahan(state.selectedKodeKel, animateMap);
    else state.map.resetView(animateMap);
  }
  document.getElementById('btn-kep-seribu')?.classList.remove('is-active');
  if (!preserveTab && state.activeTab !== 'wilayah' && state.selectedKodeKel) switchTab('wilayah');
  refreshWilayahPanel();

  if (!preserveTab && window.innerWidth < 1024 && state.selectedKodeKel) {
    const sp = document.getElementById('side-panel');
    if (sp && sp.dataset.snap === 'ringkas') sp.dataset.snap = 'setengah';
  }
}

function updateLisaButtonVisibility() {
  const btn = document.getElementById('btn-metric-lisa');
  if (!btn) return;
  const active = state.spatialAnalysis?.status === 'aktif';
  btn.hidden = !active;
  if (!active && state.activeMetric === 'lisa') {
    setMetric(defaultMetric());
  }
}

/** Harga/m², Yield, Pertumbuhan, dan ROI baru tampil setelah sampel dimuat. */
function updateSampleButtonsVisibility() {
  const ada = hasSample();
  document.querySelectorAll('[data-sample]').forEach((el) => { el.hidden = !ada; });
  if (!ada && SAMPLE_METRICS.has(state.activeMetric)) setMetric(defaultMetric());
}

function syncContextControlUi() {
  const mode = state.map?.getContextMode?.() || 'off';
  const btn = document.getElementById('btn-toggle-transit');
  if (btn) {
    const active = mode !== 'off';
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
    btn.title = mode === 'full'
      ? 'Menampilkan jalur MRT/LRT/KRL, stasiun & arteri (klik untuk sembunyikan)'
      : mode === 'artery'
        ? 'Menampilkan arteri/tol tipis untuk konteks fasilitas (klik untuk tampilkan jalur rel)'
        : 'Overlay jalur disembunyikan otomatis agar peta bersih (klik untuk tampilkan)';
  }
  renderMapLegend(document.getElementById('map-legend'), state.activeMetric, state.map?.getScale(), mode);
}

function setMetric(metricKey) {
  const boleh = VALID_METRICS.has(metricKey) && (hasSample() || !SAMPLE_METRICS.has(metricKey));
  state.activeMetric = boleh ? metricKey : defaultMetric();
  if (state.sorotan !== null) {
    state.sorotan = null;
    state.map?.setFilterMatches(isScreenerActive() ? new Set(computeScreenerMatches().map((k) => k.kode_kel)) : null);
  }
  document.querySelectorAll('[data-metric]').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.metric === state.activeMetric);
    b.setAttribute('aria-pressed', String(b.dataset.metric === state.activeMetric));
  });
  state.map?.setMetric(state.activeMetric);
  syncContextControlUi();
  writeHashState();
  if (!state.selectedKodeKel && !state.activeStation) refreshWilayahPanel();
}

function setDemoBadges(on) {
  const b = document.getElementById('dev-badge');
  const w = document.getElementById('map-dev-watermark');
  const ex = document.getElementById('btn-exit-demo');
  if (b) b.hidden = !on;
  if (w) w.hidden = !on;
  if (ex) ex.hidden = !on;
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
  renderMapLegend(document.getElementById('map-legend'), state.activeMetric, scale, state.showContext);
  updateLisaButtonVisibility();
  updateSampleButtonsVisibility();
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
    <div class="calc-kpi-item"><span class="metric-label">ROI riil/thn</span><span class="metric-val ${p.p50 < 0 ? 'is-cyan' : 'is-lamp'}">${fmtPct(p.p50, 1, true)}</span></div>
    <div class="calc-kpi-item"><span class="metric-label">IRR/thn</span><span class="metric-val">${roi.irrTahunanPct !== null ? fmtPct(roi.irrTahunanPct, 1, true) : '—'}</span></div>
    <div class="calc-kpi-item"><span class="metric-label">Yield net/thn</span><span class="metric-val">${fmtPct(roi.netYieldPct, 1)}</span></div>`;

  document.getElementById('calc-sentence').innerHTML =
    `Dalam <strong>${inputs.periodeTahun} thn</strong>, estimasi ROI riil <strong>${fmtPct(p.p50, 1, true)}/thn</strong> (P10–P90: ${fmtPct(p.p10, 1, true)} s.d. ${fmtPct(p.p90, 1, true)}/thn), vs Deposito riil ${fmtPct(dep.tahunanRiilPct, 1, true)}/thn (setelah pajak).`;

  const totalLine = document.getElementById('calc-total-line');
  if (totalLine) {
    const cf1 = fmtRpShort(roi.arusKasBulananTahun1);
    const cfFloat = roi.arusKasBulananFloating !== null ? ` · Float ${fmtRpShort(roi.arusKasBulananFloating)}/bln` : '';
    totalLine.textContent = `Total ${inputs.periodeTahun} thn (riil): Properti ${fmtPct(pt.p50, 1, true)} vs Dep. ${fmtPct(dep.totalRiilPct, 1, true)} · Kas ${cf1}/bln${cfFloat}.`;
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
      dtEl.innerHTML = `<div class="dt-head is-ok">Melampaui Deposito riil (+${fmtNum(tgt.targetRealAnnualPct, 1)}%/thn)</div>`;
    } else {
      const nego = tgt.hargaBeliMaksIdr !== null
        ? `<span>Nego maks</span><strong>${fmtRpShort(tgt.hargaBeliMaksIdr)} (${fmtPct(tgt.diskonNegoPct, 1, true)})</strong>`
        : '';
      const minSewa = tgt.sewaBulananMinIdr !== null
        ? `<span>Atau sewa min</span><strong>${fmtRpShort(tgt.sewaBulananMinIdr)}/bln</strong>`
        : '';
      const minG = tgt.pertumbuhanMinPct !== null
        ? `<span>Atau tumbuh min</span><strong>${fmtPct(tgt.pertumbuhanMinPct, 1, true)}/thn</strong>`
        : '';
      dtEl.innerHTML = `<div class="dt-head">Agar setara Deposito riil (${fmtPct(tgt.targetRealAnnualPct, 1, true)}/thn)</div>
        <div class="dt-rows">${nego ? `<div>${nego}</div>` : ''}${minSewa ? `<div>${minSewa}</div>` : ''}${minG ? `<div>${minG}</div>` : ''}</div>`;
    }
  }
  if (dSec) dSec.hidden = false;

  const evalStd = evaluateInvestmentMetrics(inputs, roi, mc, dep.tahunanRiilPct, {
    transitScore: state.transitAccess?.kelurahan?.[inputs.kodeKel]?.s ?? null,
    amenityScore: state.amenities?.kelurahan?.[inputs.kodeKel]?.s ?? null,
  });
  renderCalcEvalStd(document.getElementById('calc-eval-std'), evalStd, inputs);
  renderCalcNjop(document.getElementById('calc-njop'), inputs, kelObj);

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
    selectKelurahan(null, true);
    switchTab('wilayah');
  });

  // Tablist dengan navigasi panah kiri/kanan (ARIA)
  const tabBtns = Array.from(document.querySelectorAll('.panel-tab'));
  tabBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const dir = e.key === 'ArrowRight' ? 1 : -1;
        const next = tabBtns[(idx + dir + tabBtns.length) % tabBtns.length];
        next.focus();
        switchTab(next.dataset.tab);
      }
    });
  });

  document.querySelectorAll('[data-metric]').forEach((btn) => {
    btn.addEventListener('click', () => setMetric(btn.dataset.metric));
  });

  // Toggle jalur MRT/LRT/KRL & tol (override manual atas smart layering)
  document.getElementById('btn-toggle-transit')?.addEventListener('click', () => {
    const curMode = state.map?.getContextMode?.() || 'off';
    const nextOn = curMode !== 'full';
    state.showContext = nextOn;
    state.map?.setShowContext(nextOn);
    syncContextControlUi();
  });

  // Onboarding pill ringan
  const onboard = document.getElementById('onboard-pill');
  if (onboard && readStorage(ONBOARD_KEY) !== '1') {
    onboard.hidden = false;
  }
  document.getElementById('btn-onboard-close')?.addEventListener('click', () => {
    if (onboard) onboard.hidden = true;
    writeStorage(ONBOARD_KEY, '1');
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

  // Opsi A: Interaksi chip 5 kota administrasi (hover sorot, klik fokus)
  document.querySelectorAll('.city-chip').forEach((chip) => {
    const wid = chip.dataset.kota;
    chip.setAttribute('aria-pressed', 'false');
    chip.addEventListener('pointerenter', () => state.map?.setHoverKota(wid));
    chip.addEventListener('pointerleave', () => state.map?.setHoverKota(null));
    chip.addEventListener('focus', () => state.map?.setHoverKota(wid));
    chip.addEventListener('blur', () => state.map?.setHoverKota(null));
    chip.addEventListener('click', () => {
      document.getElementById('btn-kep-seribu')?.classList.remove('is-active');
      if (state.activeKota === wid) {
        clearActiveKota();
        state.map?.focusKota(null);
      } else {
        state.activeKota = wid;
        state.selectedKodeKel = null;
        writeHashState();
        document.querySelectorAll('.city-chip').forEach((c) => {
          const on = c.dataset.kota === wid;
          c.classList.toggle('is-active', on);
          c.setAttribute('aria-pressed', String(on));
        });
        state.map?.focusKota(wid);
        refreshWilayahPanel();
      }
    });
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
    } else if (e.key === 'Escape') {
      const pop = document.getElementById('sources-popover');
      if (pop && !pop.hidden) { setPopoverOpen(false); return; }
      if (state.activeStation) {
        clearStationMode(true);
        return;
      }
      if (state.selectedKodeKel || state.activeKota) {
        clearActiveKota();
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
    const h = readHashState();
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

async function boot() {
  hydrateIcons();
  const initHash = readHashState();

  const [marketRes, benchRes, regRes, kelGeoRes, kotaGeoRes, ctxRes, trRes, amRes, demoRes, swRes, taxRes, mediaRes, offRes] = await Promise.all([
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
  ]);
  for (const r of [marketRes, benchRes, regRes, kelGeoRes, kotaGeoRes, ctxRes, trRes, amRes, demoRes, swRes, taxRes, mediaRes, offRes]) {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
  }

  state.market = await marketRes.json();
  state.benchmarks = await benchRes.json();
  state.official = await offRes.json();
  state.repoRegionMetrics = attachOfficial(await regRes.json(), state.official);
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

  const tooltip = document.getElementById('map-tooltip');
  let lastTipKey = '';
  let cachedStageW = 0;
  let cachedStageH = 0;
  const updateStageSize = () => {
    if (!tooltip?.parentElement) return;
    cachedStageW = tooltip.parentElement.clientWidth;
    cachedStageH = tooltip.parentElement.clientHeight;
  };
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

  document.querySelectorAll('[data-metric]').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.metric === state.activeMetric);
  });
  syncContextControlUi();
  updateLisaButtonVisibility();
  updateSampleButtonsVisibility();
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
