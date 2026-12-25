/**
 * Theme-synced Chart.js visualizations for Marketing ROI Observatory.
 * Enforces crisp typography, zero overlapping labels, honest reference lines,
 * and clean PNG export.
 */

import { hillResponse, marginalRoi } from './optimizer.js';

const chartRegistry = new Map();

function cssVar(name, fallback = '#34D399') {
  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}

function fmtMoneyShort(val) {
  const sign = val < 0 ? '-' : '';
  const av = Math.abs(val);
  if (av >= 1e6) return `${sign}$${(av / 1e6).toFixed(av >= 1e7 ? 1 : 2)}M`;
  if (av >= 1e3) return `${sign}$${(av / 1e3).toFixed(av >= 1e5 ? 0 : 1)}K`;
  return `${sign}$${av.toFixed(0)}`;
}

function baseFont() {
  return {
    family: "'JetBrains Mono', ui-monospace, monospace",
    size: 10.5,
  };
}

function baseTooltip() {
  return {
    backgroundColor: cssVar('--chart-tooltip-bg', 'rgba(7,15,12,0.96)'),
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

export function exportChartPng(canvasId, filename = 'mmm-chart.png') {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const bg = cssVar('--bg-surface-solid', '#0D1814');
  const tmp = document.createElement('canvas');
  tmp.width = canvas.width;
  tmp.height = canvas.height;
  const ctx = tmp.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, tmp.width, tmp.height);
  ctx.drawImage(canvas, 0, 0);
  const link = document.createElement('a');
  link.download = filename;
  link.href = tmp.toDataURL('image/png');
  link.click();
}

export function renderActualVsPredicted(canvas, summary) {
  if (!canvas || !window.Chart) return;
  destroyChart('actual-pred');

  const series = summary.weekly_series;
  const labels = series.map((r) => r.date);
  const splitIdx = summary.meta.train_weeks;
  const actualColor = cssVar('--text-primary', '#F2FBF7');
  const predColor = cssVar('--accent-emerald', '#34D399');
  const goldColor = cssVar('--accent-gold', '#F59E0B');
  const gridColor = cssVar('--chart-grid', 'rgba(167,243,208,0.08)');
  const tickColor = cssVar('--chart-tick', '#86A297');

  const splitPlugin = {
    id: 'trainTestDivider',
    beforeDraw(chart) {
      const { ctx, chartArea, scales } = chart;
      if (!chartArea || !scales.x) return;
      const xPos = scales.x.getPixelForValue(splitIdx);
      ctx.save();
      // Subtle tint over holdout test period
      ctx.fillStyle = cssVar('--accent-gold-dim', 'rgba(245,158,11,0.12)');
      ctx.globalAlpha = 0.45;
      ctx.fillRect(xPos, chartArea.top, chartArea.right - xPos, chartArea.bottom - chartArea.top);
      ctx.globalAlpha = 1;

      ctx.strokeStyle = goldColor;
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(xPos, chartArea.top);
      ctx.lineTo(xPos, chartArea.bottom);
      ctx.stroke();

      ctx.font = "600 10px 'JetBrains Mono', monospace";
      ctx.fillStyle = goldColor;
      ctx.textAlign = 'right';
      ctx.fillText('Test (26w)', chartArea.right - 6, chartArea.top + 13);
      ctx.fillStyle = tickColor;
      ctx.fillText('Train (182w)', xPos - 6, chartArea.top + 13);
      ctx.restore();
    },
  };

  const chart = new window.Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Actual Sales',
          data: series.map((r) => r.actual_revenue),
          borderColor: actualColor,
          backgroundColor: actualColor,
          borderWidth: 1.5,
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0.15,
        },
        {
          label: 'Model Prediction',
          data: series.map((r) => r.predicted_revenue),
          borderColor: predColor,
          backgroundColor: predColor,
          borderWidth: 2,
          borderDash: [5, 3],
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0.15,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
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
            title(items) {
              const idx = items[0].dataIndex;
              const tag = series[idx].split === 'test' ? 'Unseen Test Week' : 'Training Week';
              return `${series[idx].date} · ${tag}`;
            },
            label(ctx) {
              return ` ${ctx.dataset.label}: ${fmtMoneyShort(ctx.parsed.y)}`;
            },
            afterBody(items) {
              const idx = items[0].dataIndex;
              const row = series[idx];
              const errPct = ((row.predicted_revenue - row.actual_revenue) / row.actual_revenue) * 100;
              return [` Error: ${errPct >= 0 ? '+' : ''}${errPct.toFixed(1)}%`];
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            color: tickColor,
            maxTicksLimit: 7,
            font: baseFont(),
            callback(value) {
              const raw = this.getLabelForValue(value);
              return raw ? raw.slice(0, 7) : '';
            },
          },
        },
        y: {
          grid: { color: gridColor },
          ticks: {
            color: tickColor,
            font: baseFont(),
            callback: (v) => fmtMoneyShort(v),
          },
        },
      },
    },
    plugins: [splitPlugin],
  });

  chartRegistry.set('actual-pred', chart);
}

