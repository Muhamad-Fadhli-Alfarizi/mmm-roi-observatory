/**
 * Grafik 2D/3D Glassy Chart.js — Jakarta Asset ROI (City Lights Palette Edition)
 * Palet resmi: #D71432 (crimson), #F88A01 (amber), #D3F4FF (ice),
 *              #7D77DE (periwinkle), #013375 (cobalt), #020D1D (midnight)
 * Tipografi: IBM Plex Sans & IBM Plex Mono
 */

const chartRegistry = new Map();

const PAL = {
  crimson: '#D71432',
  amber: '#F88A01',
  ice: '#D3F4FF',
  periwinkle: '#7D77DE',
  cobalt: '#013375',
  midnight: '#020D1D',
};

function cssVar(name, fallback = PAL.ice) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function baseFont() {
  return { family: "'IBM Plex Mono', ui-monospace, monospace", size: 10.5 };
}

function baseTooltip() {
  return {
    backgroundColor: cssVar('--chart-tooltip-bg', 'rgba(2,13,29,0.92)'),
    titleColor: '#EFF9FF',
    bodyColor: '#A9C7E2',
    borderColor: cssVar('--chart-tooltip-border', 'rgba(211,244,255,0.30)'),
    borderWidth: 1,
    padding: 11,
    cornerRadius: 8,
    titleFont: { family: "'IBM Plex Sans', sans-serif", size: 12, weight: '600' },
    bodyFont: { family: "'IBM Plex Mono', monospace", size: 11 },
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

const glass3dBarsPlugin = {
  id: 'glass3dBars',
  afterDatasetsDraw(chart) {
    const { ctx } = chart;
    const isHoriz = chart.config.options?.indexAxis === 'y';
    const d = 5;

    ctx.save();
    chart.data.datasets.forEach((_ds, dsIdx) => {
      const meta = chart.getDatasetMeta(dsIdx);
      if (!meta || meta.hidden || meta.type !== 'bar') return;

      for (const bar of meta.data) {
        if (!bar) continue;
        const p = bar.getProps(['x', 'y', 'base', 'width', 'height'], true);
        if (isHoriz) {
          const left = Math.min(p.x, p.base);
          const right = Math.max(p.x, p.base);
          const w = right - left;
          const h = Math.max(2, p.height || 14);
          const top = p.y - h / 2;
          if (w < 4) continue;

          ctx.fillStyle = 'rgba(211, 244, 255, 0.16)';
          ctx.beginPath();
          ctx.moveTo(left, top);
          ctx.lineTo(left + d, top - d * 0.65);
          ctx.lineTo(right + d, top - d * 0.65);
          ctx.lineTo(right, top);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = 'rgba(2, 13, 29, 0.42)';
          ctx.beginPath();
          ctx.moveTo(right, top);
          ctx.lineTo(right + d, top - d * 0.65);
          ctx.lineTo(right + d, top + h - d * 0.65);
          ctx.lineTo(right, top + h);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = 'rgba(211, 244, 255, 0.34)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(left + 1, top + 0.5);
          ctx.lineTo(right - 1, top + 0.5);
          ctx.stroke();
        } else {
          const top = Math.min(p.y, p.base);
          const bottom = Math.max(p.y, p.base);
          const h = bottom - top;
          const w = Math.max(2, p.width || 14);
          const left = p.x - w / 2;
          if (h < 4) continue;

          ctx.fillStyle = 'rgba(211, 244, 255, 0.22)';
          ctx.beginPath();
          ctx.moveTo(left, top);
          ctx.lineTo(left + d * 0.85, top - d * 0.65);
          ctx.lineTo(left + w + d * 0.85, top - d * 0.65);
          ctx.lineTo(left + w, top);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = 'rgba(2, 13, 29, 0.44)';
          ctx.beginPath();
          ctx.moveTo(left + w, top);
          ctx.lineTo(left + w + d * 0.85, top - d * 0.65);
          ctx.lineTo(left + w + d * 0.85, bottom - d * 0.65);
          ctx.lineTo(left + w, bottom);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = 'rgba(211, 244, 255, 0.34)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(left + 0.8, top + 1);
          ctx.lineTo(left + 0.8, bottom - 1);
          ctx.stroke();
        }
      }
    });
    ctx.restore();
  },
};

function makeGlassBarGradient(ctx, colorHex, isHoriz = false) {
  const grad = isHoriz
    ? ctx.createLinearGradient(0, 0, 320, 0)
    : ctx.createLinearGradient(0, 0, 0, 260);
  grad.addColorStop(0, colorHex + 'e0');
  grad.addColorStop(0.58, colorHex + '99');
  grad.addColorStop(1, colorHex + '40');
  return grad;
}

export function exportChartPng(canvasId, filename = 'jakarta-asset-roi.png') {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const tmp = document.createElement('canvas');
  tmp.width = canvas.width;
  tmp.height = canvas.height;
  const ctx = tmp.getContext('2d');
  ctx.fillStyle = PAL.midnight;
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
  const tickColor = cssVar('--chart-tick', '#8CB0D1');
  const gridColor = cssVar('--chart-grid', 'rgba(211,244,255,0.09)');

  const glowLinePlugin = {
    id: 'glowLine',
    beforeDatasetDraw(chart, args) {
      if (args.index === 0) {
        chart.ctx.save();
        chart.ctx.shadowColor = 'rgba(248, 138, 1, 0.55)';
        chart.ctx.shadowBlur = 11;
      }
    },
    afterDatasetDraw(chart, args) {
      if (args.index === 0) chart.ctx.restore();
    },
  };

  const chart = new window.Chart(canvas, {
    type: 'line',
    plugins: [glowLinePlugin],
    data: {
      labels,
      datasets: [
        {
          label: `Jabodebek-Banten (${labelTipe})`,
          data: jabData,
          borderColor: PAL.amber,
          backgroundColor: (ctx) => {
            const { chartArea, ctx: gctx } = ctx.chart;
            if (!chartArea) return 'rgba(248,138,1,0.16)';
            const g = gctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
            g.addColorStop(0, 'rgba(248, 138, 1, 0.28)');
            g.addColorStop(1, 'rgba(248, 138, 1, 0.0)');
            return g;
          },
          borderWidth: 2.5,
          pointRadius: 2.8,
          pointHoverRadius: 6,
          pointBackgroundColor: PAL.ice,
          pointBorderColor: PAL.amber,
          tension: 0.25,
          fill: true,
        },
        {
          label: `Nasional 18 Kota (${labelTipe})`,
          data: nasData,
          borderColor: PAL.ice,
          backgroundColor: PAL.ice,
          borderWidth: 1.9,
          borderDash: [5, 4],
          pointRadius: 2,
          pointHoverRadius: 5,
          tension: 0.25,
          fill: false,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { left: 4, right: 8, top: 4 } },
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { position: 'top', align: 'start', labels: { color: tickColor, boxWidth: 12, font: { family: "'IBM Plex Sans', sans-serif", size: 11, weight: '500' }, usePointStyle: true } },
        tooltip: { ...baseTooltip(), callbacks: { label: (ctx) => ` ${ctx.dataset.label}: ${ctx.parsed.y?.toFixed(2)}` } },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: tickColor, maxTicksLimit: 8, font: baseFont() } },
        y: { grid: { color: gridColor }, ticks: { color: tickColor, font: baseFont() } },
      },
    },
  });
  chartRegistry.set('ihpr-trend', chart);
}

