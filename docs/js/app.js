/**
 * Entrypoint Utama — Jakarta Property ROI Observatory ("CITY LIGHT")
 * Zero-dependency (tanpa Leaflet, tanpa Chart.js, tanpa CDN eksternal).
 * Seluruh logika ROI, Monte Carlo, & statistik spasial Moran/LISA tetap utuh.
 */

import { hydrateIcons } from './icons.js';
import { createCityLightMap, getMetricValue } from './jakarta-map.js';
import { calculatePropertyRoi, compareAlternativeAssets, checkAssumptionWarnings } from './roi-engine.js';
import { runMonteCarloSimulation } from './monte-carlo.js';
import { analyzeSpatialPricing, parseUserListingCsv, buildBlankListingCsvTemplate } from './spatial-stats.js';
import { renderMonteCarloSvg, renderAssetCompareSvg } from './charts.js';
import {
  fmtPct,
  formatMetricValue,
  renderMapLegend,
  renderJakartaSummaryView,
  renderKelurahanDetailView,
  renderCalcCosts,
  renderDataTabContent,
  renderSourcesPopover,
  exportCalcCsv,
} from './ui.js';

const IS_DEV = new URLSearchParams(window.location.search).get('dev') === '1';

const state = {
  market: null,
  benchmarks: null,
  repoRegionMetrics: null,
  activeRegionMetrics: null,
  allKelMap: new Map(),
  kelGeojson: null,
  kotaGeojson: null,
  contextLines: null,
  spatialWeights: null,
  spatialAnalysis: null,
  mediaMap: {},
  mediaMeta: null,
  taxCfg: null,
  jktAvg: { harga: null, yield: null, growth: null, roi: null },
  activeTab: 'wilayah',
  activeMetric: 'harga',
  selectedKodeKel: null,
  map: null,
  searchMatches: [],
  searchIndex: -1,
  usingLocalCsv: false,
};

function computeJakartaAverages(metrics) {
  const avg = (fn) => {
    const vals = metrics.kelurahan.map(fn).filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v))).map(Number);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  };
  return {
    harga: avg((k) => k.median_harga_m2_idr),
    yield: avg((k) => k.gross_yield_pct),
    growth: avg((k) => k.pertumbuhan_yoy_pct),
    roi: avg((k) => k.estimasi_roi_pct),
  };
}

function setHashKode(kode) {
  const target = kode ? `#kel=${encodeURIComponent(kode)}` : '';
  if (window.location.hash !== target) {
    window.history.replaceState(null, '', target || window.location.pathname + window.location.search);
  }
}

