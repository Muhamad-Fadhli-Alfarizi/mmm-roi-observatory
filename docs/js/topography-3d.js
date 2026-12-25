/**
 * Signature 3D Centerpiece — Ad Budget Landscape (Procedural Three.js WebGL 2.0)
 * Zero external .glb downloads (< 50 KB procedural BufferGeometry).
 * Automatically falls back to `topography-2d-fallback.js` when WebGL is unavailable,
 * `?fallback2d=1` is passed, or `prefers-reduced-motion: reduce` is enabled.
 */

import { hillResponse, marginalRoi, classifyMroi } from './optimizer.js';
import { createTopography2DFallback } from './topography-2d-fallback.js';

function isWebGLAvailable() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl'))
    );
  } catch {
    return false;
  }
}

function shouldUseFallback() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('fallback2d') === '1') return true;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    return true;
  }
  return !isWebGLAvailable();
}

function themePalette(theme) {
  if (theme === 'light') {
    return {
      bg: 0xeaf3ef,
      fog: 0xeaf3ef,
      floor: 0xe2efe9,
      gridMajor: 0x0b221b,
      gridMinor: 0x94a8a0,
      hillBase: 0xf7fbf9,
      ambient: 0xffffff,
      key: 0xd1fae5,
      rim: 0xd97706,
      gold: 0xb45309,
      emerald: 0x059669,
      balanced: 0x0284c7,
      maxed: 0xe11d48,
      pin: 0x425e55,
      arc: 0x059669,
    };
  }
  return {
    bg: 0x09120f,
    fog: 0x09120f,
    floor: 0x070f0c,
    gridMajor: 0x34d399,
    gridMinor: 0x1e382e,
    hillBase: 0x13261f,
    ambient: 0x7da394,
    key: 0xd1fae5,
    rim: 0xf59e0b,
    gold: 0xf59e0b,
    emerald: 0x34d399,
    balanced: 0x38bdf8,
    maxed: 0xfb7185,
    pin: 0x8ea99f,
    arc: 0x34d399,
  };
}

function toneHex(tone, pal) {
  if (tone === 'grow') return pal.emerald;
  if (tone === 'balanced') return pal.balanced;
  return pal.maxed;
}

export async function createAdBudgetLandscape(options) {
  const { viewport, badgeEl } = options;

  if (shouldUseFallback()) {
    return createTopography2DFallback(options);
  }

  let THREE;
  let OrbitControls;
  try {
    THREE = await import('three');
    const controlsMod = await import('three/addons/controls/OrbitControls.js');
    OrbitControls = controlsMod.OrbitControls;
  } catch (err) {
    console.warn('Three.js load failed; activating 2D SVG fallback.', err);
    return createTopography2DFallback(options);
  }

  try {
    return buildThreeScene(THREE, OrbitControls, options);
  } catch (err) {
    console.warn('WebGL init failed; activating 2D SVG fallback.', err);
    return createTopography2DFallback(options);
  }
}