export function renderDecomposition(canvas, summary, mode = 'waterfall') {
  if (!canvas || !window.Chart) return;
  destroyChart('decomp');

  const gridColor = cssVar('--chart-grid', 'rgba(167,243,208,0.08)');
  const tickColor = cssVar('--chart-tick', '#86A297');
  const baselineColor = cssVar('--ch-baseline', '#476359');
  const totalColor = cssVar('--accent-emerald', '#34D399');

  if (mode === 'stacked') {
    const series = summary.weekly_series;
    const labels = series.map((r) => r.date);
    const datasets = [
      {
        label: 'Organic Base',
        data: series.map((r) => Math.max(0, r.organic_baseline)),
        backgroundColor: baselineColor + 'aa',
        borderColor: baselineColor,
        borderWidth: 1,
        fill: true,
        pointRadius: 0,
        tension: 0.2,
      },
      ...summary.channels.map((ch) => {
        const col = cssVar(ch.color_token, '#34D399');
        return {
          label: ch.label,
          data: series.map((r) => Math.max(0, r.contributions[ch.id] || 0)),
          backgroundColor: col + 'cc',
          borderColor: col,
          borderWidth: 0.8,
          fill: true,
          pointRadius: 0,
          tension: 0.2,
        };
      }),
    ];

    const chart = new window.Chart(canvas, {
      type: 'line',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            position: 'top',
            align: 'start',
            labels: { color: tickColor, boxWidth: 10, font: { size: 10.5 }, usePointStyle: true },
          },
          tooltip: {
            ...baseTooltip(),
            callbacks: {
              label: (ctx) => ` ${ctx.dataset.label}: ${fmtMoneyShort(ctx.parsed.y)}`,
            },
          },
        },
        scales: {
          x: {
            stacked: true,
            grid: { display: false },
            ticks: {
              color: tickColor,
              maxTicksLimit: 7,
              font: baseFont(),
              callback(value) {
                const raw = this.getLabelForValue(value);
                return raw ? raw.slice(0, 7) : '';
              },
            },
          },
          y: {
            stacked: true,
            grid: { color: gridColor },
            ticks: {
              color: tickColor,
              font: baseFont(),
              callback: (v) => fmtMoneyShort(v),
            },
          },
        },
      },
    });
    chartRegistry.set('decomp', chart);
    return;
  }

  // Waterfall summary
  const weeks = summary.meta.date_range.weeks;
  const orgAvg = summary.kpis.organic_revenue / weeks;
  const labels = ['Organic Base', ...summary.channels.map((c) => c.label), 'Total Predicted'];
  const colors = [baselineColor, ...summary.channels.map((c) => cssVar(c.color_token)), totalColor];

  const floating = [];
  let running = 0;
  floating.push([0, orgAvg]);
  running = orgAvg;
  for (const ch of summary.channels) {
    const val = ch.avg_weekly_revenue_attributed;
    floating.push([running, running + val]);
    running += val;
  }
  floating.push([0, running]);

  const chart = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Weekly Sales',
          data: floating,
          backgroundColor: colors,
          borderRadius: 6,
          borderSkipped: false,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          ...baseTooltip(),
          callbacks: {
            label(ctx) {
              const pair = ctx.raw;
              const delta = pair[1] - pair[0];
              const pct = running > 0 ? (delta / running) * 100 : 0;
              return ` ${fmtMoneyShort(delta)} / wk (${pct.toFixed(1)}%)`;
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: tickColor, font: { family: "'Plus Jakarta Sans', sans-serif", size: 10.5 } },
        },
        y: {
          grid: { color: gridColor },
          ticks: {
            color: tickColor,
            font: baseFont(),
            callback: (v) => fmtMoneyShort(v),
          },
        },
      },
    },
  });
  chartRegistry.set('decomp', chart);
}

