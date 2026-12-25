/**
 * Mesin Peta Vektor Canvas2D "CITY LIGHT" — Zero Dependency (~14 KB)
 *
 * - Nol tile raster, nol satelit, nol 3D, nol animasi saat idle.
 * - Praproyeksi sekali ke Path2D + bbox agar render < 1,5 ms/frame (60 FPS).
 * - Terkunci di Provinsi DKI Jakarta (maxBounds), chip terpisah Kep. Seribu.
 * - Choropleth 7 langkah "padam -> menyala" (amber) + skala negatif (cyan).
 * - Hover highlight via state (tanpa re-render GeoJSON), klik flyTo ±950ms
 *   dengan kurva cubic-bezier(.22, 1, .36, 1) & dim kelurahan lain (0,25).
 */

export const LAMP_RAMP = ['#1A2238', '#2A3050', '#4B3F52', '#8A5A44', '#D98A33', '#FFB547', '#FFE2A8'];
export const NEG_RAMP = ['#122334', '#1E445A', '#368096', '#5CC8D7'];

const LISA_COLORS = {
  HH: '#FFB547',
  HL: '#D98A33',
  LL: '#5CC8D7',
  LH: '#A3AEC6',
  NS: '#1A2238',
};

const REF_LAT = -6.2;
const COS_LAT = Math.cos((REF_LAT * Math.PI) / 180);

/** Evaluator cubic-bezier(.22, 1, .36, 1) presisi via Newton-Raphson. */
function makeCubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t) => ((ay * t + by) * t + cy) * t;
  const derivX = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 6; i += 1) {
      const dx = sampleX(t) - x;
      const d = derivX(t);
      if (Math.abs(d) < 1e-6) break;
      t = Math.max(0, Math.min(1, t - dx / d));
    }
    return sampleY(t);
  };
}

const easeCity = makeCubicBezier(0.22, 1, 0.36, 1);

function toWorld(lng, lat) {
  return [lng * COS_LAT, -lat];
}

function buildPolygonPath(geom) {
  const p2d = new Path2D();
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

  const drawRing = (ring) => {
    if (!ring || ring.length < 3) return;
    for (let i = 0; i < ring.length; i += 1) {
      const [wx, wy] = toWorld(ring[i][0], ring[i][1]);
      if (wx < minX) minX = wx;
      if (wx > maxX) maxX = wx;
      if (wy < minY) minY = wy;
      if (wy > maxY) maxY = wy;
      if (i === 0) p2d.moveTo(wx, wy);
      else p2d.lineTo(wx, wy);
    }
    p2d.closePath();
  };

  if (geom.type === 'Polygon') {
    for (const r of geom.coordinates) drawRing(r);
  } else if (geom.type === 'MultiPolygon') {
    for (const poly of geom.coordinates) {
      for (const r of poly) drawRing(r);
    }
  }
  return { path: p2d, bbox: [minX, minY, maxX, maxY] };
}

function buildLinePath(geom) {
  const p2d = new Path2D();
  if (geom.type === 'LineString') {
    const coords = geom.coordinates;
    for (let i = 0; i < coords.length; i += 1) {
      const [wx, wy] = toWorld(coords[i][0], coords[i][1]);
      if (i === 0) p2d.moveTo(wx, wy);
      else p2d.lineTo(wx, wy);
    }
  }
  return p2d;
}

function unionBbox(items) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const it of items) {
    const b = it.bbox;
    if (b[0] < minX) minX = b[0];
    if (b[1] < minY) minY = b[1];
    if (b[2] > maxX) maxX = b[2];
    if (b[3] > maxY) maxY = b[3];
  }
  return [minX, minY, maxX, maxY];
}

