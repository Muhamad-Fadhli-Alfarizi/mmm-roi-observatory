/**
 * Mini-Charts SVG Inline Tajam & Zero-Dependency (~9 KB)
 * Menggantikan Chart.js (200,6 KB CDN) — bebas request eksternal & tajam di Retina.
 */

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtId(val, digits = 1) {
  return Number(val).toFixed(digits).replace('.', ',');
}

/** Sparkline garis tipis 1.5px + titik akhir + label min/maks. */
export function renderSparklineSvg(container, values, { labels = [], color = '#FFB547', height = 56, suffix = '', compareValues = null } = {}) {
  if (!container) return;
  const clean = (values || []).filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v))).map(Number);
  if (clean.length < 2) {
    container.innerHTML = '';
    return;
  }
  const all = compareValues ? [...clean, ...compareValues.filter((v) => v !== null && Number.isFinite(Number(v))).map(Number)] : clean;
  const minV = Math.min(...all);
  const maxV = Math.max(...all);
  const span = Math.max(maxV - minV, 1e-4);
  const w = 360;
  const padX = 4;
  const padY = 8;
  const drawW = w - padX * 2;
  const drawH = height - padY * 2;

  const toPts = (arr) =>
    arr
      .map((v, i) => {
        const x = padX + (i / (arr.length - 1)) * drawW;
        const y = padY + (1 - (Number(v) - minV) / span) * drawH;
        return [x, y];
      });

  const pts = toPts(clean);
  const pathMain = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];

  let pathCmp = '';
  if (compareValues && compareValues.length >= 2) {
    const cPts = toPts(compareValues.filter((v) => v !== null && Number.isFinite(Number(v))).map(Number));
    pathCmp = `<path d="${cPts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')}" fill="none" stroke="#5CC8D7" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.85"/>`;
  }

  const startLbl = labels[0] || '';
  const endLbl = labels[labels.length - 1] || '';

  container.innerHTML = `
    <svg viewBox="0 0 ${w} ${height + 16}" role="img" aria-label="Tren historis">
      <line x1="${padX}" y1="${height - padY}" x2="${w - padX}" y2="${height - padY}" stroke="#24304D" stroke-width="1"/>
      ${pathCmp}
      <path d="${pathMain}" fill="none" stroke="${esc(color)}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.8" fill="${esc(color)}"/>
      <text x="${padX}" y="${height + 11}" fill="#7683A0" font-family="Geist Mono, monospace" font-size="10">${esc(startLbl)} · ${fmtId(minV)}${esc(suffix)}</text>
      <text x="${w - padX}" y="${height + 11}" fill="#A3AEC6" text-anchor="end" font-family="Geist Mono, monospace" font-size="10">${esc(endLbl)} · ${fmtId(clean[clean.length - 1])}${esc(suffix)}</text>
    </svg>`;
}

