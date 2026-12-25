/**
 * Peta Satelit Interaktif Leaflet — 267 Kelurahan DKI Jakarta (City Lights Edition)
 *
 * Fitur utama:
 *  - Inverse Spotlight Mask Canvas: meredupkan provinsi sekitar (Banten, Jabar, laut)
 *    ke #020D1D sehingga DKI Jakarta bersinar penuh dengan kontras tinggi.
 *  - Live Blurred Interactive Map Backdrop: peta latar belakang non-interaktif yang
 *    ikut tersinkronisasi dengan posisi, zoom, dan mode Satelit/Malam peta utama.
 *  - Basemap keyless Esri World Imagery + Reference (Satelit) & Dark Gray Canvas (Malam).
 *  - Palet resmi City Lights: #D71432, #F88A01, #D3F4FF, #7D77DE, #013375, #020D1D.
 */

const DKI_MAINLAND_BOUNDS = [
  [-6.375, 106.68],
  [-6.08, 106.98],
];

function cssVar(name, fallback) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function fmtCompactRp(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return 'Belum tersedia';
  const n = Number(val);
  if (n >= 1e9) return `Rp${(n / 1e9).toFixed(2).replace('.', ',')} M`;
  if (n >= 1e6) return `Rp${(n / 1e6).toFixed(1).replace('.', ',')} jt`;
  return `Rp${Math.round(n).toLocaleString('id-ID')}`;
}

function metricValueFor(item, swItem, lisaItem, metricKey) {
  if (metricKey === 'kelengkapan') return item ? item.n_listing + item.n_sewa + item.n_njop : 0;
  if (metricKey === 'tetangga') return swItem?.n_tetangga ?? null;
  if (metricKey === 'jarak_cbd') return swItem?.jarak_scbd_km ?? null;
  if (metricKey === 'harga') return item?.median_harga_m2_idr ?? null;
  if (metricKey === 'lisa') return lisaItem?.klaster ?? null;
  return null;
}

function formatMetricLabel(val, metricKey) {
  if (val === null || val === undefined) return 'Belum tersedia';
  if (metricKey === 'kelengkapan') return `${val} sampel`;
  if (metricKey === 'tetangga') return `${val} tetangga`;
  if (metricKey === 'jarak_cbd') return `${Number(val).toFixed(2).replace('.', ',')} km dari SCBD`;
  if (metricKey === 'harga') return `${fmtCompactRp(val)} / m²`;
  if (metricKey === 'lisa') {
    const names = {
      HH: 'Hotspot (HH)',
      LL: 'Coldspot (LL)',
      HL: 'Outlier Tinggi–Rendah (HL)',
      LH: 'Outlier Rendah–Tinggi (LH)',
      NS: 'Tidak Signifikan',
    };
    return names[val] || 'Belum tersedia';
  }
  return String(val);
}

function fillForValue(val, minV, maxV, metricKey) {
  if (val === null || val === undefined) return '#013375';
  if (metricKey === 'lisa') {
    if (val === 'HH') return cssVar('--lisa-hh', '#D71432');
    if (val === 'LL') return cssVar('--lisa-ll', '#7D77DE');
    if (val === 'HL') return cssVar('--lisa-hl', '#F88A01');
    if (val === 'LH') return cssVar('--lisa-lh', '#D3F4FF');
    if (val === 'NS') return cssVar('--lisa-ns', '#013375');
    return '#013375';
  }
  if (metricKey === 'kelengkapan' && val <= 0) return '#013375';
  const tRaw = maxV > minV ? (val - minV) / (maxV - minV) : 0.7;
  const t = Math.min(Math.max(tRaw, 0), 1);

  if (metricKey === 'tetangga') {
    return t > 0.66 ? '#D3F4FF' : t > 0.33 ? '#7D77DE' : '#013375';
  }
  if (metricKey === 'jarak_cbd') {
    const inv = 1 - t;
    return inv > 0.66 ? '#F88A01' : inv > 0.33 ? '#7D77DE' : '#013375';
  }
  if (metricKey === 'harga') {
    return t > 0.66 ? '#F88A01' : t > 0.33 ? '#7D77DE' : '#013375';
  }
  return t > 0.66 ? '#F88A01' : t > 0.33 ? '#D3F4FF' : '#7D77DE';
}

