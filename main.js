// Entry orchestrator for 《万物脆脆壳 · Crispy Shell ASMR Lab》 (Public Web & itch.io release).
// Launches directly into the full 26-dish ASMR tasting lab with responsive mobile full-screen
// and centered desktop/iframe 9:16 studio framing, localStorage persistence, and iOS/WeChat audio unlock.

import { createAudioEngine } from './game/audio.js';
import { createLabEngine } from './game/engine.js';
import { pointerToCanvasUV } from './pointer-coordinates.js';
import { DESIGN_H, DESIGN_W, resolveSafeRegions } from './safe-layout.js';
import { createDetailScene } from './scenes/detail.js';
import { createLocalStore } from './storage.js';

const stage = document.getElementById('stage') || document.body;
const canvas = document.getElementById('game') || document.createElement('canvas');
const safeProbe = document.getElementById('safe-probe');
const ctx = canvas.getContext('2d', { alpha: false });
if (!ctx) throw new Error('2D rendering context unavailable');

const audio = createAudioEngine();
audio.preloadCore();

const store = createLocalStore();
store.start(() => {
  audio.setMuted(Boolean(store.state.muted));
});

const engine = createLabEngine(audio, store);
const scene = createDetailScene(engine, audio, store);

let visible = !document.hidden;
let frameId = null;
let lastTime = performance.now();
let dpr = 1;
let scale = 1;
let ox = 0;
let oy = 0;
let layoutKey = '';

const app = {
  canvas,
  regions: resolveSafeRegions(DESIGN_W, DESIGN_H, null, (x, y) => ({ x, y })),
  box: null,
  centeredBand(yTop, yBottom, gap) {
    return app.regions.centeredBand(yTop, yBottom, gap);
  },
  isPointInteractive(point, margin) {
    return app.regions.isPointInteractive(point, margin);
  },
  placeCenteredHitbox(opts) {
    return app.regions.placeCenteredHitbox(opts);
  },
};
app.box = app.regions.box;

function readSafeInsets() {
  if (!safeProbe) return { top: 0, right: 0, bottom: 0, left: 0 };
  const cs = window.getComputedStyle(safeProbe);
  return {
    top: parseFloat(cs.paddingTop) || 0,
    right: parseFloat(cs.paddingRight) || 0,
    bottom: parseFloat(cs.paddingBottom) || 0,
    left: parseFloat(cs.paddingLeft) || 0,
  };
}

function toDesign(cssX, cssY) {
  return {
    x: (cssX * dpr - ox) / scale,
    y: (cssY * dpr - oy) / scale,
  };
}

function pointerToDesign(event) {
  const uv = pointerToCanvasUV(event, canvas);
  if (!uv) return null;
  return {
    x: (uv.x * canvas.width - ox) / scale,
    y: (uv.y * canvas.height - oy) / scale,
  };
}

function relayout(force) {
  const rect = stage.getBoundingClientRect();
  const cssW = Math.max(1, Math.round(rect.width || window.innerWidth || 390));
  const cssH = Math.max(1, Math.round(rect.height || window.innerHeight || 844));
  dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const nextW = Math.max(1, Math.round(cssW * dpr));
  const nextH = Math.max(1, Math.round(cssH * dpr));

  // Only apply OS viewport safe-area insets when the stage fills the viewport (mobile full-screen).
  const isFullBleed = cssW >= (window.innerWidth || cssW) - 8 && cssH >= (window.innerHeight || cssH) - 8;
  const insets = isFullBleed ? readSafeInsets() : { top: 0, right: 0, bottom: 0, left: 0 };
  const nextKey = `${nextW}x${nextH}@${dpr}:${insets.top},${insets.right},${insets.bottom},${insets.left}`;

  if (!force && nextKey === layoutKey) return;
  layoutKey = nextKey;

  if (canvas.width !== nextW) canvas.width = nextW;
  if (canvas.height !== nextH) canvas.height = nextH;

  scale = Math.min(canvas.width / DESIGN_W, canvas.height / DESIGN_H);
  ox = (canvas.width - DESIGN_W * scale) * 0.5;
  oy = (canvas.height - DESIGN_H * scale) * 0.5;

  const snapshot = {
    safeArea: {
      left: insets.left,
      top: insets.top,
      right: Math.max(insets.left + 1, cssW - insets.right),
      bottom: Math.max(insets.top + 1, cssH - insets.bottom),
    },
    avoidAreas: [],
  };

  app.regions = resolveSafeRegions(DESIGN_W, DESIGN_H, snapshot, toDesign);
  app.box = app.regions.box;

  if (typeof scene.onLayout === 'function') {
    scene.onLayout();
  }
}

function stopLoop() {
  if (frameId !== null) {
    cancelAnimationFrame(frameId);
    frameId = null;
  }
}

function ensureLoop() {
  if (!visible || frameId !== null) return;
  lastTime = performance.now();
  frameId = requestAnimationFrame(tick);
}

function drawFrame() {
  engine.renderBackground(ctx, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, ox, oy);
  scene.render(ctx);
}

function tick(now) {
  frameId = null;
  if (!visible) return;
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  scene.update(dt);
  drawFrame();

  if (visible && frameId === null) {
    frameId = requestAnimationFrame(tick);
  }
}

// Unified pointer events strictly using clientX/Y -> design coordinates
['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach((type) => {
  canvas.addEventListener(type, (event) => {
    if (!visible) return;
    if (type === 'pointerdown' || type === 'pointerup') audio.unlock();
    if (type === 'pointerdown' && canvas.setPointerCapture && event.pointerId !== undefined) {
      try { canvas.setPointerCapture(event.pointerId); } catch (_err) {}
    }
    const pt = pointerToDesign(event);
    if (!pt) return;
    scene.onPointer(type, pt, event);
    if (type === 'pointerdown' && engine.state.stage === 2) {
      canvas.classList.add('dragging');
    } else if (type === 'pointerup' || type === 'pointercancel') {
      canvas.classList.remove('dragging');
    }
  });
});

// Extra iOS Safari & WeChat WebView first-gesture audio unlock hooks
const unlockOnce = () => audio.unlock();
window.addEventListener('touchstart', unlockOnce, { passive: true });
window.addEventListener('touchend', unlockOnce, { passive: true });
document.addEventListener('WeixinJSBridgeReady', unlockOnce, false);

// Responsive relayout for window resize, mobile address-bar changes, and container scaling
const handleResize = () => {
  relayout(false);
  drawFrame();
};
window.addEventListener('resize', handleResize);
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', handleResize);
}
if (typeof ResizeObserver === 'function') {
  const ro = new ResizeObserver(() => handleResize());
  ro.observe(stage);
}

// Pause audio & animation cleanly when tab is hidden
document.addEventListener('visibilitychange', () => {
  visible = !document.hidden;
  audio.setPaused(!visible);
  if (!visible) {
    scene.cancel();
    stopLoop();
  } else {
    relayout(true);
    drawFrame();
    ensureLoop();
  }
});

window.addEventListener('pagehide', () => {
  scene.cancel();
  audio.stopAll();
  stopLoop();
});

// Boot directly into the full 26-dish ASMR tasting lab
relayout(true);
scene.mount(app);
relayout(true);
drawFrame();
ensureLoop();