/** Histogram Monte Carlo P10/P50/P90 compact SVG untuk panel 400px (bebas tumpang tindih). */
export function renderMonteCarloSvg(container, mcResult) {
  if (!container || !mcResult?.histogram?.length) return;
  const rawBins = mcResult.histogram;
  const { p10, p50, p90 } = mcResult.roiRiilTahunan;

  // Pangkas bin ekor kosong/tipis di tepi luar (<0,5%) agar distribusi mengisi lebar penuh secara proporsional
  let first = 0;
  let last = rawBins.length - 1;
  while (first < rawBins.length - 1 && (rawBins[first].pct || 0) < 0.5 && rawBins[first].end < p10) first += 1;
  while (last > first && (rawBins[last].pct || 0) < 0.5 && rawBins[last].start > p90) last -= 1;
  const bins = rawBins.slice(Math.max(0, first - 1), Math.min(rawBins.length, last + 2));

  const w = 368;
  const h = 68;
  const chartH = h - 8;
  const maxPct = Math.max(...bins.map((b) => b.pct), 1);
  const bw = w / bins.length;
  const minX = bins[0].start;
  const maxX = bins[bins.length - 1].end;
  const spanX = Math.max(maxX - minX, 0.1);
  const xFor = (v) => Math.max(1.5, Math.min(w - 1.5, ((v - minX) / spanX) * w));

  const bars = bins
    .map((b, i) => {
      const bh = Math.max(1.5, (b.pct / maxPct) * chartH);
      const y = chartH - bh + 4;
      const fill = b.mid < p10 ? '#5CC8D7' : b.mid > p90 ? '#FFE2A8' : '#FFB547';
      const op = b.mid < p10 ? 0.55 : b.mid > p90 ? 0.72 : 0.80;
      return `<rect x="${(i * bw + 0.8).toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(1, bw - 1.6).toFixed(1)}" height="${bh.toFixed(1)}" fill="${fill}" fill-opacity="${op}" rx="1"/>`;
    })
    .join('');

  const lineMark = (val, color) => {
    const x = xFor(val);
    return `<line x1="${x.toFixed(1)}" y1="2" x2="${x.toFixed(1)}" y2="${chartH + 5}" stroke="${color}" stroke-width="1.5"/>`;
  };

  container.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Distribusi Monte Carlo ROI riil tahunan: P10 ${fmtId(p10)}%, P50 ${fmtId(p50)}%, P90 ${fmtId(p90)}%">
      ${bars}
      <line x1="0" y1="${chartH + 4}" x2="${w}" y2="${chartH + 4}" stroke="#24304D" stroke-width="1"/>
      ${lineMark(p10, '#5CC8D7')}
      ${lineMark(p50, '#FFB547')}
      ${lineMark(p90, '#FFE2A8')}
    </svg>
    <div class="mc-stats-row">
      <span>P10 ${fmtId(p10)}%</span>
      <span>P50 ${fmtId(p50)}%</span>
      <span>P90 ${fmtId(p90)}%</span>
    </div>`;
}

/** Perbandingan batang horizontal aset + garis rentang P10–P90 properti. */
export function renderAssetCompareSvg(container, propP50, propP10, propP90, assets) {
  if (!container) return;
  const rows = [
    { label: 'Properti', val: propP50, isProp: true },
    ...assets.map((a) => ({ label: a.label.replace(' (net)', ''), val: a.tahunanRiilPct, isProp: false })),
  ];
  const allVals = [propP10, propP90, 0, ...rows.map((r) => r.val)];
  const minV = Math.min(...allVals);
  const maxV = Math.max(...allVals);
  const span = Math.max(maxV - minV, 1);
  const w = 368;
  const labelW = 86;
  const valW = 54;
  const barW = w - labelW - valW;
  const rowH = 22;
  const h = rows.length * rowH + 6;
  const xFor = (v) => labelW + ((v - minV) / span) * barW;
  const x0 = xFor(0);

  const body = rows
    .map((r, i) => {
      const y = i * rowH + 4;
      const xv = xFor(r.val);
      const bx = Math.min(x0, xv);
      const bw = Math.max(2, Math.abs(xv - x0));
      const color = r.isProp ? '#FFB547' : r.val < 0 ? '#5CC8D7' : '#A3AEC6';
      const rangeLine = r.isProp
        ? `<line x1="${xFor(propP10).toFixed(1)}" y1="${y + 8}" x2="${xFor(propP90).toFixed(1)}" y2="${y + 8}" stroke="#FFE2A8" stroke-width="1.5"/>`
        : '';
      return `
        <text x="0" y="${y + 12}" fill="${r.isProp ? '#EAEEF6' : '#A3AEC6'}" font-family="Geist, sans-serif" font-size="11">${esc(r.label)}</text>
        <rect x="${bx.toFixed(1)}" y="${y + 4}" width="${bw.toFixed(1)}" height="8" rx="2" fill="${color}" fill-opacity="${r.isProp ? 0.9 : 0.65}"/>
        ${rangeLine}
        <text x="${w}" y="${y + 12}" fill="${r.isProp ? '#FFB547' : r.val < 0 ? '#5CC8D7' : '#EAEEF6'}" text-anchor="end" font-family="Geist Mono, monospace" font-size="11">${r.val > 0 ? '+' : ''}${fmtId(r.val, 1)}%</text>`;
    })
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Perbandingan imbal hasil riil tahunan">
      <line x1="${x0.toFixed(1)}" y1="2" x2="${x0.toFixed(1)}" y2="${h - 4}" stroke="#24304D" stroke-width="1"/>
      ${body}
    </svg>`;
}

