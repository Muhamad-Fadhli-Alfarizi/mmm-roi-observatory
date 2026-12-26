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
export const FACILITY_RAMP = ['#101A2C', '#162B42', '#1D415B', '#255E78', '#33839C', '#4AAEC2', '#87E0EC'];
export const NEG_RAMP = ['#122334', '#1E445A', '#368096', '#5CC8D7'];
export const COOL_METRICS = new Set(['amenities', 'transit', 'banjir', 'tinggi', 'hijau']);

export function rampForMetric(metricKey) {
  return COOL_METRICS.has(metricKey) ? FACILITY_RAMP : LAMP_RAMP;
}

export const KLASTER_COLORS = ['#E69F2A', '#36B398', '#5B93EE', '#D96B52'];
/** Metrik yang sebarannya miring: warna mengikuti log1p agar kelurahan bernilai kecil tetap terbedakan. */
export const LOG_METRICS = new Set(['njop', 'padat', 'banjir', 'harga', 'harian', 'hijau']);

export const LISA_COLORS = {
  HH: '#FFB547',
  HL: '#D98A33',
  LL: '#5CC8D7',
  LH: '#A3AEC6',
  NS: '#2A3553',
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

export function colorForValue(val, scale, metricKey) {
  if (metricKey === 'lisa') return LISA_COLORS[val] || null;
  if (val === null || val === undefined || Number.isNaN(Number(val))) return null;
  if (metricKey === 'klaster') return KLASTER_COLORS[val] || null;
  const n = Number(val);
  if (n < 0 && scale.minNeg < 0) {
    const t = Math.min(1, Math.max(0, Math.abs(n) / Math.abs(scale.minNeg)));
    const idx = Math.min(NEG_RAMP.length - 1, Math.floor(t * NEG_RAMP.length));
    return NEG_RAMP[idx];
  }
  const ramp = rampForMetric(metricKey);
  if (scale.maxPos <= scale.minPos) return ramp[4];
  const f = LOG_METRICS.has(metricKey) ? Math.log1p : (v) => v;
  const t = Math.min(1, Math.max(0, (f(n) - f(scale.minPos)) / (f(scale.maxPos) - f(scale.minPos))));
  const idx = Math.min(ramp.length - 1, Math.floor(t * ramp.length));
  return ramp[idx];
}

/** Jumlah kejadian banjir tercatat dari seluruh bulan yang tersedia. */
export function totalBanjir(resmi) {
  return resmi.bj.reduce((a, b) => a + b, 0);
}

export function getMetricValue(item, lisaItem, metricKey, transitItem = null, amenityItem = null) {
  if (metricKey === 'transit') return transitItem?.s ?? null;
  if (metricKey === 'amenities') return amenityItem?.s ?? null;
  if (!item) return null;
  if (metricKey === 'njop') return item.resmi?.nj[2] ?? null;
  if (metricKey === 'banjir') return item.resmi ? totalBanjir(item.resmi) : null;
  if (metricKey === 'padat') return item.resmi?.pd ?? null;
  if (metricKey === 'klaster') return item.resmi?.k ?? null;
  if (metricKey === 'tinggi') return item.ling?.el ?? null;
  if (metricKey === 'hijau') return item.ling?.hj ?? null;
  if (metricKey === 'harian') return item.ling && item.ling.bl !== null ? item.ling.bl + item.ling.mk : null;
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
  transitAccessibility = null,
  amenitiesData = null,
  regionMetrics,
  spatialWeights,
  spatialAnalysis = null,
  metricKey = 'harga',
  selectedKodeKel = null,
  formatValue,
  onSelect,
  onHover,
  onScaleChange,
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
    return { kode: p.kode_kel, props: p, geom: f.geometry, path, bbox, cx, cy, isKep: p.wilayah_id === 'kep_seribu' };
  });
  const kelByKode = new Map(kelItems.map((it) => [it.kode, it]));

  const mainlandItems = kelItems.filter((k) => !k.isKep);
  const kepItems = kelItems.filter((k) => k.isKep);

  // Bangun 3 lapis batas kartografis presisi dari shared edges (0 KB tambahan GeoJSON)
  function buildHierarchyBorders(items) {
    const edgeInfo = new Map();
    const recordRing = (ring, kodeKec, kodeKota) => {
      if (!ring || ring.length < 3) return;
      for (let i = 0; i < ring.length - 1; i += 1) {
        const ax = Math.round(ring[i][0] * 10000);
        const ay = Math.round(ring[i][1] * 10000);
        const bx = Math.round(ring[i + 1][0] * 10000);
        const by = Math.round(ring[i + 1][1] * 10000);
        if (ax === bx && ay === by) continue;
        const swap = ax > bx || (ax === bx && ay > by);
        const key = swap ? `${bx},${by}|${ax},${ay}` : `${ax},${ay}|${bx},${by}`;
        let info = edgeInfo.get(key);
        if (!info) {
          info = {
            x1: swap ? ring[i + 1][0] : ring[i][0],
            y1: swap ? ring[i + 1][1] : ring[i][1],
            x2: swap ? ring[i][0] : ring[i + 1][0],
            y2: swap ? ring[i][1] : ring[i + 1][1],
            kec1: kodeKec,
            kota1: kodeKota,
            count: 1,
            diffKec: false,
            diffKota: false,
          };
          edgeInfo.set(key, info);
        } else {
          info.count += 1;
          info.kec2 = kodeKec;
          info.kota2 = kodeKota;
          if (info.kec1 !== kodeKec) info.diffKec = true;
          if (info.kota1 !== kodeKota) info.diffKota = true;
        }
      }
    };
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      const g = it.geom;
      const kc = it.props.kode_kec;
      const kt = it.props.kode_kota;
      if (g.type === 'Polygon') {
        for (const r of g.coordinates) recordRing(r, kc, kt);
      } else if (g.type === 'MultiPolygon') {
        for (const poly of g.coordinates) {
          for (const r of poly) recordRing(r, kc, kt);
        }
      }
    }
    const kecPath = new Path2D();
    const interKotaPath = new Path2D();
    const outerCoastPath = new Path2D();
    const kotaByKodePath = new Map();
    const addKotaSeg = (kodeKota, x1, y1, x2, y2) => {
      if (!kotaByKodePath.has(kodeKota)) kotaByKodePath.set(kodeKota, new Path2D());
      const p = kotaByKodePath.get(kodeKota);
      p.moveTo(x1, y1);
      p.lineTo(x2, y2);
    };

    for (const info of edgeInfo.values()) {
      const isOuter = info.count === 1;
      if (!isOuter && !info.diffKec && !info.diffKota) continue;
      const [wx1, wy1] = toWorld(info.x1, info.y1);
      const [wx2, wy2] = toWorld(info.x2, info.y2);
      if (info.diffKota) {
        interKotaPath.moveTo(wx1, wy1);
        interKotaPath.lineTo(wx2, wy2);
        addKotaSeg(info.kota1, wx1, wy1, wx2, wy2);
        if (info.kota2) addKotaSeg(info.kota2, wx1, wy1, wx2, wy2);
      } else if (isOuter) {
        outerCoastPath.moveTo(wx1, wy1);
        outerCoastPath.lineTo(wx2, wy2);
        addKotaSeg(info.kota1, wx1, wy1, wx2, wy2);
      } else {
        kecPath.moveTo(wx1, wy1);
        kecPath.lineTo(wx2, wy2);
      }
    }
    return { kecPath, interKotaPath, outerCoastPath, kotaByKodePath };
  }

  const {
    kecPath: kecamatanBorderPath,
    interKotaPath: interKotaBorderPath,
    outerCoastPath,
    kotaByKodePath,
  } = buildHierarchyBorders(mainlandItems);
  const kepKotaPath = (kotaOverlayGeojson?.features || [])
    .filter((f) => (f.properties?.wilayah_id || f.properties?.id || '').includes('seribu'))
    .map((f) => buildPolygonPath(f.geometry).path);

  // Peta bbox & outline per kota administrasi (wilayah_id -> { bbox, outlinePath })
  const kotaMetaMap = new Map();
  for (const it of mainlandItems) {
    const wid = it.props.wilayah_id;
    if (!kotaMetaMap.has(wid)) {
      kotaMetaMap.set(wid, {
        items: [],
        outlinePath: kotaByKodePath.get(it.props.kode_kota) || new Path2D(),
      });
    }
    kotaMetaMap.get(wid).items.push(it);
  }
  for (const meta of kotaMetaMap.values()) {
    meta.bbox = unionBbox(meta.items);
  }

  // M5: Saring segmen mikro depo/putaran LRT (< 0,004° ≈ 400 m) & gabung ke 2 Path2D untuk 2x stroke/frame
  const transitMergedPath = new Path2D();
  const arteryMergedPath = new Path2D();
  let hasTransitLines = false;
  let hasArteryLines = false;
  for (const f of contextLinesGeojson?.features || []) {
    const p2d = buildLinePath(f.geometry);
    if (f.properties?.k === 't') {
      const coords = f.geometry?.coordinates || [];
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const c of coords) {
        if (c[0] < minX) minX = c[0];
        if (c[0] > maxX) maxX = c[0];
        if (c[1] < minY) minY = c[1];
        if (c[1] > maxY) maxY = c[1];
      }
      if (Math.hypot(maxX - minX, maxY - minY) >= 0.004) {
        transitMergedPath.addPath(p2d);
        hasTransitLines = true;
      }
    } else {
      arteryMergedPath.addPath(p2d);
      hasArteryLines = true;
    }
  }

  const stationWorldPts = (transitAccessibility?.stations || []).map((st) => {
    const [wx, wy] = toWorld(st.lng, st.lat);
    return { wx, wy, m: st.m, n: st.n };
  });
  const transitKelMap = transitAccessibility?.kelurahan || {};
  const amenityKelMap = amenitiesData?.kelurahan || {};

  const mainlandClipPath = new Path2D();
  for (let i = 0; i < mainlandItems.length; i += 1) {
    mainlandClipPath.addPath(mainlandItems[i].path);
  }

  const mainlandBbox = unionBbox(mainlandItems);
  const kepBbox = unionBbox(kepItems);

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
  let contextOverride = null; // null = otomatis per metrik | true = paksa full | false = paksa off
  let hoveredKota = null;
  let activeKota = null;
  let filterMatchSet = null;
  let stationFocus = null;

  function effectiveContextMode() {
    if (contextOverride === true) return 'full';
    if (contextOverride === false) return 'off';
    if (stationFocus || currentMetric === 'transit') return 'full';
    if (currentMetric === 'amenities') return 'artery';
    return 'off';
  }

  // Offscreen cache untuk lapisan statis agar pan/zoom/hover berjalan 60-120 FPS (< 1 ms/frame)
  const baseCanvas = document.createElement('canvas');
  const baseCtx = baseCanvas.getContext('2d', { alpha: false });
  // Snapshot lapisan sebelumnya untuk crossfade halus saat ganti jenis peta
  const prevBaseCanvas = document.createElement('canvas');
  const prevBaseCtx = prevBaseCanvas.getContext('2d', { alpha: false });
  let layerFade = null;
  let fadeRaf = null;
  let baseDirty = true;
  let baseCam = { cx: 0, cy: 0, scale: 1 };
  let isInteracting = false;
  let settleTimer = null;
  let cachedRect = null;
  let lastScaleVal = null;
  let lastHitItem = null;
  let pendingHoverEvt = null;
  let hoverRaf = null;
  let clickPulse = null;
  let pulseRaf = null;

  // Pengukuran durasi frame riil (dapat dibaca saat verifikasi performa)
  const drawSamples = [];
  const perfStats = { lastDrawMs: 0, avgDrawMs: 0, maxDrawMs: 0, frames: 0, baseRebuilds: 0 };
  if (typeof window !== 'undefined') window.__cityMapPerf = perfStats;

  function activeItems() {
    return currentScope === 'kep_seribu' ? kepItems : mainlandItems;
  }

  function activeBbox() {
    return currentScope === 'kep_seribu' ? kepBbox : mainlandBbox;
  }

  function computeColorScale() {
    if (currentMetric === 'lisa') {
      return { minPos: 0, maxPos: 1, minNeg: 0, hasNeg: false, hasData: Boolean(currentAnalysis?.status === 'aktif') };
    }
    const posVals = [];
    const negVals = [];
    const lisaByKode = currentAnalysis?.lisaByKode || {};
    for (const k of currentMetrics.kelurahan) {
      const v = getMetricValue(k, lisaByKode[k.kode_kel], currentMetric, transitKelMap[k.kode_kel], amenityKelMap[k.kode_kel]);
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

  function fitTargetForBbox(bbox, padFactor = 0.94) {
    const bw = Math.max(1e-5, bbox[2] - bbox[0]);
    const bh = Math.max(1e-5, bbox[3] - bbox[1]);
    const isNarrow = width < 520;
    const availW = Math.max(120, width - (isNarrow ? 16 : 24));
    const availH = Math.max(120, height - (isNarrow ? 104 : 112));
    const s = Math.min(availW / bw, availH / bh) * padFactor;
    return {
      cx: (bbox[0] + bbox[2]) / 2,
      cy: (bbox[1] + bbox[3]) / 2,
      scale: Math.max(minScale, Math.min(maxScale, s)),
    };
  }

  function updateBoundsForScope() {
    const b = activeBbox();
    const bw = Math.max(1e-5, b[2] - b[0]);
    const bh = Math.max(1e-5, b[3] - b[1]);
    const isNarrow = width < 520;
    const scopeFit = Math.min(
      (width - (isNarrow ? 16 : 24)) / bw,
      (height - (isNarrow ? 104 : 112)) / bh
    );
    minScale = scopeFit * 0.9;
    maxScale = scopeFit * 16;
  }

  function clampCamera(target) {
    const b = activeBbox();
    const padX = (b[2] - b[0]) * 0.14;
    const padY = (b[3] - b[1]) * 0.14;
    const s = Math.max(minScale, Math.min(maxScale, target.scale));
    const cx = Math.max(b[0] - padX, Math.min(b[2] + padX, target.cx));
    const cy = Math.max(b[1] - padY, Math.min(b[3] + padY, target.cy));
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
    cachedRect = rect;
    width = Math.max(100, rect.width);
    height = Math.max(100, rect.height);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    baseCanvas.width = canvas.width;
    baseCanvas.height = canvas.height;
    baseDirty = true;
    updateBoundsForScope();
  }

  function markBaseDirty() {
    baseDirty = true;
    lastHitItem = null;
  }

  function scheduleSettleRebuild() {
    if (settleTimer) clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      settleTimer = null;
      isInteracting = false;
      baseDirty = true;
      scheduleDraw();
    }, 110);
  }

  /** Render seluruh lapisan vektor statis ke offscreen baseCanvas (dipanggil hanya saat dirty/settle). */
  function renderBaseLayer() {
    baseDirty = false;
    baseCam = { cx: cam.cx, cy: cam.cy, scale: cam.scale };
    perfStats.baseRebuilds += 1;

    baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Latar malam radial halus tanpa shadowBlur berat pada poligon
    const bgGrad = baseCtx.createRadialGradient(
      width * 0.5, height * 0.48, Math.min(width, height) * 0.08,
      width * 0.5, height * 0.5, Math.max(width, height) * 0.72
    );
    bgGrad.addColorStop(0, '#0A1120');
    bgGrad.addColorStop(1, '#050912');
    baseCtx.fillStyle = bgGrad;
    baseCtx.fillRect(0, 0, width, height);

    baseCtx.save();
    baseCtx.translate(width / 2, height / 2);
    baseCtx.scale(baseCam.scale, baseCam.scale);
    baseCtx.translate(-baseCam.cx, -baseCam.cy);

    const invS = 1 / baseCam.scale;
    const vMinX = baseCam.cx + (-24 - width / 2) / baseCam.scale;
    const vMinY = baseCam.cy + (-24 - height / 2) / baseCam.scale;
    const vMaxX = baseCam.cx + (width + 24 - width / 2) / baseCam.scale;
    const vMaxY = baseCam.cy + (height + 24 - height / 2) / baseCam.scale;

    const items = activeItems();
    const isLit = Boolean(currentScale.hasData);
    const hasSelection = Boolean(selectedKode && kelByKode.has(selectedKode) && (kelByKode.get(selectedKode).isKep === (currentScope === 'kep_seribu')));
    const focusKotaId = (!hasSelection && currentScope === 'mainland') ? (hoveredKota || activeKota) : null;
    const lisaByKode = currentAnalysis?.lisaByKode || {};
    const selectedSw = hasSelection ? spatialWeights?.kelurahan?.[selectedKode] : null;
    const neighborSet = new Set((selectedSw?.tetangga || []).map((e) => e[0]));
    const ctxMode = effectiveContextMode();

    const kelStrokeBase = isLit ? 'rgba(6, 10, 18, 0.52)' : '#283654';
    const kelWidthBase = isLit ? 0.5 : 0.6;
    const kecStrokeBase = isLit ? 'rgba(6, 10, 18, 0.76)' : '#3B4F78';
    const kecWidthBase = isLit ? 0.9 : 1.0;

    // 1. Poligon kelurahan (viewport culling, tanpa shadowBlur berat)
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      if (it.kode === selectedKode) continue;
      const b = it.bbox;
      if (b[2] < vMinX || b[0] > vMaxX || b[3] < vMinY || b[1] > vMaxY) continue;
      const m = metricByKode.get(it.kode);
      const val = getMetricValue(m, lisaByKode[it.kode], currentMetric, transitKelMap[it.kode], amenityKelMap[it.kode]);
      const fill = colorForValue(val, currentScale, currentMetric);
      const isFiltered = Boolean(!hasSelection && filterMatchSet && currentScope === 'mainland');
      const inFilter = isFiltered ? filterMatchSet.has(it.kode) : true;

      if (hasSelection) {
        if (!fill) {
          baseCtx.globalAlpha = neighborSet.has(it.kode) ? 0.86 : 0.62;
          baseCtx.fillStyle = '#111B33';
        } else {
          baseCtx.globalAlpha = neighborSet.has(it.kode) ? 0.74 : 0.36;
          baseCtx.fillStyle = fill;
        }
      } else if (isFiltered) {
        baseCtx.globalAlpha = inFilter ? 1 : (fill ? 0.22 : 0.30);
        baseCtx.fillStyle = inFilter ? (fill || '#1C2A4A') : (fill || '#0B1222');
      } else if (focusKotaId) {
        const inCity = it.props.wilayah_id === focusKotaId;
        baseCtx.globalAlpha = inCity ? 1 : (fill ? 0.28 : 0.48);
        baseCtx.fillStyle = fill || '#0F172B';
      } else {
        baseCtx.globalAlpha = 1;
        baseCtx.fillStyle = fill || '#0F172B';
      }
      baseCtx.fill(it.path);

      baseCtx.lineWidth = (isFiltered && inFilter && !fill ? 0.95 : kelWidthBase) * invS;
      baseCtx.strokeStyle =
        isFiltered && inFilter && !fill
          ? 'rgba(255, 181, 71, 0.72)'
          : hasSelection && neighborSet.has(it.kode)
            ? 'rgba(255, 181, 71, 0.52)'
            : hasSelection && !fill
              ? '#243354'
              : kelStrokeBase;
      baseCtx.stroke(it.path);
    }

    // 2. Konteks ringan lokal adaptif (off / artery / full) memakai 2 Path2D gabungan
    if (ctxMode !== 'off' && currentScope === 'mainland') {
      baseCtx.save();
      baseCtx.clip(mainlandClipPath);
      baseCtx.lineJoin = 'round';
      baseCtx.lineCap = 'round';
      baseCtx.globalAlpha = hasSelection ? 0.26 : (focusKotaId ? 0.35 : 0.92);
      if (hasArteryLines) {
        baseCtx.strokeStyle = ctxMode === 'artery' ? 'rgba(196, 206, 226, 0.22)' : 'rgba(148, 163, 194, 0.16)';
        baseCtx.lineWidth = (ctxMode === 'artery' ? 0.95 : 0.85) * invS;
        baseCtx.stroke(arteryMergedPath);
      }
      if (ctxMode === 'full') {
        if (hasTransitLines) {
          baseCtx.setLineDash([4 * invS, 3 * invS]);
          baseCtx.strokeStyle = 'rgba(226, 236, 248, 0.42)';
          baseCtx.lineWidth = 1.25 * invS;
          baseCtx.stroke(transitMergedPath);
          baseCtx.setLineDash([]);
        }
        if (stationWorldPts.length) {
          const sr = (currentMetric === 'transit' ? 2.6 : 1.9) * invS;
          baseCtx.fillStyle = currentMetric === 'transit' ? '#EFF3FA' : 'rgba(226, 236, 248, 0.78)';
          baseCtx.strokeStyle = '#060A12';
          baseCtx.lineWidth = 0.85 * invS;
          for (let i = 0; i < stationWorldPts.length; i += 1) {
            const sp = stationWorldPts[i];
            if (sp.wx < vMinX || sp.wx > vMaxX || sp.wy < vMinY || sp.wy > vMaxY) continue;
            baseCtx.beginPath();
            baseCtx.arc(sp.wx, sp.wy, sr, 0, Math.PI * 2);
            baseCtx.fill();
            baseCtx.stroke();
          }
        }
      }
      baseCtx.restore();
    }

    // 3. Hirarki batas kecamatan & separator tegas 5 kota administrasi
    if (currentScope === 'mainland') {
      baseCtx.lineCap = 'round';
      baseCtx.lineJoin = 'round';
      baseCtx.globalAlpha = hasSelection ? 0.35 : (focusKotaId ? 0.45 : (isLit ? 0.82 : 0.90));
      baseCtx.strokeStyle = kecStrokeBase;
      baseCtx.lineWidth = kecWidthBase * invS;
      baseCtx.stroke(kecamatanBorderPath);

      if (isLit) {
        baseCtx.globalAlpha = hasSelection ? 0.55 : 0.96;
        baseCtx.strokeStyle = '#060A12';
        baseCtx.lineWidth = 2.4 * invS;
        baseCtx.stroke(interKotaBorderPath);

        baseCtx.globalAlpha = hasSelection ? 0.35 : 0.90;
        baseCtx.strokeStyle = 'rgba(239, 243, 250, 0.24)';
        baseCtx.lineWidth = 0.75 * invS;
        baseCtx.stroke(interKotaBorderPath);

        baseCtx.globalAlpha = hasSelection ? 0.55 : 1;
        baseCtx.strokeStyle = '#3D527C';
        baseCtx.lineWidth = 1.25 * invS;
        baseCtx.stroke(outerCoastPath);
      } else {
        baseCtx.globalAlpha = hasSelection ? 0.55 : 1;
        baseCtx.strokeStyle = '#6D88BE';
        baseCtx.lineWidth = 1.85 * invS;
        baseCtx.stroke(interKotaBorderPath);

        baseCtx.strokeStyle = '#5A74A8';
        baseCtx.lineWidth = 1.45 * invS;
        baseCtx.stroke(outerCoastPath);
      }

      if (focusKotaId && kotaMetaMap.has(focusKotaId)) {
        const meta = kotaMetaMap.get(focusKotaId);
        baseCtx.globalAlpha = 1;
        const isActiveCity = focusKotaId === activeKota;
        baseCtx.strokeStyle = isActiveCity ? '#FFB547' : '#EFF3FA';
        baseCtx.lineWidth = (isActiveCity ? 1.85 : 1.25) * invS;
        baseCtx.stroke(meta.outlinePath);
      }
    } else if (kepKotaPath.length) {
      baseCtx.globalAlpha = hasSelection ? 0.4 : 0.9;
      baseCtx.strokeStyle = '#5871A3';
      baseCtx.lineWidth = 1.2 * invS;
      for (let i = 0; i < kepKotaPath.length; i += 1) baseCtx.stroke(kepKotaPath[i]);
    }

    // 4. Kelurahan terpilih: halo selaras tema (cyan utk fasilitas, amber utk nilai)
    if (hasSelection) {
      const sel = kelByKode.get(selectedKode);
      const m = metricByKode.get(selectedKode);
      const val = getMetricValue(m, lisaByKode[selectedKode], currentMetric, transitKelMap[selectedKode], amenityKelMap[selectedKode]);
      const fill = colorForValue(val, currentScale, currentMetric);
      const isCool = COOL_METRICS.has(currentMetric);

      baseCtx.globalAlpha = 1;
      baseCtx.fillStyle = fill || '#1A2640';
      baseCtx.fill(sel.path);

      baseCtx.strokeStyle = isCool ? 'rgba(92, 200, 215, 0.34)' : 'rgba(255, 181, 71, 0.32)';
      baseCtx.lineWidth = 4.8 * invS;
      baseCtx.stroke(sel.path);

      baseCtx.strokeStyle = isCool ? '#D8F6FA' : '#FFF6E0';
      baseCtx.lineWidth = 1.85 * invS;
      baseCtx.stroke(sel.path);
    }

    baseCtx.restore();
  }

  function draw() {
    const t0 = performance.now();
    needsRender = false;
    if (baseDirty && !isInteracting) {
      renderBaseLayer();
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#050912';
    ctx.fillRect(0, 0, width, height);

    // 1x blit GPU-friendly dari offscreen baseCanvas (+ crossfade halus saat ganti metrik)
    const ratio = cam.scale / baseCam.scale;
    const dx = width / 2 + (baseCam.cx - cam.cx) * cam.scale - (width / 2) * ratio;
    const dy = height / 2 + (baseCam.cy - cam.cy) * cam.scale - (height / 2) * ratio;
    const isMovingOrFading = Boolean(isInteracting || layerFade);
    ctx.imageSmoothingEnabled = isMovingOrFading;
    if (isMovingOrFading) ctx.imageSmoothingQuality = 'low';
    if (layerFade && prevBaseCanvas.width === baseCanvas.width && prevBaseCanvas.height === baseCanvas.height) {
      const u = Math.min(1, (performance.now() - layerFade.t0) / layerFade.dur);
      const e = easeCity(u);
      ctx.globalAlpha = 1;
      ctx.drawImage(prevBaseCanvas, 0, 0, prevBaseCanvas.width, prevBaseCanvas.height, dx, dy, width * ratio, height * ratio);
      ctx.globalAlpha = e;
      ctx.drawImage(baseCanvas, 0, 0, baseCanvas.width, baseCanvas.height, dx, dy, width * ratio, height * ratio);
      ctx.globalAlpha = 1;
      if (u >= 1) {
        layerFade = null;
      } else if (!animRaf && !fadeRaf) {
        fadeRaf = requestAnimationFrame(() => {
          fadeRaf = null;
          draw();
        });
      }
    } else {
      ctx.drawImage(baseCanvas, 0, 0, baseCanvas.width, baseCanvas.height, dx, dy, width * ratio, height * ratio);
    }

    const hasSelection = Boolean(selectedKode && kelByKode.has(selectedKode) && (kelByKode.get(selectedKode).isKep === (currentScope === 'kep_seribu')));
    const lisaByKode = currentAnalysis?.lisaByKode || {};

    // Overlay vektor dinamis super ringan (hover + radius stasiun)
    const needWorldOverlay = Boolean(
      (hoveredKode && hoveredKode !== selectedKode) ||
      (stationFocus && currentScope === 'mainland')
    );
    if (needWorldOverlay) {
      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.scale(cam.scale, cam.scale);
      ctx.translate(-cam.cx, -cam.cy);
      const invS = 1 / cam.scale;

      if (hoveredKode && hoveredKode !== selectedKode) {
        const h = kelByKode.get(hoveredKode);
        if (h && h.isKep === (currentScope === 'kep_seribu')) {
          ctx.globalAlpha = 1;
          ctx.fillStyle = 'rgba(239, 243, 250, 0.09)';
          ctx.fill(h.path);
          ctx.strokeStyle = '#EFF3FA';
          ctx.lineWidth = 1.45 * invS;
          ctx.stroke(h.path);
        }
      }

      if (stationFocus && currentScope === 'mainland') {
        const rWorld = stationFocus.radiusKm / 111.32;
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(stationFocus.wx, stationFocus.wy, rWorld, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(92, 200, 215, 0.10)';
        ctx.fill();
        ctx.setLineDash([5 * invS, 4 * invS]);
        ctx.strokeStyle = 'rgba(92, 200, 215, 0.85)';
        ctx.lineWidth = 1.35 * invS;
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.beginPath();
        ctx.arc(stationFocus.wx, stationFocus.wy, 4.6 * invS, 0, Math.PI * 2);
        ctx.fillStyle = '#87E0EC';
        ctx.strokeStyle = '#060A12';
        ctx.lineWidth = 1.6 * invS;
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Overlay screen-space (label, marker Kep. Seribu, & one-shot click pulse)
    ctx.save();
    ctx.textBaseline = 'middle';

    if (clickPulse) {
      const u = (performance.now() - clickPulse.t0) / clickPulse.dur;
      if (u >= 1) {
        clickPulse = null;
      } else {
        const e = 1 - Math.pow(1 - u, 3);
        const [px, py] = worldToScreen(clickPulse.wx, clickPulse.wy);
        ctx.beginPath();
        ctx.arc(px, py, 6 + 32 * e, 0, Math.PI * 2);
        ctx.strokeStyle = COOL_METRICS.has(currentMetric)
          ? `rgba(92, 200, 215, ${(0.82 * (1 - u)).toFixed(3)})`
          : `rgba(255, 181, 71, ${(0.82 * (1 - u)).toFixed(3)})`;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        if (!animRaf && !pulseRaf) {
          pulseRaf = requestAnimationFrame(() => {
            pulseRaf = null;
            draw();
          });
        }
      }
    }

    if (currentScope === 'mainland' && stationFocus) {
      const [sx, sy] = worldToScreen(stationFocus.wx, stationFocus.wy);
      const lbl = `${stationFocus.m} ${stationFocus.n} · ${String(stationFocus.radiusKm).replace('.', ',')} km`;
      ctx.globalAlpha = 0.98;
      ctx.font = '600 11.5px "Geist", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(6, 10, 18, 0.95)';
      ctx.fillStyle = '#87E0EC';
      ctx.strokeText(lbl, sx, sy - 14);
      ctx.fillText(lbl, sx, sy - 14);
    }

    // Nama kota membantu orientasi selama peta belum diperbesar
    if (currentScope === 'mainland' && !hasSelection && !stationFocus && cam.scale < minScale * 1.7) {
      ctx.font = '600 12px "Geist", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.6;
      ctx.lineJoin = 'round';
      for (const [wid, meta] of kotaMetaMap) {
        const [sx, sy] = worldToScreen((meta.bbox[0] + meta.bbox[2]) / 2, (meta.bbox[1] + meta.bbox[3]) / 2);
        const nama = width < 520 ? meta.items[0].props.nama_kota.replace('Jakarta ', '') : meta.items[0].props.nama_kota;
        ctx.globalAlpha = activeKota && activeKota !== wid ? 0.35 : 0.95;
        ctx.strokeStyle = 'rgba(6, 10, 18, 0.92)';
        ctx.fillStyle = '#EFF3FA';
        ctx.strokeText(nama, sx, sy);
        ctx.fillText(nama, sx, sy);
      }
    }

    if (currentScope === 'mainland' && hasSelection) {
      const sel = kelByKode.get(selectedKode);
      const [sx, sy] = worldToScreen(sel.cx, sel.cy);
      ctx.globalAlpha = 0.98;
      ctx.font = '600 12px "Geist", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.6;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(6, 10, 18, 0.94)';
      ctx.fillStyle = COOL_METRICS.has(currentMetric) ? '#D8F6FA' : '#FFE1A6';
      ctx.strokeText(sel.props.nama_kel, sx, sy);
      ctx.fillText(sel.props.nama_kel, sx, sy);
    } else if (currentScope === 'kep_seribu') {
      ctx.font = '600 11.5px "Geist", system-ui, sans-serif';
      ctx.textAlign = 'left';
      for (let i = 0; i < kepItems.length; i += 1) {
        const it = kepItems[i];
        const [sx, sy] = worldToScreen(it.cx, it.cy);
        const m = metricByKode.get(it.kode);
        const val = getMetricValue(m, lisaByKode[it.kode], currentMetric, transitKelMap[it.kode], amenityKelMap[it.kode]);
        const fill = colorForValue(val, currentScale, currentMetric);
        const isSel = it.kode === selectedKode;
        const isHov = it.kode === hoveredKode;

        ctx.globalAlpha = hasSelection && !isSel ? 0.55 : 1;
        ctx.beginPath();
        ctx.arc(sx, sy, isSel ? 12 : 10, 0, Math.PI * 2);
        ctx.fillStyle = isSel ? 'rgba(255, 181, 71, 0.18)' : isHov ? 'rgba(239, 243, 250, 0.12)' : 'rgba(11, 18, 32, 0.65)';
        ctx.fill();
        ctx.lineWidth = isSel ? 1.6 : 1;
        ctx.strokeStyle = isSel ? '#FFB547' : isHov ? '#EFF3FA' : '#5871A3';
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(sx, sy, isSel ? 5 : 4, 0, Math.PI * 2);
        ctx.fillStyle = isSel ? '#FFE1A6' : (fill || '#7D8DA8');
        ctx.fill();

        const shortName = it.props.nama_kel.replace('Pulau ', 'P. ');
        ctx.lineWidth = 3.2;
        ctx.strokeStyle = '#060A12';
        ctx.fillStyle = isSel ? '#FFE1A6' : '#EFF3FA';
        ctx.strokeText(shortName, sx + 14, sy);
        ctx.fillText(shortName, sx + 14, sy);
      }
    }
    ctx.restore();

    // Update scale bar hanya bila zoom benar-benar berubah (nol DOM update saat pan/drag)
    if (onScaleChange && (lastScaleVal === null || Math.abs(cam.scale - lastScaleVal) > 1e-4)) {
      lastScaleVal = cam.scale;
      onScaleChange(111.32 / cam.scale);
    }

    const dt = performance.now() - t0;
    drawSamples.push(dt);
    if (drawSamples.length > 60) drawSamples.shift();
    perfStats.lastDrawMs = Number(dt.toFixed(2));
    perfStats.frames += 1;
    perfStats.maxDrawMs = Math.max(perfStats.maxDrawMs, perfStats.lastDrawMs);
    perfStats.avgDrawMs = Number((drawSamples.reduce((a, b) => a + b, 0) / drawSamples.length).toFixed(2));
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
    if (pulseRaf) {
      cancelAnimationFrame(pulseRaf);
      pulseRaf = null;
    }
    if (fadeRaf) {
      cancelAnimationFrame(fadeRaf);
      fadeRaf = null;
    }
  }

  function animateCamera(rawTarget, durationMs = 720) {
    cancelAnim();
    const target = clampCamera(rawTarget);
    if (reduceMotion || durationMs <= 0) {
      cam = target;
      baseDirty = true;
      isInteracting = false;
      scheduleDraw();
      return;
    }
    isInteracting = true;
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
      if (u < 1) {
        animRaf = requestAnimationFrame(step);
      } else {
        animRaf = null;
        isInteracting = false;
        baseDirty = true;
        draw();
      }
    };
    animRaf = requestAnimationFrame(step);
  }

  function hitTest(sx, sy) {
    // M2: Di mode Kep. Seribu, tangkap klik/tap dalam radius 15px dari titik pulau
    if (currentScope === 'kep_seribu') {
      let best = null;
      let bestD = 16;
      for (let i = 0; i < kepItems.length; i += 1) {
        const it = kepItems[i];
        const [px, py] = worldToScreen(it.cx, it.cy);
        const d = Math.hypot(sx - px, sy - py);
        if (d < bestD) {
          bestD = d;
          best = it;
        }
      }
      if (best) return best;
    }
    const [wx, wy] = screenToWorld(sx, sy);
    baseCtx.setTransform(1, 0, 0, 1, 0, 0);
    // O(1) fast-path: kursor masih berada di kelurahan yang sama
    if (lastHitItem && lastHitItem.isKep === (currentScope === 'kep_seribu')) {
      const lb = lastHitItem.bbox;
      if (wx >= lb[0] && wx <= lb[2] && wy >= lb[1] && wy <= lb[3] && baseCtx.isPointInPath(lastHitItem.path, wx, wy)) {
        return lastHitItem;
      }
    }
    const items = activeItems();
    for (let i = items.length - 1; i >= 0; i -= 1) {
      const it = items[i];
      const b = it.bbox;
      if (wx < b[0] || wx > b[2] || wy < b[1] || wy > b[3]) continue;
      if (baseCtx.isPointInPath(it.path, wx, wy)) {
        lastHitItem = it;
        return it;
      }
    }
    lastHitItem = null;
    return null;
  }

  // ---------- Interaksi Pointer (Drag, Click, Wheel, Pinch — 60-120 FPS) ----------
  let dragging = false;
  let moved = false;
  let dragStart = { x: 0, y: 0, cx: 0, cy: 0 };
  const pointers = new Map();
  let lastPinchDist = null;

  function processHover() {
    hoverRaf = null;
    if (!pendingHoverEvt || dragging || pointers.size > 0) return;
    const { cx, cy } = pendingHoverEvt;
    pendingHoverEvt = null;
    const rect = cachedRect || (cachedRect = canvas.getBoundingClientRect());
    const sx = cx - rect.left;
    const sy = cy - rect.top;
    const hit = hitTest(sx, sy);
    const nextHover = hit ? hit.kode : null;
    if (nextHover !== hoveredKode) {
      hoveredKode = nextHover;
      canvas.classList.toggle('is-pointer', Boolean(hoveredKode));
      scheduleDraw();
    }
    if (hit) {
      const m = metricByKode.get(hit.kode);
      const lisaByKode = currentAnalysis?.lisaByKode || {};
      const val = getMetricValue(m, lisaByKode[hit.kode], currentMetric, transitKelMap[hit.kode], amenityKelMap[hit.kode]);
      onHover?.(m, sx, sy, formatValue ? formatValue(val, currentMetric) : String(val ?? 'Belum tersedia'), {
        transit: transitKelMap[hit.kode] || null,
        amenity: amenityKelMap[hit.kode] || null,
      });
    } else {
      onHover?.(null, sx, sy, '', null);
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    cancelAnim();
    pendingHoverEvt = null;
    cachedRect = canvas.getBoundingClientRect();
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      dragging = true;
      moved = false;
      isInteracting = true;
      dragStart = { x: e.clientX, y: e.clientY, cx: cam.cx, cy: cam.cy };
      canvas.classList.add('is-grabbing');
      if (hoveredKode) {
        hoveredKode = null;
        canvas.classList.remove('is-pointer');
        onHover?.(null, 0, 0, '', null);
      }
    } else if (pointers.size === 2) {
      const [p1, p2] = Array.from(pointers.values());
      lastPinchDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      moved = true;
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (pointers.has(e.pointerId)) {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (pointers.size === 2) {
      const rect = cachedRect || (cachedRect = canvas.getBoundingClientRect());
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
        isInteracting = true;
        scheduleDraw();
      }
      lastPinchDist = dist;
      return;
    }

    if (dragging) {
      const dx = e.clientX - dragStart.x;
      const dy = e.clientY - dragStart.y;
      if (!moved && Math.hypot(dx, dy) > 3) {
        moved = true;
        onHover?.(null, 0, 0, '', null);
      }
      cam = clampCamera({
        cx: dragStart.cx - dx / cam.scale,
        cy: dragStart.cy - dy / cam.scale,
        scale: cam.scale,
      });
      scheduleDraw();
      return;
    }

    // Throttle hover ke 1x per frame
    pendingHoverEvt = { cx: e.clientX, cy: e.clientY };
    if (!hoverRaf) hoverRaf = requestAnimationFrame(processHover);
  });

  const endPointer = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) lastPinchDist = null;
    if (!dragging || pointers.size > 0) return;
    dragging = false;
    canvas.classList.remove('is-grabbing');
    if (!moved) {
      isInteracting = false;
      const rect = cachedRect || canvas.getBoundingClientRect();
      const hit = hitTest(e.clientX - rect.left, e.clientY - rect.top);
      if (hit) {
        selectKelurahan(hit.kode, true);
        onSelect?.(hit.kode);
      } else if (selectedKode) {
        resetView(true);
        onSelect?.(null);
      }
    } else {
      scheduleSettleRebuild();
    }
  };

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('pointerleave', () => {
    pendingHoverEvt = null;
    if (hoveredKode) {
      hoveredKode = null;
      canvas.classList.remove('is-pointer');
      scheduleDraw();
    }
    onHover?.(null, 0, 0, '', null);
  });

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      cancelAnim();
      pendingHoverEvt = null;
      const rect = cachedRect || (cachedRect = canvas.getBoundingClientRect());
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
      isInteracting = true;
      scheduleDraw();
      scheduleSettleRebuild();
    },
    { passive: false }
  );

  canvas.addEventListener('dblclick', (e) => {
    const rect = cachedRect || canvas.getBoundingClientRect();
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
    activeKota = null;
    stationFocus = null;
    const it = kode ? kelByKode.get(kode) : null;
    if (!it) {
      markBaseDirty();
      scheduleDraw();
      return;
    }
    const nextScope = it.isKep ? 'kep_seribu' : 'mainland';
    if (nextScope !== currentScope) {
      currentScope = nextScope;
      updateBoundsForScope();
    }
    // Render baseCanvas 1x agar dim + outline amber langsung terlihat mulus saat kamera terbang
    renderBaseLayer();
    if (animate && !reduceMotion) {
      clickPulse = { wx: it.cx, wy: it.cy, t0: performance.now(), dur: 480 };
    }
    const target = fitTargetForBbox(it.bbox, 0.44);
    animateCamera(target, animate ? 720 : 0);
  }

  function resetView(animate = true) {
    selectedKode = null;
    activeKota = null;
    hoveredKota = null;
    stationFocus = null;
    clickPulse = null;
    if (currentScope !== 'mainland') {
      currentScope = 'mainland';
      updateBoundsForScope();
    }
    renderBaseLayer();
    animateCamera(fitTargetForBbox(mainlandBbox, 0.94), animate ? 680 : 0);
  }

  function focusKepSeribu() {
    selectedKode = null;
    activeKota = null;
    clickPulse = null;
    if (currentScope !== 'kep_seribu') {
      currentScope = 'kep_seribu';
      updateBoundsForScope();
    }
    renderBaseLayer();
    animateCamera(fitTargetForBbox(kepBbox, 0.88), 720);
  }

  function setHoverKota(wid) {
    if (hoveredKota === (wid || null)) return;
    hoveredKota = wid || null;
    markBaseDirty();
    scheduleDraw();
  }

  function focusKota(wid) {
    if (!wid || !kotaMetaMap.has(wid)) {
      activeKota = null;
      resetView(true);
      return;
    }
    selectedKode = null;
    activeKota = wid;
    clickPulse = null;
    if (currentScope !== 'mainland') {
      currentScope = 'mainland';
      updateBoundsForScope();
    }
    renderBaseLayer();
    animateCamera(fitTargetForBbox(kotaMetaMap.get(wid).bbox, 0.88), 680);
  }

  function setShowContext(modeOrBool) {
    if (modeOrBool === null || modeOrBool === 'auto') contextOverride = null;
    else contextOverride = Boolean(modeOrBool);
    markBaseDirty();
    scheduleDraw();
  }

  function setFilterMatches(kodeSetOrNull) {
    filterMatchSet = kodeSetOrNull && kodeSetOrNull instanceof Set ? kodeSetOrNull : null;
    markBaseDirty();
    scheduleDraw();
  }

  function focusStationRadius(stationObj, radiusKm = 1.5, matchSet = null) {
    if (!stationObj) {
      stationFocus = null;
      markBaseDirty();
      scheduleDraw();
      return;
    }
    const [wx, wy] = toWorld(stationObj.lng, stationObj.lat);
    selectedKode = null;
    activeKota = null;
    clickPulse = null;
    stationFocus = {
      n: stationObj.n,
      m: stationObj.m,
      lat: stationObj.lat,
      lng: stationObj.lng,
      wx,
      wy,
      radiusKm: Number(radiusKm) || 1.5,
    };
    filterMatchSet = matchSet instanceof Set ? matchSet : null;
    if (currentScope !== 'mainland') {
      currentScope = 'mainland';
      updateBoundsForScope();
    }
    renderBaseLayer();
    const rWorld = (stationFocus.radiusKm / 111.32) * 1.35;
    animateCamera(fitTargetForBbox([wx - rWorld, wy - rWorld, wx + rWorld, wy + rWorld], 0.85), 680);
  }

  function clearStationRadius() {
    stationFocus = null;
    markBaseDirty();
    scheduleDraw();
  }

  function zoomBy(factor) {
    pendingHoverEvt = null;
    animateCamera({ cx: cam.cx, cy: cam.cy, scale: cam.scale * factor }, 220);
  }

  // Inisialisasi awal tanpa animasi
  resize();
  currentScale = computeColorScale();
  cam = clampCamera(fitTargetForBbox(mainlandBbox, 0.94));
  if (selectedKode && kelByKode.has(selectedKode)) {
    const it = kelByKode.get(selectedKode);
    currentScope = it.isKep ? 'kep_seribu' : 'mainland';
    updateBoundsForScope();
    cam = clampCamera(fitTargetForBbox(it.bbox, 0.44));
  }
  draw();

  const onResize = () => {
    // Saat halaman lain dibuka, kanvas berukuran 0; kamera dibiarkan apa adanya.
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || (Math.abs(rect.width - width) < 1 && Math.abs(rect.height - height) < 1)) return;
    const prevSelected = selectedKode;
    resize();
    if (prevSelected && kelByKode.has(prevSelected)) {
      cam = clampCamera(fitTargetForBbox(kelByKode.get(prevSelected).bbox, 0.44));
    } else {
      cam = clampCamera(fitTargetForBbox(activeBbox(), currentScope === 'kep_seribu' ? 0.88 : 0.94));
    }
    markBaseDirty();
    draw();
  };
  const pengamat = new ResizeObserver(onResize);
  pengamat.observe(canvas);

  return {
    setMetric(m) {
      const changed = m !== currentMetric;
      const canFade = changed && !reduceMotion && baseCanvas.width > 0 && baseCanvas.height > 0 && !baseDirty;
      if (canFade) {
        if (prevBaseCanvas.width !== baseCanvas.width || prevBaseCanvas.height !== baseCanvas.height) {
          prevBaseCanvas.width = baseCanvas.width;
          prevBaseCanvas.height = baseCanvas.height;
        }
        prevBaseCtx.setTransform(1, 0, 0, 1, 0, 0);
        prevBaseCtx.drawImage(baseCanvas, 0, 0);
      }
      currentMetric = m;
      contextOverride = null;
      currentScale = computeColorScale();
      if (canFade) {
        renderBaseLayer();
        layerFade = { t0: performance.now(), dur: 320 };
        if (fadeRaf) cancelAnimationFrame(fadeRaf);
        fadeRaf = requestAnimationFrame(() => {
          fadeRaf = null;
          draw();
        });
      } else {
        layerFade = null;
        markBaseDirty();
        scheduleDraw();
      }
      return currentScale;
    },
    setData(nextMetrics, nextAnalysis) {
      currentMetrics = nextMetrics;
      currentAnalysis = nextAnalysis;
      metricByKode = new Map(currentMetrics.kelurahan.map((k) => [k.kode_kel, k]));
      currentScale = computeColorScale();
      markBaseDirty();
      scheduleDraw();
      return currentScale;
    },
    setShowContext,
    getShowContext: () => effectiveContextMode() !== 'off',
    getContextMode: () => effectiveContextMode(),
    setFilterMatches,
    focusStationRadius,
    clearStationRadius,
    setHoverKota,
    focusKota,
    selectKelurahan,
    resetView,
    focusKepSeribu,
    zoomBy,
    getScale() { return currentScale; },
    getScope() { return currentScope; },
    resize: onResize,
    destroy() {
      cancelAnim();
      if (settleTimer) clearTimeout(settleTimer);
      if (hoverRaf) cancelAnimationFrame(hoverRaf);
      pengamat.disconnect();
    },
  };
}