export function renderSaturationCurves(canvas, summary, focusId = 'all') {
  if (!canvas || !window.Chart) return;
  destroyChart('curves');

  const gridColor = cssVar('--chart-grid', 'rgba(167,243,208,0.08)');
  const tickColor = cssVar('--chart-tick', '#86A297');
  const goldColor = cssVar('--accent-gold', '#F59E0B');
  const emeraldColor = cssVar('--accent-emerald', '#34D399');

  const list = focusId === 'all' ? summary.channels : summary.channels.filter((c) => c.id === focusId);
  const datasets = [];
  const POINTS = 42;

  for (const ch of list) {
    const col = cssVar(ch.color_token, '#34D399');
    const maxSpend = ch.avg_weekly_spend * 2.1;
    const linePts = [];
    for (let i = 0; i <= POINTS; i += 1) {
      const sp = (i / POINTS) * maxSpend;
      linePts.push({ x: sp, y: hillResponse(sp, ch.params) });
    }
    datasets.push({
      label: ch.label,
      data: linePts,
      borderColor: col,
      backgroundColor: col,
      borderWidth: focusId === 'all' ? 2.2 : 2.8,
      pointRadius: 0,
      pointHoverRadius: 4,
      tension: 0.25,
      fill: false,
      order: 2,
    });

    // Current Gold marker
    datasets.push({
      label: `${ch.label} (Current)`,
      data: [{ x: ch.avg_weekly_spend, y: hillResponse(ch.avg_weekly_spend, ch.params) }],
      borderColor: cssVar('--bg-surface-solid', '#0D1814'),
      borderWidth: 2,
      backgroundColor: goldColor,
      pointRadius: focusId === 'all' ? 5.5 : 7,
      pointHoverRadius: 8,
      showLine: false,
      order: 1,
      _meta: { ch, kind: 'Current' },
    });

    // Optimal Green marker
    datasets.push({
      label: `${ch.label} (Best Split)`,
      data: [{ x: ch.optimal_weekly_spend, y: hillResponse(ch.optimal_weekly_spend, ch.params) }],
      borderColor: emeraldColor,
      borderWidth: 2.4,
      backgroundColor: cssVar('--bg-surface-solid', '#0D1814'),
      pointRadius: focusId === 'all' ? 5.5 : 7.5,
      pointHoverRadius: 8.5,
      showLine: false,
      order: 1,
      _meta: { ch, kind: 'Best Split' },
    });
  }

  const chart = new window.Chart(canvas, {
    type: 'line',
    data: { datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { left: 8, right: 8, top: 4, bottom: 2 } },
      interaction: { mode: 'nearest', intersect: false },
      plugins: {
        legend: {
          position: 'top',
          align: 'start',
          labels: {
            color: tickColor,
            boxWidth: 10,
            font: { size: 10.5, weight: '600' },
            filter: (item) => !item.text.includes('('),
          },
        },
        tooltip: {
          ...baseTooltip(),
          callbacks: {
            title(items) {
              const ds = items[0].dataset;
              return ds._meta ? `${ds._meta.ch.label} · ${ds._meta.kind}` : ds.label;
            },
            label(ctx) {
              const ds = ctx.dataset;
              const lines = [
                ` Weekly Spend: ${fmtMoneyShort(ctx.parsed.x)}`,
                ` Sales Driven: ${fmtMoneyShort(ctx.parsed.y)}/wk`,
              ];
              if (ds._meta) {
                const m = marginalRoi(ctx.parsed.x, ds._meta.ch.params);
                lines.push(` Next $1 Return: $${m.toFixed(2)}`);
              }
              return lines;
            },
          },
        },
      },
      scales: {
        x: {
          type: 'linear',
          grid: { color: gridColor },
          title: {
            display: true,
            text: 'Weekly Ad Spend ($)',
            color: tickColor,
            font: { family: "'Plus Jakarta Sans', sans-serif", size: 11, weight: '600' },
          },
          ticks: {
            color: tickColor,
            font: baseFont(),
            callback: (v) => fmtMoneyShort(v),
          },
        },
        y: {
          grid: { color: gridColor },
          title: {
            display: true,
            text: 'Extra Sales / wk ($)',
            color: tickColor,
            font: { family: "'Plus Jakarta Sans', sans-serif", size: 11, weight: '600' },
          },
          ticks: {
            color: tickColor,
            font: baseFont(),
            callback: (v) => fmtMoneyShort(v),
          },
        },
      },
    },
  });

  chartRegistry.set('curves', chart);
}

