/**
 * Entrypoint Utama — Jakarta Asset ROI
 * Memuat JSON nyata (BI SHPR, geoBoundaries, LPS/Yahoo Benchmarks, agregat wilayah, config/tax.json),
 * mengatur 4 tab, sinkronisasi tema dark/light, peta choropleth 6 wilayah, dan Kalkulator ROI + Monte Carlo.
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
  renderIhprTrend,
  renderShprDetail,
  render18KotaChart,
  renderMonteCarloChart,
  renderAssetCompareChart,
  exportChartPng,
  resizeAllCharts,
} from './charts.js';
import {
  fmtPct,
  renderSummaryKpis,
  renderMapHoverCard,
  renderRegionInspector,
  renderRegionsTable,
  renderCalcKpis,
  renderCostBreakdown,
  renderTrustTables,
  exportCalcCsv,
} from './ui.js';

const state = {
  market: null,
  benchmarks: null,
  regionMetrics: null,
  geojson: null,
  taxCfg: null,
  theme: document.documentElement.getAttribute('data-theme') || 'dark',
  activeTab: 'ringkasan',
  selectedRegionId: 'jkt_selatan',
  mapMetric: 'kelengkapan',
  ihprTipe: 'total',
  shprMode: 'skema',
  mapInstance: null,
  chartsReady: { ringkasan: false, wilayah: false, kalkulator: false },
  lastCalc: null,
};

function updateThemeIcon() {
  const wrap = document.getElementById('theme-icon-wrap');
  if (wrap) wrap.innerHTML = iconSvg(state.theme === 'dark' ? 'sun' : 'moon', 16);
}

function setTheme(nextTheme) {
  state.theme = nextTheme;
  document.documentElement.setAttribute('data-theme', nextTheme);
  try {
    localStorage.setItem('jkt-roi-theme', nextTheme);
  } catch {
    // abaikan error storage
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', nextTheme === 'light' ? '#F6FAF8' : '#070D0B');
  updateThemeIcon();

  state.mapInstance?.setTheme(nextTheme);
  if (!state.market) return;
  if (state.chartsReady.ringkasan) {
    renderIhprTrend(document.getElementById('chart-ihpr-trend'), state.market, state.ihprTipe);
    renderShprDetail(document.getElementById('chart-shpr-detail'), state.market, state.shprMode);
  }
  if (state.chartsReady.wilayah) {
    render18KotaChart(document.getElementById('chart-18-kota'), state.market);
  }
  if (state.chartsReady.kalkulator && state.lastCalc) {
    renderMonteCarloChart(document.getElementById('chart-monte-carlo'), state.lastCalc.mc);
    renderAssetCompareChart(
      document.getElementById('chart-asset-compare'),
      state.lastCalc.mc.roiRiilTahunan.p50,
      state.lastCalc.mc.roiRiilTahunan.p10,
      state.lastCalc.mc.roiRiilTahunan.p90,
      state.lastCalc.assets
    );
  }
}

function mountMapInto(tabId) {
  const stage = document.getElementById('jakarta-map-stage');
  const h1 = document.getElementById('map-host-ringkasan');
  const h2 = document.getElementById('map-host-wilayah');
  if (!stage || !h1 || !h2) return;
  const target = tabId === 'wilayah' ? h2 : h1;
  if (stage.parentElement !== target) target.appendChild(stage);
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

function ensureTabCharts(tabId) {
  if (!window.Chart || !state.market) return;
  if (tabId === 'ringkasan' && !state.chartsReady.ringkasan) {
    renderIhprTrend(document.getElementById('chart-ihpr-trend'), state.market, state.ihprTipe);
    renderShprDetail(document.getElementById('chart-shpr-detail'), state.market, state.shprMode);
    state.chartsReady.ringkasan = true;
  }
  if (tabId === 'wilayah' && !state.chartsReady.wilayah) {
    render18KotaChart(document.getElementById('chart-18-kota'), state.market);
    state.chartsReady.wilayah = true;
  }
  if (tabId === 'kalkulator' && !state.chartsReady.kalkulator) {
    state.chartsReady.kalkulator = true;
    recomputeCalculator();
  }
}

function selectRegion(regionId) {
  state.selectedRegionId = regionId;
  state.mapInstance?.setSelected(regionId);
  const reg = state.regionMetrics.wilayah.find((w) => w.id === regionId);
  renderRegionInspector(document.getElementById('region-inspector'), reg, (rid) => {
    const sel = document.getElementById('inp-wilayah');
    if (sel) sel.value = rid;
    switchTab('kalkulator');
    recomputeCalculator();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  renderRegionsTable(document.getElementById('regions-table-body'), state.regionMetrics.wilayah, regionId, selectRegion);
}

function readCalculatorInputs() {
  const pakaiKpr = document.getElementById('inp-skema').value === 'kpr';
  return {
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

  document.getElementById('inp-harga').value = '1500000000';
  document.getElementById('inp-jenis').value = 'rumah';
  document.getElementById('inp-wilayah').value = state.selectedRegionId;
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
  document.querySelectorAll('[data-kpr-only]').forEach((el) => {
    el.style.display = isKpr ? '' : 'none';
  });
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

  const warnHost = document.getElementById('calc-warnings');
  warnHost.innerHTML = warnings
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
  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    setTheme(state.theme === 'dark' ? 'light' : 'dark');
  });

  // Metrik peta choropleth
  document.querySelectorAll('[data-map-metric]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mapMetric = btn.dataset.mapMetric;
      document.querySelectorAll('[data-map-metric]').forEach((b) => b.classList.toggle('is-active', b === btn));
      state.mapInstance?.setMetric(state.mapMetric);
    });
  });

  // Toggle tipe rumah IHPR
  document.querySelectorAll('[data-ihpr-tipe]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.ihprTipe = btn.dataset.ihprTipe;
      document.querySelectorAll('[data-ihpr-tipe]').forEach((b) => b.classList.toggle('is-active', b === btn));
      renderIhprTrend(document.getElementById('chart-ihpr-trend'), state.market, state.ihprTipe);
    });
  });

  // Toggle rincian BI SHPR
  document.querySelectorAll('[data-shpr-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.shprMode = btn.dataset.shprMode;
      document.querySelectorAll('[data-shpr-mode]').forEach((b) => b.classList.toggle('is-active', b === btn));
      document.getElementById('shpr-detail-title').textContent =
        state.shprMode === 'skema' ? 'Skema Pembelian Konsumen (TW II 2026)' : 'Faktor Penghambat Penjualan (TW II 2026)';
      renderShprDetail(document.getElementById('chart-shpr-detail'), state.market, state.shprMode);
    });
  });

  // Export PNG
  document.querySelectorAll('[data-export-png]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.exportPng;
      exportChartPng(id, `jakarta-asset-roi-${id}.png`);
    });
  });

  // Export CSV kalkulator
  document.getElementById('btn-export-calc-csv')?.addEventListener('click', () => {
    if (state.lastCalc) {
      exportCalcCsv(state.lastCalc.inputs, state.lastCalc.roi, state.lastCalc.mc, state.lastCalc.assets);
    }
  });

  // Input kalkulator & benchmark
  document.getElementById('panel-kalkulator')?.addEventListener('input', recomputeCalculator);
  document.getElementById('panel-kalkulator')?.addEventListener('change', recomputeCalculator);
  document.getElementById('btn-calc-reset')?.addEventListener('click', () => {
    applyCalculatorDefaults();
    recomputeCalculator();
  });

  // Accordion Tab 04
  document.getElementById('tech-accordion-btn')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    const expanded = btn.getAttribute('aria-expanded') === 'true';
    btn.setAttribute('aria-expanded', String(!expanded));
    document.getElementById('tech-accordion-panel')?.classList.toggle('is-open', !expanded);
  });

  window.addEventListener('resize', () => resizeAllCharts());
}

function waitForChartJs(timeoutMs = 5000) {
  return new Promise((resolve) => {
    if (window.Chart) return resolve(true);
    const start = performance.now();
    const timer = setInterval(() => {
      if (window.Chart || performance.now() - start > timeoutMs) {
        clearInterval(timer);
        resolve(Boolean(window.Chart));
      }
    }, 30);
  });
}

async function boot() {
  hydrateIcons();
  updateThemeIcon();
  const statusEl = document.getElementById('boot-status');

  try {
    const [marketRes, benchRes, regRes, geoRes, taxRes] = await Promise.all([
      fetch('data/market_summary.json'),
      fetch('data/benchmarks.json'),
      fetch('data/region_metrics.json'),
      fetch('data/regions_jakarta.geojson'),
      fetch('config/tax.json'),
    ]);
    if (!marketRes.ok || !benchRes.ok || !regRes.ok || !geoRes.ok || !taxRes.ok) {
      throw new Error('Salah satu file data JSON/GeoJSON gagal dimuat.');
    }

    state.market = await marketRes.json();
    state.benchmarks = await benchRes.json();
    state.regionMetrics = await regRes.json();
    state.geojson = await geoRes.json();
    state.taxCfg = await taxRes.json();

    const ex = state.market.ringkasan_eksekutif;
    const hist = state.market.statistik_historis.jabodebek_banten_2022_2026;
    document.getElementById('ringkasan-insight').textContent =
      `Harga rumah baru (pasar primer) di Jabodebek-Banten pada Triwulan II 2026 tumbuh terbatas ${fmtPct(ex.ihpr_jabodebek_yoy_pct, 2, true)} yoy (indeks ${ex.ihpr_jabodebek_tw2_2026.toFixed(2).replace('.', ',')}, CAGR 2022–2026: ${fmtPct(hist.cagr_total_pct, 2, true)}/thn, peringkat #${ex.peringkat_jabodebek_18kota} dari 18 kota). Rata-rata bunga KPR perbankan tercatat ${fmtPct(ex.suku_bunga_kpr_bi_pct, 2)} dengan ${fmtPct(ex.pangsa_kpr_pct, 2)} pembelian konsumen menggunakan KPR.`;

    document.getElementById('tax-updated-note').textContent =
      `Tarif pajak mengacu docs/config/tax.json (diperbarui ${state.taxCfg.tanggal_pembaruan}). Verifikasi dengan aturan terbaru Bapenda DKI, DJP, & PPAT sebelum transaksi.`;
    document.getElementById('footer-meta').textContent =
      `Akses data: ${state.market.metadata.tanggal_pengambilan} · pajak: ${state.taxCfg.tanggal_pembaruan}`;

    renderSummaryKpis(document.getElementById('summary-kpi-grid'), state.market, state.benchmarks);
    renderTrustTables(state.market, state.benchmarks, state.regionMetrics, state.geojson, state.taxCfg);
    applyCalculatorDefaults();

    // Peta choropleth 6 wilayah DKI Jakarta
    const hoverCard = document.getElementById('map-hover-card');
    state.mapInstance = createJakartaMap({
      viewport: document.getElementById('jakarta-map-viewport'),
      geojson: state.geojson,
      regionMetrics: state.regionMetrics,
      selectedId: state.selectedRegionId,
      metricKey: state.mapMetric,
      onSelect: (rid) => {
        selectRegion(rid);
        if (state.activeTab === 'ringkasan') switchTab('wilayah');
      },
      onHover: (reg, _m, label) => renderMapHoverCard(hoverCard, reg, label),
    });

    selectRegion(state.selectedRegionId);
    if (statusEl) statusEl.remove();
    document.getElementById('panel-ringkasan').hidden = false;

    wireEvents();
    await waitForChartJs();
    ensureTabCharts('ringkasan');
  } catch (err) {
    console.error('Gagal memuat Jakarta Asset ROI:', err);
    if (statusEl) {
      statusEl.innerHTML = 'Gagal memuat data dashboard. Pastikan <code>docs/</code> dilayani melalui HTTP dan jalankan <code>Rscript data-pipeline/run_all.R</code>.';
    }
  }
}

boot();