function readHashKode() {
  const m = window.location.hash.match(/^#kel=([0-9.]+)$/);
  return m ? decodeURIComponent(m[1]) : null;
}

function switchTab(tabId) {
  state.activeTab = tabId;
  document.querySelectorAll('.panel-tab').forEach((btn) => {
    btn.setAttribute('aria-selected', String(btn.dataset.tab === tabId));
  });
  document.getElementById('view-wilayah').hidden = tabId !== 'wilayah';
  document.getElementById('view-kalkulator').hidden = tabId !== 'kalkulator';
  document.getElementById('view-data').hidden = tabId !== 'data';
  document.getElementById('panel-scroll').scrollTop = 0;

  if (tabId === 'kalkulator') recomputeCalculator();
  if (tabId === 'data') {
    renderDataTabContent(state.market, state.activeRegionMetrics, state.spatialAnalysis, state.spatialWeights);
  }
}

function setPopoverOpen(open) {
  const pop = document.getElementById('sources-popover');
  const btn = document.getElementById('btn-sources-popover');
  if (!pop || !btn) return;
  pop.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
}

function refreshWilayahPanel() {
  const host = document.getElementById('view-wilayah');
  if (!host) return;
  const item = state.selectedKodeKel ? state.allKelMap.get(state.selectedKodeKel) : null;
  if (!item) {
    renderJakartaSummaryView(
      host,
      state.market,
      state.benchmarks,
      state.activeRegionMetrics,
      (kode) => selectKelurahan(kode, true),
      () => setPopoverOpen(true)
    );
    return;
  }
  const swItem = state.spatialWeights?.kelurahan?.[item.kode_kel] || null;
  const lisaItem = state.spatialAnalysis?.lisaByKode?.[item.kode_kel] || null;
  const mediaItem = state.mediaMap[item.kode_kel] || null;

  renderKelurahanDetailView(host, item, swItem, lisaItem, mediaItem, state.jktAvg, state.allKelMap, {
    onClose: () => selectKelurahan(null, true),
    onSelectNeighbor: (nbrKode) => selectKelurahan(nbrKode, true),
    onCalcHere: (kelItem) => {
      const sel = document.getElementById('inp-kelurahan');
      if (sel) sel.value = kelItem.kode_kel;
      if (kelItem.median_harga_m2_idr) {
        document.getElementById('inp-harga').value = String(Math.round(kelItem.median_harga_m2_idr * 90));
      }
      if (kelItem.median_sewa_tahunan_idr) {
        document.getElementById('inp-sewa').value = String(Math.round(kelItem.median_sewa_tahunan_idr / 12));
      }
      switchTab('kalkulator');
    },
    onOpenSources: () => setPopoverOpen(true),
  });
}

function selectKelurahan(kode, animateMap = true) {
  state.selectedKodeKel = kode || null;
  setHashKode(state.selectedKodeKel);
  if (state.map) {
    if (state.selectedKodeKel) state.map.selectKelurahan(state.selectedKodeKel, animateMap);
    else state.map.resetView(animateMap);
  }
  document.getElementById('btn-kep-seribu')?.classList.remove('is-active');
  if (state.activeTab !== 'wilayah' && state.selectedKodeKel) switchTab('wilayah');
  refreshWilayahPanel();

  // Di mobile bila kelurahan dipilih, naikkan sheet ke setengah agar detail langsung terlihat
  if (window.innerWidth < 1024 && state.selectedKodeKel) {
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
    setMetric('harga');
  }
}

function setMetric(metricKey) {
  state.activeMetric = metricKey;
  document.querySelectorAll('[data-metric]').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.metric === metricKey);
  });
  const scale = state.map?.setMetric(metricKey);
  renderMapLegend(document.getElementById('map-legend'), metricKey, scale);
}

function applyMetrics(nextMetrics, isLocalCsv = false) {
  state.activeRegionMetrics = nextMetrics;
  state.usingLocalCsv = isLocalCsv;
  state.allKelMap = new Map(nextMetrics.kelurahan.map((k) => [k.kode_kel, k]));
  state.jktAvg = computeJakartaAverages(nextMetrics);
  state.spatialAnalysis = analyzeSpatialPricing(nextMetrics, state.spatialWeights);

  const scale = state.map?.setData(nextMetrics, state.spatialAnalysis);
  renderMapLegend(document.getElementById('map-legend'), state.activeMetric, scale);
  updateLisaButtonVisibility();
  const resetBtn = document.getElementById('btn-reset-csv');
  if (resetBtn) resetBtn.hidden = !isLocalCsv;

  refreshWilayahPanel();
  if (state.activeTab === 'data') {
    renderDataTabContent(state.market, state.activeRegionMetrics, state.spatialAnalysis, state.spatialWeights);
  }
}

// ---------- Autocomplete Pencarian Kelurahan (shortcut "/") ----------
function closeSearchList() {
  const list = document.getElementById('kel-listbox');
  const inp = document.getElementById('kel-search');
  if (list) list.hidden = true;
  if (inp) inp.setAttribute('aria-expanded', 'false');
  state.searchIndex = -1;
}

