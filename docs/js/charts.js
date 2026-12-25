/**
 * Grafik 2D Chart.js — Jakarta Asset ROI (sinkron tema dark/light + export PNG).
 */

const chartRegistry = new Map();

function cssVar(name, fallback = '#34D399') {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function baseFont() {
  return { family: "'JetBrains Mono', ui-monospace, monospace", size: 10.5 };
}

function baseTooltip() {
  return {
    backgroundColor: cssVar('--chart-tooltip-bg', 'rgba(7,15,12,0.97)'),
    titleColor: cssVar('--text-primary', '#F2FBF7'),
    bodyColor: cssVar('--text-secondary', '#9BB5AB'),
    borderColor: cssVar('--chart-tooltip-border', 'rgba(52,211,153,0.3)'),
    borderWidth: 1,
    padding: 11,
    cornerRadius: 8,
    titleFont: { family: "'Plus Jakarta Sans', sans-serif", size: 12, weight: '700' },
    bodyFont: { family: "'JetBrains Mono', monospace", size: 11 },
    displayColors: true,
    boxPadding: 5,
  };
}

function destroyChart(key) {
  const existing = chartRegistry.get(key);
  if (existing) {
    existing.destroy();
    chartRegistry.delete(key);
  }
}

export function exportChartPng(canvasId, filename = 'jakarta-asset-roi.png') {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const tmp = document.createElement('canvas');
  tmp.width = canvas.width;
  tmp.height = canvas.height;
  const ctx = tmp.getContext('2d');
  ctx.fillStyle = cssVar('--bg-surface-solid', '#0D1814');
  ctx.fillRect(0, 0, tmp.width, tmp.height);
  ctx.drawImage(canvas, 0, 0);
  const a = document.createElement('a');
  a.download = filename;
  a.href = tmp.toDataURL('image/png');
  a.click();
}

export function renderIhprTrend(canvas, marketSummary, tipe = 'total') {
  if (!canvas || !window.Chart) return;
  destroyChart('ihpr-trend');

  const jab = marketSummary.seri_jabodebek_banten;
  const nasMap = new Map(marketSummary.seri_nasional.map((r) => [r.periode, r]));
  const labels = jab.map((r) => r.periode);
  const jabKey = tipe === 'total' ? 'total_idx' : `${tipe}_idx`;
  const jabData = jab.map((r) => r[jabKey]);
  const nasData = labels.map((p) => nasMap.get(p)?.[tipe] ?? null);

  const labelTipe = { total: 'Total', kecil: 'Tipe Kecil', menengah: 'Tipe Menengah', besar: 'Tipe Besar' }[tipe] || 'Total';
  const tickColor = cssVar('--chart-tick', '#86A297');
  const gridColor = cssVar('--chart-grid', 'rgba(167,243,208,0.08)');
  const cJab = cssVar('--accent-emerald', '#34D399');
  const cNas = cssVar('--accent-gold', '#F59E0B');

  const chart = new window.Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: `Jabodebek-Banten (${labelTipe})`,
          data: jabData,
          borderColor: cJab,
          backgroundColor: cJab + '22',
          borderWidth: 2.4,
          pointRadius: 2.5,
          pointHoverRadius: 5,
          tension: 0.2,
          fill: false,
        },
        {
          label: `Nasional 18 Kota (${labelTipe})`,
          data: nasData,
          borderColor: cNas,
          backgroundColor: cNas,
          borderWidth: 2,
          borderDash: [5, 4],
          pointRadius: 2,
          pointHoverRadius: 4.5,
          tension: 0.2,
          fill: false,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { left: 4, right: 8 } },
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'top',
          align: 'start',
          labels: { color: tickColor, boxWidth: 12, font: { size: 11, weight: '600' }, usePointStyle: true },
        },
        tooltip: {
          ...baseTooltip(),
          callbacks: {
            label: (ctx) => ` ${ctx.dataset.label}: ${ctx.parsed.y?.toFixed(2)}`,
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: tickColor, maxTicksLimit: 7, font: baseFont() },
        },
        y: {
          grid: { color: gridColor },
          ticks: { color: tickColor, font: baseFont() },
        },
      },
    },
  });
  chartRegistry.set('ihpr-trend', chart);
}