export function renderShprDetail(canvas, marketSummary, mode = 'skema') {
  if (!canvas || !window.Chart) return;
  destroyChart('shpr-detail');

  const tickColor = cssVar('--chart-tick', '#8CB0D1');
  const gridColor = cssVar('--chart-grid', 'rgba(211,244,255,0.09)');

  let labels, values, colors;
  if (mode === 'hambatan') {
    const items = marketSummary.faktor_penghambat_penjualan_pct;
    labels = items.map((x) => x.faktor);
    values = items.map((x) => x.pangsa_pct);
    colors = [PAL.crimson, PAL.amber, PAL.periwinkle, PAL.ice, PAL.cobalt, '#4D6E94'];
  } else {
    const sk = marketSummary.skema_pembelian_konsumen_pct;
    labels = ['KPR', 'Tunai Bertahap', 'Tunai'];
    values = [sk.kpr, sk.tunai_bertahap, sk.tunai];
    colors = [PAL.amber, PAL.periwinkle, PAL.ice];
  }

  const chart = new window.Chart(canvas, {
    type: 'bar',
    plugins: [glass3dBarsPlugin],
    data: {
      labels,
      datasets: [{
        label: 'Pangsa (%)',
        data: values,
        backgroundColor: (ctx) => makeGlassBarGradient(ctx.chart.ctx, colors[ctx.dataIndex % colors.length], mode === 'hambatan'),
        borderColor: colors,
        borderWidth: 1,
        borderRadius: 4,
        barThickness: mode === 'hambatan' ? 18 : 40,
      }],
    },
    options: {
      indexAxis: mode === 'hambatan' ? 'y' : 'x',
      responsive: true, maintainAspectRatio: false, animation: false,
      layout: { padding: { top: 10, right: 12 } },
      plugins: {
        legend: { display: false },
        tooltip: { ...baseTooltip(), callbacks: { label: (ctx) => ` ${Number(mode === 'hambatan' ? ctx.parsed.x : ctx.parsed.y).toFixed(2)}%` } },
      },
      scales: {
        x: {
          grid: { color: mode === 'hambatan' ? gridColor : 'transparent', display: mode === 'hambatan' },
          ticks: {
            color: mode === 'hambatan' ? tickColor : '#EFF9FF',
            font: mode === 'hambatan' ? baseFont() : { family: "'IBM Plex Sans', sans-serif", size: 11.5, weight: '600' },
            callback: (v, idx) => (mode === 'hambatan' ? `${v}%` : labels[idx]),
          },
        },
        y: {
          grid: { color: mode === 'hambatan' ? 'transparent' : gridColor, display: mode !== 'hambatan' },
          ticks: {
            color: mode === 'hambatan' ? '#EFF9FF' : tickColor,
            font: mode === 'hambatan' ? { family: "'IBM Plex Sans', sans-serif", size: 10.5 } : baseFont(),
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
  const tickColor = cssVar('--chart-tick', '#8CB0D1');
  const gridColor = cssVar('--chart-grid', 'rgba(211,244,255,0.09)');

  const chart = new window.Chart(canvas, {
    type: 'bar',
    plugins: [glass3dBarsPlugin],
    data: {
      labels: items.map((x) => x.kota),
      datasets: [{
        label: 'Pertumbuhan YoY TW II 2026 (%)',
        data: items.map((x) => x.yoy_pct),
        backgroundColor: (ctx) => {
          const x = items[ctx.dataIndex];
          const c = x.kota === 'Jabodebek-Banten' ? PAL.amber : x.yoy_pct < 0 ? PAL.crimson : PAL.periwinkle;
          return makeGlassBarGradient(ctx.chart.ctx, c, true);
        },
        borderColor: items.map((x) => (x.kota === 'Jabodebek-Banten' ? PAL.amber : x.yoy_pct < 0 ? PAL.crimson : PAL.ice)),
        borderWidth: 1,
        borderRadius: 4,
      }],
    },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation: false,
      layout: { padding: { top: 8, right: 14 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          ...baseTooltip(),
          callbacks: {
            label(ctx) {
              const row = items[ctx.dataIndex];
              return [` YoY: ${row.yoy_pct >= 0 ? '+' : ''}${row.yoy_pct.toFixed(2)}%`, ` QtQ: ${row.qtq_pct >= 0 ? '+' : ''}${row.qtq_pct.toFixed(2)}%`, ` Indeks: ${row.total_idx_2026q2.toFixed(2)}`];
            },
          },
        },
      },
      scales: {
        x: { grid: { color: gridColor }, ticks: { color: tickColor, font: baseFont(), callback: (v) => `${v}%` } },
        y: {
          grid: { display: false },
          ticks: {
            color: (ctx) => (items[ctx.index]?.kota === 'Jabodebek-Banten' ? PAL.amber : '#EFF9FF'),
            font: (ctx) => ({ family: "'IBM Plex Sans', sans-serif", size: 10.5, weight: items[ctx.index]?.kota === 'Jabodebek-Banten' ? '700' : '500' }),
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
  const { p10, p50, p90 } = mcResult.roiRiilTahunan;
  const tickColor = cssVar('--chart-tick', '#8CB0D1');
  const gridColor = cssVar('--chart-grid', 'rgba(211,244,255,0.09)');
  const step = bins[1]?.mid - bins[0]?.mid || 0.6;

  const chart = new window.Chart(canvas, {
    type: 'bar',
    plugins: [glass3dBarsPlugin],
    data: {
      labels: bins.map((b) => `${b.mid.toFixed(1)}%`),
      datasets: [{
        label: 'Probabilitas (%)',
        data: bins.map((b) => b.pct),
        backgroundColor: (ctx) => {
          const b = bins[ctx.dataIndex];
          const c = b.mid < p10 ? PAL.crimson : b.mid > p90 ? PAL.ice : Math.abs(b.mid - p50) < step ? PAL.amber : PAL.periwinkle;
          return makeGlassBarGradient(ctx.chart.ctx, c, false);
        },
        borderRadius: 4,
      }],
    },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      layout: { padding: { top: 10, right: 8 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          ...baseTooltip(),
          callbacks: {
            title: (items) => { const b = bins[items[0].dataIndex]; return `ROI riil ${b.start.toFixed(1)}% s.d. ${b.end.toFixed(1)}% / thn`; },
            label: (ctx) => ` ${ctx.parsed.y.toFixed(1)}% dari ${mcResult.iterations.toLocaleString('id-ID')} simulasi`,
          },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: tickColor, maxTicksLimit: 8, font: baseFont() } },
        y: { grid: { color: gridColor }, ticks: { color: tickColor, font: baseFont(), callback: (v) => `${v}%` } },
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
  const colors = [PAL.amber, PAL.cobalt, PAL.periwinkle, PAL.ice, PAL.crimson];
  const tickColor = cssVar('--chart-tick', '#8CB0D1');
  const gridColor = cssVar('--chart-grid', 'rgba(211,244,255,0.09)');

  const chart = new window.Chart(canvas, {
    type: 'bar',
    plugins: [glass3dBarsPlugin],
    data: {
      labels,
      datasets: [{
        label: 'Imbal Hasil Riil (%/thn)',
        data: values,
        backgroundColor: (ctx) => makeGlassBarGradient(ctx.chart.ctx, colors[ctx.dataIndex], true),
        borderColor: colors,
        borderWidth: 1,
        borderRadius: 4,
        barThickness: 20,
      }],
    },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation: false,
      layout: { padding: { top: 8, right: 14 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          ...baseTooltip(),
          callbacks: {
            label(ctx) {
              const v = ctx.parsed.x;
              if (ctx.dataIndex === 0) return [` Median (P50): ${v.toFixed(2)}%/thn riil`, ` Rentang P10–P90: ${propertyP10Real.toFixed(2)}% s.d. ${propertyP90Real.toFixed(2)}%`];
              const a = assets[ctx.dataIndex - 1];
              return [` Riil: ${v.toFixed(2)}%/thn`, ` Nominal bersih: ${a.tahunanNominalPct.toFixed(2)}%/thn (${a.catatan})`];
            },
          },
        },
      },
      scales: {
        x: { grid: { color: gridColor }, ticks: { color: tickColor, font: baseFont(), callback: (v) => `${v}%` } },
        y: { grid: { display: false }, ticks: { color: '#EFF9FF', font: { family: "'IBM Plex Sans', sans-serif", size: 11.5, weight: '600' } } },
      },
    },
  });
  chartRegistry.set('asset-compare', chart);
}

export function clearSpatialCharts() {
  destroyChart('moran-scatter');
}

export function renderMoranScatterChart(canvas, spatialAnalysis) {
  if (!canvas || !window.Chart) return;
  destroyChart('moran-scatter');
  if (!spatialAnalysis || spatialAnalysis.status !== 'aktif') return;

  const rows = spatialAnalysis.lisaRows;
  const moranI = spatialAnalysis.globalMoran.I;
  const tickColor = cssVar('--chart-tick', '#8CB0D1');
  const gridColor = cssVar('--chart-grid', 'rgba(211,244,255,0.09)');

  const groups = [
    { key: 'HH', label: 'HH (Hotspot)', color: PAL.crimson },
    { key: 'LL', label: 'LL (Coldspot)', color: PAL.periwinkle },
    { key: 'HL', label: 'HL (Tinggi–Rendah)', color: PAL.amber },
    { key: 'LH', label: 'LH (Rendah–Tinggi)', color: PAL.ice },
    { key: 'NS', label: 'Tidak Signifikan', color: '#4D6E94' },
  ];

  const datasets = groups
    .map((g) => ({
      label: g.label,
      data: rows.filter((r) => r.klaster === g.key).map((r) => ({ x: r.z, y: r.wz, meta: r })),
      backgroundColor: g.color, borderColor: PAL.midnight, borderWidth: 1,
      pointRadius: g.key === 'NS' ? 4.8 : 6.8, pointHoverRadius: 9,
    }))
    .filter((d) => d.data.length > 0);

  const maxAbs = Math.max(1.8, ...rows.map((r) => Math.max(Math.abs(r.z), Math.abs(r.wz))));
  const lim = Math.ceil((maxAbs + 0.3) * 2) / 2;

  const moranGuidesPlugin = {
    id: 'moranGuides',
    afterDraw(chart) {
      const { ctx, chartArea, scales } = chart;
      if (!chartArea || !scales.x || !scales.y) return;
      ctx.save();
      ctx.strokeStyle = 'rgba(211, 244, 255, 0.25)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      const x0 = scales.x.getPixelForValue(0);
      const y0 = scales.y.getPixelForValue(0);
      if (x0 >= chartArea.left && x0 <= chartArea.right) { ctx.beginPath(); ctx.moveTo(x0, chartArea.top); ctx.lineTo(x0, chartArea.bottom); ctx.stroke(); }
      if (y0 >= chartArea.top && y0 <= chartArea.bottom) { ctx.beginPath(); ctx.moveTo(chartArea.left, y0); ctx.lineTo(chartArea.right, y0); ctx.stroke(); }
      ctx.strokeStyle = PAL.amber;
      ctx.shadowColor = 'rgba(248, 138, 1, 0.55)';
      ctx.shadowBlur = 10;
      ctx.lineWidth = 2;
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.rect(chartArea.left, chartArea.top, chartArea.right - chartArea.left, chartArea.bottom - chartArea.top); ctx.clip();
      ctx.beginPath();
      ctx.moveTo(scales.x.getPixelForValue(-lim), scales.y.getPixelForValue(moranI * -lim));
      ctx.lineTo(scales.x.getPixelForValue(lim), scales.y.getPixelForValue(moranI * lim));
      ctx.stroke();
      ctx.restore();
    },
  };

  const chart = new window.Chart(canvas, {
    type: 'scatter', data: { datasets }, plugins: [moranGuidesPlugin],
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      plugins: {
        legend: { position: 'top', align: 'start', labels: { color: tickColor, boxWidth: 10, font: { family: "'IBM Plex Sans', sans-serif", size: 10.5 }, usePointStyle: true } },
        tooltip: {
          ...baseTooltip(),
          callbacks: {
            title: (items) => { const r = items[0]?.raw?.meta; return r ? `Kel. ${r.nama_kel} (${r.nama_kota})` : ''; },
            label: (ctx) => { const r = ctx.raw.meta; return [` Klaster LISA: ${r.klaster} (p = ${r.pValue.toFixed(4)})`, ` Harga/m²: Rp${r.hargaM2Jt.toFixed(1)} jt | Lag: Rp${r.lagHargaM2Jt.toFixed(1)} jt`, ` Z = ${r.z.toFixed(2)} | W·Z = ${r.wz.toFixed(2)}`]; },
          },
        },
      },
      scales: {
        x: { min: -lim, max: lim, title: { display: true, text: 'Z-score Harga/m² Kelurahan', color: tickColor, font: { family: "'IBM Plex Sans', sans-serif", size: 10.5 } }, grid: { color: gridColor }, ticks: { color: tickColor, font: baseFont() } },
        y: { min: -lim, max: lim, title: { display: true, text: 'Spatial Lag Tetangga (W·Z)', color: tickColor, font: { family: "'IBM Plex Sans', sans-serif", size: 10.5 } }, grid: { color: gridColor }, ticks: { color: tickColor, font: baseFont() } },
      },
    },
  });
  chartRegistry.set('moran-scatter', chart);
}

export function renderKelurahanPriceRelChart(canvas, spatialAnalysis, spatialWeights, mode = 'topologi') {
  if (!canvas || !window.Chart) return;
  destroyChart('kel-price-rel');

  const tickColor = cssVar('--chart-tick', '#8CB0D1');
  const gridColor = cssVar('--chart-grid', 'rgba(211,244,255,0.09)');

  if (mode === 'topologi') {
    const perKota = spatialWeights?.ringkasan_topologi?.per_kota || [];
    const chart = new window.Chart(canvas, {
      type: 'bar', plugins: [glass3dBarsPlugin],
      data: {
        labels: perKota.map((k) => k.nama.replace('Jakarta ', 'Jkt ').replace('Kepulauan ', 'Kep. ')),
        datasets: [
          { label: 'Rata-rata Tetangga (W)', data: perKota.map((k) => k.rata_tetangga), backgroundColor: (ctx) => makeGlassBarGradient(ctx.chart.ctx, PAL.periwinkle, false), borderColor: PAL.periwinkle, borderWidth: 1, borderRadius: 4, yAxisID: 'y' },
          { label: 'Rata-rata Jarak SCBD (km)', data: perKota.map((k) => k.rata_jarak_scbd_km), backgroundColor: (ctx) => makeGlassBarGradient(ctx.chart.ctx, PAL.amber, false), borderColor: PAL.amber, borderWidth: 1, borderRadius: 4, yAxisID: 'y1' },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        layout: { padding: { top: 10, right: 8 } },
        plugins: {
          legend: { position: 'top', align: 'start', labels: { color: tickColor, boxWidth: 11, font: { family: "'IBM Plex Sans', sans-serif", size: 10.5 }, usePointStyle: true } },
          tooltip: { ...baseTooltip(), callbacks: { afterTitle: (items) => { const row = perKota[items[0].dataIndex]; return `${row.jumlah_kelurahan} kelurahan · luas rata-rata ${row.rata_luas_km2.toFixed(2)} km²`; } } },
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#EFF9FF', font: { family: "'IBM Plex Sans', sans-serif", size: 10.5, weight: '500' } } },
          y: { position: 'left', grid: { color: gridColor }, ticks: { color: PAL.periwinkle, font: baseFont() }, title: { display: true, text: 'Derajat W', color: PAL.periwinkle, font: { size: 10 } } },
          y1: { position: 'right', grid: { drawOnChartArea: false }, ticks: { color: PAL.amber, font: baseFont(), callback: (v) => `${v} km` }, title: { display: true, text: 'Jarak SCBD (km)', color: PAL.amber, font: { size: 10 } } },
        },
      },
    });
    chartRegistry.set('kel-price-rel', chart);
    return;
  }

  if (!spatialAnalysis || spatialAnalysis.status !== 'aktif') return;

  if (mode === 'jarak') {
    const rel = spatialAnalysis.relationships;
    const pts = rel?.points || [];
    const ols = rel?.olsDistance;
    const kotaColors = { jkt_pusat: PAL.ice, jkt_selatan: PAL.amber, jkt_barat: PAL.periwinkle, jkt_timur: '#5EA0EB', jkt_utara: PAL.crimson, kep_seribu: '#7294B8' };
    const byKota = new Map();
    for (const p of pts) {
      if (!byKota.has(p.wilayah_id)) byKota.set(p.wilayah_id, { label: p.nama_kota, data: [], color: kotaColors[p.wilayah_id] || PAL.ice });
      byKota.get(p.wilayah_id).data.push({ x: p.jarakScbdKm, y: p.hargaM2Jt, meta: p });
    }
    const datasets = Array.from(byKota.values()).map((g) => ({
      type: 'scatter', label: g.label, data: g.data, backgroundColor: g.color, borderColor: PAL.midnight, borderWidth: 0.8, pointRadius: 5.8, pointHoverRadius: 8,
    }));
    if (ols) {
      datasets.push({
        type: 'line', label: `Tren OLS (r = ${ols.r.toFixed(2)})`,
        data: [{ x: ols.minX, y: Math.max(0, ols.intercept + ols.slope * ols.minX) }, { x: ols.maxX, y: Math.max(0, ols.intercept + ols.slope * ols.maxX) }],
        borderColor: PAL.amber, borderWidth: 2, borderDash: [5, 4], pointRadius: 0, fill: false,
      });
    }
    const chart = new window.Chart(canvas, {
      type: 'scatter', data: { datasets },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        plugins: {
          legend: { position: 'top', align: 'start', labels: { color: tickColor, boxWidth: 10, font: { family: "'IBM Plex Sans', sans-serif", size: 10 }, usePointStyle: true } },
          tooltip: {
            ...baseTooltip(),
            callbacks: {
              title: (items) => { const p = items[0]?.raw?.meta; return p ? `Kel. ${p.nama_kel} (${p.nama_kota})` : 'Garis Regresi OLS'; },
              label: (ctx) => { const p = ctx.raw.meta; return p ? [` Jarak SCBD: ${p.jarakScbdKm.toFixed(2)} km`, ` Harga/m²: Rp${p.hargaM2Jt.toFixed(1)} jt`] : ` Estimasi: Rp${ctx.parsed.y.toFixed(1)} jt/m²`; },
            },
          },
        },
        scales: {
          x: { title: { display: true, text: 'Jarak ke Sudirman–SCBD (km)', color: tickColor, font: { family: "'IBM Plex Sans', sans-serif", size: 10.5 } }, grid: { color: gridColor }, ticks: { color: tickColor, font: baseFont(), callback: (v) => `${v} km` } },
          y: { title: { display: true, text: 'Median Harga/m² (Rp juta)', color: tickColor, font: { family: "'IBM Plex Sans', sans-serif", size: 10.5 } }, grid: { color: gridColor }, ticks: { color: tickColor, font: baseFont(), callback: (v) => `Rp${v}jt` } },
        },
      },
    });
    chartRegistry.set('kel-price-rel', chart);
    return;
  }

  const topRows = spatialAnalysis.lisaRows.slice().sort((a, b) => Math.abs(b.selisihTetanggaPct || 0) - Math.abs(a.selisihTetanggaPct || 0)).slice(0, 12);
  const chart = new window.Chart(canvas, {
    type: 'bar', plugins: [glass3dBarsPlugin],
    data: {
      labels: topRows.map((r) => r.nama_kel),
      datasets: [
        { label: 'Harga/m² Kelurahan (Rp jt)', data: topRows.map((r) => Number(r.hargaM2Jt.toFixed(2))), backgroundColor: (ctx) => makeGlassBarGradient(ctx.chart.ctx, PAL.amber, true), borderColor: PAL.amber, borderWidth: 1, borderRadius: 4 },
        { label: 'Rata-rata Tetangga (Lag)', data: topRows.map((r) => Number(r.lagHargaM2Jt.toFixed(2))), backgroundColor: (ctx) => makeGlassBarGradient(ctx.chart.ctx, PAL.ice, true), borderColor: PAL.ice, borderWidth: 1, borderRadius: 4 },
      ],
    },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false, animation: false,
      layout: { padding: { top: 8, right: 12 } },
      plugins: {
        legend: { position: 'top', align: 'start', labels: { color: tickColor, boxWidth: 10, font: { family: "'IBM Plex Sans', sans-serif", size: 10.5 }, usePointStyle: true } },
        tooltip: { ...baseTooltip(), callbacks: { afterBody: (items) => { const r = topRows[items[0].dataIndex]; return `Selisih vs tetangga: ${r.selisihTetanggaPct > 0 ? '+' : ''}${r.selisihTetanggaPct.toFixed(1)}% · LISA: ${r.klaster}`; } } },
      },
      scales: {
        x: { grid: { color: gridColor }, ticks: { color: tickColor, font: baseFont(), callback: (v) => `Rp${v}jt` } },
        y: { grid: { display: false }, ticks: { color: '#EFF9FF', font: { family: "'IBM Plex Sans', sans-serif", size: 10.5 } } },
      },
    },
  });
  chartRegistry.set('kel-price-rel', chart);
}

export function resizeAllCharts() {
  for (const chart of chartRegistry.values()) chart.resize();
}
