/**
 * Page 1 — Editorial Cover Controller (Jakarta Property ROI Observatory)
 * Mengelola 3 slide foto gedung Jakarta, transisi mist hangat, rail orbital kanan,
 * pencarian autocomplete (267 kelurahan & 109 stasiun), dan perpindahan mulus
 * ke Page 2 Dashboard. Pause otomatis saat dashboard aktif agar 0% overhead.
 */

const LAYER_OPTIONS = [
  { key: 'njop', label: 'Nilai tanah (NJOP)', desc: 'Pajak bumi 2026 per m²' },
  { key: 'klaster', label: 'Klaster wilayah', desc: 'K-Means 4 profil kota' },
  { key: 'lisa', label: 'Pola spasial (LISA)', desc: 'Moran lokal & tetangga' },
  { key: 'transit', label: 'Akses transit', desc: 'Rel MRT/LRT/KRL & TJ' },
  { key: 'amenities', label: 'Fasilitas publik', desc: 'RS, mal, kampus, sekolah' },
  { key: 'banjir', label: 'Banjir tercatat', desc: '12 bulan kejadian resmi' },
  { key: 'tinggi', label: 'Ketinggian', desc: 'Elevasi DEM (mdpl)' },
  { key: 'hijau', label: 'Ruang hijau', desc: 'Taman & hutan kota OSM' },
];

const TAB_OPTIONS = [
  { key: 'wilayah', label: 'Peta Interaktif', desc: 'Choropleth 267 kelurahan' },
  { key: 'kalkulator', label: 'Kalkulator ROI', desc: 'Monte Carlo & perbandingan aset' },
  { key: 'data', label: 'Sumber & Data', desc: 'Metodologi, Moran & impor CSV' },
];

const SLIDE_COPY = [
  {
    eyebrow: 'SCBD · JAKARTA SELATAN',
    title: ['JAKARTA', 'PROPERTY ROI'],
    thumb: 0,
    h: '267 Kelurahan',
    p: 'Peta nilai tanah NJOP 2026, akses transit, dan catatan banjir seluruh DKI Jakarta.',
    pos: 'center 52%',
  },
  {
    eyebrow: 'KUNINGAN · JAKARTA SELATAN',
    title: ['PETA NILAI', 'TANAH'],
    thumb: 1,
    h: 'Pola Spasial',
    p: 'Autokorelasi Moran’s I, LISA, dan klaster wilayah lintas lima kota administrasi.',
    pos: 'center 48%',
  },
  {
    eyebrow: 'DUKUH ATAS · JAKARTA PUSAT',
    title: ['ANALISIS ROI', 'REALISTIS'],
    thumb: 2,
    h: 'Simulasi ROI',
    p: 'Monte Carlo 2.000 iterasi, biaya pajak DKI, dan pembanding deposito hingga IHSG.',
    pos: 'center 48%',
  },
];

const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2);