export function renderShprDetail(canvas, marketSummary, mode = 'skema') {
  if (!canvas || !window.Chart) return;
  destroyChart('shpr-detail');

  const tickColor = cssVar('--chart-tick', '#86A297');
  const gridColor = cssVar('--chart-grid', 'rgba(167,243,208,0.08)');
  const c1 = cssVar('--accent-emerald', '#34D399');
  const c2 = cssVar('--accent-gold', '#F59E0B');
  const c3 = cssVar('--asset-sbn', '#38BDF8');

  let labels, values, colors;
  if (mode === 'hambatan') {
    const items = marketSummary.faktor_penghambat_penjualan_pct;
    labels = items.map((x) => x.faktor);
    values = items.map((x) => x.pangsa_pct);
    colors = [cssVar('--status-danger', '#FB7185'), c2, c3, cssVar('--asset-besar', '#C084FC'), c1, cssVar('--asset-deposito', '#64748B')];
  } else {
    const sk = marketSummary.skema_pembelian_konsumen_pct;
    labels = ['KPR', 'Tunai Bertahap', 'Tunai'];
    values = [sk.kpr, sk.tunai_bertahap, sk.tunai];
    colors = [c1, c2, c3];
  }

  const chart = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Pangsa (%)',
          data: values,
          backgroundColor: colors.map((c) => c + 'cc'),
          borderColor: colors,
          borderWidth: 1,
          borderRadius: 6,
          barThickness: mode === 'hambatan' ? 18 : 34,
        },
      ],
    },
    options: {
      indexAxis: mode === 'hambatan' ? 'y' : 'x',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          ...baseTooltip(),
          callbacks: {
            label: (ctx) => ` ${Number(mode === 'hambatan' ? ctx.parsed.x : ctx.parsed.y).toFixed(2)}%`,
          },
        },
      },
      scales: {
        x: {
          grid: { color: mode === 'hambatan' ? gridColor : 'transparent', display: mode === 'hambatan' },
          ticks: {
            color: mode === 'hambatan' ? tickColor : cssVar('--text-primary'),
            font: mode === 'hambatan' ? baseFont() : { family: "'Plus Jakarta Sans', sans-serif", size: 11.5, weight: '600' },
            callback: (v, idx) => (mode === 'hambatan' ? `${v}%` : labels[idx]),
          },
        },
        y: {
          grid: { color: mode === 'hambatan' ? 'transparent' : gridColor, display: mode !== 'hambatan' },
          ticks: {
            color: mode === 'hambatan' ? cssVar('--text-primary') : tickColor,
            font: mode === 'hambatan' ? { family: "'Plus Jakarta Sans', sans-serif", size: 10.5 } : baseFont(),
            callback: (v, idx) => (mode === 'hambatan' ? labels[idx] : `${v}%`),
          },
        },
      },
    },
  });
  chartRegistry.set('shpr-detail', chart);
}

export function render18KotaChart(canvas, marketSummary) {
  if (!canvas || !window.Chart) return;
  destroyChart('kota18');

  const items = marketSummary.peringkat_18_kota;
  const tickColor = cssVar('--chart-tick', '#86A297');
  const gridColor = cssVar('--chart-grid', 'rgba(167,243,208,0.08)');
  const cEm = cssVar('--accent-emerald', '#34D399');
  const cGold = cssVar('--accent-gold', '#F59E0B');
  const cDanger = cssVar('--status-danger', '#FB7185');

  const chart = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels: items.map((x) => x.kota),
      datasets: [
        {
          label: 'Pertumbuhan YoY TW II 2026 (%)',
          data: items.map((x) => x.yoy_pct),
          backgroundColor: items.map((x) =>
            x.kota === 'Jabodebek-Banten' ? cGold : x.yoy_pct < 0 ? cDanger + 'cc' : cEm + '88'
          ),
          borderColor: items.map((x) =>
            x.kota === 'Jabodebek-Banten' ? cGold : x.yoy_pct < 0 ? cDanger : cEm
          ),
          borderWidth: 1,
          borderRadius: 4,
        },
      ],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          ...baseTooltip(),
          callbacks: {
            label(ctx) {
              const row = items[ctx.dataIndex];
              return [
                ` YoY: ${row.yoy_pct >= 0 ? '+' : ''}${row.yoy_pct.toFixed(2)}%`,
                ` QtQ: ${row.qtq_pct >= 0 ? '+' : ''}${row.qtq_pct.toFixed(2)}%`,
                ` Indeks: ${row.total_idx_2026q2.toFixed(2)}`,
              ];
            },
          },
        },
      },
      scales: {
        x: {
          grid: { color: gridColor },
          ticks: { color: tickColor, font: baseFont(), callback: (v) => `${v}%` },
        },
        y: {
          grid: { display: false },
          ticks: {
            color: (ctx) =>
              items[ctx.index]?.kota === 'Jabodebek-Banten' ? cGold : cssVar('--text-primary'),
            font: (ctx) => ({
              family: "'Plus Jakarta Sans', sans-serif",
              size: 10.5,
              weight: items[ctx.index]?.kota === 'Jabodebek-Banten' ? '700' : '500',
            }),
          },
        },
      },
    },
  });
  chartRegistry.set('kota18', chart);
}