function renderSearchList(query) {
  const list = document.getElementById('kel-listbox');
  const inp = document.getElementById('kel-search');
  if (!list || !inp) return;
  const q = query.trim().toLowerCase();
  const matches = state.activeRegionMetrics.kelurahan
    .filter((k) => !q || k.nama_kel.toLowerCase().includes(q) || k.nama_kec.toLowerCase().includes(q) || k.nama_kota.toLowerCase().includes(q))
    .slice(0, 10);

  state.searchMatches = matches;
  state.searchIndex = matches.length ? 0 : -1;

  if (!matches.length) {
    list.innerHTML = `<li class="search-empty">Kelurahan tidak ditemukan</li>`;
  } else {
    const lisaByKode = state.spatialAnalysis?.lisaByKode || {};
    list.innerHTML = matches.map((k, idx) => {
      const v = getMetricValue(k, lisaByKode[k.kode_kel], state.activeMetric);
      const valStr = v !== null && v !== undefined ? formatMetricValue(v, state.activeMetric) : '—';
      return `<li class="search-option" role="option" data-opt-idx="${idx}" aria-selected="${idx === 0}">
        <div>
          <div class="search-opt-name">${k.nama_kel}</div>
          <div class="search-opt-meta">${k.nama_kec} · ${k.nama_kota}</div>
        </div>
        <span class="search-opt-val">${valStr}</span>
      </li>`;
    }).join('');
    list.querySelectorAll('[data-opt-idx]').forEach((li) => {
      li.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const item = state.searchMatches[Number(li.dataset.optIdx)];
        if (item) {
          inp.value = item.nama_kel;
          closeSearchList();
          selectKelurahan(item.kode_kel, true);
        }
      });
    });
  }
  list.hidden = false;
  inp.setAttribute('aria-expanded', 'true');
}

// ---------- Kalkulator ROI ----------
function populateKelSelect() {
  const sel = document.getElementById('inp-kelurahan');
  if (!sel) return;
  const sorted = state.activeRegionMetrics.kelurahan.slice().sort((a, b) => a.nama_kel.localeCompare(b.nama_kel, 'id'));
  sel.innerHTML = sorted.map((k) => `<option value="${k.kode_kel}">${k.nama_kel} · ${k.nama_kota.replace('Jakarta ', 'Jak')}</option>`).join('');
  if (state.selectedKodeKel) sel.value = state.selectedKodeKel;
  else sel.value = '31.71.06.1001';
}

function readCalcInputs() {
  const pakaiKpr = document.getElementById('inp-skema').value === 'kpr';
  const kodeKel = document.getElementById('inp-kelurahan').value;
  const kelItem = state.allKelMap.get(kodeKel);
  return {
    kodeKel,
    wilayah: kelItem?.wilayah_id || 'jkt_pusat',
    hargaBeli: Number(document.getElementById('inp-harga').value) || 0,
    jenisProperti: document.getElementById('inp-jenis').value,
    luasM2: Number(document.getElementById('inp-luas').value) || 1,
    statusPerolehan: document.getElementById('inp-status-bphtb').value,
    rasioNjopPct: Number(document.getElementById('inp-rasio-njop').value) || 70,
    pakaiKpr,
    dpPct: pakaiKpr ? Number(document.getElementById('inp-dp').value) || 20 : 100,
    bungaKprPct: Number(document.getElementById('inp-bunga').value) || 0,
    tenorKprTahun: Number(document.getElementById('inp-tenor').value) || 15,
    sewaBulanan: Number(document.getElementById('inp-sewa').value) || 0,
    vacancyPct: Number(document.getElementById('inp-vacancy').value) || 0,
    iplBulanan: Number(document.getElementById('inp-ipl').value) || 0,
    periodeTahun: Number(document.getElementById('inp-periode').value) || 10,
    pertumbuhanHargaPct: Number(document.getElementById('inp-growth').value) || 0,
    inflasiPct: Number(document.getElementById('inp-inflasi').value) || 0,
    komisiJualPct: Number(document.getElementById('inp-komisi').value) || 0,
    sdGrowthPct: Number(document.getElementById('inp-sd').value) || 2.5,
  };
}

function resetCalcDefaults() {
  const histCagr = state.market.statistik_historis.jabodebek_banten_2022_2026.cagr_total_pct;
  const ac = state.benchmarks.acuan_suku_bunga;
  const sp = state.benchmarks.seri_pasar;
  document.getElementById('inp-harga').value = '1500000000';
  document.getElementById('inp-jenis').value = 'rumah';
  document.getElementById('inp-luas').value = '90';
  document.getElementById('inp-status-bphtb').value = 'pertama';
  document.getElementById('inp-rasio-njop').value = '70';
  document.getElementById('inp-skema').value = 'kpr';
  document.getElementById('inp-dp').value = '20';
  document.getElementById('inp-bunga').value = String(ac.suku_bunga_kpr_bi.nilai_pct);
  document.getElementById('inp-tenor').value = '15';
  document.getElementById('inp-sewa').value = '0';
  document.getElementById('inp-vacancy').value = '10';
  document.getElementById('inp-ipl').value = '500000';
  document.getElementById('inp-periode').value = '10';
  document.getElementById('inp-growth').value = String(histCagr);
  document.getElementById('inp-inflasi').value = String(ac.inflasi_acuan.nilai_pct);
  document.getElementById('inp-komisi').value = String((state.taxCfg.komisi_agen_jual.tarif * 100).toFixed(1));
  document.getElementById('inp-sd').value = '2.5';
  document.getElementById('bench-dep').value = String(ac.deposito_lps.nilai_pct);
  document.getElementById('bench-sbn').value = String(ac.sbn_10y.nilai_pct);
  document.getElementById('bench-emas').value = String(sp.emas_idr.cagr_tahunan_pct ?? 0);
  document.getElementById('bench-ihsg').value = String(sp.ihsg.cagr_tahunan_pct ?? 0);
}