export function createCoverController({
  rootEl,
  coverMediaItems = [],
  onEnterDashboard,
}) {
  if (!rootEl) return null;

  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const heroEl = rootEl.querySelector('#cover-hero');
  const slidesWrap = rootEl.querySelector('#cover-slides');
  const mistEl = rootEl.querySelector('#cover-mist');
  const railEl = rootEl.querySelector('#cover-rail');
  const r1El = rootEl.querySelector('#cover-r1');
  const r2El = rootEl.querySelector('#cover-r2');
  const connEl = rootEl.querySelector('#cover-conn');
  const capEl = rootEl.querySelector('#cover-cap');
  const creditEl = rootEl.querySelector('#cover-credit');

  const locInput = rootEl.querySelector('#cover-kel-search');
  const locList = rootEl.querySelector('#cover-kel-listbox');
  const layerBtn = rootEl.querySelector('#cover-layer-btn');
  const layerValEl = rootEl.querySelector('#cover-layer-val');
  const layerPop = rootEl.querySelector('#cover-layer-pop');
  const tabBtn = rootEl.querySelector('#cover-tab-btn');
  const tabValEl = rootEl.querySelector('#cover-tab-val');
  const tabPop = rootEl.querySelector('#cover-tab-pop');
  const goBtn = rootEl.querySelector('#cover-go');

  let mediaItems = coverMediaItems.length
    ? coverMediaItems
    : [
        { id: 'sudirman', path: 'assets/cover/jakarta-sudirman.webp', thumb: 'assets/cover/thumb-sudirman.webp' },
        { id: 'night-2', path: 'assets/cover/jakarta-night-2.webp', thumb: 'assets/cover/thumb-night-2.webp' },
        { id: 'night-3', path: 'assets/cover/jakarta-night-3.webp', thumb: 'assets/cover/thumb-night-3.webp' },
      ];

  let kelurahanList = [];
  let stationList = [];
  let selectedKel = null;
  let selectedStation = null;
  let selectedMetric = 'njop';
  let selectedTab = 'wilayah';

  let cur = 0;
  let busy = false;
  let paused = true;
  let timer = null;
  let kbRaf = null;
  let px = 0;
  let py = 0;
  let searchMatches = [];
  let searchIdx = -1;

  // Build slides
  slidesWrap.innerHTML = '';
  const slideEls = SLIDE_COPY.map((copy, i) => {
    const media = mediaItems[i] || mediaItems[0];
    const div = document.createElement('div');
    div.className = 'cover-slide';
    div.dataset.i = String(i);
    const wordsHtml = copy.title
      .map((line) => line.split(' ').map((w) => `<span class="cw"><span>${w}</span></span>`).join(' '))
      .join('<br>');
    div.innerHTML = `
      <div class="cover-ph" style="background-image:url('${media.path}');background-position:${copy.pos}"></div>
      <div class="cover-tint"></div>
      <div class="cover-eyebrow">${copy.eyebrow}</div>
      <div class="cover-ttl">${wordsHtml}</div>`;
    div.style.zIndex = i === 0 ? '2' : '0';
    div.style.visibility = i === 0 ? 'visible' : 'hidden';
    slidesWrap.appendChild(div);
    return div;
  });

  // Build orbital thumbs (order matches SLIDE_COPY thumb mapping)
  const thumbBtns = mediaItems.slice(0, 3).map((media, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cover-thumb';
    btn.dataset.i = String(i);
    btn.setAttribute('aria-label', `Tampilkan slide ${media.judul || media.id}`);
    btn.style.backgroundImage = `url('${media.thumb || media.path}')`;
    btn.addEventListener('click', () => {
      const targetSlide = SLIDE_COPY.findIndex((s) => s.thumb === i);
      if (targetSlide >= 0) go(targetSlide);
    });
    railEl.appendChild(btn);
    return btn;
  });

  function updateCredit(i) {
    if (!creditEl) return;
    const m = mediaItems[i] || mediaItems[0];
    if (!m) return;
    creditEl.innerHTML = `Foto: ${m.pembuat} · <a href="${m.sumber_url}" target="_blank" rel="noopener noreferrer">${m.lisensi}</a>`;
  }

  function layoutRail(active, instant = false) {
    if (window.innerWidth < 640) return;
    const W = window.innerWidth;
    const H = Math.max(window.innerHeight, 620);
    const B = Math.max(92, Math.min(W * 0.106, 174));
    const S = Math.max(44, Math.min(W * 0.052, 86));
    const gap = Math.max(8, W * 0.009);
    const cx = W * 0.87;
    let y = 84 + H * 0.06;
    const ti = SLIDE_COPY[active].thumb;
    let activeCy = y + B / 2;

    thumbBtns.forEach((t, i) => {
      const d = i === ti ? B : S;
      if (instant) t.style.transition = 'none';
      t.style.width = `${d}px`;
      t.style.height = `${d}px`;
      t.style.left = `${cx - d / 2}px`;
      t.style.top = `${y}px`;
      t.classList.toggle('on', i === ti);
      if (i === ti) activeCy = y + d / 2;
      y += d + gap;
      if (instant) {
        void t.offsetWidth;
        t.style.transition = '';
      }
    });

    [
      [r1El, B * 0.5 + W * 0.045],
      [r2El, B * 0.5 + W * 0.098],
    ].forEach(([el, rad]) => {
      if (!el) return;
      el.style.width = `${2 * rad}px`;
      el.style.height = `${2 * rad}px`;
      el.style.left = `${cx - rad}px`;
      el.style.top = `${activeCy - rad}px`;
    });

    const L = Math.max(36, W * 0.044);
    if (connEl) {
      connEl.style.width = `${L}px`;
      connEl.style.left = `${cx - B / 2 - L - W * 0.008}px`;
      connEl.style.top = `${activeCy - 1.25}px`;
    }
    if (capEl) {
      const bh = Math.max(76, W * 0.06);
      capEl.querySelector('.cover-bar').style.height = `${bh}px`;
      capEl.style.right = `${W - (cx - B / 2 - L - W * 0.008) + Math.max(14, W * 0.012)}px`;
      capEl.style.top = `${activeCy - bh * 0.44}px`;
    }
  }

  function setCaption(i, delayMs = 520) {
    if (!capEl) return;
    capEl.classList.remove('show');
    capEl.querySelector('.cover-bar').style.transform = 'scaleY(0)';
    if (connEl) connEl.style.transform = 'scaleX(0)';
    setTimeout(() => {
      if (paused) return;
      capEl.querySelector('h3').textContent = SLIDE_COPY[i].h;
      capEl.querySelector('p').textContent = SLIDE_COPY[i].p;
      if (connEl) connEl.style.transform = 'scaleX(1)';
      capEl.querySelector('.cover-bar').style.transform = 'scaleY(1)';
      setTimeout(() => {
        if (!paused) capEl.classList.add('show');
      }, 140);
    }, reduceMotion ? 0 : delayMs);
  }

  function applyMask(el, p) {
    const a = (p * 135 - 35).toFixed(2);
    const b = (p * 135).toFixed(2);
    const m = `linear-gradient(to left, #000 ${a}%, rgba(0,0,0,0.6) ${((+a + +b) / 2).toFixed(2)}%, transparent ${b}%)`;
    el.style.webkitMaskImage = m;
    el.style.maskImage = m;
  }

  function stopKb() {
    if (kbRaf) {
      cancelAnimationFrame(kbRaf);
      kbRaf = null;
    }
  }

  function startKb() {
    stopKb();
    if (paused || reduceMotion) return;
    const ph = slideEls[cur].querySelector('.cover-ph');
    const t0 = performance.now();
    const mySlide = cur;
    const tick = () => {
      if (paused || cur !== mySlide || busy) {
        kbRaf = null;
        return;
      }
      const sec = (performance.now() - t0) / 1000;
      const sc = 1.04 + Math.min(sec, 12) * 0.0032;
      ph.style.transform = `translate3d(${(px * -0.55).toFixed(2)}%, ${(py * -0.45).toFixed(2)}%, 0) scale3d(${sc.toFixed(4)}, ${sc.toFixed(4)}, 1)`;
      kbRaf = requestAnimationFrame(tick);
    };
    kbRaf = requestAnimationFrame(tick);
  }

  function scheduleNext() {
    clearTimeout(timer);
    if (paused || reduceMotion) return;
    timer = setTimeout(() => go((cur + 1) % SLIDE_COPY.length), 5600);
  }

  function go(nextIdx) {
    if (busy || paused || nextIdx === cur) return;
    busy = true;
    clearTimeout(timer);
    stopKb();

    const A = slideEls[cur];
    const B = slideEls[nextIdx];
    B.style.visibility = 'visible';
    B.style.zIndex = '3';
    A.style.zIndex = '2';
    slideEls.forEach((s, i) => {
      if (i !== cur && i !== nextIdx) {
        s.style.visibility = 'hidden';
        s.style.zIndex = '0';
      }
    });
    B.querySelectorAll('.cw > span').forEach((s) => {
      s.style.transition = 'none';
      s.style.transform = 'none';
    });

    layoutRail(nextIdx);
    updateCredit(nextIdx);
    setCaption(nextIdx, reduceMotion ? 0 : 480);

    if (reduceMotion) {
      B.style.webkitMaskImage = 'none';
      B.style.maskImage = 'none';
      A.style.visibility = 'hidden';
      A.style.zIndex = '0';
      B.style.zIndex = '2';
      cur = nextIdx;
      busy = false;
      return;
    }

    applyMask(B, 0);
    const pa = A.querySelector('.cover-ph');
    const pb = B.querySelector('.cover-ph');
    const t0 = performance.now();
    const dur = 1150;

    const frame = () => {
      if (paused) {
        busy = false;
        return;
      }
      const t = Math.min(1, (performance.now() - t0) / dur);
      const e = easeInOutCubic(t);
      applyMask(B, e);
      pb.style.transform = `translate3d(${((1 - e) * 1.8).toFixed(2)}%, 0, 0) scale3d(${(1.11 - 0.07 * e).toFixed(4)}, ${(1.11 - 0.07 * e).toFixed(4)}, 1)`;
      pa.style.transform = `translate3d(${(-e * 1.8).toFixed(2)}%, 0, 0) scale3d(${(1.04 + 0.045 * e).toFixed(4)}, ${(1.04 + 0.045 * e).toFixed(4)}, 1)`;
      if (mistEl) {
        const edge = 100 - (e * 135 - 17.5);
        mistEl.style.transform = `translate3d(${edge.toFixed(2)}vw, 0, 0)`;
        mistEl.style.opacity = (Math.sin(Math.PI * t) * 0.92).toFixed(3);
      }
      if (t < 1) {
        requestAnimationFrame(frame);
      } else {
        B.style.webkitMaskImage = 'none';
        B.style.maskImage = 'none';
        A.style.visibility = 'hidden';
        A.style.zIndex = '0';
        B.style.zIndex = '2';
        if (mistEl) mistEl.style.opacity = '0';
        cur = nextIdx;
        busy = false;
        startKb();
        scheduleNext();
      }
    };
    requestAnimationFrame(frame);
  }

  // ---------- Entry bar popovers & autocomplete ----------
  function closeAllPops() {
    if (locList) locList.hidden = true;
    if (layerPop) layerPop.hidden = true;
    if (tabPop) tabPop.hidden = true;
    locInput?.setAttribute('aria-expanded', 'false');
    layerBtn?.setAttribute('aria-expanded', 'false');
    tabBtn?.setAttribute('aria-expanded', 'false');
    layerBtn?.classList.remove('is-open');
    tabBtn?.classList.remove('is-open');
  }

  function renderLayerPop() {
    if (!layerPop) return;
    layerPop.innerHTML = LAYER_OPTIONS.map((opt) => `
      <button type="button" class="cover-pop-item${opt.key === selectedMetric ? ' is-active' : ''}" data-layer="${opt.key}">
        <strong>${opt.label}</strong>
        <small>${opt.desc}</small>
      </button>`).join('');
    layerPop.querySelectorAll('[data-layer]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        selectedMetric = b.dataset.layer;
        if (layerValEl) layerValEl.textContent = LAYER_OPTIONS.find((x) => x.key === selectedMetric)?.label || selectedMetric;
        renderLayerPop();
        closeAllPops();
      });
    });
  }

  function renderTabPop() {
    if (!tabPop) return;
    tabPop.innerHTML = TAB_OPTIONS.map((opt) => `
      <button type="button" class="cover-pop-item${opt.key === selectedTab ? ' is-active' : ''}" data-dest-tab="${opt.key}">
        <strong>${opt.label}</strong>
        <small>${opt.desc}</small>
      </button>`).join('');
    tabPop.querySelectorAll('[data-dest-tab]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        selectedTab = b.dataset.destTab;
        if (tabValEl) tabValEl.textContent = TAB_OPTIONS.find((x) => x.key === selectedTab)?.label || selectedTab;
        renderTabPop();
        closeAllPops();
      });
    });
  }

  function renderLocMatches(query) {
    if (!locList) return;
    const q = String(query || '').trim().toLowerCase();
    const stHits = q.length >= 2
      ? stationList.filter((s) => s.n.toLowerCase().includes(q) || s.m.toLowerCase().includes(q)).slice(0, 3).map((s) => ({ kind: 'station', data: s }))
      : [];
    const kelHits = kelurahanList
      .filter((k) => !q || k.nama_kel.toLowerCase().includes(q) || k.nama_kec.toLowerCase().includes(q) || k.nama_kota.toLowerCase().includes(q))
      .slice(0, stHits.length ? 6 : 8)
      .map((k) => ({ kind: 'kel', data: k }));
    searchMatches = [...stHits, ...kelHits];
    searchIdx = searchMatches.length ? 0 : -1;

    if (!searchMatches.length) {
      locList.innerHTML = '<div class="cover-pop-item"><small>Kelurahan atau stasiun tidak ditemukan</small></div>';
    } else {
      locList.innerHTML = searchMatches.map((entry, idx) => {
        if (entry.kind === 'station') {
          return `<button type="button" class="cover-pop-item" role="option" data-loc-idx="${idx}" aria-selected="${idx === 0}">
            <div class="cover-pop-opt-row"><strong>${entry.data.n}</strong><span class="cover-pop-tag">${entry.data.m}</span></div>
            <small>Stasiun rel · radius 1,5 km</small>
          </button>`;
        }
        const k = entry.data;
        return `<button type="button" class="cover-pop-item" role="option" data-loc-idx="${idx}" aria-selected="${idx === 0}">
          <strong>${k.nama_kel}</strong>
          <small>${k.nama_kec} · ${k.nama_kota}</small>
        </button>`;
      }).join('');
      locList.querySelectorAll('[data-loc-idx]').forEach((b) => {
        b.addEventListener('mousedown', (e) => {
          e.preventDefault();
          pickSearchEntry(searchMatches[Number(b.dataset.locIdx)]);
        });
      });
    }
    locList.hidden = false;
    locInput?.setAttribute('aria-expanded', 'true');
  }

  function pickSearchEntry(entry) {
    if (!entry) return;
    if (entry.kind === 'station') {
      selectedStation = entry.data;
      selectedKel = null;
      if (locInput) locInput.value = `${entry.data.m} ${entry.data.n}`;
    } else {
      selectedKel = entry.data;
      selectedStation = null;
      if (locInput) locInput.value = entry.data.nama_kel;
    }
    closeAllPops();
  }

  function launchDashboard(overrides = {}) {
    closeAllPops();
    const payload = {
      tab: overrides.tab || selectedTab,
      metric: overrides.metric || selectedMetric,
      kodeKel: overrides.kodeKel !== undefined ? overrides.kodeKel : (selectedKel?.kode_kel || null),
      station: overrides.station !== undefined ? overrides.station : selectedStation,
    };
    onEnterDashboard?.(payload);
  }

  // Event bindings
  layerBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = layerPop.hidden;
    closeAllPops();
    if (willOpen) {
      layerPop.hidden = false;
      layerBtn.setAttribute('aria-expanded', 'true');
      layerBtn.classList.add('is-open');
    }
  });

  tabBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const willOpen = tabPop.hidden;
    closeAllPops();
    if (willOpen) {
      tabPop.hidden = false;
      tabBtn.setAttribute('aria-expanded', 'true');
      tabBtn.classList.add('is-open');
    }
  });

  locInput?.addEventListener('focus', () => {
    if (layerPop) layerPop.hidden = true;
    if (tabPop) tabPop.hidden = true;
    layerBtn?.classList.remove('is-open');
    tabBtn?.classList.remove('is-open');
    renderLocMatches(locInput.value);
  });

  locInput?.addEventListener('input', () => {
    selectedKel = null;
    selectedStation = null;
    renderLocMatches(locInput.value);
  });

  locInput?.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && searchMatches.length) {
      e.preventDefault();
      searchIdx = (searchIdx + 1) % searchMatches.length;
      locList.querySelectorAll('[data-loc-idx]').forEach((b, i) => b.setAttribute('aria-selected', String(i === searchIdx)));
    } else if (e.key === 'ArrowUp' && searchMatches.length) {
      e.preventDefault();
      searchIdx = (searchIdx - 1 + searchMatches.length) % searchMatches.length;
      locList.querySelectorAll('[data-loc-idx]').forEach((b, i) => b.setAttribute('aria-selected', String(i === searchIdx)));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!locList.hidden && searchIdx >= 0 && searchMatches[searchIdx]) {
        pickSearchEntry(searchMatches[searchIdx]);
      } else {
        launchDashboard();
      }
    } else if (e.key === 'Escape') {
      closeAllPops();
    }
  });

  goBtn?.addEventListener('click', () => launchDashboard());

  rootEl.querySelectorAll('[data-cover-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      launchDashboard({ tab: btn.dataset.coverNav, kodeKel: null, station: null });
    });
  });

  rootEl.addEventListener('click', (e) => {
    if (!e.target.closest('.cover-fld')) closeAllPops();
  });

  const onPointerMove = (e) => {
    if (paused) return;
    px = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
    py = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
  };
  const onResize = () => {
    if (!paused) layoutRail(cur, true);
  };
  const onVisibility = () => {
    if (document.hidden) {
      clearTimeout(timer);
      stopKb();
    } else if (!paused) {
      startKb();
      scheduleNext();
    }
  };
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);

  renderLayerPop();
  renderTabPop();
  updateCredit(0);

  return {
    setData(kelurahan = [], stations = []) {
      kelurahanList = kelurahan;
      stationList = stations;
    },
    show() {
      paused = false;
      rootEl.classList.remove('is-leaving');
      rootEl.hidden = false;
      layoutRail(cur, true);
      updateCredit(cur);
      if (heroEl.classList.contains('is-intro')) {
        setTimeout(() => {
          slideEls[0].querySelectorAll('.cw > span').forEach((s, i) => {
            s.style.transition = `transform 1s var(--ease-city) ${i * 0.08}s`;
          });
          heroEl.classList.remove('is-intro');
          setCaption(cur, reduceMotion ? 0 : 420);
          startKb();
          scheduleNext();
        }, reduceMotion ? 0 : 120);
      } else {
        setCaption(cur, 100);
        startKb();
        scheduleNext();
      }
    },
    pause() {
      paused = true;
      clearTimeout(timer);
      stopKb();
      closeAllPops();
    },
    hideAnimated(done) {
      this.pause();
      if (reduceMotion) {
        rootEl.hidden = true;
        done?.();
        return;
      }
      rootEl.classList.add('is-leaving');
      setTimeout(() => {
        rootEl.hidden = true;
        rootEl.classList.remove('is-leaving');
        done?.();
      }, 320);
    },
    destroy() {
      this.pause();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
