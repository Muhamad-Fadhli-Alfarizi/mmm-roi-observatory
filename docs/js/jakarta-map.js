/**
 * Peta Choropleth SVG Interaktif — 6 Wilayah Administrasi Provinsi DKI Jakarta
 * Sumber batas: geoBoundaries IDN ADM2 (CC BY 3.0 IGO, 2020)
 *
 * Menampilkan 5 Kota Administrasi daratan secara besar & proporsional di tengah,
 * serta Kabupaten Administrasi Kepulauan Seribu dalam bingkai inset utara yang rapi
 * sehingga ke-6 wilayah mudah dilihat, di-hover, dan diklik di desktop maupun HP.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

function cssVar(name, fallback) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function fmtCompactRp(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return 'Data belum tersedia';
  const n = Number(val);
  if (n >= 1e9) return `Rp${(n / 1e9).toFixed(2)} M`;
  if (n >= 1e6) return `Rp${(n / 1e6).toFixed(1)} jt`;
  return `Rp${Math.round(n).toLocaleString('id-ID')}`;
}

function collectCoords(geom) {
  const pts = [];
  const walk = (c) => {
    if (typeof c[0] === 'number' && typeof c[1] === 'number') {
      pts.push(c);
    } else if (Array.isArray(c)) {
      for (const item of c) walk(item);
    }
  };
  walk(geom.coordinates);
  return pts;
}

function bboxForFeatures(features) {
  let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
  for (const f of features) {
    for (const [lon, lat] of collectCoords(f.geometry)) {
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  }
  return { minLon, minLat, maxLon, maxLat };
}

function projectRing(ring, proj) {
  if (!ring || ring.length < 3) return '';
  return ring
    .map(([lon, lat], i) => {
      const [x, y] = proj(lon, lat);
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ') + ' Z';
}

function geometryToPath(geom, proj) {
  if (geom.type === 'Polygon') {
    return geom.coordinates.map((ring) => projectRing(ring, proj)).join(' ');
  }
  if (geom.type === 'MultiPolygon') {
    return geom.coordinates
      .map((poly) => poly.map((ring) => projectRing(ring, proj)).join(' '))
      .join(' ');
  }
  return '';
}

function centroidOfBox(geom, proj) {
  const pts = collectCoords(geom);
  if (!pts.length) return [0, 0];
  let sx = 0, sy = 0;
  for (const [lon, lat] of pts) {
    const [x, y] = proj(lon, lat);
    sx += x; sy += y;
  }
  return [sx / pts.length, sy / pts.length];
}

function makeProjector(bbox, x0, y0, width, height) {
  const spanLon = Math.max(bbox.maxLon - bbox.minLon, 1e-6);
  const spanLat = Math.max(bbox.maxLat - bbox.minLat, 1e-6);
  const cosLat = Math.cos(((bbox.minLat + bbox.maxLat) / 2) * (Math.PI / 180));
  const scaledLon = spanLon * cosLat;
  const scale = Math.min(width / scaledLon, height / spanLat);
  const drawW = scaledLon * scale;
  const drawH = spanLat * scale;
  const ox = x0 + (width - drawW) / 2;
  const oy = y0 + (height - drawH) / 2;
  return (lon, lat) => [
    ox + (lon - bbox.minLon) * cosLat * scale,
    oy + (bbox.maxLat - lat) * scale,
  ];
}

function metricValueFor(region, metricKey) {
  if (!region) return null;
  if (metricKey === 'kelengkapan') return region.n_listing + region.n_sewa + region.n_njop;
  if (metricKey === 'harga') return region.median_harga_m2_idr;
  if (metricKey === 'yield') return region.gross_yield_pct;
  if (metricKey === 'njop') return region.njop_bumi_max_m2_idr;
  return null;
}

function formatMetricLabel(val, metricKey) {
  if (val === null || val === undefined) return 'Belum tersedia';
  if (metricKey === 'kelengkapan') return `${val} sampel`;
  if (metricKey === 'harga' || metricKey === 'njop') return `${fmtCompactRp(val)} / m²`;
  if (metricKey === 'yield') return `${Number(val).toFixed(2)}% / thn`;
  return String(val);
}

function fillForValue(val, minV, maxV, metricKey) {
  const noData = cssVar('--map-no-data', '#162620');
  const isLight = document.documentElement.getAttribute('data-theme') === 'light';
  if (val === null || val === undefined) return noData;
  if (metricKey === 'kelengkapan' && val <= 0) return noData;
  const t = maxV > minV ? (val - minV) / (maxV - minV) : 0.7;
  // Monochromatic emerald intensity ramp (anti-slop, high contrast)
  const alpha = (isLight ? 0.30 : 0.28) + Math.min(Math.max(t, 0), 1) * 0.62;
  return isLight
    ? `rgba(5, 150, 105, ${alpha.toFixed(2)})`
    : `rgba(52, 211, 153, ${alpha.toFixed(2)})`;
}

const SHORT_NAMES = {
  jkt_pusat: 'Jakpus',
  jkt_selatan: 'Jaksel',
  jkt_barat: 'Jakbar',
  jkt_timur: 'Jaktim',
  jkt_utara: 'Jakut',
  kep_seribu: 'Kep. Seribu',
};

export function createJakartaMap({
  viewport,
  geojson,
  regionMetrics,
  selectedId = 'jkt_selatan',
  metricKey = 'kelengkapan',
  onSelect,
  onHover,
}) {
  let currentSelected = selectedId;
  let currentMetric = metricKey;

  const metricById = new Map(regionMetrics.wilayah.map((w) => [w.id, w]));
  const mainland = geojson.features.filter((f) => f.properties.id !== 'kep_seribu');
  const kepSeribu = geojson.features.find((f) => f.properties.id === 'kep_seribu');

  const mainBbox = bboxForFeatures(mainland);
  const kepBbox = kepSeribu ? bboxForFeatures([kepSeribu]) : mainBbox;

  // Layout 640x430: Inset Kepulauan Seribu rapi di kiri atas; 5 kota daratan memenuhi ruang utama
  const projMain = makeProjector(mainBbox, 165, 22, 455, 386);
  const projKep = makeProjector(kepBbox, 26, 48, 122, 168);

  const svg = el('svg', {
    viewBox: '0 0 640 430',
    preserveAspectRatio: 'xMidYMid meet',
    role: 'img',
    'aria-label': 'Peta choropleth 6 wilayah administrasi Provinsi DKI Jakarta',
  });

  function render() {
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    const textPrimary = cssVar('--text-primary', '#F2FBF7');
    const textMuted = cssVar('--text-muted', '#6C877D');
    const borderSub = cssVar('--border-default', 'rgba(167,243,208,0.18)');
    const mapWater = cssVar('--map-water', 'rgba(56,189,248,0.06)');

    // Compute scale range across regions that have valid values
    const vals = regionMetrics.wilayah
      .map((w) => metricValueFor(w, currentMetric))
      .filter((v) => v !== null && v !== undefined && !(currentMetric === 'kelengkapan' && v <= 0));
    const minV = vals.length ? Math.min(...vals) : 0;
    const maxV = vals.length ? Math.max(...vals) : 1;

    // Subtle inset frame for Kepulauan Seribu (6th region)
    svg.appendChild(
      el('rect', {
        x: 16, y: 22, width: 142, height: 222, rx: 12,
        fill: mapWater, stroke: borderSub, 'stroke-width': 1, 'stroke-dasharray': '4 4',
      })
    );
    const insetLabel = el('text', {
      x: 87, y: 40, fill: textMuted, 'font-size': 10,
      'font-family': 'JetBrains Mono, monospace', 'text-anchor': 'middle', 'font-weight': 600,
    });
    insetLabel.textContent = 'INSET UTARA (6/6)';
    svg.appendChild(insetLabel);

    const kepCaption = el('text', {
      x: 87, y: 232, fill: textPrimary, 'font-size': 10.5,
      'font-family': 'Plus Jakarta Sans, sans-serif', 'text-anchor': 'middle', 'font-weight': 600,
    });
    kepCaption.textContent = 'Kep. Seribu';
    svg.appendChild(kepCaption);

    // Subtle compass marker
    const compass = el('g', { transform: 'translate(596, 42)', opacity: 0.72 });
    compass.appendChild(el('path', { d: 'M0 -14 L4 -2 L0 -5 L-4 -2 Z', fill: cssVar('--accent-emerald', '#34D399') }));
    const nTxt = el('text', {
      x: 0, y: 12, fill: textMuted, 'font-size': 9.5,
      'font-family': 'JetBrains Mono, monospace', 'text-anchor': 'middle', 'font-weight': 700,
    });
    nTxt.textContent = 'U';
    compass.appendChild(nTxt);
    svg.appendChild(compass);

    // Render all 6 features
    const ordered = kepSeribu ? [kepSeribu, ...mainland] : mainland;
    for (const feat of ordered) {
      const rid = feat.properties.id;
      const isKep = rid === 'kep_seribu';
      const proj = isKep ? projKep : projMain;
      const regData = metricById.get(rid);
      const val = metricValueFor(regData, currentMetric);
      const fill = fillForValue(val, minV, maxV, currentMetric);

      const path = el('path', {
        d: geometryToPath(feat.geometry, proj),
        fill,
        class: `jkt-region${rid === currentSelected ? ' is-selected' : ''}`,
        tabindex: 0,
        role: 'button',
        'aria-label': `${feat.properties.nama}: ${formatMetricLabel(val, currentMetric)}`,
        'data-region-id': rid,
      });

      // Hit-area halo khusus Kepulauan Seribu agar mudah diklik/hover
      const onEnter = () => onHover?.(regData, currentMetric, formatMetricLabel(val, currentMetric));
      const onLeave = () => onHover?.(null, currentMetric, '');
      const onClick = () => {
        currentSelected = rid;
        render();
        onSelect?.(rid);
      };

      path.addEventListener('pointerenter', onEnter);
      path.addEventListener('pointerleave', onLeave);
      path.addEventListener('click', onClick);
      path.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      });

      svg.appendChild(path);

      if (isKep) {
        // Transparent click box covering the inset so islands are effortless to click
        const hit = el('rect', {
          x: 20, y: 46, width: 134, height: 174, fill: 'transparent', style: 'cursor:pointer;',
        });
        hit.addEventListener('pointerenter', onEnter);
        hit.addEventListener('pointerleave', onLeave);
        hit.addEventListener('click', onClick);
        svg.appendChild(hit);
      } else {
        const [cx, cy] = centroidOfBox(feat.geometry, proj);
        // Penyesuaian kecil agar label tiap wilayah berada rapi di tengah poligon
        const dy = rid === 'jkt_utara' ? 2 : rid === 'jkt_pusat' ? 2 : 4;
        const dx = rid === 'jkt_utara' ? 18 : rid === 'jkt_timur' ? 6 : rid === 'jkt_barat' ? -6 : 0;
        const lbl = el('text', {
          x: (cx + dx).toFixed(1),
          y: (cy + dy).toFixed(1),
          fill: textPrimary,
          'font-size': 11,
          'font-family': 'Plus Jakarta Sans, sans-serif',
          'font-weight': 700,
          'text-anchor': 'middle',
          'pointer-events': 'none',
        });
        lbl.textContent = SHORT_NAMES[rid] || feat.properties.nama;
        svg.appendChild(lbl);

        const sub = el('text', {
          x: (cx + dx).toFixed(1),
          y: (cy + dy + 13).toFixed(1),
          fill: textMuted,
          'font-size': 9,
          'font-family': 'JetBrains Mono, monospace',
          'text-anchor': 'middle',
          'pointer-events': 'none',
        });
        sub.textContent = val === null || (currentMetric === 'kelengkapan' && val === 0)
          ? 'n=0'
          : formatMetricLabel(val, currentMetric).replace(' / m²', '').replace(' / thn', '');
        svg.appendChild(sub);
      }
    }
  }

  viewport.innerHTML = '';
  viewport.appendChild(svg);
  render();

  return {
    setMetric(nextMetric) {
      currentMetric = nextMetric;
      render();
    },
    setSelected(nextId) {
      currentSelected = nextId;
      render();
    },
    setTheme() {
      render();
    },
    rerender: render,
  };
}