export function renderRoiForestPlot(canvas, summary) {
  if (!canvas || !window.Chart) return;
  destroyChart('forest');

  const sorted = summary.channels.slice().sort((a, b) => b.avg_roi - a.avg_roi);
  const labels = sorted.map((c) => c.label);
  const gridColor = cssVar('--chart-grid', 'rgba(167,243,208,0.08)');
  const tickColor = cssVar('--chart-tick', '#86A297');
  const goldColor = cssVar('--accent-gold', '#F59E0B');

  const maxHi = Math.max(...sorted.map((c) => c.roi_ci_high), 2);
  const xMax = Math.ceil(maxHi * 1.12);

  const breakEvenPlugin = {
    id: 'breakEvenLine',
    afterDatasetsDraw(chart) {
      const { ctx, chartArea, scales } = chart;
      if (!chartArea || !scales.x) return;
      const x1 = scales.x.getPixelForValue(1.0);
      ctx.save();
      ctx.strokeStyle = goldColor;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(x1, chartArea.top);
      ctx.lineTo(x1, chartArea.bottom);
      ctx.stroke();

      ctx.font = "600 10px 'JetBrains Mono', monospace";
      ctx.fillStyle = goldColor;
      ctx.textAlign = 'left';
      ctx.fillText('$1.00 Break-Even', x1 + 5, chartArea.top + 12);

      // Draw crisp dot markers locked strictly to row center via scale
      sorted.forEach((ch, i) => {
        const y = scales.y.getPixelForValue(i);
        const xDot = scales.x.getPixelForValue(ch.avg_roi);
        ctx.setLineDash([]);
        ctx.fillStyle = cssVar(ch.color_token, '#34D399');
        ctx.strokeStyle = cssVar('--bg-surface-solid', '#0D1814');
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(xDot, y, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });

      ctx.restore();
    },
  };

  const chart = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: '95% Likely Range',
          data: sorted.map((c) => [c.roi_ci_low, c.roi_ci_high]),
          backgroundColor: sorted.map((c) => cssVar(c.color_token, '#34D399') + '44'),
          borderColor: sorted.map((c) => cssVar(c.color_token, '#34D399')),
          borderWidth: 1.5,
          borderRadius: 4,
          barThickness: 10,
        },
      ],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      layout: { padding: { left: 4, right: 12, top: 6, bottom: 2 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          ...baseTooltip(),
          callbacks: {
            title: (items) => sorted[items[0].dataIndex].label,
            label(ctx) {
              const c = sorted[ctx.dataIndex];
              return [
                ` Avg Return: $${c.avg_roi.toFixed(2)} per $1`,
                ` 95% Likely Range: $${c.roi_ci_low.toFixed(2)} – $${c.roi_ci_high.toFixed(2)}`,
                ` Next $1 Return: $${c.current_mroi.toFixed(2)}`,
              ];
            },
          },
        },
      },
      scales: {
        x: {
          min: 0,
          max: xMax,
          grid: { color: gridColor },
          title: {
            display: true,
            text: 'Sales Earned per $1 Spent (95% Confidence Range)',
            color: tickColor,
            font: { family: "'Plus Jakarta Sans', sans-serif", size: 11, weight: '600' },
          },
          ticks: {
            color: tickColor,
            font: baseFont(),
            callback: (v) => `$${v}`,
          },
        },
        y: {
          grid: { display: false },
          ticks: { color: cssVar('--text-primary'), font: { family: "'Plus Jakarta Sans', sans-serif", size: 11.5, weight: '600' } },
        },
      },
    },
    plugins: [breakEvenPlugin],
  });

  chartRegistry.set('forest', chart);
}

