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

/** Sparkline garis tipis 1.6px + titik akhir + label min/maks. */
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
    pathCmp = `<path d="${cPts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')}" fill="none" stroke="#5CC8D7" stroke-width="1.25" stroke-dasharray="3 3" opacity="0.9"/>`;
  }

  const startLbl = labels[0] || '';
  const endLbl = labels[labels.length - 1] || '';

  container.innerHTML = `
    <svg viewBox="0 0 ${w} ${height + 16}" role="img" aria-label="Tren historis">
      <line x1="${padX}" y1="${height - padY}" x2="${w - padX}" y2="${height - padY}" stroke="rgba(148,172,212,0.2)" stroke-width="1"/>
      ${pathCmp}
      <path d="${pathMain}" fill="none" stroke="${esc(color)}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="3" fill="${esc(color)}"/>
      <text x="${padX}" y="${height + 11}" fill="#7D8DA8" font-family="Geist Mono, monospace" font-size="10">${esc(startLbl)} · ${fmtId(minV)}${esc(suffix)}</text>
      <text x="${w - padX}" y="${height + 11}" fill="#A6B4CC" text-anchor="end" font-family="Geist Mono, monospace" font-size="10">${esc(endLbl)} · ${fmtId(clean[clean.length - 1])}${esc(suffix)}</text>
    </svg>`;
}

