/**
 * Application Entrypoint — State Management, Tab Router, Theme Sync,
 * Live Simulator Wiring & Single-Stage 3D/2D Landscape Re-parenting.
 */

import { hydrateIcons, iconSvg } from './icons.js';
import {
  evaluateMix,
  marginalRoi,
  optimizeBudget,
  rebalanceLockedTotal,
  scaleMixToBudget,
} from './optimizer.js';
import { createAdBudgetLandscape } from './topography-3d.js';
import {
  renderActualVsPredicted,
  renderDecomposition,
  renderSaturationCurves,
  renderRoiForestPlot,
  renderSimCompare,
  renderResidualsChart,
  exportChartPng,
  resizeAllCharts,
} from './charts.js';
import {
  fmtMoneyFull,
  renderSummaryKpis,
  renderHoverCard,
  renderChannelsTable,
  renderImpactStrip,
  buildDynamicRecommendation,
  renderChannelSliders,
  updateSliderReadoutsFast,
  renderTrustSection,
  renderCorrelationHeatmap,
  exportPlanCsv,
} from './ui.js';

const state = {
  summary: null,
  activeTab: 'summary',
  theme: document.documentElement.getAttribute('data-theme') || 'dark',
  decompMode: 'waterfall',
  curveFocus: 'all',
  sortKey: 'current_mroi',
  sortDir: 'desc',
  simSpend: {},
  locks: {},
  lockTotal: true,
  lockedTotalTarget: 0,
  simChartMode: 'spend',
  residMode: 'scatter',
  accordionOpen: false,
  chartsReady: {
    summary: false,
    channels: false,
    simulator: false,
    residuals: false,
  },
  landscape: null,
  baseEval: null,
  simEval: null,
};

function currentTotalBaseline() {
  return state.summary.channels.reduce((s, c) => s + c.avg_weekly_spend, 0);
}

function updateThemeButtonIcon() {
  const wrap = document.getElementById('theme-icon-wrap');
  if (wrap) {
    wrap.innerHTML = iconSvg(state.theme === 'dark' ? 'sun' : 'moon', 16);
  }
}

function setTheme(nextTheme) {
  state.theme = nextTheme;
  document.documentElement.setAttribute('data-theme', nextTheme);
  try {
    localStorage.setItem('mmm-obs-theme', nextTheme);
  } catch {
    // ignore storage errors
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', nextTheme === 'light' ? '#F6FAF8' : '#070D0B');
  updateThemeButtonIcon();

  if (state.landscape) state.landscape.setTheme(nextTheme);
  if (!state.summary) return;

  // Re-render visible/initialized charts with updated theme colors
  if (state.chartsReady.summary) {
    renderActualVsPredicted(document.getElementById('chart-actual-pred'), state.summary);
    renderDecomposition(document.getElementById('chart-decomp'), state.summary, state.decompMode);
  }
  if (state.chartsReady.channels) {
    renderSaturationCurves(document.getElementById('chart-curves'), state.summary, state.curveFocus);
    renderRoiForestPlot(document.getElementById('chart-forest'), state.summary);
  }
  if (state.chartsReady.simulator && state.simEval) {
    renderSimCompare(document.getElementById('chart-sim-compare'), state.summary, state.simEval, state.simChartMode);
  }
  if (state.chartsReady.residuals) {
    renderResidualsChart(document.getElementById('chart-residuals'), state.summary, state.residMode);
  }
  renderCorrelationHeatmap(
    document.getElementById('corr-heatmap'),
    state.summary.diagnostics.correlation_matrix
  );
}

function mountLandscapeInto(tabId) {
  const stage = document.getElementById('landscape-stage');
  const hostSummary = document.getElementById('landscape-host-summary');
  const hostSim = document.getElementById('landscape-host-sim');
  if (!stage || !hostSummary || !hostSim) return;

  const target = tabId === 'simulator' ? hostSim : hostSummary;
  if (stage.parentElement !== target) {
    target.appendChild(stage);
  }
  // Ensure resize runs after layout settles
  requestAnimationFrame(() => {
    state.landscape?.resize();
  });
}

function switchTab(tabId) {
  state.activeTab = tabId;
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    const active = btn.dataset.tab === tabId;
    btn.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    const isTarget = panel.id === `panel-${tabId}`;
    panel.hidden = !isTarget;
    panel.classList.toggle('is-active', isTarget);
  });

  if (tabId === 'summary' || tabId === 'simulator') {
    mountLandscapeInto(tabId);
  }

  ensureChartsForTab(tabId);
  requestAnimationFrame(() => resizeAllCharts());
}