let lastCalc = null;
function recomputeCalculator() {
  if (!state.taxCfg || !state.market || !state.benchmarks) return;
  const isKpr = document.getElementById('inp-skema').value === 'kpr';
  document.querySelectorAll('[data-kpr-only]').forEach((el) => { el.style.display = isKpr ? '' : 'none'; });

  const inputs = readCalcInputs();
  const rates = {
    depositoPct: Number(document.getElementById('bench-dep').value) || 0,
    sbnPct: Number(document.getElementById('bench-sbn').value) || 0,
    emasPct: Number(document.getElementById('bench-emas').value) || 0,
    ihsgPct: Number(document.getElementById('bench-ihsg').value) || 0,
  };
  const roi = calculatePropertyRoi(inputs, state.taxCfg);
  const mc = runMonteCarloSimulation(inputs, state.taxCfg, {
    iterations: 2000, seed: 2026, sdGrowthPct: inputs.sdGrowthPct, sdInflationPct: 1.0, sdVacancyPct: 8.0,
  });
  const assets = compareAlternativeAssets(inputs.periodeTahun, inputs.inflasiPct, rates, state.taxCfg);
  const warnings = checkAssumptionWarnings(inputs, state.market, state.benchmarks);
  lastCalc = { inputs, roi, mc, assets };

  const p = mc.roiRiilTahunan;
  document.getElementById('calc-kpis').innerHTML = `
    <div class="calc-kpi-item"><span class="metric-label">ROI Riil</span><span class="metric-val ${p.p50 < 0 ? 'is-cyan' : 'is-lamp'}">${fmtPct(p.p50, 1, true)}</span></div>
    <div class="calc-kpi-item"><span class="metric-label">IRR</span><span class="metric-val">${roi.irrTahunanPct !== null ? fmtPct(roi.irrTahunanPct, 1, true) : '—'}</span></div>
    <div class="calc-kpi-item"><span class="metric-label">Yield Net</span><span class="metric-val">${fmtPct(roi.netYieldPct, 1)}</span></div>`;

  document.getElementById('calc-sentence').innerHTML =
    `Dalam <strong>${inputs.periodeTahun} thn</strong>, estimasi ROI riil <strong>${fmtPct(p.p50, 1, true)}</strong> (${fmtPct(p.p10, 1)} s.d. ${fmtPct(p.p90, 1)}), vs Deposito ${fmtPct(assets[0].tahunanRiilPct, 1, true)}.`;

  renderMonteCarloSvg(document.getElementById('calc-mc-chart'), mc);
  renderAssetCompareSvg(document.getElementById('calc-assets-chart'), p.p50, p.p10, p.p90, assets);
  renderCalcCosts(document.getElementById('calc-costs'), roi, inputs);

  document.getElementById('calc-warnings').innerHTML = warnings
    .slice(0, 2)
    .map((w) => `<div class="warn-line">${w}</div>`)
    .join('');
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
    if (Math.abs(dy) < 12) {
      nextIdx = (curIdx + 1) % order.length;
    } else if (dy < -30) {
      nextIdx = Math.min(order.length - 1, curIdx + 1);
    } else if (dy > 30) {
      nextIdx = Math.max(0, curIdx - 1);
    }
    sheet.dataset.snap = order[nextIdx];
  });
}

