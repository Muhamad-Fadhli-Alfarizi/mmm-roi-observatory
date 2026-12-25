/**
 * Entrypoint Utama — Jakarta Asset ROI (Night City Glass + Leaflet Satellite + Spatial Stats)
 */

import { hydrateIcons, iconSvg } from './icons.js';
import { createJakartaMap } from './jakarta-map.js';
import {
  calculatePropertyRoi,
  compareAlternativeAssets,
  checkAssumptionWarnings,
} from './roi-engine.js';
import { runMonteCarloSimulation, buildSummarySentence } from './monte-carlo.js';
import {
  analyzeSpatialPricing,
  parseUserListingCsv,
  buildBlankListingCsvTemplate,
} from './spatial-stats.js';
import {
  renderIhprTrend,
  renderShprDetail,
  render18KotaChart,
  renderMonteCarloChart,
  renderAssetCompareChart,
  renderMoranScatterChart,
  renderKelurahanPriceRelChart,
  clearSpatialCharts,
  exportChartPng,
  resizeAllCharts,
} from './charts.js';
import {
  fmtPct,
  renderSummaryKpis,
  renderMapHoverCard,
  renderKelurahanInspector,
  renderKelurahanTable,
  renderSpatialKpis,
  updateMapLegend,
  renderCalcKpis,
  renderCostBreakdown,
  renderTrustTables,
  exportCalcCsv,
} from './ui.js';

const state = {
  market: null,
  benchmarks: null,
  repoRegionMetrics: null,
  activeRegionMetrics: null,
  allKelMap: new Map(),
  kelGeojson: null,
  kotaGeojson: null,
  spatialWeights: null,
  spatialAnalysis: null,
  taxCfg: null,
  activeTab: 'ringkasan',
  summaryChart: 'ihpr',
  spatialView: 'moran',
  trustView: 'sumber',
  selectedKodeKel: '31.71.06.1001', // Menteng, Jakarta Pusat
  mapKotaFilter: 'all',
  mapMetric: 'kelengkapan',
  mapBasemap: 'satellite',
  mapQuery: '',
  relChartMode: 'topologi',
  tableMode: 'kelurahan',
  tblKota: 'all',
  tblKec: 'all',
  tblQuery: '',
  tblPage: 1,
  ihprTipe: 'total',
  shprMode: 'skema',
  mapInstance: null,
  chartsReady: { ihpr: false, shpr: false, kota18: false, kalkulator: false, moran: false },
  lastCalc: null,
  usingLocalCsv: false,
};

function mountMapInto(tabId) {
  const stage = document.getElementById('jakarta-map-stage');
  const h1 = document.getElementById('map-host-ringkasan');
  const h2 = document.getElementById('map-host-wilayah');
  if (!stage || !h1 || !h2) return;
  const target = tabId === 'wilayah' ? h2 : h1;
  if (stage.parentElement !== target) {
    target.appendChild(stage);
    requestAnimationFrame(() => state.mapInstance?.invalidateSize());
    setTimeout(() => state.mapInstance?.invalidateSize(), 120);
  }
}

function switchTab(tabId) {
  state.activeTab = tabId;
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.setAttribute('aria-selected', String(btn.dataset.tab === tabId));
  });
  document.querySelectorAll('.tab-panel').forEach((p) => {
    const active = p.id === `panel-${tabId}`;
    p.hidden = !active;
    p.classList.toggle('is-active', active);
  });

  if (tabId === 'ringkasan' || tabId === 'wilayah') mountMapInto(tabId);
  ensureTabCharts(tabId);
  requestAnimationFrame(() => resizeAllCharts());
}

function switchSummaryChart(mode) {
  state.summaryChart = mode;
  document.querySelectorAll('[data-summary-chart]').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.summaryChart === mode);
  });
  document.getElementById('summary-view-ihpr').hidden = mode !== 'ihpr';
  document.getElementById('summary-view-shpr').hidden = mode !== 'shpr';
  document.getElementById('ihpr-tipe-group').hidden = mode !== 'ihpr';
  document.getElementById('shpr-mode-group').hidden = mode !== 'shpr';

  if (window.Chart && state.market) {
    if (mode === 'ihpr' && !state.chartsReady.ihpr) {
      renderIhprTrend(document.getElementById('chart-ihpr-trend'), state.market, state.ihprTipe);
      state.chartsReady.ihpr = true;
    } else if (mode === 'shpr' && !state.chartsReady.shpr) {
      renderShprDetail(document.getElementById('chart-shpr-detail'), state.market, state.shprMode);
      state.chartsReady.shpr = true;
    }
  }
  requestAnimationFrame(() => resizeAllCharts());
}