/** Grafik IHPR 2022–2026 interaktif: 2 garis berlabel, sumbu Y bertick, basis 2018=100, hover tooltip. */
export function renderIhprChartSvg(container, jabRows, nasMap) {
  if (!container || !Array.isArray(jabRows) || jabRows.length < 2) {
    if (container) container.innerHTML = '';
    return;
  }
  const ptsData = jabRows.map((r) => {
    const jab = Number(r.total_idx);
    const nas = nasMap.get(r.periode) !== undefined ? Number(nasMap.get(r.periode)) : null;
    return { periode: r.periode, short: r.periode.slice(2), jab, nas, diff: nas !== null ? jab - nas : null };
  });
  const vals = ptsData.flatMap((d) => (d.nas !== null ? [d.jab, d.nas] : [d.jab]));
  const minRaw = Math.min(...vals);
  const maxRaw = Math.max(...vals);
  const minY = Math.floor(minRaw) - 0.2;
  const maxY = Math.ceil(maxRaw) + 0.2;
  const spanY = Math.max(maxY - minY, 1);

  const w = 368;
  const h = 118;
  const padL = 30;
  const padR = 8;
  const padT = 10;
  const padB = 22;
  const drawW = w - padL - padR;
  const drawH = h - padT - padB;

  const xFor = (i) => padL + (i / (ptsData.length - 1)) * drawW;
  const yFor = (v) => padT + (1 - (v - minY) / spanY) * drawH;

  const tickVals = [Math.floor(minRaw), Math.round((minRaw + maxRaw) / 2), Math.ceil(maxRaw)];
  const uniqueTicks = [...new Set(tickVals)];

  const gridHtml = uniqueTicks
    .map((tv) => {
      const y = yFor(tv);
      return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${w - padR}" y2="${y.toFixed(1)}" stroke="rgba(148,172,212,0.18)" stroke-width="0.9" stroke-dasharray="2 3"/>
        <text x="${padL - 5}" y="${(y + 3).toFixed(1)}" fill="#7D8DA8" text-anchor="end" font-family="Geist Mono, monospace" font-size="9.5">${tv}</text>`;
    })
    .join('');

  const jabPath = ptsData.map((d, i) => `${i === 0 ? 'M' : 'L'}${xFor(i).toFixed(1)},${yFor(d.jab).toFixed(1)}`).join(' ');
  const nasPts = ptsData.map((d, i) => (d.nas !== null ? [xFor(i), yFor(d.nas)] : null)).filter(Boolean);
  const nasPath = nasPts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const last = ptsData[ptsData.length - 1];
  const lastDiffTxt = last.diff !== null ? `${last.diff >= 0 ? '+' : '−'}${fmtId(Math.abs(last.diff), 2)} poin` : '—';

  container.innerHTML = `
    <div class="ihpr-legend">
      <span class="ihpr-leg-item"><i class="ihpr-swatch-jab"></i>Jabodebek-Banten</span>
      <span class="ihpr-leg-item"><i class="ihpr-swatch-nas"></i>Nasional</span>
      <span class="ihpr-diff-tag">Δ terkini ${lastDiffTxt}</span>
    </div>
    <div class="chart-hover-wrap" id="ihpr-hover-wrap">
      <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Grafik IHPR 2022–2026 Jabodebek-Banten dibanding Nasional, basis 2018=100">
        ${gridHtml}
        <path d="${nasPath}" fill="none" stroke="#5CC8D7" stroke-width="1.45" stroke-dasharray="4 3" opacity="0.92"/>
        <path d="${jabPath}" fill="none" stroke="#FFB547" stroke-width="1.95" stroke-linejoin="round" stroke-linecap="round"/>
        <circle cx="${xFor(ptsData.length - 1).toFixed(1)}" cy="${yFor(last.jab).toFixed(1)}" r="3" fill="#FFB547"/>
        ${last.nas !== null ? `<circle cx="${xFor(ptsData.length - 1).toFixed(1)}" cy="${yFor(last.nas).toFixed(1)}" r="2.6" fill="#5CC8D7"/>` : ''}
        <line id="ihpr-guide" x1="0" y1="${padT}" x2="0" y2="${padT + drawH}" stroke="#7D8DA8" stroke-width="0.9" stroke-dasharray="2 2" opacity="0"/>
        <circle id="ihpr-dot-jab" cx="0" cy="0" r="3.6" fill="#FFB547" stroke="#0B1220" stroke-width="1.4" opacity="0"/>
        <circle id="ihpr-dot-nas" cx="0" cy="0" r="3.2" fill="#5CC8D7" stroke="#0B1220" stroke-width="1.4" opacity="0"/>
        <text x="${padL}" y="${h - 4}" fill="#7D8DA8" font-family="Geist Mono, monospace" font-size="9.5">${esc(ptsData[0].short)}</text>
        <text x="${(padL + drawW / 2).toFixed(1)}" y="${h - 4}" fill="#7D8DA8" text-anchor="middle" font-family="Geist Mono, monospace" font-size="9.5">${esc(ptsData[Math.floor(ptsData.length / 2)].short)}</text>
        <text x="${w - padR}" y="${h - 4}" fill="#A6B4CC" text-anchor="end" font-family="Geist Mono, monospace" font-size="9.5">${esc(last.short)}</text>
        <rect id="ihpr-hit" x="${padL}" y="${padT}" width="${drawW}" height="${drawH}" fill="transparent" style="cursor:crosshair;"/>
      </svg>
      <div class="chart-tooltip" id="ihpr-tooltip" hidden></div>
    </div>
    <div class="chart-caption">Indeks basis 2018 = 100 · Selisih Jabodebek − Nasional (${ptsData.length} triwulan)</div>`;

  const wrap = container.querySelector('#ihpr-hover-wrap');
  const hit = container.querySelector('#ihpr-hit');
  const guide = container.querySelector('#ihpr-guide');
  const dJab = container.querySelector('#ihpr-dot-jab');
  const dNas = container.querySelector('#ihpr-dot-nas');
  const tip = container.querySelector('#ihpr-tooltip');
  if (!wrap || !hit || !tip) return;

  const hide = () => {
    guide.setAttribute('opacity', '0');
    dJab.setAttribute('opacity', '0');
    dNas.setAttribute('opacity', '0');
    tip.hidden = true;
  };

  hit.addEventListener('pointermove', (e) => {
    const rect = hit.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const idx = Math.round(frac * (ptsData.length - 1));
    const d = ptsData[idx];
    const gx = xFor(idx);
    guide.setAttribute('x1', gx.toFixed(1));
    guide.setAttribute('x2', gx.toFixed(1));
    guide.setAttribute('opacity', '0.75');
    dJab.setAttribute('cx', gx.toFixed(1));
    dJab.setAttribute('cy', yFor(d.jab).toFixed(1));
    dJab.setAttribute('opacity', '1');
    if (d.nas !== null) {
      dNas.setAttribute('cx', gx.toFixed(1));
      dNas.setAttribute('cy', yFor(d.nas).toFixed(1));
      dNas.setAttribute('opacity', '1');
    } else {
      dNas.setAttribute('opacity', '0');
    }
    const deltaStr = d.diff !== null ? `${d.diff >= 0 ? '+' : '−'}${fmtId(Math.abs(d.diff), 2)}` : '—';
    tip.innerHTML = `<div class="ct-head">${esc(d.periode)}</div>
      <div class="ct-row"><span style="color:#FFB547;">Jabodebek</span><strong>${fmtId(d.jab, 2)}</strong></div>
      ${d.nas !== null ? `<div class="ct-row"><span style="color:#5CC8D7;">Nasional</span><strong>${fmtId(d.nas, 2)}</strong></div><div class="ct-row"><span>Δ (Jab − Nas)</span><strong>${deltaStr}</strong></div>` : ''}`;
    tip.hidden = false;
    const wRect = wrap.getBoundingClientRect();
    const localX = e.clientX - wRect.left;
    const tipLeft = localX > wRect.width * 0.55 ? Math.max(4, localX - 148) : Math.min(wRect.width - 146, localX + 12);
    tip.style.left = `${tipLeft}px`;
    tip.style.top = '4px';
  });
  hit.addEventListener('pointerleave', hide);
}

/** Histogram Monte Carlo P10/P50/P90 + sumbu X (%) + garis 0% impas + deposito + legenda. */
export function renderMonteCarloSvg(container, mcResult, { depositoRiilPct = null } = {}) {
  if (!container || !mcResult?.histogram?.length) {
    if (container) container.innerHTML = '';
    return;
  }
  const rawBins = mcResult.histogram;
  const { p10, p50, p90 } = mcResult.roiRiilTahunan;

  // Pangkas bin ekor tipis (<0,5%) agar distribusi mengisi lebar penuh, sambil menjaga 0% / deposito bila dekat
  let first = 0;
  let last = rawBins.length - 1;
  while (first < rawBins.length - 1 && (rawBins[first].pct || 0) < 0.5 && rawBins[first].end < p10) first += 1;
  while (last > first && (rawBins[last].pct || 0) < 0.5 && rawBins[last].start > p90) last -= 1;
  const bins = rawBins.slice(Math.max(0, first - 1), Math.min(rawBins.length, last + 2));

  let minX = Math.min(bins[0].start, p10);
  let maxX = Math.max(bins[bins.length - 1].end, p90);
  // Sertakan garis 0% impas dan deposito bila masih dalam rentang wajar (±12 pp dari tepi distribusi)
  if (0 >= minX - 8 && 0 <= maxX + 8) {
    minX = Math.min(minX, 0);
    maxX = Math.max(maxX, 0);
  }
  if (depositoRiilPct !== null && Number.isFinite(depositoRiilPct) && depositoRiilPct >= minX - 8 && depositoRiilPct <= maxX + 8) {
    minX = Math.min(minX, depositoRiilPct);
    maxX = Math.max(maxX, depositoRiilPct);
  }
  const padDomain = Math.max((maxX - minX) * 0.04, 0.5);
  minX -= padDomain;
  maxX += padDomain;
  const spanX = Math.max(maxX - minX, 0.5);

  const w = 368;
  const padL = 6;
  const padR = 6;
  const padT = 18;
  const chartH = 54;
  const axisY = padT + chartH;
  const h = axisY + 18;
  const drawW = w - padL - padR;
  const maxPct = Math.max(...bins.map((b) => b.pct), 1);
  const xFor = (v) => padL + Math.max(0, Math.min(1, (v - minX) / spanX)) * drawW;

  const bars = bins
    .map((b) => {
      const x1 = xFor(b.start);
      const x2 = xFor(b.end);
      const bw = Math.max(1.5, x2 - x1 - 1.4);
      const bh = Math.max(1.5, (b.pct / maxPct) * chartH);
      const y = axisY - bh;
      const fill = b.mid < p10 ? '#5CC8D7' : b.mid > p90 ? '#FFE1A6' : '#FFB547';
      const op = b.mid < p10 ? 0.62 : b.mid > p90 ? 0.80 : 0.84;
      return `<rect x="${(x1 + 0.7).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" fill="${fill}" fill-opacity="${op}" rx="1.5"/>`;
    })
    .join('');

  // Garis acuan 0% (impas) & deposito riil
  const refZero = minX <= 0 && maxX >= 0
    ? `<line x1="${xFor(0).toFixed(1)}" y1="${padT - 2}" x2="${xFor(0).toFixed(1)}" y2="${axisY + 2}" stroke="#EFF3FA" stroke-width="1" stroke-dasharray="2 2" opacity="0.52"/>`
    : '';
  const hasDep = depositoRiilPct !== null && Number.isFinite(depositoRiilPct) && depositoRiilPct >= minX && depositoRiilPct <= maxX;
  const refDep = hasDep
    ? `<line x1="${xFor(depositoRiilPct).toFixed(1)}" y1="${padT - 2}" x2="${xFor(depositoRiilPct).toFixed(1)}" y2="${axisY + 2}" stroke="#A6B4CC" stroke-width="1.2" stroke-dasharray="4 2"/>`
    : '';

  // Penanda P10 / P50 / P90 sejajar di x nilainya + cegah tabrakan horizontal minimum 58px
  const markers = [
    { key: 'P10', val: p10, color: '#5CC8D7', x: xFor(p10) },
    { key: 'P50', val: p50, color: '#FFB547', x: xFor(p50) },
    { key: 'P90', val: p90, color: '#FFE1A6', x: xFor(p90) },
  ];
  const minGap = 62;
  const labelXs = markers.map((m) => Math.max(28, Math.min(w - 28, m.x)));
  if (labelXs[1] - labelXs[0] < minGap) labelXs[0] = Math.max(28, labelXs[1] - minGap);
  if (labelXs[2] - labelXs[1] < minGap) labelXs[2] = Math.min(w - 28, labelXs[1] + minGap);
  if (labelXs[2] - labelXs[1] < minGap) labelXs[1] = Math.max(labelXs[0] + minGap, labelXs[2] - minGap);

  const markerHtml = markers
    .map((m, i) => {
      const lx = labelXs[i];
      const lblTxt = `${m.key} ${m.val < 0 ? '−' : ''}${fmtId(Math.abs(m.val), 1)}%`;
      const leader = Math.abs(lx - m.x) > 3
        ? `<line x1="${m.x.toFixed(1)}" y1="${padT - 1}" x2="${lx.toFixed(1)}" y2="${padT - 5}" stroke="${m.color}" stroke-width="0.9" opacity="0.7"/>`
        : '';
      return `<line x1="${m.x.toFixed(1)}" y1="${padT - 1}" x2="${m.x.toFixed(1)}" y2="${axisY + 2}" stroke="${m.color}" stroke-width="1.5"/>
        ${leader}
        <text x="${lx.toFixed(1)}" y="${padT - 7}" fill="${m.color}" font-family="Geist Mono, monospace" font-size="9.2" font-weight="600" text-anchor="middle">${lblTxt}</text>`;
    })
    .join('');

  // Sumbu X dengan 4 tick %
  const xTicks = [0, 0.33, 0.67, 1].map((t) => {
    const v = minX + t * spanX;
    const tx = padL + t * drawW;
    const anchor = t === 0 ? 'start' : t === 1 ? 'end' : 'middle';
    const txt = `${v < 0 ? '−' : ''}${fmtId(Math.abs(v), 0)}%`;
    return `<line x1="${tx.toFixed(1)}" y1="${axisY}" x2="${tx.toFixed(1)}" y2="${axisY + 3}" stroke="rgba(148,172,212,0.28)" stroke-width="1"/>
      <text x="${tx.toFixed(1)}" y="${h - 2}" fill="#7D8DA8" font-family="Geist Mono, monospace" font-size="9" text-anchor="${anchor}">${txt}</text>`;
  }).join('');

  const nSim = Number(mcResult.iterations || 2000).toLocaleString('id-ID');
  container.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Distribusi Monte Carlo ${nSim} simulasi: P10 ${fmtId(p10)}%, P50 ${fmtId(p50)}%, P90 ${fmtId(p90)}%">
      <title>${nSim} simulasi Monte Carlo (seed ${mcResult.seed || 2026}) — ROI riil tahunan (%/thn)</title>
      ${bars}
      <line x1="${padL}" y1="${axisY}" x2="${w - padR}" y2="${axisY}" stroke="rgba(148,172,212,0.28)" stroke-width="1"/>
      ${refZero}
      ${refDep}
      ${markerHtml}
      ${xTicks}
    </svg>
    <div class="mc-legend" title="${nSim} simulasi deterministik (seed ${mcResult.seed || 2026})">
      <span><i style="background:#5CC8D7;"></i>P10</span>
      <span><i style="background:#FFB547;"></i>P50</span>
      <span><i style="background:#FFE1A6;"></i>P90</span>
      <span><i class="mc-dash-zero"></i>0% impas</span>
      ${hasDep ? `<span><i class="mc-dash-dep"></i>Deposito</span>` : ''}
      <span class="mc-nsim">${nSim} sim.</span>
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
      const color = r.isProp ? '#FFB547' : r.val < 0 ? '#5CC8D7' : '#8BA0C2';
      const rangeLine = r.isProp
        ? `<line x1="${xFor(propP10).toFixed(1)}" y1="${y + 8}" x2="${xFor(propP90).toFixed(1)}" y2="${y + 8}" stroke="#FFE1A6" stroke-width="1.5"/>`
        : '';
      return `
        <text x="0" y="${y + 12}" fill="${r.isProp ? '#EFF3FA' : '#A6B4CC'}" font-family="Geist, sans-serif" font-weight="${r.isProp ? 600 : 500}" font-size="11.5">${esc(r.label)}</text>
        <rect x="${bx.toFixed(1)}" y="${y + 4}" width="${bw.toFixed(1)}" height="8" rx="3" fill="${color}" fill-opacity="${r.isProp ? 0.92 : 0.72}"/>
        ${rangeLine}
        <text x="${w}" y="${y + 12}" fill="${r.isProp ? '#FFB547' : r.val < 0 ? '#5CC8D7' : '#EFF3FA'}" font-weight="${r.isProp ? 600 : 500}" text-anchor="end" font-family="Geist Mono, monospace" font-size="11">${r.val > 0 ? '+' : ''}${fmtId(r.val, 1)}%</text>`;
    })
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Perbandingan imbal hasil riil tahunan">
      <line x1="${x0.toFixed(1)}" y1="2" x2="${x0.toFixed(1)}" y2="${h - 4}" stroke="rgba(148,172,212,0.28)" stroke-width="1"/>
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
  const colors = { HH: '#FFB547', HL: '#D98A33', LL: '#5CC8D7', LH: '#A3AEC6', NS: '#5E708F' };

  const dots = rows
    .map((r) => {
      const c = colors[r.klaster] || '#5E708F';
      return `<circle cx="${xFor(r.z).toFixed(1)}" cy="${yFor(r.wz).toFixed(1)}" r="${r.klaster === 'NS' ? 2.6 : 3.9}" fill="${c}" fill-opacity="${r.klaster === 'NS' ? 0.55 : 0.95}"><title>${esc(r.nama_kel)} (${r.klaster}): Z=${fmtId(r.z, 2)}, WZ=${fmtId(r.wz, 2)}</title></circle>`;
    })
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Moran scatterplot autokorelasi spasial">
      <line x1="${pad}" y1="${yFor(0).toFixed(1)}" x2="${w - pad}" y2="${yFor(0).toFixed(1)}" stroke="rgba(148,172,212,0.24)" stroke-dasharray="3 3"/>
      <line x1="${xFor(0).toFixed(1)}" y1="${pad}" x2="${xFor(0).toFixed(1)}" y2="${h - pad}" stroke="rgba(148,172,212,0.24)" stroke-dasharray="3 3"/>
      <line x1="${xFor(-maxAbs).toFixed(1)}" y1="${yFor(-maxAbs * moranI).toFixed(1)}" x2="${xFor(maxAbs).toFixed(1)}" y2="${yFor(maxAbs * moranI).toFixed(1)}" stroke="#FFB547" stroke-width="1.5" opacity="0.88"/>
      ${dots}
      <text x="${w - pad}" y="${yFor(0) - 5}" fill="#7D8DA8" text-anchor="end" font-family="Geist Mono, monospace" font-size="9">Z</text>
      <text x="${xFor(0) + 5}" y="${pad + 8}" fill="#7D8DA8" font-family="Geist Mono, monospace" font-size="9">W·Z</text>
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
      const color = it.highlight ? '#FFB547' : it.value < 0 ? '#5CC8D7' : '#6A7FA3';
      return `
        <text x="0" y="${y + 11}" fill="${it.highlight ? '#FFE1A6' : '#A6B4CC'}" font-family="Geist, sans-serif" font-weight="${it.highlight ? 700 : 500}" font-size="11">${esc(it.label)}</text>
        <rect x="${bx.toFixed(1)}" y="${y + 4}" width="${Math.max(2, len).toFixed(1)}" height="6" rx="2" fill="${color}"/>
        <text x="${w}" y="${y + 11}" fill="${it.highlight ? '#FFB547' : it.value < 0 ? '#5CC8D7' : '#EFF3FA'}" font-weight="${it.highlight ? 600 : 500}" text-anchor="end" font-family="Geist Mono, monospace" font-size="10.5">${it.value > 0 ? '+' : ''}${fmtId(it.value, 2)}%</text>`;
    })
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Perbandingan 18 kota BI SHPR">
      <line x1="${zeroX.toFixed(1)}" y1="0" x2="${zeroX.toFixed(1)}" y2="${h}" stroke="rgba(148,172,212,0.28)" stroke-width="1"/>
      ${rows}
    </svg>`;
}

/** Grafik dual-line Beli vs Sewa+Investasi (kekayaan bersih per tahun). */
export function renderBuyVsRentSvg(container, bvr) {
  if (!container || !bvr?.seriTahunan?.length) {
    if (container) container.innerHTML = '';
    return;
  }
  const rows = bvr.seriTahunan;
  const allVals = rows.flatMap((r) => [r.kekayaanBeli, r.kekayaanSewa]);
  const minV = Math.min(0, ...allVals);
  const maxV = Math.max(1e6, ...allVals);
  const spanV = Math.max(maxV - minV, 1);

  const w = 368;
  const h = 112;
  const padL = 44;
  const padR = 8;
  const padT = 10;
  const padB = 20;
  const drawW = w - padL - padR;
  const drawH = h - padT - padB;

  const xFor = (i) => (rows.length === 1 ? padL + drawW / 2 : padL + (i / (rows.length - 1)) * drawW);
  const yFor = (v) => padT + (1 - (v - minV) / spanV) * drawH;
  const fmtM = (v) => {
    const sign = v < 0 ? '−' : '';
    const av = Math.abs(v);
    if (av >= 1e9) return `${sign}${fmtId(av / 1e9, 1)}M`;
    return `${sign}${Math.round(av / 1e6)}jt`;
  };

  const ticks = [minV, (minV + maxV) / 2, maxV];
  const grid = ticks.map((tv) => {
    const y = yFor(tv);
    return `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${w - padR}" y2="${y.toFixed(1)}" stroke="rgba(148,172,212,0.18)" stroke-width="0.9" stroke-dasharray="2 3"/>
      <text x="${padL - 5}" y="${(y + 3).toFixed(1)}" fill="#7D8DA8" text-anchor="end" font-family="Geist Mono, monospace" font-size="8.5">${fmtM(tv)}</text>`;
  }).join('');

  const pBeli = rows.map((r, i) => `${i === 0 ? 'M' : 'L'}${xFor(i).toFixed(1)},${yFor(r.kekayaanBeli).toFixed(1)}`).join(' ');
  const pSewa = rows.map((r, i) => `${i === 0 ? 'M' : 'L'}${xFor(i).toFixed(1)},${yFor(r.kekayaanSewa).toFixed(1)}`).join(' ');
  const winDot = bvr.tahunBeliMenang !== null
    ? `<circle cx="${xFor(bvr.tahunBeliMenang - 1).toFixed(1)}" cy="${yFor(rows[bvr.tahunBeliMenang - 1].kekayaanBeli).toFixed(1)}" r="3.6" fill="#FFB547" stroke="#0B1220" stroke-width="1.4"/>`
    : '';

  const winText = bvr.selisihAkhirIdr >= 0
    ? `Beli unggul ${fmtM(bvr.selisihAkhirIdr)} di thn ke-${rows.length}${bvr.tahunBeliMenang ? ` (sejak thn ${bvr.tahunBeliMenang})` : ''}.`
    : `Sewa+investasi unggul ${fmtM(Math.abs(bvr.selisihAkhirIdr))} di thn ke-${rows.length}.`;
  const tippingLine = bvr.tahunBeliMenang !== null
    ? `Tipping Point: Beli mengalahkan Sewa mulai <strong>Tahun ke-${bvr.tahunBeliMenang}</strong>.`
    : `Selama <strong>${rows.length} thn</strong>, menyewa + investasi masih lebih hemat.`;
  const breakevenLine = bvr.sewaBulananImpasIdr !== null
    ? `Batas sewa impas: jika sewa setara &lt; <strong>Rp ${Math.round(bvr.sewaBulananImpasIdr).toLocaleString('id-ID')}/bln</strong>, lebih menguntungkan menyewa.`
    : '';

  container.innerHTML = `
    <div class="ihpr-legend">
      <span class="ihpr-leg-item"><i class="ihpr-swatch-jab"></i>Beli properti</span>
      <span class="ihpr-leg-item"><i class="ihpr-swatch-nas"></i>Sewa + investasi</span>
    </div>
    <svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Perbandingan kekayaan bersih beli dibanding sewa">
      ${grid}
      <path d="${pSewa}" fill="none" stroke="#5CC8D7" stroke-width="1.5" stroke-dasharray="4 3"/>
      <path d="${pBeli}" fill="none" stroke="#FFB547" stroke-width="1.95" stroke-linejoin="round"/>
      ${winDot}
      <text x="${padL}" y="${h - 4}" fill="#7D8DA8" font-family="Geist Mono, monospace" font-size="9">Th 1</text>
      <text x="${w - padR}" y="${h - 4}" fill="#A6B4CC" text-anchor="end" font-family="Geist Mono, monospace" font-size="9">Th ${rows.length}</text>
    </svg>
    <div class="chart-caption">${winText} ${bvr.sewaPembandingAsumsi ? `(Asumsi sewa 4%/thn = Rp ${Math.round(bvr.sewaBulananPembanding).toLocaleString('id-ID')}/bln.)` : ''}</div>
    <div class="bvr-tipping">
      <div>${tippingLine}</div>
      ${breakevenLine ? `<div>${breakevenLine}</div>` : ''}
    </div>`;
}