function colorForValue(val, scale, metricKey) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return null;
  if (metricKey === 'lisa') return LISA_COLORS[val] || '#1A2238';
  const n = Number(val);
  if (n < 0 && scale.minNeg < 0) {
    const t = Math.min(1, Math.max(0, Math.abs(n) / Math.abs(scale.minNeg)));
    const idx = Math.min(NEG_RAMP.length - 1, Math.floor(t * NEG_RAMP.length));
    return NEG_RAMP[idx];
  }
  if (scale.maxPos <= scale.minPos) return LAMP_RAMP[4];
  const t = Math.min(1, Math.max(0, (n - scale.minPos) / (scale.maxPos - scale.minPos)));
  const idx = Math.min(LAMP_RAMP.length - 1, Math.floor(t * LAMP_RAMP.length));
  return LAMP_RAMP[idx];
}

export function getMetricValue(item, lisaItem, metricKey) {
  if (!item) return null;
  if (metricKey === 'harga') return item.median_harga_m2_idr ?? null;
  if (metricKey === 'yield') return item.gross_yield_pct ?? null;
  if (metricKey === 'growth') return item.pertumbuhan_yoy_pct ?? null;
  if (metricKey === 'roi') return item.estimasi_roi_pct ?? null;
  if (metricKey === 'lisa') return lisaItem?.klaster ?? null;
  return null;
}