function curvedArcLatLngs(lat1, lng1, lat2, lng2, steps = 14) {
  const dLat = lat2 - lat1;
  const dLng = lng2 - lng1;
  const dist = Math.hypot(dLat, dLng);
  const offset = Math.min(0.012, dist * 0.24);
  const midLat = (lat1 + lat2) / 2 + offset;
  const midLng = (lng1 + lng2) / 2;
  const pts = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const inv = 1 - t;
    pts.push([
      inv * inv * lat1 + 2 * inv * t * midLat + t * t * lat2,
      inv * inv * lng1 + 2 * inv * t * midLng + t * t * lng2,
    ]);
  }
  return pts;
}

/**
 * Custom Canvas Inverse Spotlight Mask Layer:
 * Meredupkan area DI LUAR DKI Jakarta sehingga 267 kelurahan DKI tampil sangat kontras.
 */
function createJakartaMaskLayer(L, featureCollections) {
  const MaskLayer = L.Layer.extend({
    onAdd(map) {
      this._map = map;
      const pane = map.getPane('maskPane') || map.getPane('overlayPane');
      this._canvas = L.DomUtil.create('canvas', 'dki-spotlight-mask', pane);
      this._canvas.style.position = 'absolute';
      this._canvas.style.pointerEvents = 'none';
      this._ctx = this._canvas.getContext('2d');
      map.on('moveend zoomend resize', this._redraw, this);
      this._redraw();
    },
    onRemove(map) {
      map.off('moveend zoomend resize', this._redraw, this);
      if (this._canvas && this._canvas.parentNode) {
        this._canvas.parentNode.removeChild(this._canvas);
      }
      this._canvas = null;
      this._ctx = null;
    },
    _drawRing(ctx, ring) {
      for (let i = 0; i < ring.length; i += 1) {
        const pt = this._map.latLngToContainerPoint([ring[i][1], ring[i][0]]);
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.closePath();
    },
    _drawGeometry(ctx, geom) {
      if (!geom) return;
      if (geom.type === 'Polygon') {
        if (geom.coordinates[0]) this._drawRing(ctx, geom.coordinates[0]);
      } else if (geom.type === 'MultiPolygon') {
        for (const poly of geom.coordinates) {
          if (poly[0]) this._drawRing(ctx, poly[0]);
        }
      }
    },
    _redraw() {
      if (!this._map || !this._canvas || !this._ctx) return;
      const size = this._map.getSize();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const topLeft = this._map.containerPointToLayerPoint([0, 0]);
      L.DomUtil.setPosition(this._canvas, topLeft);
      this._canvas.width = Math.max(1, Math.round(size.x * dpr));
      this._canvas.height = Math.max(1, Math.round(size.y * dpr));
      this._canvas.style.width = `${size.x}px`;
      this._canvas.style.height = `${size.y}px`;

      const ctx = this._ctx;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size.x, size.y);

      const z = this._map.getZoom();
      // Lebih tegas di zoom makro agar DKI mencolok; sedikit longgar saat zoom bangunan (>= 14)
      const maskAlpha = z >= 15 ? 0.44 : z >= 14 ? 0.52 : 0.68;
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = `rgba(2, 13, 29, ${maskAlpha})`;
      ctx.fillRect(0, 0, size.x, size.y);

      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = '#000000';
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (const fc of featureCollections) {
        if (!fc?.features) continue;
        for (const f of fc.features) {
          this._drawGeometry(ctx, f.geometry);
        }
      }
      ctx.fill();
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
    },
  });
  return new MaskLayer();
}

/**
 * Inisialisasi peta latar blur non-interaktif yang selalu sinkron dengan peta utama.
 */