export function renderSimCompare(canvas, summary, simEval, mode = 'spend') {
  if (!canvas || !window.Chart) return;
  const channels = summary.channels;
  const labels = channels.map((c) => c.label);
  const currData = channels.map((c) =>
    mode === 'spend' ? c.avg_weekly_spend : c.steady_state_weekly_revenue
  );
  const newData = channels.map((c) =>
    mode === 'spend' ? simEval.perChannel[c.id].spend : simEval.perChannel[c.id].revenue
  );

  const existing = chartRegistry.get('sim-compare');
  if (existing && existing._mode === mode) {
    existing.data.datasets[0].data = currData;
    existing.data.datasets[1].data = newData;
    existing.update('none');
    return;
  }

  destroyChart('sim-compare');

  const gridColor = cssVar('--chart-grid', 'rgba(167,243,208,0.08)');
  const tickColor = cssVar('--chart-tick', '#86A297');
  const goldColor = cssVar('--accent-gold', '#F59E0B');
  const emeraldColor = cssVar('--accent-emerald', '#34D399');

  const chart = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: mode === 'spend' ? 'Current Spend / wk' : 'Current Sales / wk',
          data: currData,
          backgroundColor: goldColor + '99',
          borderColor: goldColor,
          borderWidth: 1,
          borderRadius: 5,
        },
        {
          label: mode === 'spend' ? 'New Plan Spend / wk' : 'New Plan Sales / wk',
          data: newData,
          backgroundColor: emeraldColor + 'cc',
          borderColor: emeraldColor,
          borderWidth: 1,
          borderRadius: 5,
        },
      ],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      layout: { padding: { left: 4, right: 12, top: 6, bottom: 2 } },
      plugins: {
        legend: {
          position: 'top',
          align: 'start',
          labels: { color: tickColor, boxWidth: 11, font: { size: 11, weight: '600' }, usePointStyle: true },
        },
        tooltip: {
          ...baseTooltip(),
          callbacks: {
            label: (ctx) => ` ${ctx.dataset.label}: ${fmtMoneyShort(ctx.parsed.x)}`,
          },
        },
      },
      scales: {
        x: {
          grid: { color: gridColor },
          ticks: {
            color: tickColor,
            font: baseFont(),
            callback: (v) => fmtMoneyShort(v),
          },
        },
        y: {
          grid: { display: false },
          ticks: { color: cssVar('--text-primary'), font: { family: "'Plus Jakarta Sans', sans-serif", size: 11.5, weight: '600' } },
        },
      },
    },
  });
  chart._mode = mode;
  chartRegistry.set('sim-compare', chart);
}