function switchSpatialView(viewId) {
  state.spatialView = viewId;
  document.querySelectorAll('[data-spatial-view]').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.spatialView === viewId);
  });
  document.getElementById('spatial-view-moran').hidden = viewId !== 'moran';
  document.getElementById('spatial-view-direktori').hidden = viewId !== 'direktori';
  document.getElementById('spatial-view-kota18').hidden = viewId !== 'kota18';

  if (viewId === 'moran') {
    refreshSpatialSectionCharts();
  } else if (viewId === 'kota18' && !state.chartsReady.kota18 && window.Chart) {
    render18KotaChart(document.getElementById('chart-18-kota'), state.market);
    state.chartsReady.kota18 = true;
  }
  requestAnimationFrame(() => resizeAllCharts());
}

function switchTrustView(viewId) {
  state.trustView = viewId;
  document.querySelectorAll('[data-trust-view]').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.trustView === viewId);
  });
  document.getElementById('trust-view-sumber').hidden = viewId !== 'sumber';
  document.getElementById('trust-view-keandalan').hidden = viewId !== 'keandalan';
  document.getElementById('trust-view-metode').hidden = viewId !== 'metode';
}

function refreshSpatialSectionCharts() {
  if (!window.Chart || !state.spatialWeights) return;
  const isActive = state.spatialAnalysis?.status === 'aktif';
  const moranEmpty = document.getElementById('moran-empty-state');
  const relEmpty = document.getElementById('rel-empty-state');

  if (moranEmpty) moranEmpty.hidden = isActive;
  if (isActive) {
    renderMoranScatterChart(document.getElementById('chart-moran-scatter'), state.spatialAnalysis);
  } else {
    clearSpatialCharts();
  }

  const relTitle = document.getElementById('rel-chart-title');
  const relSub = document.getElementById('rel-chart-sub');
  if (state.relChartMode === 'topologi') {
    if (relEmpty) relEmpty.hidden = true;
    if (relTitle) relTitle.textContent = 'Topologi Spasial 6 Kota';
    if (relSub) relSub.textContent = 'Derajat tetangga Queen & jarak SCBD (geometri nyata).';
    renderKelurahanPriceRelChart(document.getElementById('chart-kel-price-rel'), state.spatialAnalysis, state.spatialWeights, 'topologi');
  } else if (!isActive) {
    if (relEmpty) relEmpty.hidden = false;
    if (relTitle) relTitle.textContent = state.relChartMode === 'jarak' ? 'Jarak SCBD vs Harga/m²' : 'Harga vs Tetangga (Lag)';
    if (relSub) relSub.textContent = 'Memerlukan minimal 8 kelurahan terisi harga jual/m².';
  } else {
    if (relEmpty) relEmpty.hidden = true;
    if (state.relChartMode === 'jarak') {
      const ols = state.spatialAnalysis.relationships?.olsDistance;
      if (relTitle) relTitle.textContent = 'Jarak SCBD vs Harga/m²';
      if (relSub) relSub.textContent = ols
        ? `OLS: r = ${ols.r.toFixed(2)}, slope ${ols.slope.toFixed(2)} Rp jt/km, R² ${(ols.r2 * 100).toFixed(1)}%.`
        : 'Sebaran harga terhadap jarak Sudirman–SCBD.';
    } else {
      if (relTitle) relTitle.textContent = 'Harga vs Tetangga (Lag)';
      if (relSub) relSub.textContent = '12 kelurahan dengan selisih terbesar dari tetangganya.';
    }
    renderKelurahanPriceRelChart(document.getElementById('chart-kel-price-rel'), state.spatialAnalysis, state.spatialWeights, state.relChartMode);
  }
  state.chartsReady.moran = true;
}