function buildThreeScene(THREE, OrbitControls, options) {
  const {
    viewport,
    channels,
    initialSpend,
    theme = 'dark',
    onHoverChange,
    badgeEl,
  } = options;

  if (badgeEl) badgeEl.textContent = '3D Live';

  let currentTheme = theme;
  let pal = themePalette(currentTheme);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  viewport.querySelectorAll('.stage-render-node').forEach((n) => n.remove());
  renderer.domElement.classList.add('stage-render-node');
  viewport.insertBefore(renderer.domElement, viewport.firstChild);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(pal.bg);
  scene.fog = new THREE.FogExp2(pal.fog, 0.046);

  const camera = new THREE.PerspectiveCamera(36, 1.5, 0.1, 80);
  const DEFAULT_CAM_POS = new THREE.Vector3(-4.2, 5.2, 9.8);
  const DEFAULT_TARGET = new THREE.Vector3(0.15, 0.75, 0);
  const TOP_CAM_POS = new THREE.Vector3(0.0, 12.2, 0.01);
  camera.position.copy(DEFAULT_CAM_POS);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.minPolarAngle = 0.02;
  controls.maxPolarAngle = 1.32;
  controls.minDistance = 5.5;
  controls.maxDistance = 17.5;
  controls.target.copy(DEFAULT_TARGET);
  controls.update();

  // Lighting
  const hemi = new THREE.HemisphereLight(pal.ambient, pal.floor, 0.9);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight(pal.key, 1.1);
  keyLight.position.set(-5, 9, 7);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(pal.rim, 0.65);
  rimLight.position.set(7, 4, -5);
  scene.add(rimLight);

  // Calm matte floor + subtle grid
  const floorGeo = new THREE.PlaneGeometry(34, 34);
  const floorMat = new THREE.MeshStandardMaterial({
    color: pal.floor,
    roughness: 0.92,
    metalness: 0.05,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.02;
  scene.add(floor);

  const grid = new THREE.GridHelper(16, 16, pal.gridMajor, pal.gridMinor);
  grid.position.y = 0.0;
  if (Array.isArray(grid.material)) {
    grid.material.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.16;
    });
  } else {
    grid.material.transparent = true;
    grid.material.opacity = 0.16;
  }
  scene.add(grid);

  // Build 5 sculptural channel hills
  const SPAN_X = 8.4;
  const DEPTH_Z = 0.72;
  const ROW_STEP_Z = 1.38;
  const MAX_H = 3.15;
  const SEG_X = 48;

  const maxRev = Math.max(
    ...channels.map((ch) => hillResponse(ch.avg_weekly_spend * 2.0, ch.params)),
    1
  );

  const channelObjs = [];
  const pickMeshes = [];
  let simSpend = { ...initialSpend };
  const animSpend = { ...initialSpend };

  function buildHillRibbonGeometry(ch, maxSpend) {
    // 2D curved cross-section extruded gently as a rounded architectural ribbon
    const verts = [];
    const indices = [];
    const halfD = DEPTH_Z * 0.5;

    for (let i = 0; i <= SEG_X; i += 1) {
      const u = i / SEG_X;
      const x = -SPAN_X / 2 + u * SPAN_X;
      const y = (hillResponse(u * maxSpend, ch.params) / maxRev) * MAX_H;
      const crown = y;
      // 4 vertices per slice: back-bottom, back-top, front-top, front-bottom
      verts.push(
        x, 0, -halfD,
        x, crown, -halfD * 0.86,
        x, crown, halfD * 0.86,
        x, 0, halfD
      );
    }

    for (let i = 0; i < SEG_X; i += 1) {
      const a = i * 4;
      const b = (i + 1) * 4;
      // back face
      indices.push(a, a + 1, b + 1, a, b + 1, b);
      // top surface
      indices.push(a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
      // front face
      indices.push(a + 2, a + 3, b + 3, a + 2, b + 3, b + 2);
    }
    // caps
    indices.push(0, 3, 2, 0, 2, 1);
    const e = SEG_X * 4;
    indices.push(e, e + 1, e + 2, e, e + 2, e + 3);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  function buildRidgeLine(ch, maxSpend, zOffset) {
    const pos = [];
    const colors = [];
    const col = new THREE.Color();
    for (let i = 0; i <= SEG_X; i += 1) {
      const u = i / SEG_X;
      const sp = u * maxSpend;
      const x = -SPAN_X / 2 + u * SPAN_X;
      const y = (hillResponse(sp, ch.params) / maxRev) * MAX_H + 0.025;
      pos.push(x, y, zOffset);
      const segMroi = marginalRoi(Math.max(sp, ch.avg_weekly_spend * 0.06), ch.params);
      col.setHex(toneHex(classifyMroi(segMroi).tone, pal));
      colors.push(col.r, col.g, col.b);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const mat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95 });
    return new THREE.Line(geo, mat);
  }

  function xForSpend(spend, maxSpend) {
    const u = maxSpend > 0 ? Math.max(0, Math.min(spend / maxSpend, 1)) : 0;
    return -SPAN_X / 2 + u * SPAN_X;
  }

  function yForSpend(spend, ch) {
    return (hillResponse(spend, ch.params) / maxRev) * MAX_H;
  }

  channels.forEach((ch, idx) => {
    const group = new THREE.Group();
    const z = (idx - (channels.length - 1) / 2) * ROW_STEP_Z;
    group.position.z = z;

    const maxSpend = ch.avg_weekly_spend * 2.0;

    // Hill body
    const hillGeo = buildHillRibbonGeometry(ch, maxSpend);
    const hillMat = new THREE.MeshStandardMaterial({
      color: pal.hillBase,
      roughness: 0.55,
      metalness: 0.25,
      transparent: true,
      opacity: 1,
    });
    const hillMesh = new THREE.Mesh(hillGeo, hillMat);
    hillMesh.userData.channelId = ch.id;
    group.add(hillMesh);
    pickMeshes.push(hillMesh);

    // Dual ridge contour lines (front and back crown)
    const ridgeFront = buildRidgeLine(ch, maxSpend, DEPTH_Z * 0.43);
    const ridgeBack = buildRidgeLine(ch, maxSpend, -DEPTH_Z * 0.43);
    group.add(ridgeFront, ridgeBack);

    // Recommended Emerald Ring marker
    const optX = xForSpend(ch.optimal_weekly_spend, maxSpend);
    const optY = yForSpend(ch.optimal_weekly_spend, ch);

    const optRingGeo = new THREE.TorusGeometry(0.15, 0.038, 12, 24);
    const optRingMat = new THREE.MeshStandardMaterial({
      color: pal.emerald,
      emissive: pal.emerald,
      emissiveIntensity: 0.45,
      roughness: 0.3,
      transparent: true,
      opacity: 1,
    });
    const optRing = new THREE.Mesh(optRingGeo, optRingMat);
    optRing.position.set(optX, optY + 0.19, 0);
    optRing.rotation.x = Math.PI / 2;
    group.add(optRing);

    const optPinGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(optX, optY, 0),
      new THREE.Vector3(optX, optY + 0.19, 0),
    ]);
    const optPinMat = new THREE.LineBasicMaterial({
      color: pal.emerald,
      transparent: true,
      opacity: 0.55,
    });
    group.add(new THREE.Line(optPinGeo, optPinMat));

    // Current / Simulated Gold Sphere + Hairline Pin
    const goldGeo = new THREE.SphereGeometry(0.135, 20, 20);
    const goldMat = new THREE.MeshStandardMaterial({
      color: pal.gold,
      emissive: pal.gold,
      emissiveIntensity: 0.5,
      roughness: 0.28,
      metalness: 0.35,
      transparent: true,
      opacity: 1,
    });
    const goldDot = new THREE.Mesh(goldGeo, goldMat);

    const curPinGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.2, 0),
    ]);
    const curPinMat = new THREE.LineBasicMaterial({
      color: pal.pin,
      transparent: true,
      opacity: 0.55,
    });
    const curPin = new THREE.Line(curPinGeo, curPinMat);
    group.add(curPin, goldDot);

    // Connecting dotted shift arc (Gold -> Green target)
    const arcGeo = new THREE.BufferGeometry();
    const arcMat = new THREE.LineDashedMaterial({
      color: pal.arc,
      dashSize: 0.14,
      gapSize: 0.1,
      transparent: true,
      opacity: 0.85,
    });
    const arcLine = new THREE.Line(arcGeo, arcMat);
    group.add(arcLine);

    function syncMarkers(spend) {
      const cx = xForSpend(spend, maxSpend);
      const cy = yForSpend(spend, ch);
      goldDot.position.set(cx, cy + 0.2, 0);

      const pArr = curPin.geometry.attributes.position.array;
      pArr[0] = cx; pArr[1] = cy; pArr[2] = 0;
      pArr[3] = cx; pArr[4] = cy + 0.2; pArr[5] = 0;
      curPin.geometry.attributes.position.needsUpdate = true;

      const start = new THREE.Vector3(cx, cy + 0.2, 0);
      const end = new THREE.Vector3(optX, optY + 0.19, 0);
      const mid = start.clone().lerp(end, 0.5);
      mid.y = Math.max(start.y, end.y) + 0.52;
      const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
      arcLine.geometry.dispose();
      arcLine.geometry = new THREE.BufferGeometry().setFromPoints(curve.getPoints(20));
      arcLine.computeLineDistances();
    }

    syncMarkers(initialSpend[ch.id] ?? ch.avg_weekly_spend);
    scene.add(group);

    channelObjs.push({
      id: ch.id,
      ch,
      group,
      hillMat,
      ridgeFront,
      ridgeBack,
      optRingMat,
      optPinMat,
      goldMat,
      curPinMat,
      arcMat,
      syncMarkers,
      maxSpend,
      targetOpacity: 1,
      currentOpacity: 1,
    });
  });

  // Resize handling
  function resize() {
    const rect = viewport.getBoundingClientRect();
    const w = Math.max(Math.floor(rect.width), 10);
    const h = Math.max(Math.floor(rect.height), 10);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  resize();

  const ro = new ResizeObserver(resize);
  ro.observe(viewport);

  // Camera transition state
  let camAnim = null;
  function tweenCamera(pos, target, durMs = 600) {
    camAnim = {
      startTime: performance.now(),
      dur: durMs,
      fromPos: camera.position.clone(),
      toPos: pos.clone(),
      fromTarget: controls.target.clone(),
      toTarget: target.clone(),
    };
  }

  // Idle drift paused on first user interaction
  let userTouched = false;
  controls.addEventListener('start', () => {
    userTouched = true;
    camAnim = null;
  });

  // Hover raycasting
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2(-99, -99);
  let hoveredId = null;

  function onPointerMove(e) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(pickMeshes, false);
    const nextId = hits.length > 0 ? hits[0].object.userData.channelId : null;
    if (nextId !== hoveredId) {
      hoveredId = nextId;
      renderer.domElement.style.cursor = hoveredId ? 'pointer' : 'grab';
      for (const obj of channelObjs) {
        obj.targetOpacity = !hoveredId || obj.id === hoveredId ? 1 : 0.35;
      }
      if (hoveredId) {
        onHoverChange?.(hoveredId, simSpend[hoveredId] ?? 0);
      } else {
        onHoverChange?.(null, 0);
      }
    }
  }

  function onPointerLeave() {
    if (hoveredId) {
      hoveredId = null;
      for (const obj of channelObjs) obj.targetOpacity = 1;
      onHoverChange?.(null, 0);
    }
  }

  renderer.domElement.style.cursor = 'grab';
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerleave', onPointerLeave);

  // Zero-idle-cost loop guards (viewport + tab visibility + parent portfolio iframe visibility)
  let isVisible = true;
  let portfolioVisible = true;
  let rafId = null;
  let disposed = false;
  let lastFrame = performance.now();

  function canAnimate() {
    return !disposed && isVisible && portfolioVisible && !document.hidden;
  }

  function resumeIfAllowed() {
    if (canAnimate() && !rafId) {
      lastFrame = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  function pauseLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  const io = new IntersectionObserver(
    (entries) => {
      isVisible = entries.some((en) => en.isIntersecting && en.intersectionRatio >= 0.08);
      if (isVisible) resumeIfAllowed();
      else pauseLoop();
    },
    { threshold: [0, 0.08, 0.25] }
  );
  io.observe(viewport);

  function onVisChange() {
    if (document.hidden) pauseLoop();
    else resumeIfAllowed();
  }
  document.addEventListener('visibilitychange', onVisChange);

  function onHostMessage(e) {
    const data = e?.data;
    if (data && data.type === 'portfolio-embed-visibility') {
      portfolioVisible = Boolean(data.visible);
      if (portfolioVisible) resumeIfAllowed();
      else pauseLoop();
    }
  }
  window.addEventListener('message', onHostMessage);

  function tick(now) {
    if (!canAnimate()) {
      rafId = null;
      return;
    }
    const dt = Math.min((now - lastFrame) / 1000, 0.05);
    lastFrame = now;

    // Gentle idle drift (~0.06 rad/s) until user interacts
    if (!userTouched && !camAnim) {
      const angle = 0.06 * dt;
      const dx = camera.position.x - controls.target.x;
      const dz = camera.position.z - controls.target.z;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      camera.position.x = controls.target.x + dx * cosA - dz * sinA;
      camera.position.z = controls.target.z + dx * sinA + dz * cosA;
    }

    // Smooth camera preset tween
    if (camAnim) {
      const t = Math.min((now - camAnim.startTime) / camAnim.dur, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      camera.position.lerpVectors(camAnim.fromPos, camAnim.toPos, eased);
      controls.target.lerpVectors(camAnim.fromTarget, camAnim.toTarget, eased);
      if (t >= 1) camAnim = null;
    }

    // Smooth 60fps lerp for Gold marker & hover dimming
    const lerpAlpha = Math.min(dt * 12, 1);
    for (const obj of channelObjs) {
      const targetS = simSpend[obj.id] ?? obj.ch.avg_weekly_spend;
      const curS = animSpend[obj.id] ?? targetS;
      if (Math.abs(targetS - curS) > 0.5) {
        const nextS = curS + (targetS - curS) * lerpAlpha;
        animSpend[obj.id] = nextS;
        obj.syncMarkers(nextS);
      }

      if (Math.abs(obj.targetOpacity - obj.currentOpacity) > 0.005) {
        obj.currentOpacity += (obj.targetOpacity - obj.currentOpacity) * Math.min(dt * 10, 1);
        const op = obj.currentOpacity;
        obj.hillMat.opacity = op;
        obj.ridgeFront.material.opacity = op * 0.95;
        obj.ridgeBack.material.opacity = op * 0.95;
        obj.optRingMat.opacity = op;
        obj.optPinMat.opacity = op * 0.55;
        obj.goldMat.opacity = op;
        obj.curPinMat.opacity = op * 0.55;
        obj.arcMat.opacity = op * 0.85;
      }
    }

    controls.update();
    renderer.render(scene, camera);
    rafId = requestAnimationFrame(tick);
  }

  rafId = requestAnimationFrame(tick);

  return {
    mode: '3d',
    updateSimulatedSpend(nextMap) {
      simSpend = { ...nextMap };
    },
    setTheme(nextTheme) {
      currentTheme = nextTheme;
      pal = themePalette(currentTheme);
      scene.background.setHex(pal.bg);
      scene.fog.color.setHex(pal.fog);
      floorMat.color.setHex(pal.floor);
      hemi.color.setHex(pal.ambient);
      hemi.groundColor.setHex(pal.floor);
      keyLight.color.setHex(pal.key);
      rimLight.color.setHex(pal.rim);

      for (const obj of channelObjs) {
        obj.hillMat.color.setHex(pal.hillBase);
        obj.goldMat.color.setHex(pal.gold);
        obj.goldMat.emissive.setHex(pal.gold);
        obj.optRingMat.color.setHex(pal.emerald);
        obj.optRingMat.emissive.setHex(pal.emerald);
        obj.optPinMat.color.setHex(pal.emerald);
        obj.curPinMat.color.setHex(pal.pin);
        obj.arcMat.color.setHex(pal.arc);

        // Update ridge vertex colors for theme contrast
        [obj.ridgeFront, obj.ridgeBack].forEach((line) => {
          const cAttr = line.geometry.attributes.color;
          const col = new THREE.Color();
          for (let i = 0; i <= SEG_X; i += 1) {
            const u = i / SEG_X;
            const segMroi = marginalRoi(
              Math.max(u * obj.maxSpend, obj.ch.avg_weekly_spend * 0.06),
              obj.ch.params
            );
            col.setHex(toneHex(classifyMroi(segMroi).tone, pal));
            cAttr.setXYZ(i, col.r, col.g, col.b);
          }
          cAttr.needsUpdate = true;
        });
      }
    },
    setView(mode) {
      userTouched = true;
      if (mode === 'top') {
        tweenCamera(TOP_CAM_POS, new THREE.Vector3(0, 0, 0), 600);
      } else {
        tweenCamera(DEFAULT_CAM_POS, DEFAULT_TARGET, 600);
      }
    },
    resize,
    dispose() {
      disposed = true;
      pauseLoop();
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('message', onHostMessage);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