/** Moran Scatterplot SVG (Z vs W·Z) + garis kemiringan Moran's I. */
export function renderMoranScatterSvg(container, spatialAnalysis) {
  if (!container || !spatialAnalysis || spatialAnalysis.status !== 'aktif') {
    if (container) container.innerHTML = '';
    return;
  }
  const rows = spatialAnalysis.lisaRows;
  const moranI = spatialAnalysis.globalMoran.I;
  const maxAbs = Math.max(1.8, ...rows.map((r) => Math.max(Math.abs(r.z), Math.abs(r.wz))));
  const w = 368;
  const h = 190;
  const pad = 22;
  const drawW = w - pad * 2;
  const drawH = h - pad * 2;
  const xFor = (v) => pad + ((v + maxAbs) / (2 * maxAbs)) * drawW;
  const yFor = (v) => pad + (1 - (v + maxAbs) / (2 * maxAbs)) * drawH;
  const colors = { HH: '#FFB547', HL: '#D98A33', LL: '#5CC8D7', LH: '#A3AEC6', NS: '#7683A0' };

  const dots = rows
    .map((r) => {
      const c = colors[r.klaster] || '#7683A0';
      return `<circle cx="${xFor(r.z).toFixed(1)}" cy="${yFor(r.wz).toFixed(1)}" r="${r.klaster === 'NS' ? 2.6 : 3.8}" fill="${c}" fill-opacity="${r.klaster === 'NS' ? 0.6 : 0.95}"><title>${esc(r.nama_kel)} (${r.klaster}): Z=${fmtId(r.z, 2)}, WZ=${fmtId(r.wz, 2)}</title></circle>`;
    })
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Moran scatterplot autokorelasi spasial">
      <line x1="${pad}" y1="${yFor(0).toFixed(1)}" x2="${w - pad}" y2="${yFor(0).toFixed(1)}" stroke="#24304D" stroke-dasharray="3 3"/>
      <line x1="${xFor(0).toFixed(1)}" y1="${pad}" x2="${xFor(0).toFixed(1)}" y2="${h - pad}" stroke="#24304D" stroke-dasharray="3 3"/>
      <line x1="${xFor(-maxAbs).toFixed(1)}" y1="${yFor(-maxAbs * moranI).toFixed(1)}" x2="${xFor(maxAbs).toFixed(1)}" y2="${yFor(maxAbs * moranI).toFixed(1)}" stroke="#FFB547" stroke-width="1.3" opacity="0.8"/>
      ${dots}
      <text x="${w - pad}" y="${yFor(0) - 5}" fill="#7683A0" text-anchor="end" font-family="Geist Mono, monospace" font-size="9">Z</text>
      <text x="${xFor(0) + 5}" y="${pad + 8}" fill="#7683A0" font-family="Geist Mono, monospace" font-size="9">W·Z</text>
    </svg>`;
}

/** Mini bar list horizontal (dipakai untuk konteks 18 kota BI SHPR). */
export function renderBarListSvg(container, items) {
  if (!container || !items?.length) return;
  const maxAbs = Math.max(...items.map((x) => Math.abs(x.value)), 1);
  const w = 368;
  const labelW = 128;
  const valW = 54;
  const barW = w - labelW - valW;
  const rowH = 18;
  const h = items.length * rowH + 4;
  const zeroX = labelW + barW * 0.32;

  const rows = items
    .map((it, i) => {
      const y = i * rowH + 2;
      const len = (Math.abs(it.value) / maxAbs) * (barW * 0.66);
      const bx = it.value < 0 ? zeroX - len : zeroX;
      const color = it.highlight ? '#FFB547' : it.value < 0 ? '#5CC8D7' : '#7683A0';
      return `
        <text x="0" y="${y + 11}" fill="${it.highlight ? '#FFB547' : '#A3AEC6'}" font-family="Geist, sans-serif" font-size="10.5">${esc(it.label)}</text>
        <rect x="${bx.toFixed(1)}" y="${y + 4}" width="${Math.max(2, len).toFixed(1)}" height="6" rx="1" fill="${color}"/>
        <text x="${w}" y="${y + 11}" fill="${it.highlight ? '#FFB547' : it.value < 0 ? '#5CC8D7' : '#EAEEF6'}" text-anchor="end" font-family="Geist Mono, monospace" font-size="10.5">${it.value > 0 ? '+' : ''}${fmtId(it.value, 2)}%</text>`;
    })
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Perbandingan 18 kota BI SHPR">
      <line x1="${zeroX.toFixed(1)}" y1="0" x2="${zeroX.toFixed(1)}" y2="${h}" stroke="#24304D" stroke-width="1"/>
      ${rows}
    </svg>`;
}
