/**
 * Automatic 2D Isometric Elevation SVG Fallback for the Ad Budget Landscape.
 * Renders the exact 5 fitted Hill response hills, mROI-colored ridge strokes,
 * Gold current/simulated dots, Emerald recommended target rings, dotted shift arcs,
 * plain-English hover card, 3 view modes, live slider sync, and Dark/Light theme parity.
 */

import { hillResponse, marginalRoi, classifyMroi } from './optimizer.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

function getThemeColors(theme) {
  if (theme === 'light') {
    return {
      bg: '#EAF3EF',
      floor: '#DFECE6',
      grid: 'rgba(6, 46, 35, 0.10)',
      hillTop: 'rgba(255, 255, 255, 0.94)',
      hillSide: 'rgba(210, 229, 220, 0.85)',
      hillStroke: 'rgba(6, 46, 35, 0.14)',
      gold: '#B45309',
      emerald: '#059669',
      balanced: '#0284C7',
      maxed: '#E11D48',
      text: '#0B221B',
      muted: '#4A675D',
      pin: 'rgba(11, 34, 27, 0.25)',
    };
  }
  return {
    bg: '#09120F',
    floor: '#0B1612',
    grid: 'rgba(167, 243, 208, 0.09)',
    hillTop: 'rgba(20, 38, 31, 0.92)',
    hillSide: 'rgba(10, 20, 16, 0.92)',
    hillStroke: 'rgba(167, 243, 208, 0.14)',
    gold: '#F59E0B',
    emerald: '#34D399',
    balanced: '#38BDF8',
    maxed: '#FB7185',
    text: '#F2FBF7',
    muted: '#8DA89E',
    pin: 'rgba(242, 251, 247, 0.25)',
  };
}

function toneColor(tone, palette) {
  if (tone === 'grow') return palette.emerald;
  if (tone === 'balanced') return palette.balanced;
  return palette.maxed;
}