function wireEvents() {
  document.getElementById('btn-home')?.addEventListener('click', (e) => {
    e.preventDefault();
    selectKelurahan(null, true);
    switchTab('wilayah');
  });

  document.querySelectorAll('.panel-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.querySelectorAll('[data-metric]').forEach((btn) => {
    btn.addEventListener('click', () => setMetric(btn.dataset.metric));
  });

  document.getElementById('btn-zoom-in')?.addEventListener('click', () => state.map?.zoomBy(1.45));
  document.getElementById('btn-zoom-out')?.addEventListener('click', () => state.map?.zoomBy(1 / 1.45));
  document.getElementById('btn-reset-map')?.addEventListener('click', () => {
    document.getElementById('btn-kep-seribu')?.classList.remove('is-active');
    selectKelurahan(null, true);
  });
  document.getElementById('btn-kep-seribu')?.addEventListener('click', (e) => {
    e.currentTarget.classList.add('is-active');
    state.selectedKodeKel = null;
    setHashKode(null);
    state.map?.focusKepSeribu();
    refreshWilayahPanel();
  });

  // Popover Sumber & catatan
  document.getElementById('btn-sources-popover')?.addEventListener('click', () => {
    const pop = document.getElementById('sources-popover');
    setPopoverOpen(pop.hidden);
  });
  document.getElementById('btn-close-popover')?.addEventListener('click', () => setPopoverOpen(false));
  document.getElementById('btn-open-sources-from-data')?.addEventListener('click', () => setPopoverOpen(true));
  document.addEventListener('click', (e) => {
    const pop = document.getElementById('sources-popover');
    const btn = document.getElementById('btn-sources-popover');
    if (pop && !pop.hidden && !pop.contains(e.target) && !btn.contains(e.target)) setPopoverOpen(false);
  });

  // Keyboard shortcuts: "/" fokus cari, Escape tutup popover / reset kamera
  const searchInp = document.getElementById('kel-search');
  searchInp?.addEventListener('focus', () => renderSearchList(searchInp.value));
  searchInp?.addEventListener('input', () => renderSearchList(searchInp.value));
  searchInp?.addEventListener('blur', () => setTimeout(closeSearchList, 140));
  searchInp?.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && state.searchMatches.length) {
      e.preventDefault();
      state.searchIndex = (state.searchIndex + 1) % state.searchMatches.length;
    } else if (e.key === 'ArrowUp' && state.searchMatches.length) {
      e.preventDefault();
      state.searchIndex = (state.searchIndex - 1 + state.searchMatches.length) % state.searchMatches.length;
    } else if (e.key === 'Enter' && state.searchIndex >= 0 && state.searchMatches[state.searchIndex]) {
      e.preventDefault();
      const item = state.searchMatches[state.searchIndex];
      searchInp.value = item.nama_kel;
      closeSearchList();
      selectKelurahan(item.kode_kel, true);
      return;
    } else if (e.key === 'Escape') {
      closeSearchList();
      searchInp.blur();
      return;
    }
    document.querySelectorAll('#kel-listbox [data-opt-idx]').forEach((li) => {
      li.setAttribute('aria-selected', String(Number(li.dataset.optIdx) === state.searchIndex));
    });
  });

  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    if (e.key === '/' && tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
      e.preventDefault();
      searchInp?.focus();
    } else if (e.key === 'Escape') {
      const pop = document.getElementById('sources-popover');
      if (pop && !pop.hidden) { setPopoverOpen(false); return; }
      if (state.selectedKodeKel) selectKelurahan(null, true);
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
        fb.innerHTML = `<div class="feedback-msg is-ok">${laporan.barisValid} baris valid · ${laporan.kelurahanTerisi} kelurahan${laporan.barisDitolak ? ` (${laporan.barisDitolak} ditolak)` : ''}.</div>`;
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

  document.getElementById('btn-reset-csv')?.addEventListener('click', () => {
    applyMetrics(state.repoRegionMetrics, false);
    document.getElementById('csv-feedback').innerHTML = '';
  });

  // Kalkulator events
  document.getElementById('view-kalkulator')?.addEventListener('input', recomputeCalculator);
  document.getElementById('view-kalkulator')?.addEventListener('change', recomputeCalculator);
  document.getElementById('btn-calc-reset')?.addEventListener('click', () => {
    resetCalcDefaults();
    recomputeCalculator();
  });
  document.getElementById('btn-calc-csv')?.addEventListener('click', () => {
    if (lastCalc) exportCalcCsv(lastCalc.inputs, lastCalc.roi, lastCalc.mc, lastCalc.assets);
  });

  wireBottomSheet();
}