function initBlurredMapBackdrop(L, container, initialBasemap) {
  if (!container) return null;
  container.innerHTML = '';

  const bgMap = L.map(container, {
    center: [-6.2088, 106.8456],
    zoom: 10,
    minZoom: 8,
    maxZoom: 16,
    zoomControl: false,
    attributionControl: false,
    dragging: false,
    scrollWheelZoom: false,
    doubleClickZoom: false,
    boxZoom: false,
    keyboard: false,
    touchZoom: false,
    tap: false,
  });

  const bgSat = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 16 }
  );
  const bgDark = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 16 }
  );
  bgSat.on('tileerror', () => {});
  bgDark.on('tileerror', () => {});

  const setBasemap = (mode) => {
    if (mode === 'dark') {
      if (bgMap.hasLayer(bgSat)) bgMap.removeLayer(bgSat);
      if (!bgMap.hasLayer(bgDark)) bgDark.addTo(bgMap);
    } else {
      if (bgMap.hasLayer(bgDark)) bgMap.removeLayer(bgDark);
      if (!bgMap.hasLayer(bgSat)) bgSat.addTo(bgMap);
    }
  };
  setBasemap(initialBasemap);

  return {
    sync(center, zoom) {
      const targetZoom = Math.max(9, Math.min(15, zoom - 1));
      bgMap.setView(center, targetZoom, { animate: true, duration: 0.55 });
    },
    setBasemap,
    invalidate() {
      bgMap.invalidateSize({ animate: false });
    },
  };
}