export function renderMonteCarloChart(canvas, mcResult) {
  if (!canvas || !window.Chart) return;
  destroyChart('monte-carlo');

  const bins = mcResult.histogram;
  const p10 = mcResult.roiRiilTahunan.p10;
  const p50 = mcResult.roiRiilTahunan.p50;
  const p90 = mcResult.roiRiilTahunan.p90;
  const tickColor = cssVar('--chart-tick', '#86A297');
  const gridColor = cssVar('--chart-grid', 'rgba(167,243,208,0.08)');
  const cEm = cssVar('--accent-emerald', '#34D399');
  const cGold = cssVar('--accent-gold', '#F59E0B');
  const cDanger = cssVar('--status-danger', '#FB7185');

  const chart = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels: bins.map((b) => `${b.mid.toFixed(1)}%`),
      datasets: [
        {
          label: 'Probabilitas (%)',
          data: bins.map((b) => b.pct),
          backgroundColor: bins.map((b) => {
            if (b.mid < p10) return cDanger + '99';
            if (b.mid > p90) return cEm + 'cc';
            if (Math.abs(b.mid - p50) < (bins[1]?.mid - bins[0]?.mid || 0.6)) return cGold;
            return cEm + '66';
          }),
          borderRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          ...baseTooltip(),
          callbacks: {
            title: (items) => {
              const b = bins[items[0].dataIndex];
              return `ROI riil ${b.start.toFixed(1)}% s.d. ${b.end.toFixed(1)}% / thn`;
            },
            label: (ctx) => ` ${ctx.parsed.y.toFixed(1)}% dari ${mcResult.iterations.toLocaleString('id-ID')} simulasi`,
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: tickColor, maxTicksLimit: 8, font: baseFont() },
        },
        y: {
          grid: { color: gridColor },
          ticks: { color: tickColor, font: baseFont(), callback: (v) => `${v}%` },
        },
      },
    },
  });
  chartRegistry.set('monte-carlo', chart);
}

export function renderAssetCompareChart(canvas, propertyP50Real, propertyP10Real, propertyP90Real, assets) {
  if (!canvas || !window.Chart) return;
  destroyChart('asset-compare');

  const labels = ['Properti (P50)', ...assets.map((a) => a.label)];
  const values = [propertyP50Real, ...assets.map((a) => a.tahunanRiilPct)];
  const colors = [
    cssVar('--accent-emerald', '#34D399'),
    cssVar('--asset-deposito', '#64748B'),
    cssVar('--asset-sbn', '#38BDF8'),
    cssVar('--asset-emas', '#F59E0B'),
    cssVar('--asset-ihsg', '#FB7185'),
  ];
  const tickColor = cssVar('--chart-tick', '#86A297');
  const gridColor = cssVar('--chart-grid', 'rgba(167,243,208,0.08)');

  const chart = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Imbal Hasil Riil (%/thn)',
          data: values,
          backgroundColor: colors.map((c) => c + 'cc'),
          borderColor: colors,
          borderWidth: 1,
          borderRadius: 6,
          barThickness: 22,
        },
      ],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          ...baseTooltip(),
          callbacks: {
            label(ctx) {
              const v = ctx.parsed.x;
              if (ctx.dataIndex === 0) {
                return [
                  ` Median (P50): ${v.toFixed(2)}%/thn riil`,
                  ` Rentang P10–P90: ${propertyP10Real.toFixed(2)}% s.d. ${propertyP90Real.toFixed(2)}%`,
                ];
              }
              const a = assets[ctx.dataIndex - 1];
              return [` Riil: ${v.toFixed(2)}%/thn`, ` Nominal bersih: ${a.tahunanNominalPct.toFixed(2)}%/thn (${a.catatan})`];
            },
          },
        },
      },
      scales: {
        x: {
          grid: { color: gridColor },
          ticks: { color: tickColor, font: baseFont(), callback: (v) => `${v}%` },
        },
        y: {
          grid: { display: false },
          ticks: { color: cssVar('--text-primary'), font: { family: "'Plus Jakarta Sans', sans-serif", size: 11.5, weight: '600' } },
        },
      },
    },
  });
  chartRegistry.set('asset-compare', chart);
}

export function resizeAllCharts() {
  for (const chart of chartRegistry.values()) {
    chart.resize();
  }
}