function ensureChartsForTab(tabId) {
  if (!state.summary || !window.Chart) return;

  if (tabId === 'summary' && !state.chartsReady.summary) {
    renderActualVsPredicted(document.getElementById('chart-actual-pred'), state.summary);
    renderDecomposition(document.getElementById('chart-decomp'), state.summary, state.decompMode);
    state.chartsReady.summary = true;
  }

  if (tabId === 'channels' && !state.chartsReady.channels) {
    renderSaturationCurves(document.getElementById('chart-curves'), state.summary, state.curveFocus);
    renderRoiForestPlot(document.getElementById('chart-forest'), state.summary);
    state.chartsReady.channels = true;
  }

  if (tabId === 'simulator' && !state.chartsReady.simulator) {
    renderSimCompare(document.getElementById('chart-sim-compare'), state.summary, state.simEval, state.simChartMode);
    state.chartsReady.simulator = true;
  }

  if (tabId === 'trust' && state.accordionOpen && !state.chartsReady.residuals) {
    renderResidualsChart(document.getElementById('chart-residuals'), state.summary, state.residMode);
    state.chartsReady.residuals = true;
  }
}

function updateMasterBudgetUi(totalSpend) {
  const baseTotal = currentTotalBaseline();
  const slider = document.getElementById('master-budget-slider');
  const valEl = document.getElementById('master-budget-value');
  const deltaEl = document.getElementById('master-budget-delta');
  if (slider && document.activeElement !== slider) {
    slider.value = String(Math.round(totalSpend));
  }
  if (valEl) valEl.textContent = `${fmtMoneyFull(totalSpend)} / wk`;
  if (deltaEl) {
    const pct = baseTotal > 0 ? ((totalSpend - baseTotal) / baseTotal) * 100 : 0;
    deltaEl.textContent = `${pct > 0.4 ? '+' : ''}${pct.toFixed(1)}%`;
    deltaEl.className = `delta-pill ${Math.abs(pct) < 0.5 ? 'delta-flat' : pct > 0 ? 'delta-pos' : 'delta-neg'}`;
  }
}

function refreshSimulation(rerenderSliders = false) {
  state.simEval = evaluateMix(state.simSpend, state.summary.channels);
  renderImpactStrip(document.getElementById('sim-impact-strip'), state.baseEval, state.simEval);
  document.getElementById('insight-simulator').textContent = buildDynamicRecommendation(
    state.baseEval,
    state.simEval,
    state.summary.channels
  );
  updateMasterBudgetUi(state.simEval.totalSpend);

  if (rerenderSliders) {
    renderChannelSliders(
      document.getElementById('channel-sliders-container'),
      state.summary.channels,
      state.simSpend,
      state.locks,
      state.simEval
    );
  } else {
    updateSliderReadoutsFast(state.summary.channels, state.simSpend, state.simEval);
  }

  if (state.chartsReady.simulator) {
    renderSimCompare(document.getElementById('chart-sim-compare'), state.summary, state.simEval, state.simChartMode);
  }

  state.landscape?.updateSimulatedSpend(state.simSpend);
}

function renderCurveFocusChips() {
  const host = document.getElementById('curve-focus-chips');
  if (!host) return;
  const allActive = state.curveFocus === 'all';
  host.innerHTML = [
    `<button type="button" class="chip${allActive ? ' is-active' : ''}" data-curve-focus="all">All Channels</button>`,
    ...state.summary.channels.map(
      (ch) => `
      <button type="button" class="chip${state.curveFocus === ch.id ? ' is-active' : ''}" data-curve-focus="${ch.id}">
        <span class="chip-dot" style="background: var(${ch.color_token});"></span>
        ${ch.label}
      </button>`
    ),
  ].join('');
}