export function renderResidualsChart(canvas, summary, mode = 'scatter') {
  if (!canvas || !window.Chart) return;
  destroyChart('residuals');

  const series = summary.weekly_series;
  const gridColor = cssVar('--chart-grid', 'rgba(167,243,208,0.08)');
  const tickColor = cssVar('--chart-tick', '#86A297');
  const emeraldColor = cssVar('--accent-emerald', '#34D399');
  const goldColor = cssVar('--accent-gold', '#F59E0B');

  if (mode === 'time') {
    const chart = new window.Chart(canvas, {
      type: 'line',
      data: {
        labels: series.map((r) => r.date),
        datasets: [
          {
            label: 'Residual (Actual − Predicted)',
            data: series.map((r) => r.residual),
            borderColor: series.map((r) => (r.split === 'test' ? goldColor : emeraldColor)),
            segment: {
              borderColor: (ctx) =>
                series[ctx.p1DataIndex]?.split === 'test' ? goldColor : emeraldColor,
            },
            borderWidth: 1.5,
            pointRadius: 0,
            tension: 0.1,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            ...baseTooltip(),
            callbacks: {
              label: (ctx) => ` Error: ${fmtMoneyShort(ctx.parsed.y)}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: {
              color: tickColor,
              maxTicksLimit: 6,
              font: baseFont(),
              callback(v) {
                const raw = this.getLabelForValue(v);
                return raw ? raw.slice(0, 7) : '';
              },
            },
          },
          y: {
            grid: { color: gridColor },
            ticks: { color: tickColor, font: baseFont(), callback: (v) => fmtMoneyShort(v) },
          },
        },
      },
    });
    chartRegistry.set('residuals', chart);
    return;
  }

  // Scatter: Actual vs Predicted + 45-degree reference line
  const minVal = Math.min(...series.map((r) => Math.min(r.actual_revenue, r.predicted_revenue))) * 0.92;
  const maxVal = Math.max(...series.map((r) => Math.max(r.actual_revenue, r.predicted_revenue))) * 1.05;

  const chart = new window.Chart(canvas, {
    type: 'scatter',
    data: {
      datasets: [
        {
          label: 'Train (182w)',
          data: series.filter((r) => r.split === 'train').map((r) => ({ x: r.predicted_revenue, y: r.actual_revenue })),
          backgroundColor: emeraldColor + '88',
          pointRadius: 3.2,
        },
        {
          label: 'Test (26w)',
          data: series.filter((r) => r.split === 'test').map((r) => ({ x: r.predicted_revenue, y: r.actual_revenue })),
          backgroundColor: goldColor + 'cc',
          pointRadius: 4.2,
        },
        {
          label: 'Perfect Fit (45°)',
          type: 'line',
          data: [{ x: minVal, y: minVal }, { x: maxVal, y: maxVal }],
          borderColor: tickColor,
          borderDash: [4, 4],
          borderWidth: 1.2,
          pointRadius: 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'top',
          align: 'start',
          labels: { color: tickColor, boxWidth: 10, font: { size: 10.5 }, usePointStyle: true },
        },
        tooltip: {
          ...baseTooltip(),
          callbacks: {
            label: (ctx) => ` Pred ${fmtMoneyShort(ctx.parsed.x)} · Actual ${fmtMoneyShort(ctx.parsed.y)}`,
          },
        },
      },
      scales: {
        x: {
          min: minVal,
          max: maxVal,
          grid: { color: gridColor },
          title: { display: true, text: 'Predicted', color: tickColor, font: { size: 10.5 } },
          ticks: { color: tickColor, font: baseFont(), callback: (v) => fmtMoneyShort(v) },
        },
        y: {
          min: minVal,
          max: maxVal,
          grid: { color: gridColor },
          title: { display: true, text: 'Actual', color: tickColor, font: { size: 10.5 } },
          ticks: { color: tickColor, font: baseFont(), callback: (v) => fmtMoneyShort(v) },
        },
      },
    },
  });
  chartRegistry.set('residuals', chart);
}

export function resizeAllCharts() {
  for (const chart of chartRegistry.values()) {
    chart.resize();
  }
}