function refreshSpatialSummaryUi() {
  const pill = document.getElementById('spatial-data-status-pill');
  const resetBtn = document.getElementById('btn-reset-csv');
  const nObs = state.spatialAnalysis?.nKelurahanTeramati || 0;
  const isActive = state.spatialAnalysis?.status === 'aktif';

  if (pill) {
    if (isActive) {
      pill.className = 'pill pill-high';
      pill.textContent = state.usingLocalCsv ? `CSV Lokal · ${nObs} kel.` : `Data Repo · ${nObs} kel.`;
    } else {
      pill.className = 'pill pill-neutral';
      pill.textContent = `Topologi Aktif · Harga n=${nObs}`;
    }
  }
  if (resetBtn) resetBtn.hidden = !state.usingLocalCsv;

  renderSpatialKpis(document.getElementById('spatial-kpi-grid'), state.spatialAnalysis, state.spatialWeights);
  updateMapLegend(document.getElementById('map-legend-dynamic'), state.mapMetric, isActive);
  if (state.activeTab === 'wilayah' && state.spatialView === 'moran') {
    refreshSpatialSectionCharts();
  }
}

function ensureTabCharts(tabId) {
  if (!window.Chart || !state.market) return;
  if (tabId === 'ringkasan') switchSummaryChart(state.summaryChart);
  if (tabId === 'wilayah') switchSpatialView(state.spatialView);
  if (tabId === 'kalkulator' && !state.chartsReady.kalkulator) {
    state.chartsReady.kalkulator = true;
    recomputeCalculator();
  }
}

function applyActiveRegionMetrics(nextMetrics, isLocalCsv = false) {
  state.activeRegionMetrics = nextMetrics;
  state.usingLocalCsv = isLocalCsv;
  state.allKelMap = new Map(nextMetrics.kelurahan.map((k) => [k.kode_kel, k]));
  state.spatialAnalysis = analyzeSpatialPricing(nextMetrics, state.spatialWeights);

  state.mapInstance?.setData(nextMetrics, state.spatialAnalysis);
  renderTrustTables(
    state.market,
    state.benchmarks,
    nextMetrics,
    state.kelGeojson,
    state.kotaGeojson,
    state.taxCfg,
    state.spatialWeights
  );

  if (isLocalCsv && state.spatialAnalysis.status === 'aktif') {
    state.relChartMode = 'jarak';
    document.querySelectorAll('[data-rel-mode]').forEach((b) => b.classList.toggle('is-active', b.dataset.relMode === 'jarak'));
  } else if (!isLocalCsv && state.spatialAnalysis.status !== 'aktif') {
    state.relChartMode = 'topologi';
    document.querySelectorAll('[data-rel-mode]').forEach((b) => b.classList.toggle('is-active', b.dataset.relMode === 'topologi'));
  }

  refreshSpatialSummaryUi();
  selectKelurahan(state.selectedKodeKel, { zoomIn: false });
}

function showCsvFeedback(message, type = 'success') {
  const el = document.getElementById('csv-upload-feedback');
  if (!el) return;
  if (!message) {
    el.className = 'csv-feedback';
    el.textContent = '';
    return;
  }
  el.className = `csv-feedback is-visible is-${type}`;
  el.innerHTML = message;
}