function wireEvents() {
  // Tabs & jump buttons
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
    switchTab('summary');
  });

  // Theme toggle
  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    setTheme(state.theme === 'dark' ? 'light' : 'dark');
  });

  // Stage view buttons (All Channels / Top View / Reset)
  document.querySelectorAll('[data-stage-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.stageView;
      document.querySelectorAll('[data-stage-view]').forEach((b) => {
        b.classList.toggle('is-active', b === btn && mode !== 'reset');
      });
      if (mode === 'reset') {
        document.querySelector('[data-stage-view="all"]')?.classList.add('is-active');
      }
      state.landscape?.setView(mode);
    });
  });

  // Decomposition mode toggle
  document.querySelectorAll('[data-decomp-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.decompMode = btn.dataset.decompMode;
      document.querySelectorAll('[data-decomp-mode]').forEach((b) => b.classList.toggle('is-active', b === btn));
      document.getElementById('decomp-subtitle').textContent =
        state.decompMode === 'waterfall'
          ? 'How to read this: organic demand builds the base; colored steps show extra sales added by each ad channel.'
          : 'How to read this: stacked weekly sales show how organic demand and paid ads combine over all 4 years.';
      renderDecomposition(document.getElementById('chart-decomp'), state.summary, state.decompMode);
    });
  });

  // PNG export buttons
  document.querySelectorAll('[data-export-png]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.exportPng;
      exportChartPng(id, `mmm-${id}.png`);
    });
  });

  // Curve focus chips
  document.getElementById('curve-focus-chips')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-curve-focus]');
    if (!btn) return;
    state.curveFocus = btn.dataset.curveFocus;
    renderCurveFocusChips();
    renderSaturationCurves(document.getElementById('chart-curves'), state.summary, state.curveFocus);
  });

  // Sortable Channel Scorecard
  document.querySelectorAll('#channels-table .sort-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.sort;
      if (state.sortKey === key) {
        state.sortDir = state.sortDir === 'desc' ? 'asc' : 'desc';
      } else {
        state.sortKey = key;
        state.sortDir = key === 'label' || key === 'status' ? 'asc' : 'desc';
      }
      document.querySelectorAll('#channels-table .sort-btn').forEach((b) => b.classList.toggle('is-sorted', b === btn));
      renderChannelsTable(
        document.getElementById('channels-table-body'),
        state.summary.channels,
        state.sortKey,
        state.sortDir
      );
    });
  });

  // Simulator presets
  document.getElementById('btn-preset-optimal')?.addEventListener('click', () => {
    const target = state.lockTotal ? state.lockedTotalTarget : state.simEval.totalSpend;
    state.simSpend = optimizeBudget(target, state.summary.channels, state.locks, state.simSpend);
    refreshSimulation(false);
  });

  document.getElementById('btn-preset-cut')?.addEventListener('click', () => {
    const target = currentTotalBaseline() * 0.85;
    state.lockedTotalTarget = target;
    state.simSpend = optimizeBudget(target, state.summary.channels, state.locks, state.simSpend);
    refreshSimulation(false);
  });

  document.getElementById('btn-preset-growth')?.addEventListener('click', () => {
    const target = currentTotalBaseline() * 1.25;
    state.lockedTotalTarget = target;
    state.simSpend = optimizeBudget(target, state.summary.channels, state.locks, state.simSpend);
    refreshSimulation(false);
  });

  document.getElementById('btn-preset-reset')?.addEventListener('click', () => {
    state.locks = {};
    state.simSpend = Object.fromEntries(state.summary.channels.map((c) => [c.id, c.avg_weekly_spend]));
    state.lockedTotalTarget = currentTotalBaseline();
    refreshSimulation(true);
  });

  document.getElementById('toggle-lock-total')?.addEventListener('change', (e) => {
    state.lockTotal = e.target.checked;
    if (state.lockTotal) {
      state.lockedTotalTarget = state.simEval.totalSpend;
    }
  });

  document.getElementById('btn-export-csv')?.addEventListener('click', () => {
    exportPlanCsv(state.summary, state.simEval);
  });

  // Master budget slider
  document.getElementById('master-budget-slider')?.addEventListener('input', (e) => {
    const target = Number(e.target.value);
    state.lockedTotalTarget = target;
    state.simSpend = scaleMixToBudget(target, state.simSpend, state.summary.channels, state.locks);
    refreshSimulation(false);
  });

  // Delegated channel slider & lock events
  const slidersHost = document.getElementById('channel-sliders-container');
  slidersHost?.addEventListener('input', (e) => {
    const input = e.target.closest('[data-channel-slider]');
    if (!input) return;
    const chId = input.dataset.channelSlider;
    const val = Number(input.value);
    if (state.lockTotal) {
      state.simSpend = rebalanceLockedTotal(
        chId,
        val,
        state.simSpend,
        state.summary.channels,
        state.locks,
        state.lockedTotalTarget
      );
    } else {
      state.simSpend = { ...state.simSpend, [chId]: val };
      state.lockedTotalTarget = state.summary.channels.reduce((s, c) => s + state.simSpend[c.id], 0);
    }
    refreshSimulation(false);
  });

  slidersHost?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-lock-btn]');
    if (!btn) return;
    const chId = btn.dataset.lockBtn;
    state.locks[chId] = !state.locks[chId];
    refreshSimulation(true);
  });

  // Sim compare metric toggle
  document.querySelectorAll('[data-sim-chart-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.simChartMode = btn.dataset.simChartMode;
      document.querySelectorAll('[data-sim-chart-mode]').forEach((b) => b.classList.toggle('is-active', b === btn));
      renderSimCompare(document.getElementById('chart-sim-compare'), state.summary, state.simEval, state.simChartMode);
    });
  });

  // Tab 04 Technical Accordion
  document.getElementById('tech-accordion-btn')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    state.accordionOpen = !state.accordionOpen;
    btn.setAttribute('aria-expanded', String(state.accordionOpen));
    document.getElementById('tech-accordion-panel')?.classList.toggle('is-open', state.accordionOpen);
    if (state.accordionOpen && !state.chartsReady.residuals) {
      requestAnimationFrame(() => {
        renderResidualsChart(document.getElementById('chart-residuals'), state.summary, state.residMode);
        state.chartsReady.residuals = true;
      });
    }
  });

  document.querySelectorAll('[data-resid-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.residMode = btn.dataset.residMode;
      document.querySelectorAll('[data-resid-mode]').forEach((b) => b.classList.toggle('is-active', b === btn));
      renderResidualsChart(document.getElementById('chart-residuals'), state.summary, state.residMode);
    });
  });

  // Keyboard / window resize safety
  window.addEventListener('resize', () => {
    resizeAllCharts();
    state.landscape?.resize();
  });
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
  updateThemeButtonIcon();

  const statusEl = document.getElementById('boot-status');
  try {
    const res = await fetch('data/mmm_summary.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const summary = await res.json();
    state.summary = summary;

    // Initialize simulation state
    state.simSpend = Object.fromEntries(summary.channels.map((c) => [c.id, c.avg_weekly_spend]));
    state.lockedTotalTarget = currentTotalBaseline();
    state.baseEval = evaluateMix(state.simSpend, summary.channels);
    state.simEval = state.baseEval;

    // Configure master budget slider range (-30% to +50%)
    const masterSlider = document.getElementById('master-budget-slider');
    if (masterSlider) {
      masterSlider.min = String(Math.floor(state.lockedTotalTarget * 0.7));
      masterSlider.max = String(Math.ceil(state.lockedTotalTarget * 1.5));
      masterSlider.step = '250';
      masterSlider.value = String(Math.round(state.lockedTotalTarget));
    }

    // Populate plain-English headers & banners
    document.getElementById('hero-dataset-pill').textContent =
      `${summary.meta.date_range.weeks} Weeks · ${summary.channels.length} Paid Channels · ${summary.meta.date_range.start.slice(0, 4)}–${summary.meta.date_range.end.slice(0, 4)}`;
    document.getElementById('insight-summary').textContent = summary.insights.summary_banner;
    document.getElementById('insight-channels').textContent = summary.insights.channel_banner;
    document.getElementById('insight-simulator').textContent = buildDynamicRecommendation(
      state.baseEval,
      state.simEval,
      summary.channels
    );
    document.getElementById('footer-meta').textContent =
      `Seed ${summary.meta.random_seed} · ${summary.meta.bootstrap_resamples}× bootstrap · generated ${summary.meta.generated_at}`;

    // Render DOM content
    renderSummaryKpis(document.getElementById('summary-kpi-grid'), summary);
    renderCurveFocusChips();
    renderChannelsTable(
      document.getElementById('channels-table-body'),
      summary.channels,
      state.sortKey,
      state.sortDir
    );
    renderImpactStrip(document.getElementById('sim-impact-strip'), state.baseEval, state.simEval);
    renderChannelSliders(
      document.getElementById('channel-sliders-container'),
      summary.channels,
      state.simSpend,
      state.locks,
      state.simEval
    );
    updateMasterBudgetUi(state.simEval.totalSpend);
    renderTrustSection(summary);

    // Reveal Tab 01 immediately
    if (statusEl) statusEl.remove();
    document.getElementById('panel-summary').hidden = false;
    wireEvents();

    // Render Chart.js visualizations
    await waitForChartJs();
    ensureChartsForTab('summary');

    // Lazy boot 3D Ad Budget Landscape (or automatic 2D Isometric SVG fallback)
    const hoverCard = document.getElementById('landscape-hover-card');
    state.landscape = await createAdBudgetLandscape({
      viewport: document.getElementById('landscape-viewport'),
      badgeEl: document.getElementById('landscape-mode-badge'),
      channels: summary.channels,
      initialSpend: state.simSpend,
      theme: state.theme,
      onHoverChange(channelId, spend) {
        if (!channelId) {
          renderHoverCard(hoverCard, null, 0);
          return;
        }
        const ch = summary.channels.find((c) => c.id === channelId);
        if (ch) {
          const liveM = marginalRoi(spend, ch.params);
          renderHoverCard(hoverCard, { ...ch, _liveMroi: liveM }, spend);
        }
      },
    });
  } catch (err) {
    console.error('Failed to boot Marketing ROI Observatory:', err);
    if (statusEl) {
      statusEl.innerHTML = `Could not load model data (<code>data/mmm_summary.json</code>). Please serve <code>docs/</code> over HTTP or run <code>python model/run_mmm_pipeline.py</code>.`;
    }
  }
}

boot();