export function createTopography2DFallback({
  viewport,
  channels,
  initialSpend,
  theme = 'dark',
  onHoverChange,
  badgeEl,
}) {
  if (badgeEl) {
    badgeEl.textContent = '2D Clean View';
  }

  let currentTheme = theme;
  let viewMode = 'all'; // 'all' | 'top'
  let hoveredId = null;
  let simSpend = { ...initialSpend };
  const maxRev = Math.max(
    ...channels.map((ch) => hillResponse(ch.avg_weekly_spend * 2.0, ch.params)),
    1
  );

  const svg = el('svg', {
    viewBox: '0 0 760 440',
    preserveAspectRatio: 'xMidYMid meet',
    role: 'img',
    'aria-label': '2D isometric elevation view of the 5 marketing channel response hills',
  });
  svg.style.width = '100%';
  svg.style.height = '100%';
  svg.style.display = 'block';

  // Remove any previous canvas/svg inside viewport without removing HUD children
  viewport.querySelectorAll('.stage-render-node').forEach((n) => n.remove());
  svg.classList.add('stage-render-node');
  viewport.insertBefore(svg, viewport.firstChild);

  const SAMPLES = 44;

  function project(u, rowIdx, hNorm) {
    // u in [0, 1] (0%..200% baseline spend), rowIdx in [0..4], hNorm in [0, 1]
    // Extra bottom clearance keeps all labels above the floating bottom HUD pills
    if (viewMode === 'top') {
      const x = 148 + u * 500;
      const y = 52 + rowIdx * 54;
      return [x, y];
    }
    const baseLeft = 122 + rowIdx * 22;
    const baseRight = 562 + rowIdx * 22;
    const baseY = 186 + rowIdx * 31;
    const tiltY = -42; // subtle perspective rise to the right
    const x = baseLeft + u * (baseRight - baseLeft);
    const y = baseY + u * tiltY - hNorm * 116;
    return [x, y];
  }

  function render() {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const pal = getThemeColors(currentTheme);

    svg.appendChild(el('rect', { x: 0, y: 0, width: 760, height: 440, fill: pal.bg }));

    // Floor grid
    if (viewMode === 'top') {
      for (let g = 0; g <= 4; g += 1) {
        const u = g / 4;
        const x = 148 + u * 500;
        svg.appendChild(
          el('line', {
            x1: x, y1: 36, x2: x, y2: 292,
            stroke: pal.grid, 'stroke-width': 1, 'stroke-dasharray': g === 2 ? '3 4' : 'none',
          })
        );
        const lbl = el('text', {
          x, y: 312, fill: pal.muted, 'font-size': 10.5,
          'font-family': 'JetBrains Mono, monospace', 'text-anchor': 'middle',
        });
        lbl.textContent = `${g * 50}%`;
        svg.appendChild(lbl);
      }
      const xAxisLabel = el('text', {
        x: 398, y: 334, fill: pal.muted, 'font-size': 10.5,
        'font-family': 'Plus Jakarta Sans, sans-serif', 'text-anchor': 'middle',
      });
      xAxisLabel.textContent = 'Weekly Ad Spend (% of current baseline)';
      svg.appendChild(xAxisLabel);
    } else {
      for (let g = 0; g <= 4; g += 1) {
        const u = g / 4;
        const [x0, y0] = project(u, -0.35, 0);
        const [x1, y1] = project(u, 4.45, 0);
        svg.appendChild(el('line', { x1: x0, y1: y0, x2: x1, y2: y1, stroke: pal.grid, 'stroke-width': 1 }));
      }
      for (let r = 0; r < channels.length; r += 1) {
        const [x0, y0] = project(0, r, 0);
        const [x1, y1] = project(1, r, 0);
        svg.appendChild(el('line', { x1: x0, y1: y0, x2: x1, y2: y1, stroke: pal.grid, 'stroke-width': 1 }));
      }
    }

    // Draw back-to-front
    channels.forEach((ch, rowIdx) => {
      const group = el('g', {
        'data-channel-id': ch.id,
        opacity: hoveredId && hoveredId !== ch.id ? '0.35' : '1',
        style: 'cursor: pointer; transition: opacity 150ms ease;',
      });

      const maxSpend = ch.avg_weekly_spend * 2.0;
      const curSpend = Math.max(0, Math.min(simSpend[ch.id] ?? ch.avg_weekly_spend, maxSpend));
      const optSpend = Math.max(0, Math.min(ch.optimal_weekly_spend, maxSpend));
      const curU = maxSpend > 0 ? curSpend / maxSpend : 0;
      const optU = maxSpend > 0 ? optSpend / maxSpend : 0;
      const curH = hillResponse(curSpend, ch.params) / maxRev;
      const optH = hillResponse(optSpend, ch.params) / maxRev;
      const curMroi = marginalRoi(curSpend, ch.params);
      const cls = classifyMroi(curMroi);
      const strokeAccent = toneColor(cls.tone, pal);

      if (viewMode === 'top') {
        // Horizontal spend efficiency track
        const [lx, ly] = project(0, rowIdx, 0);
        const [rx] = project(1, rowIdx, 0);
        group.appendChild(
          el('line', {
            x1: lx, y1: ly, x2: rx, y2: ly,
            stroke: pal.hillStroke, 'stroke-width': 14, 'stroke-linecap': 'round',
          })
        );
        // Active fill bar
        const [cx] = project(curU, rowIdx, 0);
        group.appendChild(
          el('line', {
            x1: lx, y1: ly, x2: cx, y2: ly,
            stroke: strokeAccent, 'stroke-width': 6, 'stroke-linecap': 'round', opacity: '0.8',
          })
        );
        // Label on left
        const lbl = el('text', {
          x: lx - 14, y: ly + 4, fill: pal.text, 'font-size': 11.5,
          'font-weight': 600, 'font-family': 'Plus Jakarta Sans, sans-serif', 'text-anchor': 'end',
        });
        lbl.textContent = ch.label;
        group.appendChild(lbl);

        // Shift arc
        const [ox] = project(optU, rowIdx, 0);
        group.appendChild(
          el('path', {
            d: `M ${cx} ${ly} Q ${(cx + ox) / 2} ${ly - 20} ${ox} ${ly}`,
            fill: 'none', stroke: pal.emerald, 'stroke-width': 1.5, 'stroke-dasharray': '3 3',
          })
        );
        // Recommended target ring
        group.appendChild(
          el('circle', {
            cx: ox, cy: ly, r: 6.5, fill: pal.bg, stroke: pal.emerald, 'stroke-width': 2.2,
          })
        );
        // Current / simulated Gold dot
        group.appendChild(
          el('circle', {
            cx, cy: ly, r: 6, fill: pal.gold, stroke: pal.bg, 'stroke-width': 1.5,
          })
        );
      } else {
        // Isometric sculpted ribbon
        const ridgePts = [];
        for (let i = 0; i <= SAMPLES; i += 1) {
          const u = i / SAMPLES;
          const sp = u * maxSpend;
          const h = hillResponse(sp, ch.params) / maxRev;
          ridgePts.push({ u, h, pt: project(u, rowIdx, h), base: project(u, rowIdx, 0) });
        }

        // Body polygon
        const polyParts = [
          ...ridgePts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.pt[0].toFixed(1)} ${p.pt[1].toFixed(1)}`),
          ...ridgePts.slice().reverse().map((p) => `L ${p.base[0].toFixed(1)} ${p.base[1].toFixed(1)}`),
          'Z',
        ];
        group.appendChild(
          el('path', {
            d: polyParts.join(' '),
            fill: pal.hillSide,
            stroke: pal.hillStroke,
            'stroke-width': 1,
          })
        );

        // Ridge contour colored by current channel status
        for (let i = 0; i < SAMPLES; i += 1) {
          const p0 = ridgePts[i];
          const p1 = ridgePts[i + 1];
          const segMroi = marginalRoi(Math.max(p0.u * maxSpend, ch.avg_weekly_spend * 0.05), ch.params);
          const segTone = classifyMroi(segMroi).tone;
          group.appendChild(
            el('line', {
              x1: p0.pt[0].toFixed(1),
              y1: p0.pt[1].toFixed(1),
              x2: p1.pt[0].toFixed(1),
              y2: p1.pt[1].toFixed(1),
              stroke: toneColor(segTone, pal),
              'stroke-width': 2.6,
              'stroke-linecap': 'round',
            })
          );
        }

        // Channel label on left base
        const [lx, ly] = project(0, rowIdx, 0);
        const lbl = el('text', {
          x: lx - 10, y: ly + 4, fill: pal.text, 'font-size': 11,
          'font-weight': 600, 'font-family': 'Plus Jakarta Sans, sans-serif', 'text-anchor': 'end',
        });
        lbl.textContent = ch.label;
        group.appendChild(lbl);

        // Shift arc from Gold to Green target
        const [cx, cy] = project(curU, rowIdx, curH);
        const [cbx, cby] = project(curU, rowIdx, 0);
        const [ox, oy] = project(optU, rowIdx, optH);
        const [obx, oby] = project(optU, rowIdx, 0);

        // Hairline pins
        group.appendChild(el('line', { x1: cbx, y1: cby, x2: cx, y2: cy, stroke: pal.pin, 'stroke-width': 1 }));
        group.appendChild(el('line', { x1: obx, y1: oby, x2: ox, y2: oy, stroke: pal.emerald, 'stroke-width': 1, opacity: '0.5' }));

        // Dotted arc
        const midX = (cx + ox) / 2;
        const midY = Math.min(cy, oy) - 24;
        group.appendChild(
          el('path', {
            d: `M ${cx.toFixed(1)} ${cy.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${ox.toFixed(1)} ${oy.toFixed(1)}`,
            fill: 'none', stroke: pal.emerald, 'stroke-width': 1.5, 'stroke-dasharray': '3 3',
          })
        );

        // Green recommended ring
        group.appendChild(
          el('circle', {
            cx: ox, cy: oy, r: 6.2, fill: pal.bg, stroke: pal.emerald, 'stroke-width': 2.3,
          })
        );
        // Gold current/simulated dot
        group.appendChild(
          el('circle', {
            cx, cy, r: 5.5, fill: pal.gold, stroke: pal.bg, 'stroke-width': 1.6,
          })
        );
      }

      // Hover interactions
      group.addEventListener('pointerenter', () => {
        hoveredId = ch.id;
        render();
        onHoverChange?.(ch.id, simSpend[ch.id] ?? ch.avg_weekly_spend);
      });
      group.addEventListener('pointerleave', () => {
        hoveredId = null;
        render();
        onHoverChange?.(null, 0);
      });

      svg.appendChild(group);
    });
  }

  render();

  return {
    mode: '2d',
    updateSimulatedSpend(nextMap) {
      simSpend = { ...nextMap };
      render();
    },
    setTheme(nextTheme) {
      currentTheme = nextTheme;
      render();
    },
    setView(mode) {
      viewMode = mode === 'top' ? 'top' : 'all';
      render();
    },
    resize() {
      // SVG viewBox scales responsively automatically
    },
    dispose() {
      svg.remove();
    },
  };
}