function refreshTable() {
  const toolbar = document.getElementById('kel-table-toolbar');
  if (toolbar) toolbar.style.display = state.tableMode === 'kelurahan' ? 'flex' : 'none';
  renderKelurahanTable({
    thead: document.getElementById('regions-table-head'),
    tbody: document.getElementById('regions-table-body'),
    paginationEl: document.getElementById('kel-pagination'),
    mode: state.tableMode,
    regionMetrics: state.activeRegionMetrics,
    selectedKodeKel: state.selectedKodeKel,
    kotaFilter: state.tblKota,
    kecFilter: state.tblKec,
    searchQuery: state.tblQuery,
    page: state.tblPage,
    pageSize: 12,
    onSelectKel: (kode) => {
      const item = state.allKelMap.get(kode);
      if (item && state.mapKotaFilter !== 'all' && state.mapKotaFilter !== item.wilayah_id) {
        state.mapKotaFilter = 'all';
        document.getElementById('map-kota-filter').value = 'all';
        state.mapInstance?.setKota('all');
      }
      selectKelurahan(kode, { zoomIn: true });
    },
    onSelectKota: (kotaId) => {
      state.tableMode = 'kelurahan';
      state.tblKota = kotaId;
      state.tblKec = 'all';
      state.tblPage = 1;
      document.querySelectorAll('[data-table-mode]').forEach((b) => b.classList.toggle('is-active', b.dataset.tableMode === 'kelurahan'));
      document.getElementById('tbl-kota-filter').value = kotaId;
      populateTableKecOptions(kotaId);
      state.mapKotaFilter = kotaId;
      document.getElementById('map-kota-filter').value = kotaId;
      state.mapInstance?.setKota(kotaId);
      refreshTable();
    },
    onPageChange: (nextPg) => {
      state.tblPage = nextPg;
      refreshTable();
    },
  });
}

function populateTableKotaOptions() {
  const sel = document.getElementById('tbl-kota-filter');
  if (!sel) return;
  sel.innerHTML = [
    '<option value="all">Semua Kota (6)</option>',
    ...state.activeRegionMetrics.kota.map((k) => `<option value="${k.id}">${k.nama} (${k.jumlah_kelurahan})</option>`),
  ].join('');
}

function populateTableKecOptions(kotaId = 'all') {
  const sel = document.getElementById('tbl-kec-filter');
  if (!sel) return;
  const list = kotaId === 'all'
    ? state.activeRegionMetrics.kecamatan
    : state.activeRegionMetrics.kecamatan.filter((k) => k.wilayah_id === kotaId);
  sel.innerHTML = [
    `<option value="all">Semua Kecamatan (${list.length})</option>`,
    ...list.map((k) => `<option value="${k.kode_kec}">${k.nama_kec}</option>`),
  ].join('');
}

function populateCalcKecOptions(kotaId, targetKec = null) {
  const sel = document.getElementById('inp-kecamatan');
  if (!sel) return;
  const list = state.activeRegionMetrics.kecamatan.filter((k) => k.wilayah_id === kotaId);
  sel.innerHTML = list.map((k) => `<option value="${k.kode_kec}">${k.nama_kec}</option>`).join('');
  if (targetKec && list.some((k) => k.kode_kec === targetKec)) sel.value = targetKec;
}

function populateCalcKelOptions(kodeKec, targetKel = null) {
  const sel = document.getElementById('inp-kelurahan');
  if (!sel) return;
  const list = state.activeRegionMetrics.kelurahan.filter((k) => k.kode_kec === kodeKec);
  sel.innerHTML = list.map((k) => `<option value="${k.kode_kel}">${k.nama_kel}</option>`).join('');
  if (targetKel && list.some((k) => k.kode_kel === targetKel)) sel.value = targetKel;
}

function syncCalcLocation(item) {
  if (!item) return;
  const selKota = document.getElementById('inp-wilayah');
  if (selKota) selKota.value = item.wilayah_id;
  populateCalcKecOptions(item.wilayah_id, item.kode_kec);
  populateCalcKelOptions(item.kode_kec, item.kode_kel);
}