export function createCityLightMap({
  canvas,
  kelurahanGeojson,
  kotaOverlayGeojson,
  contextLinesGeojson,
  regionMetrics,
  spatialWeights,
  spatialAnalysis = null,
  metricKey = 'harga',
  selectedKodeKel = null,
  formatValue,
  onSelect,
  onHover,
}) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let currentMetrics = regionMetrics;
  let currentAnalysis = spatialAnalysis;
  let currentMetric = metricKey;
  let selectedKode = selectedKodeKel;
  let hoveredKode = null;
  let metricByKode = new Map(currentMetrics.kelurahan.map((k) => [k.kode_kel, k]));

  // Praproyeksi seluruh poligon & konteks sekali saat boot
  const kelItems = kelurahanGeojson.features.map((f) => {
    const p = f.properties;
    const { path, bbox } = buildPolygonPath(f.geometry);
    const [cx, cy] = toWorld(p.lng, p.lat);
    return { kode: p.kode_kel, props: p, path, bbox, cx, cy, isKep: p.wilayah_id === 'kep_seribu' };
  });
  const kelByKode = new Map(kelItems.map((it) => [it.kode, it]));

  const kotaOverlayPaths = (kotaOverlayGeojson?.features || []).map((f) => buildPolygonPath(f.geometry).path);

  const transitLines = [];
  const arteryLines = [];
  for (const f of contextLinesGeojson?.features || []) {
    const p2d = buildLinePath(f.geometry);
    if (f.properties?.k === 't') transitLines.push(p2d);
    else arteryLines.push(p2d);
  }

  const mainlandItems = kelItems.filter((k) => !k.isKep);
  const mainlandClipPath = new Path2D();
  for (let i = 0; i < mainlandItems.length; i += 1) {
    mainlandClipPath.addPath(mainlandItems[i].path);
  }

  const mainlandBbox = unionBbox(mainlandItems);
  const kepBbox = unionBbox(kelItems.filter((k) => k.isKep));
  const fullBbox = unionBbox(kelItems);

  // State viewport & kamera dalam koordinat dunia
  let width = 800;
  let height = 600;
  let dpr = 1;
  let cam = { cx: 0, cy: 0, scale: 1 };
  let minScale = 1;
  let maxScale = 10000;
  let animRaf = null;
  let needsRender = false;
  let currentScale = { minPos: 0, maxPos: 1, minNeg: 0, hasNeg: false, hasData: false };
  let currentScope = 'mainland'; // 'mainland' | 'kep_seribu'

  function computeColorScale() {
    if (currentMetric === 'lisa') {
      return { minPos: 0, maxPos: 1, minNeg: 0, hasNeg: false, hasData: Boolean(currentAnalysis?.status === 'aktif') };
    }
    const posVals = [];
    const negVals = [];
    const lisaByKode = currentAnalysis?.lisaByKode || {};
    for (const k of currentMetrics.kelurahan) {
      const v = getMetricValue(k, lisaByKode[k.kode_kel], currentMetric);
      if (v === null || v === undefined || Number.isNaN(Number(v))) continue;
      const n = Number(v);
      if (n < 0) negVals.push(n);
      else posVals.push(n);
    }
    return {
      minPos: posVals.length ? Math.min(...posVals) : 0,
      maxPos: posVals.length ? Math.max(...posVals) : 0,
      minNeg: negVals.length ? Math.min(...negVals) : 0,
      hasNeg: negVals.length > 0,
      hasData: posVals.length > 0 || negVals.length > 0,
    };
  }

  function fitTargetForBbox(bbox, padFactor = 0.88) {
    const bw = Math.max(1e-5, bbox[2] - bbox[0]);
    const bh = Math.max(1e-5, bbox[3] - bbox[1]);
    // Sisakan ruang kecil agar kontrol melayang tidak menumpuk poligon
    const availW = Math.max(120, width - 48);
    const availH = Math.max(120, height - 92);
    const s = Math.min(availW / bw, availH / bh) * padFactor;
    return {
      cx: (bbox[0] + bbox[2]) / 2,
      cy: (bbox[1] + bbox[3]) / 2,
      scale: Math.max(minScale, Math.min(maxScale, s)),
    };
  }

  function clampCamera(target) {
    const padX = (fullBbox[2] - fullBbox[0]) * 0.12;
    const padY = (fullBbox[3] - fullBbox[1]) * 0.12;
    const s = Math.max(minScale, Math.min(maxScale, target.scale));
    const cx = Math.max(fullBbox[0] - padX, Math.min(fullBbox[2] + padX, target.cx));
    const cy = Math.max(fullBbox[1] - padY, Math.min(fullBbox[3] + padY, target.cy));
    return { cx, cy, scale: s };
  }

  function worldToScreen(wx, wy) {
    return [width / 2 + (wx - cam.cx) * cam.scale, height / 2 + (wy - cam.cy) * cam.scale];
  }

  function screenToWorld(sx, sy) {
    return [cam.cx + (sx - width / 2) / cam.scale, cam.cy + (sy - height / 2) / cam.scale];
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(100, rect.width);
    height = Math.max(100, rect.height);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    const fullFit = Math.min(
      (width - 40) / Math.max(1e-5, fullBbox[2] - fullBbox[0]),
      (height - 70) / Math.max(1e-5, fullBbox[3] - fullBbox[1])
    );
    const mainFit = Math.min(
      (width - 40) / Math.max(1e-5, mainlandBbox[2] - mainlandBbox[0]),
      (height - 90) / Math.max(1e-5, mainlandBbox[3] - mainlandBbox[1])
    );
    minScale = fullFit * 0.92;
    maxScale = mainFit * 16;
  }

  function draw() {
    needsRender = false;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#070B14';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(cam.scale, cam.scale);
    ctx.translate(-cam.cx, -cam.cy);

    const invS = 1 / cam.scale;
    const hasSelection = Boolean(selectedKode && kelByKode.has(selectedKode));
    const lisaByKode = currentAnalysis?.lisaByKode || {};
    const selectedSw = hasSelection ? spatialWeights?.kelurahan?.[selectedKode] : null;
    const neighborSet = new Set((selectedSw?.tetangga || []).map((e) => e[0]));

    // 1. Poligon 267 kelurahan
    for (let i = 0; i < kelItems.length; i += 1) {
      const it = kelItems[i];
      if (it.kode === selectedKode) continue; // digambar paling atas dengan glow tipis
      const m = metricByKode.get(it.kode);
      const val = getMetricValue(m, lisaByKode[it.kode], currentMetric);
      const fill = colorForValue(val, currentScale, currentMetric);

      ctx.globalAlpha = hasSelection ? (neighborSet.has(it.kode) ? 0.55 : 0.25) : 1;
      ctx.fillStyle = fill || '#0D1424';
      ctx.fill(it.path);

      ctx.lineWidth = (it.kode === hoveredKode ? 1.3 : 0.65) * invS;
      ctx.strokeStyle =
        it.kode === hoveredKode
          ? '#EAEEF6'
          : hasSelection && neighborSet.has(it.kode)
            ? 'rgba(255, 181, 71, 0.55)'
            : '#24304D';
      ctx.stroke(it.path);
    }

    // 2. Konteks ringan lokal: arteri utama & jalur MRT/LRT (terpotong rapi di batas DKI)
    ctx.save();
    ctx.clip(mainlandClipPath);
    ctx.globalAlpha = hasSelection ? 0.28 : 0.85;
    if (arteryLines.length) {
      ctx.strokeStyle = 'rgba(163, 174, 198, 0.14)';
      ctx.lineWidth = 0.8 * invS;
      for (let i = 0; i < arteryLines.length; i += 1) ctx.stroke(arteryLines[i]);
    }
    if (transitLines.length) {
      ctx.strokeStyle = 'rgba(92, 200, 215, 0.28)';
      ctx.lineWidth = 1.15 * invS;
      for (let i = 0; i < transitLines.length; i += 1) ctx.stroke(transitLines[i]);
    }
    ctx.restore();

    // 3. Batas 6 kota administrasi tipis
    ctx.globalAlpha = hasSelection ? 0.35 : 0.72;
    ctx.strokeStyle = '#334263';
    ctx.lineWidth = 1.0 * invS;
    for (let i = 0; i < kotaOverlayPaths.length; i += 1) ctx.stroke(kotaOverlayPaths[i]);

    // 4. Kelurahan terpilih: 1 glow garis blur tipis + outline --lamp 1,5px + garis tetangga
    if (hasSelection) {
      const sel = kelByKode.get(selectedKode);
      const m = metricByKode.get(selectedKode);
      const val = getMetricValue(m, lisaByKode[selectedKode], currentMetric);
      const fill = colorForValue(val, currentScale, currentMetric);

      ctx.globalAlpha = 1;
      ctx.fillStyle = fill || '#1A2640';
      ctx.fill(sel.path);

      // Satu layer glow garis blur tipis sesuai spesifikasi
      ctx.save();
      ctx.shadowColor = 'rgba(255, 181, 71, 0.65)';
      ctx.shadowBlur = 9;
      ctx.strokeStyle = '#FFB547';
      ctx.lineWidth = 1.6 * invS;
      ctx.stroke(sel.path);
      ctx.restore();

      // Garis tipis penghubung tetangga Queen/k-NN
      if (selectedSw && !sel.isKep) {
        ctx.save();
        ctx.setLineDash([3 * invS, 3 * invS]);
        ctx.strokeStyle = 'rgba(255, 181, 71, 0.50)';
        ctx.lineWidth = 0.95 * invS;
        for (const [nbrKode] of selectedSw.tetangga.slice(0, 8)) {
          const nbr = kelByKode.get(nbrKode);
          if (!nbr || nbr.isKep) continue;
          ctx.beginPath();
          ctx.moveTo(sel.cx, sel.cy);
          ctx.lineTo(nbr.cx, nbr.cy);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 5. Hover outline tajam di paling atas bila bukan kelurahan terpilih
    if (hoveredKode && hoveredKode !== selectedKode) {
      const h = kelByKode.get(hoveredKode);
      if (h) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = '#EAEEF6';
        ctx.lineWidth = 1.35 * invS;
        ctx.stroke(h.path);
      }
    }

    ctx.restore();
  }

  function scheduleDraw() {
    if (needsRender) return;
    needsRender = true;
    requestAnimationFrame(draw);
  }

  function cancelAnim() {
    if (animRaf) {
      cancelAnimationFrame(animRaf);
      animRaf = null;
    }
  }

  function animateCamera(rawTarget, durationMs = 950) {
    cancelAnim();
    const target = clampCamera(rawTarget);
    if (reduceMotion || durationMs <= 0) {
      cam = target;
      scheduleDraw();
      return;
    }
    const start = { ...cam };
    const t0 = performance.now();
    const step = (now) => {
      const u = Math.min(1, (now - t0) / durationMs);
      const e = easeCity(u);
      cam = {
        cx: start.cx + (target.cx - start.cx) * e,
        cy: start.cy + (target.cy - start.cy) * e,
        scale: start.scale + (target.scale - start.scale) * e,
      };
      draw();
      if (u < 1) animRaf = requestAnimationFrame(step);
      else animRaf = null;
    };
    animRaf = requestAnimationFrame(step);
  }

  function hitTest(sx, sy) {
    const [wx, wy] = screenToWorld(sx, sy);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = kelItems.length - 1; i >= 0; i -= 1) {
      const it = kelItems[i];
      const b = it.bbox;
      if (wx < b[0] || wx > b[2] || wy < b[1] || wy > b[3]) continue;
      if (ctx.isPointInPath(it.path, wx, wy)) return it;
    }
    return null;
  }

  // ---------- Interaksi Pointer (Drag, Click, Wheel, Pinch) ----------
  let dragging = false;
  let moved = false;
  let dragStart = { x: 0, y: 0, cx: 0, cy: 0 };
  const pointers = new Map();
  let lastPinchDist = null;

  canvas.addEventListener('pointerdown', (e) => {
    cancelAnim();
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      dragging = true;
      moved = false;
      dragStart = { x: e.clientX, y: e.clientY, cx: cam.cx, cy: cam.cy };
      canvas.classList.add('is-grabbing');
    } else if (pointers.size === 2) {
      const [p1, p2] = Array.from(pointers.values());
      lastPinchDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      moved = true;
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (pointers.has(e.pointerId)) {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pointers.size === 2) {
      const [p1, p2] = Array.from(pointers.values());
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      if (lastPinchDist && dist > 10) {
        const factor = dist / lastPinchDist;
        const midX = (p1.x + p2.x) / 2 - rect.left;
        const midY = (p1.y + p2.y) / 2 - rect.top;
        const [wx, wy] = screenToWorld(midX, midY);
        const nextScale = Math.max(minScale, Math.min(maxScale, cam.scale * factor));
        cam = clampCamera({
          cx: wx - (midX - width / 2) / nextScale,
          cy: wy - (midY - height / 2) / nextScale,
          scale: nextScale,
        });
        scheduleDraw();
      }
      lastPinchDist = dist;
      return;
    }

    if (dragging) {
      const dx = e.clientX - dragStart.x;
      const dy = e.clientY - dragStart.y;
      if (Math.hypot(dx, dy) > 4) moved = true;
      cam = clampCamera({
        cx: dragStart.cx - dx / cam.scale,
        cy: dragStart.cy - dy / cam.scale,
        scale: cam.scale,
      });
      scheduleDraw();
      onHover?.(null, 0, 0, '');
      return;
    }

    const hit = hitTest(sx, sy);
    const nextHover = hit ? hit.kode : null;
    if (nextHover !== hoveredKode) {
      hoveredKode = nextHover;
      canvas.classList.toggle('is-pointer', Boolean(hoveredKode));
      scheduleDraw();
    }
    if (hit) {
      const m = metricByKode.get(hit.kode);
      const val = getMetricValue(m, currentAnalysis?.lisaByKode?.[hit.kode], currentMetric);
      onHover?.(m, sx, sy, formatValue ? formatValue(val, currentMetric) : String(val ?? 'Belum tersedia'));
    } else {
      onHover?.(null, sx, sy, '');
    }
  });

  const endPointer = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinchDist = null;
    if (!dragging || pointers.size > 0) return;
    dragging = false;
    canvas.classList.remove('is-grabbing');
    if (!moved) {
      const rect = canvas.getBoundingClientRect();
      const hit = hitTest(e.clientX - rect.left, e.clientY - rect.top);
      if (hit) {
        selectKelurahan(hit.kode, true);
        onSelect?.(hit.kode);
      } else if (selectedKode) {
        resetView(true);
        onSelect?.(null);
      }
    }
  };

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('pointerleave', () => {
    if (hoveredKode) {
      hoveredKode = null;
      canvas.classList.remove('is-pointer');
      scheduleDraw();
    }
    onHover?.(null, 0, 0, '');
  });

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      cancelAnim();
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const [wx, wy] = screenToWorld(sx, sy);
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      const nextScale = Math.max(minScale, Math.min(maxScale, cam.scale * factor));
      cam = clampCamera({
        cx: wx - (sx - width / 2) / nextScale,
        cy: wy - (sy - height / 2) / nextScale,
        scale: nextScale,
      });
      scheduleDraw();
    },
    { passive: false }
  );

  canvas.addEventListener('dblclick', (e) => {
    const rect = canvas.getBoundingClientRect();
    const hit = hitTest(e.clientX - rect.left, e.clientY - rect.top);
    if (hit) {
      selectKelurahan(hit.kode, true);
      onSelect?.(hit.kode);
    } else {
      zoomBy(1.6);
    }
  });

  function selectKelurahan(kode, animate = true) {
    selectedKode = kode;
    const it = kode ? kelByKode.get(kode) : null;
    if (!it) {
      scheduleDraw();
      return;
    }
    currentScope = it.isKep ? 'kep_seribu' : 'mainland';
    const target = fitTargetForBbox(it.bbox, 0.42);
    animateCamera(target, animate ? 950 : 0);
  }

  function resetView(animate = true) {
    selectedKode = null;
    currentScope = 'mainland';
    animateCamera(fitTargetForBbox(mainlandBbox, 0.90), animate ? 900 : 0);
  }

  function focusKepSeribu() {
    selectedKode = null;
    currentScope = 'kep_seribu';
    animateCamera(fitTargetForBbox(kepBbox, 0.85), 950);
  }

  function zoomBy(factor) {
    animateCamera({ cx: cam.cx, cy: cam.cy, scale: cam.scale * factor }, 240);
  }

  // Inisialisasi awal tanpa animasi
  resize();
  currentScale = computeColorScale();
  cam = clampCamera(fitTargetForBbox(mainlandBbox, 0.90));
  if (selectedKode && kelByKode.has(selectedKode)) {
    const it = kelByKode.get(selectedKode);
    currentScope = it.isKep ? 'kep_seribu' : 'mainland';
    cam = clampCamera(fitTargetForBbox(it.bbox, 0.42));
  }
  draw();

  const onResize = () => {
    const prevSelected = selectedKode;
    resize();
    if (prevSelected && kelByKode.has(prevSelected)) {
      cam = clampCamera(fitTargetForBbox(kelByKode.get(prevSelected).bbox, 0.42));
    } else {
      cam = clampCamera(fitTargetForBbox(currentScope === 'kep_seribu' ? kepBbox : mainlandBbox, 0.88));
    }
    draw();
  };
  window.addEventListener('resize', onResize, { passive: true });

  return {
    setMetric(m) {
      currentMetric = m;
      currentScale = computeColorScale();
      scheduleDraw();
      return currentScale;
    },
    setData(nextMetrics, nextAnalysis) {
      currentMetrics = nextMetrics;
      currentAnalysis = nextAnalysis;
      metricByKode = new Map(currentMetrics.kelurahan.map((k) => [k.kode_kel, k]));
      currentScale = computeColorScale();
      scheduleDraw();
      return currentScale;
    },
    selectKelurahan,
    resetView,
    focusKepSeribu,
    zoomBy,
    getScale() { return currentScale; },
    getScope() { return currentScope; },
    resize: onResize,
    destroy() {
      cancelAnim();
      window.removeEventListener('resize', onResize);
    },
  };
}