async function boot() {
  hydrateIcons();

  const [marketRes, benchRes, regRes, kelGeoRes, kotaGeoRes, ctxRes, swRes, taxRes, mediaRes] = await Promise.all([
    fetch('data/market_summary.json'),
    fetch('data/benchmarks.json'),
    fetch('data/region_metrics.json'),
    fetch('data/kelurahan_jakarta.geojson'),
    fetch('data/regions_jakarta.geojson'),
    fetch('data/jakarta_context_lines.geojson'),
    fetch('data/spatial_weights_jakarta.json'),
    fetch('config/tax.json'),
    fetch('data/kelurahan-media.json'),
  ]);

  state.market = await marketRes.json();
  state.benchmarks = await benchRes.json();
  state.repoRegionMetrics = await regRes.json();
  state.kelGeojson = await kelGeoRes.json();
  state.kotaGeojson = await kotaGeoRes.json();
  state.contextLines = await ctxRes.json();
  state.spatialWeights = await swRes.json();
  state.taxCfg = await taxRes.json();
  const mediaJson = await mediaRes.json();
  state.mediaMap = mediaJson.items || {};
  state.mediaMeta = mediaJson.metadata || null;

  let initialMetrics = state.repoRegionMetrics;
  if (IS_DEV) {
    const { buildDevFixture } = await import('../dev/fixture.js');
    initialMetrics = buildDevFixture(state.repoRegionMetrics, state.spatialWeights);
    document.getElementById('dev-badge').hidden = false;
    document.getElementById('map-dev-watermark').hidden = false;
  }

  state.activeRegionMetrics = initialMetrics;
  state.allKelMap = new Map(initialMetrics.kelurahan.map((k) => [k.kode_kel, k]));
  state.jktAvg = computeJakartaAverages(initialMetrics);
  state.spatialAnalysis = analyzeSpatialPricing(initialMetrics, state.spatialWeights);

  const hashKode = readHashKode();
  state.selectedKodeKel = hashKode && state.allKelMap.has(hashKode) ? hashKode : null;

  const tooltip = document.getElementById('map-tooltip');
  state.map = createCityLightMap({
    canvas: document.getElementById('city-map-canvas'),
    kelurahanGeojson: state.kelGeojson,
    kotaOverlayGeojson: state.kotaGeojson,
    contextLinesGeojson: state.contextLines,
    regionMetrics: state.activeRegionMetrics,
    spatialWeights: state.spatialWeights,
    spatialAnalysis: state.spatialAnalysis,
    metricKey: state.activeMetric,
    selectedKodeKel: state.selectedKodeKel,
    formatValue: formatMetricValue,
    onSelect: (kode) => selectKelurahan(kode, true),
    onHover: (item, sx, sy, valText) => {
      if (!tooltip) return;
      if (!item) { tooltip.hidden = true; return; }
      tooltip.innerHTML = `<div class="map-tooltip-name">${item.nama_kel}</div>
        <div class="map-tooltip-meta">${item.nama_kec}</div>
        <div class="map-tooltip-val">${valText}</div>`;
      tooltip.hidden = false;
      const stageRect = tooltip.parentElement.getBoundingClientRect();
      const tx = Math.min(stageRect.width - 170, Math.max(10, sx + 14));
      const ty = Math.min(stageRect.height - 64, Math.max(10, sy - 10));
      tooltip.style.left = `${tx}px`;
      tooltip.style.top = `${ty}px`;
    },
  });

  renderMapLegend(document.getElementById('map-legend'), state.activeMetric, state.map.getScale());
  updateLisaButtonVisibility();
  populateKelSelect();
  resetCalcDefaults();
  renderSourcesPopover(
    document.getElementById('sources-popover-body'),
    state.market,
    state.benchmarks,
    state.contextLines,
    state.mediaMeta,
    state.taxCfg
  );
  refreshWilayahPanel();
  wireEvents();
}

boot().catch((err) => {
  console.error('Boot gagal:', err);
  const host = document.getElementById('view-wilayah');
  if (host) host.innerHTML = '<div class="panel-sec"><div class="empty-block">Gagal memuat berkas data lokal.</div></div>';
});