function selectKelurahan(kodeKel, { zoomIn = false } = {}) {
  state.selectedKodeKel = kodeKel;
  state.mapInstance?.setSelected(kodeKel, { zoomIn });
  const item = state.allKelMap.get(kodeKel) || state.activeRegionMetrics.kelurahan[0];
  const swItem = state.spatialWeights?.kelurahan?.[item.kode_kel] || null;
  const lisaItem = state.spatialAnalysis?.lisaByKode?.[item.kode_kel] || null;

  renderKelurahanInspector(
    document.getElementById('region-inspector'),
    item,
    swItem,
    lisaItem,
    state.allKelMap,
    (kelItem) => {
      syncCalcLocation(kelItem);
      switchTab('kalkulator');
      recomputeCalculator();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    (nbrKode) => {
      const nbrItem = state.allKelMap.get(nbrKode);
      if (nbrItem && state.mapKotaFilter !== 'all' && state.mapKotaFilter !== nbrItem.wilayah_id) {
        state.mapKotaFilter = 'all';
        document.getElementById('map-kota-filter').value = 'all';
        state.mapInstance?.setKota('all');
      }
      selectKelurahan(nbrKode, { zoomIn: true });
    },
    (kelItem) => {
      state.mapInstance?.focusSelected(kelItem.kode_kel);
    }
  );
  refreshTable();
}

function readCalculatorInputs() {
  const pakaiKpr = document.getElementById('inp-skema').value === 'kpr';
  const kodeKel = document.getElementById('inp-kelurahan').value;
  const kelItem = state.allKelMap.get(kodeKel);
  return {
    kodeKel,
    namaKel: kelItem?.nama_kel || '',
    namaKec: kelItem?.nama_kec || '',
    hargaBeli: Number(document.getElementById('inp-harga').value) || 0,
    jenisProperti: document.getElementById('inp-jenis').value,
    wilayah: document.getElementById('inp-wilayah').value,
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

function readBenchmarkRates() {
  return {
    depositoPct: Number(document.getElementById('bench-dep').value) || 0,
    sbnPct: Number(document.getElementById('bench-sbn').value) || 0,
    emasPct: Number(document.getElementById('bench-emas').value) || 0,
    ihsgPct: Number(document.getElementById('bench-ihsg').value) || 0,
  };
}

function applyCalculatorDefaults() {
  const histCagr = state.market.statistik_historis.jabodebek_banten_2022_2026.cagr_total_pct;
  const ac = state.benchmarks.acuan_suku_bunga;
  const sp = state.benchmarks.seri_pasar;
  const selKel = state.allKelMap.get(state.selectedKodeKel) || state.activeRegionMetrics.kelurahan[0];

  document.getElementById('inp-harga').value = '1500000000';
  document.getElementById('inp-jenis').value = 'rumah';
  syncCalcLocation(selKel);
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

function toggleKprFields() {
  const isKpr = document.getElementById('inp-skema').value === 'kpr';
  document.querySelectorAll('[data-kpr-only]').forEach((el) => { el.style.display = isKpr ? '' : 'none'; });
}

function recomputeCalculator() {
  if (!state.taxCfg || !state.market || !state.benchmarks) return;
  toggleKprFields();
  const inputs = readCalculatorInputs();
  const rates = readBenchmarkRates();

  const roiRes = calculatePropertyRoi(inputs, state.taxCfg);
  const mcRes = runMonteCarloSimulation(inputs, state.taxCfg, {
    iterations: 2000,
    seed: 2026,
    sdGrowthPct: inputs.sdGrowthPct,
    sdInflationPct: 1.0,
    sdVacancyPct: 8.0,
  });
  const assets = compareAlternativeAssets(inputs.periodeTahun, inputs.inflasiPct, rates, state.taxCfg);
  const warnings = checkAssumptionWarnings(inputs, state.market, state.benchmarks);
  state.lastCalc = { inputs, roi: roiRes, mc: mcRes, assets };

  document.getElementById('calc-summary-sentence').textContent = buildSummarySentence(
    inputs.periodeTahun,
    mcRes,
    assets[0]
  );

  document.getElementById('calc-warnings').innerHTML = warnings
    .map((w) => `<div class="warning-item">${iconSvg('alertTriangle', 15)}<span>${w}</span></div>`)
    .join('');

  renderCalcKpis(document.getElementById('calc-kpi-grid'), roiRes, mcRes);
  renderCostBreakdown(document.getElementById('calc-cost-breakdown'), roiRes, inputs);

  if (state.chartsReady.kalkulator && window.Chart) {
    renderMonteCarloChart(document.getElementById('chart-monte-carlo'), mcRes);
    renderAssetCompareChart(
      document.getElementById('chart-asset-compare'),
      mcRes.roiRiilTahunan.p50,
      mcRes.roiRiilTahunan.p10,
      mcRes.roiRiilTahunan.p90,
      assets
    );
  }
}

function wireEvents() {
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  document.querySelectorAll('[data-jump-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchTab(btn.dataset.jumpTab);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
  document.getElementById('brand-home')?.addEventListener('click', (e) => {
    e.preventDefault();
    switchTab('ringkasan');
  });

  // Sub-page switchers
  document.querySelectorAll('[data-summary-chart]').forEach((btn) => {
    btn.addEventListener('click', () => switchSummaryChart(btn.dataset.summaryChart));
  });
  document.querySelectorAll('[data-spatial-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchSpatialView(btn.dataset.spatialView));
  });
  document.querySelectorAll('[data-trust-view]').forEach((btn) => {
    btn.addEventListener('click', () => switchTrustView(btn.dataset.trustView));
  });

  // Map controls
  document.querySelectorAll('[data-map-basemap]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mapBasemap = btn.dataset.mapBasemap;
      document.querySelectorAll('[data-map-basemap]').forEach((b) => b.classList.toggle('is-active', b === btn));
      state.mapInstance?.setBasemap(state.mapBasemap);
    });
  });
  document.getElementById('btn-map-reset')?.addEventListener('click', () => {
    state.mapKotaFilter = 'all';
    document.getElementById('map-kota-filter').value = 'all';
    state.mapInstance?.setKota('all');
  });
  document.getElementById('map-metric-select')?.addEventListener('change', (e) => {
    state.mapMetric = e.target.value;
    state.mapInstance?.setMetric(state.mapMetric);
    updateMapLegend(
      document.getElementById('map-legend-dynamic'),
      state.mapMetric,
      state.spatialAnalysis?.status === 'aktif'
    );
  });
  document.getElementById('map-kota-filter')?.addEventListener('change', (e) => {
    state.mapKotaFilter = e.target.value;
    state.mapInstance?.setKota(state.mapKotaFilter);
  });
  document.getElementById('map-kel-search')?.addEventListener('input', (e) => {
    state.mapQuery = e.target.value;
    state.mapInstance?.setQuery(state.mapQuery);
  });

  // Grafik hubungan spasial
  document.querySelectorAll('[data-rel-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.relChartMode = btn.dataset.relMode;
      document.querySelectorAll('[data-rel-mode]').forEach((b) => b.classList.toggle('is-active', b === btn));
      refreshSpatialSectionCharts();
    });
  });

  // Impor CSV lokal (100% di browser)
  const fileInput = document.getElementById('inp-upload-csv');
  document.getElementById('btn-upload-csv')?.addEventListener('click', () => fileInput?.click());
  fileInput?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const { regionMetrics, laporan } = parseUserListingCsv(String(reader.result || ''), state.repoRegionMetrics);
        if (laporan.barisValid === 0) {
          const detail = laporan.alasanTolakContoh.length ? ` (${laporan.alasanTolakContoh.join('; ')})` : '';
          showCsvFeedback(`Tidak ada baris valid di <strong>${file.name}</strong>.${detail}`, 'error');
          return;
        }
        applyActiveRegionMetrics(regionMetrics, true);
        const noteTolak = laporan.barisDitolak > 0 ? ` ${laporan.barisDitolak} baris ditolak.` : '';
        const noteMin = laporan.kelurahanTerisi < 8
          ? ` Tambahkan hingga minimal 8 kelurahan agar Moran's I & LISA aktif.`
          : ` Moran's I, LISA & regresi jarak–harga kini aktif!`;
        showCsvFeedback(
          `<strong>${file.name}</strong> diproses lokal: <strong>${laporan.barisValid} baris valid</strong> (${laporan.kelurahanTerisi} kelurahan).${noteMin}${noteTolak}`,
          'success'
        );
      } catch (err) {
        showCsvFeedback(`Gagal membaca CSV: ${err.message}`, 'error');
      } finally {
        fileInput.value = '';
      }
    };
    reader.readAsText(file, 'utf-8');
  });

  document.getElementById('btn-download-template')?.addEventListener('click', () => {
    const blob = new Blob([buildBlankListingCsvTemplate()], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'template_listing_jakarta_kelurahan.csv';
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('btn-reset-csv')?.addEventListener('click', () => {
    applyActiveRegionMetrics(state.repoRegionMetrics, false);
    showCsvFeedback('Data dikembalikan ke bawaan repositori.', 'success');
  });

  // Tabel direktori
  document.querySelectorAll('[data-table-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.tableMode = btn.dataset.tableMode;
      document.querySelectorAll('[data-table-mode]').forEach((b) => b.classList.toggle('is-active', b === btn));
      refreshTable();
    });
  });
  document.getElementById('tbl-kota-filter')?.addEventListener('change', (e) => {
    state.tblKota = e.target.value; state.tblKec = 'all'; state.tblPage = 1;
    populateTableKecOptions(state.tblKota); refreshTable();
  });
  document.getElementById('tbl-kec-filter')?.addEventListener('change', (e) => {
    state.tblKec = e.target.value; state.tblPage = 1; refreshTable();
  });
  document.getElementById('tbl-search')?.addEventListener('input', (e) => {
    state.tblQuery = e.target.value; state.tblPage = 1; refreshTable();
  });

  // Dropdown kalkulator berjenjang
  document.getElementById('inp-wilayah')?.addEventListener('change', (e) => {
    populateCalcKecOptions(e.target.value);
    populateCalcKelOptions(document.getElementById('inp-kecamatan').value);
    recomputeCalculator();
  });
  document.getElementById('inp-kecamatan')?.addEventListener('change', (e) => {
    populateCalcKelOptions(e.target.value);
    recomputeCalculator();
  });

  // Grafik ringkasan switcher
  document.querySelectorAll('[data-ihpr-tipe]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.ihprTipe = btn.dataset.ihprTipe;
      document.querySelectorAll('[data-ihpr-tipe]').forEach((b) => b.classList.toggle('is-active', b === btn));
      renderIhprTrend(document.getElementById('chart-ihpr-trend'), state.market, state.ihprTipe);
    });
  });
  document.querySelectorAll('[data-shpr-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.shprMode = btn.dataset.shprMode;
      document.querySelectorAll('[data-shpr-mode]').forEach((b) => b.classList.toggle('is-active', b === btn));
      renderShprDetail(document.getElementById('chart-shpr-detail'), state.market, state.shprMode);
    });
  });
  document.getElementById('btn-export-summary-png')?.addEventListener('click', () => {
    const id = state.summaryChart === 'ihpr' ? 'chart-ihpr-trend' : 'chart-shpr-detail';
    exportChartPng(id, `jakarta-asset-roi-${id}.png`);
  });

  document.querySelectorAll('[data-export-png]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.exportPng;
      exportChartPng(id, `jakarta-asset-roi-${id}.png`);
    });
  });
  document.getElementById('btn-export-calc-csv')?.addEventListener('click', () => {
    if (state.lastCalc) exportCalcCsv(state.lastCalc.inputs, state.lastCalc.roi, state.lastCalc.mc, state.lastCalc.assets);
  });

  document.getElementById('panel-kalkulator')?.addEventListener('input', recomputeCalculator);
  document.getElementById('panel-kalkulator')?.addEventListener('change', (e) => {
    if (e.target.id === 'inp-wilayah' || e.target.id === 'inp-kecamatan') return;
    recomputeCalculator();
  });
  document.getElementById('btn-calc-reset')?.addEventListener('click', () => {
    applyCalculatorDefaults();
    recomputeCalculator();
  });

  window.addEventListener('resize', () => {
    resizeAllCharts();
    state.mapInstance?.invalidateSize();
  });
}