export function createJakartaMap({
  viewport,
  bgBackdropContainer = null,
  kelurahanGeojson,
  kotaOverlayGeojson,
  regionMetrics,
  spatialWeights,
  spatialAnalysis = null,
  selectedKodeKel = '31.71.06.1001',
  filterKota = 'all',
  metricKey = 'kelengkapan',
  searchQuery = '',
  basemap = 'satellite',
  onSelect,
  onHover,
}) {
  const L = window.L;
  if (!L) {
    viewport.innerHTML = '<div style="padding:24px;text-align:center;color:var(--text-secondary);">Leaflet gagal dimuat dari CDN.</div>';
    return null;
  }

  let currentMetrics = regionMetrics;
  let currentAnalysis = spatialAnalysis;
  let currentSelected = selectedKodeKel;
  let currentKota = filterKota;
  let currentMetric = metricKey;
  let currentQuery = searchQuery.trim().toLowerCase();
  let currentBasemap = basemap;
  let metricByKode = new Map(currentMetrics.kelurahan.map((k) => [k.kode_kel, k]));

  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const backdrop = initBlurredMapBackdrop(L, bgBackdropContainer, currentBasemap);

  viewport.innerHTML = '';
  const mapDiv = document.createElement('div');
  mapDiv.style.width = '100%';
  mapDiv.style.height = '100%';
  viewport.appendChild(mapDiv);

  const zoomBadge = document.createElement('div');
  zoomBadge.className = 'map-zoom-badge';
  zoomBadge.textContent = 'Zoom 11 · Satelit';
  viewport.appendChild(zoomBadge);

  const map = L.map(mapDiv, {
    center: [-6.2088, 106.8456],
    zoom: 11,
    minZoom: 9,
    maxZoom: 19,
    zoomControl: true,
    preferCanvas: false,
    attributionControl: true,
  });

  // Pane berurutan: tile -> mask spotlight -> poligon kelurahan -> batas glow DKI -> label -> busur spasial
  map.createPane('maskPane');
  map.getPane('maskPane').style.zIndex = '390';
  map.getPane('maskPane').style.pointerEvents = 'none';

  map.createPane('kotaOverlayPane');
  map.getPane('kotaOverlayPane').style.zIndex = '430';
  map.getPane('kotaOverlayPane').style.pointerEvents = 'none';

  map.createPane('labelsPane');
  map.getPane('labelsPane').style.zIndex = '450';
  map.getPane('labelsPane').style.pointerEvents = 'none';

  map.createPane('arcsPane');
  map.getPane('arcsPane').style.zIndex = '465';
  map.getPane('arcsPane').style.pointerEvents = 'none';

  const satLayer = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    { attribution: 'Esri, Maxar, Earthstar Geographics', maxZoom: 19, maxNativeZoom: 18 }
  );
  const satLabelsLayer = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 19, maxNativeZoom: 18, opacity: 0.9, pane: 'labelsPane' }
  );
  const satRoadsLayer = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 19, maxNativeZoom: 18, opacity: 0.48, pane: 'labelsPane' }
  );
  const darkLayer = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    { attribution: 'Esri, HERE, Garmin, OpenStreetMap', maxZoom: 16 }
  );
  const darkLabelsLayer = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 16, opacity: 0.92, pane: 'labelsPane' }
  );

  [satLayer, satLabelsLayer, satRoadsLayer, darkLayer, darkLabelsLayer].forEach((tl) => {
    tl.on('tileerror', () => {});
  });

  function applyBasemap(nextMode) {
    currentBasemap = nextMode;
    const tilePane = map.getPane('tilePane');
    if (nextMode === 'dark') {
      [satLayer, satLabelsLayer, satRoadsLayer].forEach((l) => map.hasLayer(l) && map.removeLayer(l));
      [darkLayer, darkLabelsLayer].forEach((l) => !map.hasLayer(l) && l.addTo(map));
      if (tilePane) tilePane.classList.remove('is-satellite');
    } else {
      [darkLayer, darkLabelsLayer].forEach((l) => map.hasLayer(l) && map.removeLayer(l));
      [satLayer, satLabelsLayer, satRoadsLayer].forEach((l) => !map.hasLayer(l) && l.addTo(map));
      if (tilePane) tilePane.classList.add('is-satellite');
    }
    backdrop?.setBasemap(nextMode);
    updateZoomBadge();
  }

  function updateZoomBadge() {
    const z = map.getZoom();
    const label = currentBasemap === 'dark' ? 'Malam' : 'Satelit';
    const detail = z >= 16 ? ' · Bangunan' : z >= 14 ? ' · Kelurahan' : '';
    zoomBadge.textContent = `Z${z} · ${label}${detail}`;
  }

  // Pasang Inverse Spotlight Mask agar DKI Jakarta mencolok kontras dari provinsi lain
  createJakartaMaskLayer(L, [kelurahanGeojson, kotaOverlayGeojson]).addTo(map);

  // Garis batas DKI bercahaya (#D3F4FF) agar kontras terhadap area luar yang gelap
  if (kotaOverlayGeojson?.features?.length) {
    L.geoJSON(kotaOverlayGeojson, {
      pane: 'kotaOverlayPane',
      interactive: false,
      style: {
        color: '#D3F4FF',
        weight: 1.8,
        opacity: 0.85,
        fillOpacity: 0,
      },
    }).addTo(map);
  }

  const layerByKode = new Map();
  L.geoJSON(kelurahanGeojson, {
    style: () => ({ weight: 0.65, opacity: 0.45, fillOpacity: 0.1 }),
    onEachFeature: (feature, layer) => {
      const p = feature.properties;
      layerByKode.set(p.kode_kel, layer);

      layer.on('mouseover', () => {
        const item = metricByKode.get(p.kode_kel);
        const swItem = spatialWeights?.kelurahan?.[p.kode_kel];
        const lisaItem = currentAnalysis?.lisaByKode?.[p.kode_kel] || null;
        const val = metricValueFor(item, swItem, lisaItem, currentMetric);
        layer.setStyle({ weight: 2.2, color: '#F88A01', opacity: 1 });
        if (!L.Browser.ie && !L.Browser.opera && !L.Browser.edge) layer.bringToFront();
        onHover?.(item, currentMetric, formatMetricLabel(val, currentMetric), swItem, lisaItem);
      });

      layer.on('mouseout', () => {
        restyleSingle(p.kode_kel);
        onHover?.(null, currentMetric, '', null, null);
      });

      layer.on('click', () => {
        currentSelected = p.kode_kel;
        restyleAll();
        drawNeighborArcs();
        focusKelurahan(p.kode_kel);
        onSelect?.(p.kode_kel);
      });
    },
  }).addTo(map);

  const arcsGroup = L.layerGroup().addTo(map);

  function computeRange() {
    if (currentMetric === 'lisa') return { minV: 0, maxV: 1 };
    const scopeList =
      currentKota === 'all'
        ? currentMetrics.kelurahan
        : currentMetrics.kelurahan.filter((k) => k.wilayah_id === currentKota);
    const lisaByKode = currentAnalysis?.lisaByKode || {};
    const vals = scopeList
      .map((k) =>
        metricValueFor(k, spatialWeights?.kelurahan?.[k.kode_kel], lisaByKode[k.kode_kel], currentMetric)
      )
      .filter((v) => v !== null && v !== undefined && !(currentMetric === 'kelengkapan' && v <= 0));
    return { minV: vals.length ? Math.min(...vals) : 0, maxV: vals.length ? Math.max(...vals) : 1 };
  }

  let currentRange = { minV: 0, maxV: 1 };
  let currentNeighborSet = new Set();

  function restyleSingle(kodeKel) {
    const layer = layerByKode.get(kodeKel);
    if (!layer) return;
    const p = layer.feature.properties;
    const item = metricByKode.get(kodeKel);
    const swItem = spatialWeights?.kelurahan?.[kodeKel];
    const lisaItem = currentAnalysis?.lisaByKode?.[kodeKel] || null;
    const val = metricValueFor(item, swItem, lisaItem, currentMetric);

    const isSelected = kodeKel === currentSelected;
    const isNeighbor = !isSelected && currentNeighborSet.has(kodeKel);
    const q = currentQuery;
    const isMatch = !q || p.nama_kel.toLowerCase().includes(q) || p.nama_kec.toLowerCase().includes(q) || p.kode_kel.toLowerCase().includes(q);
    const inKota = currentKota === 'all' || p.wilayah_id === currentKota;

    const z = map.getZoom();
    const fillColor = q && isMatch ? '#F88A01' : fillForValue(val, currentRange.minV, currentRange.maxV, currentMetric);

    let baseFillOp = currentMetric === 'kelengkapan' && val <= 0 ? 0.04 : 0.34;
    if (currentMetric === 'lisa' && val === 'NS') baseFillOp = 0.18;
    if (z >= 15) baseFillOp = Math.min(baseFillOp, 0.14);
    if (isSelected && z >= 14) baseFillOp = 0.08;
    if (!inKota || (q && !isMatch)) baseFillOp = 0.02;

    const strokeColor = isSelected
      ? '#F88A01'
      : isNeighbor
        ? '#D3F4FF'
        : q && isMatch
          ? '#F88A01'
          : 'rgba(211, 244, 255, 0.40)';
    const weight = isSelected ? 2.8 : isNeighbor ? 1.5 : q && isMatch ? 1.6 : 0.55;
    const opacity = !inKota || (q && !isMatch) ? 0.16 : isSelected || isNeighbor ? 0.98 : 0.55;

    layer.setStyle({ fillColor, fillOpacity: baseFillOp, color: strokeColor, weight, opacity });
  }

  function restyleAll() {
    currentRange = computeRange();
    const selSw = spatialWeights?.kelurahan?.[currentSelected];
    currentNeighborSet = new Set((selSw?.tetangga || []).map((e) => e[0]));
    for (const kode of layerByKode.keys()) restyleSingle(kode);
    const selLayer = layerByKode.get(currentSelected);
    if (selLayer) selLayer.bringToFront();
  }

  function drawNeighborArcs() {
    arcsGroup.clearLayers();
    const selSw = spatialWeights?.kelurahan?.[currentSelected];
    if (!selSw || currentQuery) return;
    const selPrice = metricByKode.get(currentSelected)?.median_harga_m2_idr ?? null;

    const edges = (selSw.tetangga || []).slice(0, 8);
    for (const [nbrKode] of edges) {
      const nbrSw = spatialWeights?.kelurahan?.[nbrKode];
      if (!nbrSw) continue;
      const nbrPrice = metricByKode.get(nbrKode)?.median_harga_m2_idr ?? null;
      let color = '#F88A01';
      if (selPrice && nbrPrice) {
        if (nbrPrice > selPrice * 1.01) color = '#D3F4FF';
        else if (nbrPrice < selPrice * 0.99) color = '#D71432';
      }
      L.polyline(curvedArcLatLngs(selSw.lat, selSw.lng, nbrSw.lat, nbrSw.lng), {
        pane: 'arcsPane', color, weight: 1.75, opacity: 0.9, dashArray: '5 4', interactive: false,
      }).addTo(arcsGroup);
      L.circleMarker([nbrSw.lat, nbrSw.lng], {
        pane: 'arcsPane', radius: 3.2, fillColor: color, fillOpacity: 1, color: '#020D1D', weight: 1, interactive: false,
      }).addTo(arcsGroup);
    }

    L.circleMarker([selSw.lat, selSw.lng], {
      pane: 'arcsPane', radius: 5, fillColor: '#D3F4FF', fillOpacity: 1, color: '#F88A01', weight: 2, interactive: false,
    }).addTo(arcsGroup);
  }

  function focusKelurahan(kodeKel, maxZoom = 17) {
    const layer = layerByKode.get(kodeKel);
    if (!layer) return;
    const bounds = layer.getBounds();
    if (!bounds.isValid()) return;
    if (reduceMotion) map.fitBounds(bounds, { padding: [36, 36], maxZoom });
    else map.flyToBounds(bounds, { padding: [36, 36], maxZoom, duration: 0.8 });
  }

  function focusKota(kotaId) {
    if (kotaId === 'all') { resetView(); return; }
    const group = [];
    for (const layer of layerByKode.values()) {
      if (layer.feature.properties.wilayah_id === kotaId) group.push(layer);
    }
    if (!group.length) return;
    const bounds = L.featureGroup(group).getBounds();
    if (reduceMotion) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 14 });
    else map.flyToBounds(bounds, { padding: [24, 24], maxZoom: 14, duration: 0.75 });
  }

  function resetView() {
    if (reduceMotion) map.fitBounds(DKI_MAINLAND_BOUNDS, { padding: [12, 12] });
    else map.flyToBounds(DKI_MAINLAND_BOUNDS, { padding: [12, 12], duration: 0.7 });
  }

  map.on('moveend zoomend', () => {
    updateZoomBadge();
    restyleAll();
    backdrop?.sync(map.getCenter(), map.getZoom());
  });

  applyBasemap(currentBasemap);
  map.fitBounds(DKI_MAINLAND_BOUNDS, { padding: [12, 12] });
  restyleAll();
  drawNeighborArcs();
  backdrop?.sync(map.getCenter(), map.getZoom());

  return {
    setMetric(m) { currentMetric = m; restyleAll(); },
    setKota(kotaId) { currentKota = kotaId; restyleAll(); focusKota(kotaId); },
    setQuery(q) {
      currentQuery = (q || '').trim().toLowerCase();
      restyleAll();
      drawNeighborArcs();
      if (currentQuery.length >= 3) {
        const matches = [];
        for (const layer of layerByKode.values()) {
          const p = layer.feature.properties;
          if (p.nama_kel.toLowerCase().includes(currentQuery) || p.nama_kec.toLowerCase().includes(currentQuery)) {
            matches.push(layer);
          }
        }
        if (matches.length === 1) focusKelurahan(matches[0].feature.properties.kode_kel, 16);
      }
    },
    setSelected(kode, { zoomIn = false } = {}) {
      currentSelected = kode;
      restyleAll();
      drawNeighborArcs();
      if (zoomIn) focusKelurahan(kode, 17);
    },
    focusSelected() { focusKelurahan(currentSelected, 17); },
    setBasemap(mode) { applyBasemap(mode); restyleAll(); },
    resetView,
    setData(nextMetrics, nextAnalysis) {
      currentMetrics = nextMetrics;
      currentAnalysis = nextAnalysis;
      metricByKode = new Map(currentMetrics.kelurahan.map((k) => [k.kode_kel, k]));
      restyleAll();
      drawNeighborArcs();
    },
    invalidateSize() {
      map.invalidateSize({ animate: false });
      backdrop?.invalidate();
    },
    rerender() { restyleAll(); drawNeighborArcs(); },
  };
}