function waitForLibs(timeoutMs = 6000) {
  return new Promise((resolve) => {
    if (window.Chart && window.L) return resolve(true);
    const start = performance.now();
    const timer = setInterval(() => {
      if ((window.Chart && window.L) || performance.now() - start > timeoutMs) {
        clearInterval(timer);
        resolve(Boolean(window.Chart && window.L));
      }
    }, 30);
  });
}

async function boot() {
  hydrateIcons();
  const statusEl = document.getElementById('boot-status');

  try {
    const [marketRes, benchRes, regRes, kelGeoRes, kotaGeoRes, swRes, taxRes] = await Promise.all([
      fetch('data/market_summary.json'),
      fetch('data/benchmarks.json'),
      fetch('data/region_metrics.json'),
      fetch('data/kelurahan_jakarta.geojson'),
      fetch('data/regions_jakarta.geojson'),
      fetch('data/spatial_weights_jakarta.json'),
      fetch('config/tax.json'),
    ]);
    if (!marketRes.ok || !benchRes.ok || !regRes.ok || !kelGeoRes.ok || !kotaGeoRes.ok || !swRes.ok || !taxRes.ok) {
      throw new Error('Salah satu file data JSON/GeoJSON gagal dimuat.');
    }

    state.market = await marketRes.json();
    state.benchmarks = await benchRes.json();
    state.repoRegionMetrics = await regRes.json();
    state.activeRegionMetrics = state.repoRegionMetrics;
    state.allKelMap = new Map(state.activeRegionMetrics.kelurahan.map((k) => [k.kode_kel, k]));
    state.kelGeojson = await kelGeoRes.json();
    state.kotaGeojson = await kotaGeoRes.json();
    state.spatialWeights = await swRes.json();
    state.taxCfg = await taxRes.json();
    state.spatialAnalysis = analyzeSpatialPricing(state.activeRegionMetrics, state.spatialWeights);

    const ex = state.market.ringkasan_eksekutif;
    const hist = state.market.statistik_historis.jabodebek_banten_2022_2026;
    document.getElementById('ringkasan-insight').textContent =
      `Harga primer Jabodebek-Banten TW II 2026 tumbuh ${fmtPct(ex.ihpr_jabodebek_yoy_pct, 2, true)} yoy (CAGR 2022–26: ${fmtPct(hist.cagr_total_pct, 2, true)}/thn, bunga KPR BI ${fmtPct(ex.suku_bunga_kpr_bi_pct, 2)}). Zoom peta satelit hingga tingkat bangunan di 267 kelurahan.`;

    document.getElementById('tax-updated-note').textContent =
      `Tarif pajak mengacu docs/config/tax.json (${state.taxCfg.tanggal_pembaruan}). Verifikasi aturan terbaru sebelum transaksi.`;
    document.getElementById('footer-meta').textContent =
      `Akses data: ${state.market.metadata.tanggal_pengambilan}`;

    renderSummaryKpis(document.getElementById('summary-kpi-grid'), state.market, state.benchmarks);
    renderTrustTables(
      state.market,
      state.benchmarks,
      state.activeRegionMetrics,
      state.kelGeojson,
      state.kotaGeojson,
      state.taxCfg,
      state.spatialWeights
    );
    populateTableKotaOptions();
    populateTableKecOptions('all');
    applyCalculatorDefaults();

    if (statusEl) statusEl.remove();
    document.getElementById('panel-ringkasan').hidden = false;

    await waitForLibs();

    const hoverCard = document.getElementById('map-hover-card');
    state.mapInstance = createJakartaMap({
      viewport: document.getElementById('jakarta-map-viewport'),
      bgBackdropContainer: document.getElementById('bg-map-canvas'),
      kelurahanGeojson: state.kelGeojson,
      kotaOverlayGeojson: state.kotaGeojson,
      regionMetrics: state.activeRegionMetrics,
      spatialWeights: state.spatialWeights,
      spatialAnalysis: state.spatialAnalysis,
      selectedKodeKel: state.selectedKodeKel,
      filterKota: state.mapKotaFilter,
      metricKey: state.mapMetric,
      basemap: state.mapBasemap,
      onSelect: (kode) => {
        selectKelurahan(kode, { zoomIn: true });
        if (state.activeTab === 'ringkasan') switchTab('wilayah');
      },
      onHover: (item, _m, label, swItem, lisaItem) =>
        renderMapHoverCard(hoverCard, item, label, swItem, lisaItem),
    });

    refreshSpatialSummaryUi();
    selectKelurahan(state.selectedKodeKel, { zoomIn: false });
    wireEvents();
    ensureTabCharts('ringkasan');
  } catch (err) {
    console.error('Gagal memuat Jakarta Asset ROI:', err);
    if (statusEl) {
      statusEl.innerHTML = 'Gagal memuat data dashboard. Pastikan <code>docs/</code> dilayani melalui HTTP dan jalankan <code>Rscript data-pipeline/run_all.R</code>.';
    }
  }
}

boot();
