// Shared ASMR Crispy Lab engine for the 29-dish tasting studio.
// Implements photographic Voronoi clipped-texture shattering, 30ms hit-stop, sweet-spot critical chains,
// 85% dramatic auto-shatter finale, bespoke dish ooze interactions, hidden fillings, 3-spoon challenge, and Stage 3 Tasting Card state.

import { CUTLERY, DISHES, FESTIVE_FORTUNES, gradeForScore } from './config.js';
import { createCutleryActor } from './cutlery.js';
import { createSurface } from './surface.js';
import { drawFilling } from './chef.js';
import { generateShellCells, pointInPolygon } from './voronoi.js';
import { FONT_STACK, INK_PRIMARY, drawFittedText, drawGlassPill } from './ui.js';

const OOZE_RES = 768;
// Gain and minimum phrase length follow the recorded decay, not the frame rate.
const fillingMix = {
  ooze_scoop: [0.52, 0.41], ooze_cream: [0.78, 0.21], ooze_oil: [0.57, 0.36],
  ooze_juice: [0.67, 0.29], ooze_matcha: [0.49, 0.54], ooze_sizzle: [0.9, 0.34],
  ooze_jelly: [0.8, 0.22], popping: [0.72, 0.58], coin: [0.68, 0.25],
};
// Toasted caps baked into the opened skillet photo (640 px).
const toastedCaps = [
  [343, 113], [433, 165], [488, 259], [489, 357], [451, 439],
  [373, 495], [282, 498], [197, 470], [130, 401], [124, 311],
  [162, 224], [232, 147],
];

export function createLabEngine(audio, store) {
  const cutlery = createCutleryActor();

  // Single reusable persistent offscreen canvas for Stage 2 ooze/scoop/oil/juice/matcha trails
  // (Created ONCE at init — zero per-frame allocation, strictly compliant with C2D-17)
  const oozeCanvas = document.createElement('canvas');
  const bites = [];
  let biteCanvas, painted = 0;
  oozeCanvas.width = OOZE_RES;
  oozeCanvas.height = OOZE_RES;
  const oozeCtx = oozeCanvas.getContext('2d');
  let surface;
  const mince = [];
  let shellCached = false;
  const ice = { spread: 3, kick: 1.34, stop: 0.009, pitch: 1.08 };
  const pastry = { spread: 1, kick: 0.88, stop: 0.013, pitch: 1.02 };
  const hard = { spread: 0, kick: 0.76, stop: 0.029, pitch: 0.92 };
  const sugar = { spread: 0, kick: 1, stop: 0.018, pitch: 1 };
  const fracture = { ice, crystal: ice, tanghulu: ice, pastry, roast: hard, matcha: hard };
  let profile = sugar;

  // On-demand lazy image cache with bounded LRU for inner ooze textures:
  // Initial startup only downloads the tabletop and the signature Crème Brûlée layers.
  const bgImg = new Image();
  bgImg.src = './assets/img/tabletop-bg.jpg';

  const dishImages = {};
  const secretImages = {};
  const innerLru = [];
  const MAX_INNER_CACHE = 8;

  function ensureDishImages(dishId, needInner) {
    const d = DISHES.find((x) => x.id === dishId);
    if (!d) return null;
    let entry = dishImages[dishId];
    if (!entry) {
      entry = { intact: null, inner: null };
      dishImages[dishId] = entry;
    }
    if (!entry.intact) {
      const img = new Image();
      img.decoding = 'async';
      img.src = d.intactSrc;
      entry.intact = img;
    }
    if (needInner) {
      if (!entry.inner) {
        const innerImg = new Image();
        innerImg.decoding = 'async';
        innerImg.src = d.innerSrc;
        entry.inner = innerImg;
      }
      const pos = innerLru.indexOf(dishId);
      if (pos !== -1) innerLru.splice(pos, 1);
      innerLru.push(dishId);
      while (innerLru.length > MAX_INNER_CACHE) {
        const evictId = innerLru.shift();
        if (evictId !== dishId && dishImages[evictId] && dishImages[evictId].inner) {
          dishImages[evictId].inner = null;
        }
      }
    }
    return entry;
  }

  function preloadCategory(catId, available) {
    for (let i = 0; i < DISHES.length; i++) {
      if (DISHES[i].category === catId && (!available || available(DISHES[i]))) {
        ensureDishImages(DISHES[i].id, false);
      }
    }
  }

  // Shared gameplay state for the 29-dish ASMR tasting lab
  const state = {
    dishIndex: 0,
    stage: 1,              // 1: cracking, 2: ooze climax, 3: tasting card
    cells: [],
    boundary: [],
    totalArea: 1,
    brokenArea: 0,
    crackedRatio: 0,
    sweetSpots: [],        // indices of 1-2 glowing tension cells
    combo: 0,
    maxCombo: 0,
    taps: 0,
    critHits: 0,
    hitStop: 0,            // 30ms crisp tactile freeze frame
    recoil: 0,             // dish spring press-down recoil
    shake: 0,
    shakeX: 0,
    shakeY: 0,
    flashAlpha: 0,
    oozeProgress: 0,       // 0..1 during Stage 2
    oozeLastPt: null,
    oozeSoundCooldown: 0,
    oozeDragDist: 0,
    stage2Time: 0,
    stage3Summary: null,
    seedCounter: 101,
    time: 0,
    hasEverTapped: false,
    // Active geometry updated per layout
    dishCX: 360,
    dishCY: 760,
    dishSize: 600,
    // Dynamic visual particles & Stage 2 bespoke interactive physics actors
    flyingShards: [],
    crumbs: [],
    ripples: [],
    callouts: [],
    oozeParticles: [],
    caramelStrands: [],
    steamWisps: [],
    // Dish-specific Stage 2 physical actors
    jellyWobble: 0,
    jellyPhase: 0,
    iceShards: [],       // Floating colliding crystal ice cubes for peach_jelly
    goldCoins: [],       // Colliding 24K chocolate coins for gold_ingot
    fortuneSlip: null,   // Revealed Lunar New Year fortune for gold_ingot
    fortuneAlpha: 0,
    poppingGrains: [],   // 28 continuously crackling rainbow popping candy crystals for popping_egg
    poppingSoundTimer: 0,
    guobaBubbles: [],    // Simmering golden broth bubbles for guoba & truffle_soup
    galetteCrown: null,  // Hidden French porcelain fève / golden crown easter egg for galette
    crownBannerAlpha: 0,
    pastryChunks: [],    // Soaking golden puff pastry chunks for truffle_soup
  };

  // Seed delicate steam wisps for hot Crème Brûlée
  for (let i = 0; i < 6; i++) {
    state.steamWisps.push({
      phase: i * 1.15,
      offsetX: (i - 2.5) * 44,
      speed: 0.28 + (i % 3) * 0.08,
      amp: 18 + (i % 2) * 10,
    });
  }

  function currentDish() {
    return DISHES[state.dishIndex] || DISHES[0];
  }

  function currentCutleryId() {
    return (store && store.state && store.state.selectedCutleryId) || CUTLERY[0].id;
  }

  function currentTool() {
    return CUTLERY.find(tool => tool.id === currentCutleryId());
  }

  function fillingKey() {
    return state.filling ? DISHES.find(d => d.id === state.filling.id).oozePool : currentDish().oozePool;
  }

  function playFilling(reveal, speed = 0) {
    const key = fillingKey();
    const [gain, duration] = fillingMix[key];
    audio.play(key, { layer: 'filling', volume: gain * (reveal ? 0.76 : 0.91 + speed * 0.09),
      playbackRate: reveal ? 0.93 : 0.97 + speed * 0.09 });
    state.oozeSoundCooldown = duration * (reveal ? 0.68 : 1 - speed * 0.12);
  }

  function dishScreenRect() {
    const d = currentDish();
    const s = state.dishSize * (d.displayScale || 1.0);
    return {
      x: state.dishCX - s * 0.5,
      y: state.dishCY - s * 0.5,
      size: s,
      cx: state.dishCX,
      cy: state.dishCY,
    };
  }

  function screenToNorm(px, py) {
    const r = dishScreenRect();
    return {
      x: (px - r.x) / r.size,
      y: (py - r.y) / r.size,
    };
  }

  function normToScreen(nx, ny) {
    const r = dishScreenRect();
    return {
      x: r.x + nx * r.size,
      y: r.y + ny * r.size,
    };
  }

  function pickSweetSpots() {
    const intact = [];
    for (let i = 0; i < state.cells.length; i++) {
      // A fragment spanning a concave gap can have its centroid off the food.
      const cell = state.cells[i];
      if (cell.state !== 'broken' && pointInPolygon(cell.cx, cell.cy, state.boundary)) intact.push(i);
    }
    state.sweetSpots = [];
    if (intact.length === 0) return;

    // Randomize once, not inside the comparator.
    const targetCount = intact.length >= 6 ? 2 : 1;
    const priority = state.cells.map(c => Math.hypot(c.cx - 0.5, c.cy - 0.5) + Math.random() * 0.22);
    const shuffled = intact.sort((a, b) => priority[a] - priority[b]);

    for (let i = 0; i < shuffled.length && state.sweetSpots.length < targetCount; i++) {
      const idx = shuffled[i];
      const c = state.cells[idx];
      let farEnough = true;
      for (let k = 0; k < state.sweetSpots.length; k++) {
        const other = state.cells[state.sweetSpots[k]];
        if (Math.hypot(c.cx - other.cx, c.cy - other.cy) < 0.16) {
          farEnough = false;
          break;
        }
      }
      if (farEnough || state.sweetSpots.length === 0) {
        state.sweetSpots.push(idx);
      }
    }
  }

  function resetDish(dishIndex, keepAudioQuiet, challenge = false) {
    if (typeof dishIndex === 'number') {
      state.dishIndex = ((dishIndex % DISHES.length) + DISHES.length) % DISHES.length;
    }
    const d = currentDish();
    ensureDishImages(d.id, true);
    if (!keepAudioQuiet) {
      audio.stopAll();
    }
    audio.preloadDish(d.crackPool, d.oozePool, currentTool().sfx);
    profile = fracture[d.crackPool] || sugar;
    shellCached = false;
    state.burst = null;
    state.doubleYolk = false;
    state.hitStop = state.shake = state.shakeX = state.shakeY = state.flashAlpha = state.recoil = 0;
    state.oozeSoundCooldown = 0;

    state.seedCounter += 17;
    const gen = generateShellCells(d.shell, d.cellCount, state.seedCounter + state.dishIndex * 997);
    state.cells = gen.cells;
    state.boundary = gen.boundary;
    bites.length = painted = 0;
    state.totalArea = state.cells.reduce((acc, c) => acc + c.area, 0) || 1;
    state.brokenArea = 0;
    state.crackedRatio = 0;
    state.stage = 1;
    state.combo = 0;
    state.maxCombo = 0;
    state.taps = 0;
    state.challenge = challenge;
    state.result = null;
    state.filling = null;
    state.critHits = 0;
    state.oozeProgress = 0;
    state.oozeDragDist = 0;
    state.oozeLastPt = null;
    mince.length = 0;
    state.stage2Time = 0;
    state.stage3Summary = null;
    state.flyingShards = [];
    state.crumbs = [];
    state.ripples = [];
    state.callouts = [];
    state.oozeParticles = [];
    state.caramelStrands = [];
    state.jellyWobble = 0;
    state.jellyPhase = 0;
    state.iceShards = [];
    state.goldCoins = [];
    state.fortuneSlip = null;
    state.fortuneAlpha = 0;
    state.poppingGrains = [];
    state.poppingSoundTimer = 0;
    state.guobaBubbles = [];
    state.galetteCrown = null;
    state.crownBannerAlpha = 0;
    state.pastryChunks = [];
    if (oozeCtx) oozeCtx.clearRect(0, 0, OOZE_RES, OOZE_RES);
    cutlery.resetLoad();
    pickSweetSpots();
  }

  function initStage2Actors() {
    const d = currentDish();
    state.iceShards = [];
    state.goldCoins = [];
    state.poppingGrains = [];
    state.guobaBubbles = [];
    state.fortuneSlip = null;
    state.fortuneAlpha = 0;
    state.galetteCrown = null;
    state.crownBannerAlpha = 0;
    state.pastryChunks = [];
    state.jellyWobble = 0;

    if (d.oozeType === 'peach_jelly') {
      // 7 floating translucent ice shards inside white peach oolong bowl
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.3;
        const rad = 0.08 + (i % 3) * 0.075;
        state.iceShards.push({
          nx: d.shell.cx + Math.cos(a) * rad,
          ny: d.shell.cy + Math.sin(a) * rad,
          vx: (Math.random() - 0.5) * 0.04,
          vy: (Math.random() - 0.5) * 0.04,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 1.2,
          size: 16 + (i % 3) * 6,
        });
      }
      state.jellyWobble = 1.0;
    } else if (d.oozeType === 'gold_ingot') {
      // 12 glistening 24K embossed "福" chocolate coins ready to tumble & clink!
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
        const rad = 0.04 + (i % 3) * 0.068;
        state.goldCoins.push({
          nx: d.shell.cx + Math.cos(a) * rad,
          ny: d.shell.cy + Math.sin(a) * rad,
          vx: Math.cos(a) * (0.14 + Math.random() * 0.14),
          vy: Math.sin(a) * (0.14 + Math.random() * 0.14),
          r: 0.036 + (i % 2) * 0.004,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 6,
        });
      }
    } else if (d.oozeType === 'popping_egg') {
      // 28 vivid pastel rainbow popping candy crystals continuously bouncing & crackling!
      const colors = ['#FF6B8B', '#5EC8F2', '#FFD952', '#6BE0A8', '#C68BFF', '#FFA658'];
      for (let i = 0; i < 28; i++) {
        const a = Math.random() * Math.PI * 2;
        const rad = Math.sqrt(Math.random()) * 0.82;
        state.poppingGrains.push({
          nx: d.shell.cx + Math.cos(a) * d.shell.rx * rad,
          ny: d.shell.cy + Math.sin(a) * d.shell.ry * rad,
          vx: (Math.random() - 0.5) * 0.06,
          vy: (Math.random() - 0.5) * 0.06,
          z: Math.random() * 14,
          vz: 40 + Math.random() * 95,
          size: 4.5 + Math.random() * 4.2,
          color: colors[i % colors.length],
          hopTimer: Math.random() * 0.45,
          excited: 0.55,
        });
      }
      state.poppingSoundTimer = 0.78;
    } else if (d.oozeType === 'guoba' || d.oozeType === 'truffle_soup') {
      // Simmering golden crab roe broth or creamy truffle velouté bubbles
      for (let i = 0; i < 14; i++) {
        const a = Math.random() * Math.PI * 2;
        const rad = Math.sqrt(Math.random()) * 0.78;
        state.guobaBubbles.push({
          nx: d.shell.cx + Math.cos(a) * d.shell.rx * rad,
          ny: d.shell.cy + Math.sin(a) * d.shell.ry * rad,
          phase: Math.random(),
          speed: 0.55 + Math.random() * 0.65,
          maxR: d.oozeType === 'truffle_soup' ? (5 + Math.random() * 8) : (6 + Math.random() * 10),
          isCream: d.oozeType === 'truffle_soup',
        });
      }
      if (d.oozeType === 'truffle_soup') {
        // 8 floating golden flaky puff-pastry shards ready to be dipped into steaming black truffle soup!
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + 0.25;
          const rad = 0.08 + (i % 3) * 0.072;
          state.pastryChunks.push({
            nx: d.shell.cx + Math.cos(a) * rad,
            ny: d.shell.cy + Math.sin(a) * rad,
            vx: (Math.random() - 0.5) * 0.03,
            vy: (Math.random() - 0.5) * 0.03,
            rot: Math.random() * Math.PI,
            vrot: (Math.random() - 0.5) * 1.1,
            size: 16 + (i % 3) * 6,
            soaked: 0,
          });
        }
      }
    } else if (d.oozeType === 'galette') {
      // Hide 1 delicate French porcelain Fève / 24K golden crown randomly inside the almond frangipane!
      const ang = Math.random() * Math.PI * 2;
      const dist = 0.07 + Math.random() * 0.10;
      state.galetteCrown = {
        nx: d.shell.cx + Math.cos(ang) * dist,
        ny: d.shell.cy + Math.sin(ang) * dist,
        found: false,
        popAnim: 0,
      };
    }
  }

  function enterStage2Direct() {
    if (state.burst) {
      state.burst.detail = true;
      return;
    }
    oozeCtx.clearRect(0, 0, OOZE_RES, OOZE_RES);
    if (!surface) surface = createSurface(oozeCtx, OOZE_RES);
    const dish = currentDish();
    if (dish.shell.innerOutline) {
      state.boundary = dish.shell.innerOutline.map(([x, y]) => ({ x: x / 100, y: y / 100 }));
    }
    if (dish.id === 'smores') {
      // The final wave carries away part of the rim, not just the centre.
      for (const i of [0, 4, 8]) {
        const [x, y] = toastedCaps[i];
        chipEdge(x / 640, y / 640, false);
      }
    }
    if (state.filling) {
      const f = state.filling;
      if (!secretImages[f.id]) {
        const image = new Image();
        image.src = f.src;
        secretImages[f.id] = image;
      }
      store.discover(f, dish.id);
      audio.play('crown_chime', { volume: 0.36 });
    }
    surface.reset(state.filling ? state.filling.id : dish.oozeType);
    state.stage = 2;
    state.stage2Time = 0;
    state.oozeProgress = 0;
    initStage2Actors();
    playFilling(true);
  }

  function setDishAnchor(cx, cy, dishSize) {
    state.dishCX = cx;
    state.dishCY = cy;
    state.dishSize = dishSize;
    const d = currentDish();
    const r = (dishSize * (d.displayScale || 1)) * 0.44;
    cutlery.setRestAnchor(cx, cy, r);
  }

  function spawnFlyingShard(cell, impulseX, impulseY, power, layer = 'intact') {
    const r = dishScreenRect();
    const sc = normToScreen(cell.cx, cell.cy);
    const dx = sc.x - impulseX;
    const dy = sc.y - impulseY;
    const dist = Math.hypot(dx, dy) || 1;
    const angle = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.65;
    const speed = (150 + Math.random() * 220) * (power || 1) * profile.kick;

    state.flyingShards.push({
      layer,
      poly: cell.poly,
      cx: cell.cx,
      cy: cell.cy,
      x: 0,
      y: 0,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - (110 + Math.random() * 130) * (power || 1),
      gravity: profile === pastry ? 460 : profile === hard ? 1150 : 790,
      spin: 5 + Math.random() * 6,
      rot: 0,
      vrot: (Math.random() - 0.5) * 7.8,
      scale: 1.04,
      alpha: 1.0,
      life: 0,
      maxLife: 0.72 + Math.random() * 0.25,
      dishId: currentDish().id,
      originRect: r,
    });
  }

  function spawnCrumbs(sx, sy, count, spread) {
    const d = currentDish();
    if (profile === pastry) count *= 2;
    count = Math.min(count, 120 - state.crumbs.length);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (75 + Math.random() * 270) * (spread || 1);
      const sesame = d.id === 'green_eggplant' && i % 2 === 0;
      state.crumbs.push({
        x: sx + (Math.random() - 0.5) * 18,
        y: sy + (Math.random() - 0.5) * 18,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 90 - Math.random() * 90,
        sesame,
        size: sesame ? 4 + Math.random() * 3 : 1.4 + Math.random() ** 2 * (profile === pastry ? 15 : 8),
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 11,
        color: d.crumbColors[i % d.crumbColors.length],
        alpha: 1,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.35,
      });
    }
  }

  function addCallout(text, sx, sy, accent) {
    // Keep callouts crisp and never overlapping each other
    if (state.callouts.length >= 2) {
      state.callouts.shift();
    }
    let yPos = Math.max(290, sy - 38);
    for (let i = 0; i < state.callouts.length; i++) {
      if (Math.abs(state.callouts[i].y - yPos) < 42) {
        yPos = state.callouts[i].y - 46;
      }
    }
    state.callouts.push({
      text,
      x: Math.max(150, Math.min(570, sx)),
      y: yPos,
      vy: -44,
      life: 0,
      maxLife: 0.92,
      color: accent || INK_PRIMARY,
    });
  }

  function fractureCell(cell) {
    if (cell.state === 'broken') return;
    cell.state = 'cracked';
    cell.crackLevel = Math.min(2, cell.crackLevel + 1);
    cell.wobble = 1.0;
    const n = cell.poly.length;
    const start = Math.floor(Math.random() * n);
    for (let arm = 0; arm < 2 && cell.fractureLines.length < 4; arm++) {
      const end = cell.poly[(start + arm * Math.floor(n / 2)) % n];
      const dx = end.x - cell.cx, dy = end.y - cell.cy;
      const line = [];
      for (let j = 0; j <= 7; j++) {
        const jitter = j && j < 7 ? (Math.random() - 0.5) * (profile === ice ? 0.12 : 0.28) : 0;
        line.push({ x: cell.cx + dx * j / 7 - dy * jitter, y: cell.cy + dy * j / 7 + dx * jitter });
      }
      cell.fractureLines.push(line);
    }
  }

  function drawVeins(ctx, cell, r, ox, oy, d) {
    if (!cell.crackLevel) return;
    ctx.beginPath();
    for (const line of cell.fractureLines) {
      ctx.moveTo(r.x + line[0].x * r.size + ox, r.y + line[0].y * r.size + oy);
      for (let i = 1; i < line.length; i++) {
        ctx.lineTo(r.x + line[i].x * r.size + ox, r.y + line[i].y * r.size + oy);
      }
    }
    ctx.strokeStyle = profile === ice ? 'rgba(32,62,80,.67)' : 'rgba(43,16,3,.74)';
    ctx.lineWidth = cell.crackLevel * 0.85 + 0.8;
    ctx.stroke();
    ctx.translate(-0.9, -1);
    ctx.strokeStyle = d.crackGlowColor;
    ctx.lineWidth = profile === ice ? 1.65 : 0.85;
    ctx.stroke();
  }

  function breakCell(cell, sx, sy, power) {
    if (cell.state === 'broken') return false;
    cell.state = 'broken';
    state.brokenArea += cell.area;
    spawnFlyingShard(cell, sx, sy, power);
    // Fracture immediate neighbors for realistic spreading spiderweb cracks
    for (let i = 0; i < cell.neighbors.length; i++) {
      const nb = state.cells[cell.neighbors[i]];
      if (nb && nb.state !== 'broken') fractureCell(nb);
    }
    return true;
  }

  function triggerFullShellBurst(sx, sy, enterStage2) {
    const origin = screenToNorm(sx, sy);
    const queue = state.cells.filter(c => c.state !== 'broken');
    for (const c of queue) {
      fractureCell(c);
      c.distance = Math.hypot(c.cx - origin.x, c.cy - origin.y);
    }
    queue.sort((a, b) => a.distance - b.distance);
    const duration = profile === ice ? 0.085 : profile === hard ? 0.145 : 0.12;
    state.burst = { queue, sx, sy, duration, elapsed: 0, detail: enterStage2, second: false };
    state.sweetSpots = [];
    // Prime the surprise filling while the final strike is still a user gesture.
    state.filling = drawFilling(currentDish());
    if (state.filling) {
      audio.preloadDish(currentDish().crackPool, fillingKey(), currentTool().sfx);
      audio.unlock();
    }
    vibrate('heavy');
  }

  function advanceBurst(dt) {
    const b = state.burst;
    b.elapsed += dt;
    const p = b.elapsed / b.duration;
    if (!b.second && p >= 0.42) {
      b.second = true;
      state.flashAlpha = 0.18;
      spawnCrumbs(b.sx, b.sy, 22, 1.32);
    }
    const far = b.queue.length ? b.queue[b.queue.length - 1].distance : 0;
    while (b.queue.length && (p >= 1 || b.queue[0].distance <= far * p)) {
      breakCell(b.queue.shift(), b.sx, b.sy, 1.44);
    }
    state.crackedRatio = Math.min(1, state.brokenArea / state.totalArea);
    if (p >= 1) {
      state.burst = null;
      state.crackedRatio = 1;
      enterStage2Direct();
    }
  }

  function vibrate(type) {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      const ms = type === 'heavy' ? 24 : (type === 'light' ? 10 : 16);
      try { navigator.vibrate(ms); } catch (_err) {}
    }
  }

  function tapDish(sx, sy, opts) {
    if (state.burst || state.result) return false;
    const options = opts || {};
    const allowStage2Transition = Boolean(options.allowStage2Transition);
    const d = currentDish();
    const norm = screenToNorm(sx, sy);

    if (!pointInPolygon(norm.x, norm.y, state.boundary)) return false;

    audio.unlock();
    state.hasEverTapped = true;

    // If in Feed and shell already 100% burst, tapping resets a fresh crispy shell for endless Feed fun!
    if (!allowStage2Transition && state.crackedRatio >= 0.99) {
      resetDish(state.dishIndex, true);
    }

    if (state.stage === 2 && allowStage2Transition) {
      // Tanghulu (and any dish in Stage 2) supports rewarding tap bursts too!
      cutlery.strikeAt(sx, sy, profile.kick);
      applyOozeAt(sx, sy, 22, true);
      return true;
    }

    if (state.stage !== 1) return false;

    shellCached = false;
    cutlery.strikeAt(sx, sy, profile.kick);
    state.taps += 1;
    if (d.id === 'smores') chipEdge(norm.x, norm.y, false);

    // Find closest unbroken cell (prefer exact polygon hit, fallback to nearest intact centroid)
    let hitIdx = -1;
    let bestDist = 1e9;
    for (let i = 0; i < state.cells.length; i++) {
      const c = state.cells[i];
      if (c.state === 'broken') continue;
      if (pointInPolygon(norm.x, norm.y, c.poly)) {
        hitIdx = i;
        break;
      }
      const dist = Math.hypot(norm.x - c.cx, norm.y - c.cy);
      if (dist < bestDist) {
        bestDist = dist;
        hitIdx = i;
      }
    }

    if (hitIdx === -1) {
      triggerFullShellBurst(sx, sy, allowStage2Transition);
      return true;
    }

    // Check sweet-spot crit hit (generous tactile forgiveness radius)
    let hitSweetIdx = -1;
    for (let k = 0; k < state.sweetSpots.length; k++) {
      const spIdx = state.sweetSpots[k];
      const spCell = state.cells[spIdx];
      if (!spCell || spCell.state === 'broken') continue;
      const spScreen = normToScreen(spCell.cx, spCell.cy);
      const distance = Math.hypot(sx - spScreen.x, sy - spScreen.y);
      if (state.challenge ? distance <= 41 : spIdx === hitIdx || distance <= 64) {
        hitSweetIdx = spIdx;
        break;
      }
    }

    const isCrit = hitSweetIdx !== -1;
    const primaryIdx = isCrit ? hitSweetIdx : hitIdx;
    const primaryCell = state.cells[primaryIdx];
    const impactScreen = normToScreen(primaryCell.cx, primaryCell.cy);

    // 30ms crisp physical hit-stop + dish recoil
    state.hitStop = isCrit ? 0.030 : profile.stop;
    state.recoil = isCrit ? 0.95 : 0.58;
    state.shake = isCrit ? 8.5 : 3.8;

    if (isCrit) {
      state.combo += 1;
      state.critHits += 1;
      if (state.combo > state.maxCombo) state.maxCombo = state.combo;

      // A precise challenge hit propagates through real cells covering at least
      // 29% of the shell. Three well-placed taps always cross 85%, for any seed.
      const waveEnd = state.brokenArea + state.totalArea * 0.29;
      breakCell(primaryCell, impactScreen.x, impactScreen.y, 1.25);
      if (state.challenge) {
        const distance = c => Math.hypot(c.cx - primaryCell.cx, c.cy - primaryCell.cy);
        const wave = state.cells.filter(c => c.state !== 'broken').sort((a, b) => distance(a) - distance(b));
        for (const cell of wave) {
          if (state.brokenArea >= waveEnd) break;
          breakCell(cell, impactScreen.x, impactScreen.y, 1.12);
        }
      } else {
        const chainCap = Math.min(5, 2 + profile.spread + Math.floor(state.combo * 0.5));
        let chained = 0;
        const candidates = primaryCell.neighbors.slice().sort(() => Math.random() - 0.5);
        for (let i = 0; i < candidates.length && chained < chainCap; i++) {
          const nb = state.cells[candidates[i]];
          if (nb && nb.state !== 'broken') {
            breakCell(nb, impactScreen.x, impactScreen.y, 1.12);
            chained++;
          }
        }
      }
      spawnCrumbs(impactScreen.x, impactScreen.y, 18, 1.25);
      state.ripples.push({ x: impactScreen.x, y: impactScreen.y, r: 16, maxR: 155, alpha: 0.78, color: d.crackGlowColor });
      state.flashAlpha = 0.16;

      vibrate('medium');
      for (let i = 0; i < 7; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 150 + Math.random() * 290;
        state.oozeParticles.push({ type: 'crystal_star', x: sx, y: sy,
          vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
          size: 2 + Math.random() * 5, color: '#fff5ce', life: 0, maxLife: 0.4 });
      }

      // Replace the previous count rather than pushing it into the chef controls.
      state.callouts.length = 0;
      addCallout(`完美脆裂 ×${state.combo}`, state.dishCX, state.dishCY - state.dishSize * 0.40, d.accentColor);
    } else {
      state.combo = 0;
      // Normal tap breaks the tapped cell + 1 small neighbor if already cracked, super smooth & responsive
      breakCell(primaryCell, sx, sy, 0.95);
      let spread = Math.max(1, profile.spread);
      for (let i = 0; i < primaryCell.neighbors.length && spread; i++) {
        const nb = state.cells[primaryCell.neighbors[i]];
        if (nb && nb.state === 'cracked' && (profile.spread || nb.crackLevel >= 2)) {
          breakCell(nb, sx, sy, 0.85);
          spread--;
        }
      }
      spawnCrumbs(sx, sy, 10, 0.9);
      state.ripples.push({ x: sx, y: sy, r: 12, maxR: 92, alpha: 0.55, color: d.crackGlowColor });
      vibrate('light');
    }

    state.crackedRatio = Math.min(1, state.brokenArea / state.totalArea);
    const pitch = Math.min(1.22, profile.pitch + Math.max(0, state.combo - 1) * 0.044);
    audio.strike(currentTool(), d.crackPool, pitch, state.combo, state.crackedRatio >= 0.85);

    // 85% threshold -> dramatic full-shell burst finale (never stuck hunting 99% crumbs!)
    if (state.crackedRatio >= 0.85) {
      if (state.challenge) state.result = { won: true, ratio: state.crackedRatio };
      triggerFullShellBurst(impactScreen.x, impactScreen.y, allowStage2Transition);
    } else if (state.challenge && state.taps >= 3) {
      state.result = { won: false, ratio: state.crackedRatio };
      state.sweetSpots = [];
    } else {
      // Refresh sweet spots if any were shattered
      const remainingValid = state.sweetSpots.filter((idx) => state.cells[idx] && state.cells[idx].state !== 'broken');
      if (remainingValid.length === 0) {
        pickSweetSpots();
      } else {
        state.sweetSpots = remainingValid;
      }
    }
    return true;
  }

  // Some opened photos retain browned pastry or toasted sugar around the edge.
  // Lift a local flake and expose a sample of the same dish's softer centre.
  function chipEdge(x, y, lift, tap = false) {
    const dish = currentDish();
    const s = dish.shell;
    const skillet = dish.id === 'smores';
    const u = (x - s.cx) / s.rx;
    const v = (y - s.cy + (s.bend || 0) * (x - s.cx) ** 2) / s.ry;
    const depth = s.shape === 'roundrect' ? Math.max(Math.abs(u), Math.abs(v)) : Math.hypot(u, v);
    if (depth < 0.66 || bites.length >= 48) return;
    let cx = x, cy = y;
    let radius = Math.min(0.059, s.rx * 0.24, s.ry * 0.24);
    if (skillet) {
      let best = Infinity;
      for (const [px, py] of toastedCaps) {
        const dist = Math.hypot(x - px / 640, y - py / 640);
        if (dist < best) {
          best = dist;
          cx = px / 640;
          cy = py / 640;
        }
      }
      radius = 0.084;
    }
    const previous = bites.find(b => Math.hypot(b.cx - cx, b.cy - cy) < radius * 0.86);
    if (previous) {
      if (!tap) return;
      previous.radius = Math.min(radius * 1.4, previous.radius + radius * 0.24);
      painted = 0;
    } else {
      bites.push({ cx, cy, radius });
    }
    if (!lift) return;
    const hit = normToScreen(x, y);
    spawnCrumbs(hit.x, hit.y, skillet ? 13 : 6, 0.62);
    // Keep the flying texture on the food side even at the very lip of a pan.
    const flake = [];
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      const r = radius * (0.28 + Math.random() * 0.24);
      flake.push({
        x: s.cx + (cx - s.cx) * 0.9 + Math.cos(a) * r,
        y: s.cy + (cy - s.cy) * 0.9 + Math.sin(a) * r,
      });
    }
    if (flake.every(p => pointInPolygon(p.x, p.y, state.boundary))) {
      spawnFlyingShard({ cx, cy, poly: flake }, hit.x, hit.y, 0.66, 'inner');
    }
  }

  function drawBites(ctx, r, image, shell) {
    if (!bites.length) return;
    if (!biteCanvas) {
      biteCanvas = document.createElement('canvas');
      biteCanvas.width = biteCanvas.height = OOZE_RES;
    }
    if (painted < bites.length) {
      const layer = biteCanvas.getContext('2d');
      layer.clearRect(0, 0, OOZE_RES, OOZE_RES);
      layer.save();
      for (const b of bites) {
        const radius = b.radius * OOZE_RES;
        const x = b.cx * OOZE_RES, y = b.cy * OOZE_RES;
        const mask = layer.createRadialGradient(x, y, 0, x, y, radius * 1.28);
        mask.addColorStop(0, '#fff');
        mask.addColorStop(0.55, '#fff');
        mask.addColorStop(1, 'rgba(255,255,255,0)');
        layer.fillStyle = mask;
        layer.fillRect(x - radius * 1.3, y - radius * 1.3, radius * 2.6, radius * 2.6);
      }
      // One continuous magnified filling across adjacent bites, with soft joins.
      layer.globalCompositeOperation = 'source-in';
      const zoom = shell.bend ? 3.8 : 2.15;
      const sampleY = shell.bend ? shell.cy + 0.03 : shell.cy;
      layer.drawImage(image, shell.cx * OOZE_RES * (1 - zoom), sampleY * OOZE_RES * (1 - zoom),
        OOZE_RES * zoom, OOZE_RES * zoom);
      layer.restore();
      painted = bites.length;
    }
    ctx.drawImage(biteCanvas, r.x, r.y, r.size, r.size);
  }

  function beginOozeDrag(sx, sy) {
    if (state.stage !== 2) return false;
    const d = currentDish();
    const norm = screenToNorm(sx, sy);
    if (!pointInPolygon(norm.x, norm.y, state.boundary)) return false;

    audio.unlock();
    cutlery.startDrag(sx, sy, state.filling ? state.filling.id : d.id);
    state.oozeLastPt = { sx, sy, nx: norm.x, ny: norm.y, time: performance.now(), inside: true };
    applyOozeAt(sx, sy, 18, true);
    return true;
  }

  function moveOozeDrag(sx, sy) {
    if (state.stage !== 2 || !state.oozeLastPt) return false;
    const norm = screenToNorm(sx, sy);
    const dx = sx - state.oozeLastPt.sx;
    const dy = sy - state.oozeLastPt.sy;
    const dist = Math.hypot(dx, dy);
    if (dist < 4) return false;

    const inside = pointInPolygon(norm.x, norm.y, state.boundary);
    const next = { sx, sy, nx: norm.x, ny: norm.y, time: performance.now(), inside };
    if (inside) {
      chipEdge(norm.x, norm.y, true);
      cutlery.moveDrag(sx, sy, dist * 16);
      if (state.oozeLastPt.inside) applyOozeStroke(state.oozeLastPt, next, dist);
      else surface.trace(next, next, 16);
    }
    state.oozeLastPt = next;
    return true;
  }

  function endOozeDrag() {
    state.oozeLastPt = null;
    cutlery.endDrag();
  }

  function garnish(type, sx, sy, tap) {
    if (type === 'green_eggplant') {
      if (tap || Math.random() < 0.28) spawnCrumbs(sx, sy, tap ? 8 : 3, tap ? 0.52 : 0.25);
      return;
    }
    if (type === 'eggplant') {
      if (tap) spawnCrumbs(sx, sy, 5, 0.34);
      state.oozeParticles.push({ type: 'juice_drop', x: sx, y: sy,
        vx: Math.random() * 80 - 40, vy: -60 - Math.random() * 50,
        r: 2 + Math.random() * 4, color: '#9C4816', life: 0, maxLife: 0.3 });
      return;
    }
    if (type === 'guobaorou') {
      if (tap) spawnCrumbs(sx, sy, 7, 0.48);
      for (let i = 0; i < (tap ? 7 : 1); i++) {
        state.oozeParticles.push({ type: 'juice_drop', x: sx, y: sy,
          vx: Math.random() * 175 - 87, vy: -45 - Math.random() * 115,
          r: 1.5 + Math.random() * 4, color: '#E69A27', life: 0, maxLife: 0.34 + Math.random() * 0.19 });
      }
      return;
    }
    if (type === 'magnum') {
      spawnCrumbs(sx, sy, tap ? 7 : 2, 0.52);
      state.oozeParticles.push({ type: 'mist', x: sx, y: sy, vx: Math.random() * 42 - 21,
        vy: -60 - Math.random() * 55, r: 13 + Math.random() * 10, life: 0, maxLife: 0.65 });
      return;
    }
    if (type === 'lamb') state.jellyWobble = 0.36;
    if (type === 'carrot') state.jellyWobble = tap ? 1.15 : 0.78;
    if (type !== 'grape' && type !== 'blueberry' && type !== 'carrot') return;
    const berry = type === 'blueberry';
    const color = berry ? '#8E1651' : type === 'grape' ? '#B7D940' : '#FF910D';
    if (tap || Math.random() < 0.19) {
      state.oozeParticles.push({ type: 'oil_ripple', x: sx, y: sy, r: 5, maxR: berry ? 49 : 81,
        color, life: 0, maxLife: 0.56 });
    }
    for (let i = 0; i < (tap ? 11 : 2); i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (48 + Math.random() * 175) * (berry ? 0.54 : 1);
      const seed = berry && Math.random() < 0.55;
      const glint = type === 'grape' && Math.random() < 0.23;
      state.oozeParticles.push({
        type: glint ? 'crystal_star' : 'juice_drop',
        x: sx, y: sy, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 74,
        r: seed ? 1.9 : 2 + Math.random() * (berry ? 6 : 4), size: 3 + Math.random() * 4,
        color: glint ? '#FFFFEB' : seed ? '#F0B48D' : color, life: 0, maxLife: 0.38 + Math.random() * 0.31,
      });
    }
  }

  function applyOozeAt(sx, sy, distCredit, isTapBurst) {
    const d = currentDish();
    const norm = screenToNorm(sx, sy);
    if (!pointInPolygon(norm.x, norm.y, state.boundary)) return;
    chipEdge(norm.x, norm.y, true, true);

    const point = { nx: norm.x, ny: norm.y };
    surface.trace(point, point, 16);
    garnish(d.oozeType, sx, sy, true);
    const isChoc = Math.random() < 0.5;
    if (d.oozeType === 'oil') {
      // Salted Duck Egg: rich hot crimson-orange oil pool + bright specular bead

      // Expanding glossy oil wave rings
      for (let i = 0; i < 3; i++) {
        state.oozeParticles.push({
          type: 'oil_ripple',
          x: sx + (Math.random() - 0.5) * 18,
          y: sy + (Math.random() - 0.5) * 18,
          r: 10 + i * 6,
          maxR: 65 + Math.random() * 55,
          life: 0,
          maxLife: 0.75 + i * 0.16,
          color: i === 0 ? 'rgba(255, 128, 22, 0.78)' : 'rgba(255, 206, 98, 0.65)',
        });
      }
    } else if (d.oozeType === 'juice') {
      // Tanghulu Berry: vivid ruby-pink juice splash + glistening bubbles!

      const dropCount = isTapBurst ? 12 : 5;
      for (let i = 0; i < dropCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 55 + Math.random() * 190;
        state.oozeParticles.push({
          type: i % 3 === 0 ? 'berry_bubble' : 'juice_drop',
          x: sx,
          y: sy,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - (i % 3 === 0 ? 55 : 40),
          r: i % 3 === 0 ? (6 + Math.random() * 8) : (4 + Math.random() * 6),
          life: 0,
          maxLife: 0.65 + Math.random() * 0.45,
          color: i % 2 === 0 ? '#E83248' : '#FF798E',
        });
      }
    } else if (d.oozeType === 'matcha') {
      // Matcha Crack Bar: thick glossy Uji emerald swirl + shimmering 24K gold leaf!

      for (let i = 0; i < 4; i++) {
        const a = Math.random() * Math.PI * 2;
        state.oozeParticles.push({
          type: 'gold_foil',
          x: sx + (Math.random() - 0.5) * 26,
          y: sy + (Math.random() - 0.5) * 26,
          vx: Math.cos(a) * (30 + Math.random() * 60),
          vy: Math.sin(a) * (30 + Math.random() * 60) - 25,
          size: 4 + Math.random() * 6,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 6,
          life: 0,
          maxLife: 0.9 + Math.random() * 0.5,
        });
      }
    } else if (d.oozeType === 'tiramisu') {
      // Knock-Knock Tiramisu: mascarpone cream swirl dimple + billowing Dutch cocoa dust clouds!
      for (let i = 0; i < 8; i++) {
        const a = Math.random() * Math.PI * 2;
        state.oozeParticles.push({
          type: 'cocoa_dust',
          x: sx + (Math.random() - 0.5) * 24,
          y: sy + (Math.random() - 0.5) * 24,
          vx: Math.cos(a) * (20 + Math.random() * 55),
          vy: -18 - Math.random() * 48,
          r: 8 + Math.random() * 14,
          life: 0,
          maxLife: 0.85 + Math.random() * 0.45,
        });
      }
    } else if (d.oozeType === 'guoba') {
      // Crab Roe Guoba: press crispy rice into steaming hot crab roe broth -> sizzling golden bubbles!
      for (let i = 0; i < 6; i++) {
        state.oozeParticles.push({
          type: 'broth_bubble',
          x: sx + (Math.random() - 0.5) * 44,
          y: sy + (Math.random() - 0.5) * 44,
          r: 5 + Math.random() * 10,
          maxR: 16 + Math.random() * 14,
          life: 0,
          maxLife: 0.55 + Math.random() * 0.35,
        });
      }
    } else if (d.oozeType === 'roast_pork') {
      // Crispy Roast Pork: glossy honey-mustard glaze dot + sizzling golden fat sparks!
      for (let i = 0; i < 9; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 55 + Math.random() * 140;
        state.oozeParticles.push({
          type: 'sizzle_spark',
          x: sx,
          y: sy,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 45,
          r: 2.5 + Math.random() * 3.5,
          life: 0,
          maxLife: 0.42 + Math.random() * 0.25,
        });
      }
    } else if (d.oozeType === 'peach_jelly') {
      // White Peach Oolong Ice Jelly: whole-bowl bouncy jelly wobble + expanding tea ripple + colliding ice shards!
      state.jellyWobble = Math.min(1.4, state.jellyWobble + 0.85);
      state.oozeParticles.push({
        type: 'oil_ripple',
        x: sx,
        y: sy,
        r: 12,
        maxR: 130,
        life: 0,
        maxLife: 0.82,
        color: 'rgba(255, 246, 232, 0.78)',
      });
      impulseIceShards(norm.x, norm.y, 0.42);
    } else if (d.oozeType === 'kohakutou') {
      // Crystal Kohakutou: translucent jewel syrup sheen + sparkling pastel crystal star glints!
      const starColors = ['#FF9EC4', '#86D6FA', '#FFD38A', '#CFA4F8', '#FFFFFF'];
      for (let i = 0; i < 7; i++) {
        const a = Math.random() * Math.PI * 2;
        state.oozeParticles.push({
          type: 'crystal_star',
          x: sx + (Math.random() - 0.5) * 44,
          y: sy + (Math.random() - 0.5) * 44,
          vx: Math.cos(a) * (18 + Math.random() * 48),
          vy: Math.sin(a) * (18 + Math.random() * 48) - 18,
          size: 7 + Math.random() * 11,
          color: starColors[i % starColors.length],
          life: 0,
          maxLife: 0.75 + Math.random() * 0.4,
        });
      }
    } else if (d.oozeType === 'wax_candy') {
      // Viral Wax Candy: high-pressure dual-color strawberry & concord grape juice jet spray + pectin pool!
      const sprayCount = isTapBurst ? 16 : 7;
      for (let i = 0; i < sprayCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 95 + Math.random() * 240;
        state.oozeParticles.push({
          type: i % 4 === 0 ? 'berry_bubble' : 'juice_drop',
          x: sx,
          y: sy,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 55,
          r: 4.5 + Math.random() * 7,
          life: 0,
          maxLife: 0.65 + Math.random() * 0.35,
          color: i % 2 === 0 ? '#E8326E' : '#9B42C4',
        });
      }
    } else if (d.oozeType === 'gold_ingot') {
      // Gold Ingot Box: knock & scatter 24K chocolate coins + reveal Lunar New Year Fortune!
      impulseGoldCoins(norm.x, norm.y, 0.55);
      for (let i = 0; i < 6; i++) {
        const a = Math.random() * Math.PI * 2;
        state.oozeParticles.push({
          type: 'gold_foil',
          x: sx + (Math.random() - 0.5) * 30,
          y: sy + (Math.random() - 0.5) * 30,
          vx: Math.cos(a) * (40 + Math.random() * 90),
          vy: Math.sin(a) * (40 + Math.random() * 90) - 35,
          size: 5 + Math.random() * 7,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 8,
          life: 0,
          maxLife: 0.9,
        });
      }
    } else if (d.oozeType === 'popping_egg') {
      // Popping Candy Egg: excite rainbow popping candy grains into energetic crackling hops!
      excitePoppingGrains(norm.x, norm.y);
    } else if (d.oozeType === 'croissant') {
      // Pistachio Croissant: silky emerald pistachio burst + flying flaky butter crumbs!
      spawnCrumbs(sx, sy, 8, 0.9);
    } else if (d.oozeType === 'galette') {
      // Galette des Rois: warm almond frangipane scoop + check hidden porcelain crown fève!
      checkGaletteCrownHit(norm.x, norm.y);
    } else if (d.oozeType === 'millefeuille') {
      // Caramelized Mille-Feuille: piped pale ivory vanilla diplomat rosette + real vanilla bean dots!
      spawnCrumbs(sx, sy, 6, 0.8);
    } else if (d.oozeType === 'choux') {
      // Choux au Craquelin: marbled hazelnut-chocolate & vanilla custard burst ripples!
      state.oozeParticles.push({
        type: 'oil_ripple',
        x: sx,
        y: sy,
        r: 10,
        maxR: 92,
        life: 0,
        maxLife: 0.72,
        color: isChoc ? 'rgba(134, 68, 30, 0.72)' : 'rgba(255, 242, 202, 0.80)',
      });
    } else if (d.oozeType === 'truffle_soup') {
      // French Black Truffle Puff Soup: dip floating flaky pastry into hot creamy soup + rising cream bubbles!
      impulsePastryChunks(norm.x, norm.y, 0.36);
      for (let i = 0; i < 5; i++) {
        state.oozeParticles.push({
          type: 'broth_bubble',
          x: sx + (Math.random() - 0.5) * 42,
          y: sy + (Math.random() - 0.5) * 42,
          r: 4 + Math.random() * 8,
          maxR: 13 + Math.random() * 11,
          life: 0,
          maxLife: 0.6 + Math.random() * 0.3,
        });
      }
    }

    advanceOozeProgress(distCredit);
  }

  function checkGaletteCrownHit(nx, ny) {
    const cr = state.galetteCrown;
    if (!cr || cr.found) return;
    if (Math.hypot(nx - cr.nx, ny - cr.ny) <= 0.115) {
      discoverGaletteCrown();
    }
  }

  function discoverGaletteCrown() {
    const cr = state.galetteCrown;
    if (!cr || cr.found) return;
    cr.found = true;
    cr.popAnim = 0.01;
    state.crownBannerAlpha = 0.01;
    const sc = normToScreen(cr.nx, cr.ny);
    audio.play('crown_chime', { volume: 0.96 });
    vibrate('heavy');
    state.flashAlpha = 0.28;
    const starColors = ['#FFF6C4', '#F5C442', '#FFD97A', '#FFFFFF'];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + Math.random() * 0.2;
      state.oozeParticles.push({
        type: 'crystal_star',
        x: sc.x,
        y: sc.y,
        vx: Math.cos(a) * (48 + Math.random() * 110),
        vy: Math.sin(a) * (48 + Math.random() * 110) - 24,
        size: 10 + Math.random() * 10,
        color: starColors[i % starColors.length],
        life: 0,
        maxLife: 1.05,
      });
    }
  }

  function impulsePastryChunks(nx, ny, strength) {
    for (let i = 0; i < state.pastryChunks.length; i++) {
      const ch = state.pastryChunks[i];
      const dx = ch.nx - nx;
      const dy = ch.ny - ny;
      const dist = Math.hypot(dx, dy) || 0.01;
      if (dist < 0.34) {
        const push = (1 - dist / 0.34) * strength;
        ch.vx += (dx / dist) * push;
        ch.vy += (dy / dist) * push;
        ch.vrot += (Math.random() - 0.5) * 5;
        ch.soaked = Math.min(1, ch.soaked + 0.28);
      }
    }
  }

  function impulseIceShards(nx, ny, strength) {
    for (let i = 0; i < state.iceShards.length; i++) {
      const sh = state.iceShards[i];
      const dx = sh.nx - nx;
      const dy = sh.ny - ny;
      const dist = Math.hypot(dx, dy) || 0.01;
      if (dist < 0.34) {
        const push = (1 - dist / 0.34) * strength;
        sh.vx += (dx / dist) * push;
        sh.vy += (dy / dist) * push;
        sh.vrot += (Math.random() - 0.5) * 6;
      }
    }
  }

  function impulseGoldCoins(nx, ny, strength) {
    for (let i = 0; i < state.goldCoins.length; i++) {
      const c = state.goldCoins[i];
      const dx = c.nx - nx;
      const dy = c.ny - ny;
      const dist = Math.hypot(dx, dy) || 0.01;
      if (dist < 0.28) {
        const push = (1 - dist / 0.28) * strength;
        c.vx += (dx / dist) * push + (Math.random() - 0.5) * 0.14;
        c.vy += (dy / dist) * push + (Math.random() - 0.5) * 0.14;
        c.vrot += (Math.random() - 0.5) * 10;
      }
    }
  }

  function excitePoppingGrains(nx, ny) {
    for (let i = 0; i < state.poppingGrains.length; i++) {
      const g = state.poppingGrains[i];
      const dist = Math.hypot(g.nx - nx, g.ny - ny);
      if (dist < 0.28) {
        g.excited = 1.0;
        g.vz = Math.max(g.vz, 95 + Math.random() * 120);
        g.vx += (Math.random() - 0.5) * 0.16;
        g.vy += (Math.random() - 0.5) * 0.16;
      }
    }
  }

  function applyOozeStroke(from, to, screenDist) {
    const d = currentDish();
    surface.trace(from, to, to.time - from.time);
    if (Math.random() < 0.56) garnish(d.oozeType, to.sx, to.sy, false);
    if (d.oozeType === 'eggplant') {
      const dx = to.nx - from.nx, dy = to.ny - from.ny;
      const distance = Math.hypot(dx, dy);
      for (const bit of mince) {
        const pull = Math.max(0, 1 - Math.hypot(bit.x - from.nx, bit.y - from.ny) / 0.07);
        const x = bit.x + dx * pull, y = bit.y + dy * pull;
        if (pull && pointInPolygon(x, y, state.boundary)) {
          bit.x = x;
          bit.y = y;
          bit.angle += distance * 12;
        }
      }
      if (Math.random() < distance * 48) {
        const side = (Math.random() - 0.5) * 0.052 / distance;
        if (mince.length >= 40) mince.shift();
        mince.push({ x: to.nx - dy * side, y: to.ny + dx * side, angle: Math.random() * 6,
          size: 0.016 + Math.random() * 0.015, scallion: Math.random() < 0.19 });
      }
    } else if (d.oozeType === 'guobaorou') {
      const last = state.caramelStrands[state.caramelStrands.length - 1];
      if (!last || last.life > 0.18 || Math.hypot(last.x2 - from.sx, last.y2 - from.sy) > 8) {
        state.caramelStrands.push({ x1: from.sx, y1: from.sy, x2: to.sx, y2: to.sy,
          life: 0, maxLife: 0.44 });
      } else {
        last.x2 = to.sx;
        last.y2 = to.sy;
      }
    } else if (d.oozeType === 'lamb' || d.oozeType === 'banana') {
      const milk = d.oozeType === 'lamb';
      const last = state.caramelStrands[state.caramelStrands.length - 1];
      if (!last || last.life > 0.16) {
        state.caramelStrands.push({ x1: from.sx, y1: from.sy, x2: to.sx, y2: to.sy,
          life: 0, maxLife: milk ? 0.66 : 0.48, width: milk ? 6 : 3.4,
          color: milk ? '#FFFBF2' : '#984613' });
      } else {
        last.x2 = to.sx;
        last.y2 = to.sy;
      }
    } else if (d.oozeType === 'scoop') {
      // Organic sculpted custard trough + creamy rim push + liquid amber caramel seeping inside!

      // Stretchy caramelized sugar thread trailing behind spoon!
      if (Math.random() < 0.65) {
        state.caramelStrands.push({
          x1: from.sx,
          y1: from.sy,
          x2: to.sx,
          y2: to.sy,
          life: 0,
          maxLife: 0.72,
          color: 'rgba(218, 134, 34, 0.80)',
        });
      }
    } else if (d.oozeType === 'oil') {
      // Soft organic flowing hot crimson-orange salted egg oil puddles + sandy yolk cleavage!
      if (Math.random() < 0.50) {
        state.oozeParticles.push({
          type: 'oil_ripple',
          x: to.sx,
          y: to.sy,
          r: 8,
          maxR: 62 + Math.random() * 48,
          life: 0,
          maxLife: 0.72,
          color: 'rgba(255, 128, 24, 0.75)',
        });
      }
    } else if (d.oozeType === 'juice') {
      // Vivid juicy ruby berry glaze + bursts
      if (Math.random() < 0.65) {
        const a = Math.random() * Math.PI * 2;
        state.oozeParticles.push({
          type: Math.random() < 0.4 ? 'berry_bubble' : 'juice_drop',
          x: to.sx,
          y: to.sy,
          vx: Math.cos(a) * (40 + Math.random() * 130),
          vy: Math.sin(a) * (40 + Math.random() * 130) - 45,
          r: 4 + Math.random() * 6,
          life: 0,
          maxLife: 0.6 + Math.random() * 0.4,
          color: Math.random() < 0.5 ? '#E22B45' : '#FF7E92',
        });
      }
    } else if (d.oozeType === 'matcha') {
      // Silky soft-feathered molten Uji emerald ganache lava swirls + 24K gold leaf flecks!
      // Gold leaf specks stamped into molten matcha swirl
      if (Math.random() < 0.5) {
        state.oozeParticles.push({
          type: 'gold_foil',
          x: to.sx,
          y: to.sy,
          vx: (Math.random() - 0.5) * 70,
          vy: -25 - Math.random() * 45,
          size: 4 + Math.random() * 6,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 6,
          life: 0,
          maxLife: 0.95,
        });
      }
      if (Math.random() < 0.55) {
        state.caramelStrands.push({
          x1: from.sx,
          y1: from.sy,
          x2: to.sx,
          y2: to.sy,
          life: 0,
          maxLife: 0.72,
          color: 'rgba(84, 146, 38, 0.76)',
        });
      }
    } else if (d.oozeType === 'tiramisu') {
      // Sculpted creamy mascarpone scoop arc + billowing cocoa dust + rich espresso pools
      if (Math.random() < 0.75) {
        state.oozeParticles.push({
          type: 'cocoa_dust',
          x: to.sx + (Math.random() - 0.5) * 26,
          y: to.sy + (Math.random() - 0.5) * 26,
          vx: (Math.random() - 0.5) * 48,
          vy: -22 - Math.random() * 42,
          r: 10 + Math.random() * 14,
          life: 0,
          maxLife: 0.9,
        });
      }
    } else if (d.oozeType === 'guoba') {
      // Pressing crisp golden rice into steaming golden crab roe tofu stew + simmering soup bubbles
      if (Math.random() < 0.68) {
        state.oozeParticles.push({
          type: 'broth_bubble',
          x: to.sx + (Math.random() - 0.5) * 32,
          y: to.sy + (Math.random() - 0.5) * 32,
          r: 5 + Math.random() * 8,
          maxR: 16 + Math.random() * 14,
          life: 0,
          maxLife: 0.6,
        });
      }
    } else if (d.oozeType === 'roast_pork') {
      // Glossy honey-mustard / garlic roast glaze ribbon + sizzling hot fat sparks!
      if (Math.random() < 0.72) {
        const a = Math.random() * Math.PI * 2;
        state.oozeParticles.push({
          type: 'sizzle_spark',
          x: to.sx,
          y: to.sy,
          vx: Math.cos(a) * (45 + Math.random() * 115),
          vy: Math.sin(a) * (45 + Math.random() * 115) - 35,
          r: 2.2 + Math.random() * 3.5,
          life: 0,
          maxLife: 0.45,
        });
      }
    } else if (d.oozeType === 'peach_jelly') {
      // Swirl white peach oolong tea -> whole-bowl bouncy wobble + crystal ice clinking!
      state.jellyWobble = Math.min(1.4, state.jellyWobble + 0.32);
      impulseIceShards(to.nx, to.ny, 0.28);
      if (Math.random() < 0.55) {
        state.oozeParticles.push({
          type: 'oil_ripple',
          x: to.sx,
          y: to.sy,
          r: 10,
          maxR: 90 + Math.random() * 45,
          life: 0,
          maxLife: 0.72,
          color: 'rgba(255, 248, 236, 0.72)',
        });
      }
    } else if (d.oozeType === 'kohakutou') {
      // Pull translucent glossy fruit sugar threads + burst pastel crystal starlight!
      if (Math.random() < 0.7) {
        state.caramelStrands.push({
          x1: from.sx,
          y1: from.sy,
          x2: to.sx,
          y2: to.sy,
          life: 0,
          maxLife: 0.75,
          color: 'rgba(255, 245, 255, 0.88)',
        });
      }
      if (Math.random() < 0.72) {
        const starColors = ['#FF9EC4', '#86D6FA', '#FFD38A', '#CFA4F8', '#FFFFFF'];
        state.oozeParticles.push({
          type: 'crystal_star',
          x: to.sx + (Math.random() - 0.5) * 32,
          y: to.sy + (Math.random() - 0.5) * 32,
          vx: (Math.random() - 0.5) * 44,
          vy: -16 - Math.random() * 32,
          size: 8 + Math.random() * 10,
          color: starColors[Math.floor(Math.random() * starColors.length)],
          life: 0,
          maxLife: 0.8,
        });
      }
    } else if (d.oozeType === 'wax_candy') {
      // Squeeze glossy pink/grape pectin glaze + high-pressure dual-color spray!
      if (Math.random() < 0.78) {
        const a = Math.random() * Math.PI * 2;
        state.oozeParticles.push({
          type: Math.random() < 0.3 ? 'berry_bubble' : 'juice_drop',
          x: to.sx,
          y: to.sy,
          vx: Math.cos(a) * (75 + Math.random() * 180),
          vy: Math.sin(a) * (75 + Math.random() * 180) - 55,
          r: 4 + Math.random() * 6.5,
          life: 0,
          maxLife: 0.65,
          color: Math.random() < 0.5 ? '#E8326E' : '#9B42C4',
        });
      }
    } else if (d.oozeType === 'gold_ingot') {
      // Sweep molten hazelnut chocolate & scatter colliding 24K embossed gold coins!
      impulseGoldCoins(to.nx, to.ny, 0.38);
      if (Math.random() < 0.55) {
        state.oozeParticles.push({
          type: 'gold_foil',
          x: to.sx,
          y: to.sy,
          vx: (Math.random() - 0.5) * 85,
          vy: -30 - Math.random() * 55,
          size: 5 + Math.random() * 6,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 7,
          life: 0,
          maxLife: 0.9,
        });
      }
    } else if (d.oozeType === 'popping_egg') {
      // Swirl vanilla cream & berry compote + excite rainbow popping candy grains!
      excitePoppingGrains(to.nx, to.ny);
      if (Math.random() < 0.65) {
        const starColors = ['#FF6B8B', '#5EC8F2', '#FFD952', '#6BE0A8', '#C68BFF'];
        state.oozeParticles.push({
          type: 'crystal_star',
          x: to.sx + (Math.random() - 0.5) * 34,
          y: to.sy + (Math.random() - 0.5) * 34,
          vx: (Math.random() - 0.5) * 60,
          vy: -30 - Math.random() * 55,
          size: 6 + Math.random() * 8,
          color: starColors[Math.floor(Math.random() * starColors.length)],
          life: 0,
          maxLife: 0.65,
        });
      }
    } else if (d.oozeType === 'croissant') {
      // Pistachio Croissant: silky emerald pistachio cream ribbon + crushed pistachio flecks + flying flaky butter crumbs!
      if (Math.random() < 0.55) {
        spawnCrumbs(to.sx, to.sy, 3, 0.72);
      }
    } else if (d.oozeType === 'galette') {
      // Galette des Rois: golden almond frangipane scoop groove + discover hidden Fève porcelain crown!
      checkGaletteCrownHit(to.nx, to.ny);
      if (Math.random() < 0.4) spawnCrumbs(to.sx, to.sy, 2, 0.65);
    } else if (d.oozeType === 'millefeuille') {
      // Mille-Feuille: piped Madagascar vanilla diplomat cream ribbons with black vanilla seeds + caramel sheen!
      if (Math.random() < 0.55) {
        state.caramelStrands.push({
          x1: from.sx,
          y1: from.sy,
          x2: to.sx,
          y2: to.sy,
          life: 0,
          maxLife: 0.68,
          color: 'rgba(224, 146, 42, 0.78)',
        });
      }
      if (Math.random() < 0.45) spawnCrumbs(to.sx, to.sy, 3, 0.7);
    } else if (d.oozeType === 'choux') {
      // Choux au Craquelin: decadent marbled gianduja hazelnut-chocolate & vanilla cream ripples!
      if (Math.random() < 0.45) {
        state.oozeParticles.push({
          type: 'oil_ripple',
          x: to.sx,
          y: to.sy,
          r: 8,
          maxR: 68,
          life: 0,
          maxLife: 0.65,
          color: 'rgba(255, 240, 206, 0.72)',
        });
      }
    } else if (d.oozeType === 'lava_cake') {
      // Molten Lava Cake: thick mirror-gloss hot Belgian dark chocolate magma river!
      if (Math.random() < 0.55) {
        state.caramelStrands.push({
          x1: from.sx,
          y1: from.sy,
          x2: to.sx,
          y2: to.sy,
          life: 0,
          maxLife: 0.72,
          color: 'rgba(64, 24, 10, 0.84)',
        });
      }
    } else if (d.oozeType === 'basque') {
      // Basque Burnt Cheesecake: sculpted creamy golden cheesecake trough + silky cheese pull strands!
      if (Math.random() < 0.68) {
        state.caramelStrands.push({
          x1: from.sx,
          y1: from.sy,
          x2: to.sx,
          y2: to.sy,
          life: 0,
          maxLife: 0.78,
          color: 'rgba(255, 240, 190, 0.86)',
          width: 3.4,
        });
      }
    } else if (d.oozeType === 'truffle_soup') {
      // French Black Truffle Puff Soup: press flaky pastry shards into hot velvety velouté + bubbling cream soup!
      impulsePastryChunks(to.nx, to.ny, 0.30);
      if (Math.random() < 0.62) {
        state.oozeParticles.push({
          type: 'broth_bubble',
          x: to.sx + (Math.random() - 0.5) * 34,
          y: to.sy + (Math.random() - 0.5) * 34,
          r: 4 + Math.random() * 8,
          maxR: 13 + Math.random() * 11,
          life: 0,
          maxLife: 0.62,
        });
      }
    } else if (d.oozeType === 'smores') {
      const last = state.caramelStrands[state.caramelStrands.length - 1];
      if (!last || last.life > 0.32 || Math.hypot(from.sx - last.x2, from.sy - last.y2) > 12) {
        state.caramelStrands.push({
          x1: from.sx,
          y1: from.sy,
          x2: to.sx,
          y2: to.sy,
          life: 0,
          maxLife: 0.92,
          color: 'rgba(255, 254, 250, 0.94)',
          width: 4.4,
        });
      } else {
        last.x2 = to.sx;
        last.y2 = to.sy;
      }
    }

    advanceOozeProgress(screenDist, Math.min(1, screenDist / Math.max(1, to.time - from.time)));
  }

  function advanceOozeProgress(deltaDist, speed = 0) {
    const d = currentDish();
    state.oozeDragDist += deltaDist;
    const needed = d.oozeDistance || (['juice', 'peach_jelly', 'wax_candy', 'choux'].includes(d.oozeType) ? 440 : 720);
    state.oozeProgress = Math.min(1, state.oozeDragDist / needed);
    if (d.id === 'salted_egg' && state.oozeDragDist === deltaDist && Math.random() < 0.38) {
      state.doubleYolk = true;
      for (const side of [-1, 1]) {
        const yolk = { nx: d.shell.cx + side * 0.073, ny: d.shell.cy - side * 0.035 };
        surface.trace(yolk, yolk, 16);
      }
      addCallout('双黄暴击 · 好事成双', state.dishCX, state.dishCY - 275, d.accentColor);
      audio.play('tasting_chime', { volume: 0.58, playbackRate: 1.1 });
    }

    // Reveal random Lunar New Year Fortune slip once user sweeps gold coins >= 30%!
    if (d.oozeType === 'gold_ingot' && !state.fortuneSlip && state.oozeProgress >= 0.30) {
      state.fortuneSlip = FESTIVE_FORTUNES[Math.floor(Math.random() * FESTIVE_FORTUNES.length)];
      state.fortuneAlpha = 0.01;
      audio.play('tasting_chime', { volume: 0.72, playbackRate: 1.12 });
    }

    // Guarantee Galette des Rois hidden Fève crown discovery if user hasn't hit the exact spot by 42%!
    if (d.oozeType === 'galette' && state.galetteCrown && !state.galetteCrown.found && state.oozeProgress >= 0.42) {
      discoverGaletteCrown();
    }

    if (state.oozeSoundCooldown <= 0 && state.oozeProgress < 1) {
      playFilling(false, speed);
      vibrate('light');
    }

    if (state.oozeProgress >= 1.0 && state.stage === 2) {
      finishTasting();
    }
  }

  function finishTasting() {
    if (state.stage === 3) return;
    const d = currentDish();
    if (d.oozeType === 'gold_ingot' && !state.fortuneSlip) {
      state.fortuneSlip = FESTIVE_FORTUNES[Math.floor(Math.random() * FESTIVE_FORTUNES.length)];
    }
    if (d.oozeType === 'galette' && state.galetteCrown && !state.galetteCrown.found) {
      state.galetteCrown.found = true;
    }
    const perfection = Math.min(100, Math.round(68 + (state.critHits / Math.max(1, state.taps)) * 38 + Math.min(14, state.maxCombo * 3)));
    const oozeScore = Math.max(82, Math.min(100, Math.round(80 + state.oozeProgress * 20)));
    const grade = gradeForScore(perfection, state.maxCombo);
    const receipt = store.recordTasting(d.id, state.maxCombo, grade, state.filling, state.challenge);

    audio.stopAll();
    state.stage = 3;
    state.stage3Summary = {
      doubleYolk: state.doubleYolk,
      perfection,
      maxCombo: state.maxCombo,
      oozeScore,
      grade,
      ...receipt,
      filling: state.filling,
      won: state.challenge,
      fortune: d.oozeType === 'gold_ingot' ? state.fortuneSlip : null,
      crownFound: Boolean(d.oozeType === 'galette' && state.galetteCrown && state.galetteCrown.found),
    };
    cutlery.endDrag();
    audio.play(state.stage3Summary.crownFound ? 'crown_chime' : 'tasting_chime', { volume: 0.9 });
    vibrate('medium');
  }

  function update(dt) {
    state.time += dt;
    if (state.oozeSoundCooldown > 0) state.oozeSoundCooldown = Math.max(0, state.oozeSoundCooldown - dt);
    if (state.stage === 2) {
      state.stage2Time += dt;
      surface.update(dt);
    }

    // 30ms crisp hit-stop freeze on violent shell contact
    if (state.hitStop > 0) {
      const held = Math.min(dt, state.hitStop);
      state.hitStop -= held;
      dt -= held;
      if (!dt) return;
    }

    cutlery.update(dt);
    if (state.burst) advanceBurst(dt);

    // Dish spring recoil & micro camera shake
    if (state.recoil > 0.001) state.recoil *= Math.pow(0.0015, dt);
    else state.recoil = 0;

    if (state.shake > 0.1) {
      state.shake *= Math.pow(0.0008, dt);
      state.shakeX = (Math.random() - 0.5) * 2 * state.shake;
      state.shakeY = (Math.random() - 0.5) * 2 * state.shake;
    } else {
      state.shake = 0;
      state.shakeX = 0;
      state.shakeY = 0;
    }

    if (state.flashAlpha > 0.005) state.flashAlpha *= Math.pow(0.008, dt);
    else state.flashAlpha = 0;

    for (let i = 0; i < state.cells.length; i++) {
      if (state.cells[i].wobble > 0) state.cells[i].wobble = Math.max(0, state.cells[i].wobble - dt * 5.2);
    }

    // Update airborne real-texture Voronoi shards
    for (let i = state.flyingShards.length - 1; i >= 0; i--) {
      const sh = state.flyingShards[i];
      sh.life += dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.vy += sh.gravity * dt;
      sh.rot += sh.vrot * dt;
      const p = sh.life / sh.maxLife;
      sh.scale = 1.04 + Math.sin(Math.min(1, p * 2.2) * Math.PI) * 0.24 - p * 0.15;
      sh.alpha = p > 0.62 ? Math.max(0, 1 - (p - 0.62) / 0.38) : 1;
      if (sh.life >= sh.maxLife) state.flyingShards.splice(i, 1);
    }

    // Update crumbs
    for (let i = state.crumbs.length - 1; i >= 0; i--) {
      const c = state.crumbs[i];
      c.life += dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vy += 860 * dt;
      c.rot += c.vrot * dt;
      c.alpha = Math.max(0, 1 - c.life / c.maxLife);
      if (c.life >= c.maxLife) state.crumbs.splice(i, 1);
    }

    // Update ripples
    for (let i = state.ripples.length - 1; i >= 0; i--) {
      const rp = state.ripples[i];
      rp.r += (rp.maxR - rp.r) * Math.min(1, dt * 8.5);
      rp.alpha *= Math.pow(0.03, dt);
      if (rp.alpha < 0.02) state.ripples.splice(i, 1);
    }

    // Update Stage 2 ooze particles
    for (let i = state.oozeParticles.length - 1; i >= 0; i--) {
      const pt = state.oozeParticles[i];
      pt.life += dt;
      const p = pt.life / pt.maxLife;
      if (pt.type === 'oil_ripple') {
        pt.r = 10 + (pt.maxR - 10) * (1 - Math.pow(1 - p, 2.2));
      } else if (pt.type === 'broth_bubble') {
        pt.r = 4 + (pt.maxR - 4) * Math.sin(Math.min(1, p) * Math.PI * 0.85);
      } else if (pt.type === 'cocoa_dust' || pt.type === 'mist') {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= Math.pow(0.25, dt);
        pt.r += dt * 16;
      } else if (pt.type === 'sizzle_spark') {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 260 * dt;
      } else if (pt.type === 'crystal_star') {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= Math.pow(0.3, dt);
      } else if (pt.type === 'berry_bubble') {
        pt.x += pt.vx * dt * 0.5;
        pt.y += (pt.vy - 40) * dt;
      } else if (pt.type === 'gold_foil') {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 90 * dt;
        pt.rot += pt.vrot * dt;
      } else {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 420 * dt;
      }
      if (pt.life >= pt.maxLife) state.oozeParticles.splice(i, 1);
    }

    // Update Stage 2 bespoke physical actors (jelly wobble, ice shards, gold coins, popping candy, guoba bubbles)
    if (state.stage === 2) {
      const d = currentDish();
      // 1. White Peach Oolong whole-bowl Q-bouncy jelly wobble + colliding crystal ice shards
      if (state.jellyWobble > 0.005) {
        state.jellyPhase += dt * 16.5;
        state.jellyWobble *= Math.pow(0.14, dt);
      } else {
        state.jellyWobble = 0;
      }

      if (state.iceShards.length > 0) {
        const shRad = d.shell.rx * 0.84;
        for (let i = 0; i < state.iceShards.length; i++) {
          const s = state.iceShards[i];
          s.nx += s.vx * dt;
          s.ny += s.vy * dt;
          s.vx *= Math.pow(0.16, dt);
          s.vy *= Math.pow(0.16, dt);
          s.rot += s.vrot * dt;
          s.vrot *= Math.pow(0.3, dt);
          const dx = s.nx - d.shell.cx;
          const dy = s.ny - d.shell.cy;
          const dist = Math.hypot(dx, dy);
          if (dist > shRad) {
            const nx = dx / dist;
            const ny = dy / dist;
            s.nx = d.shell.cx + nx * shRad;
            s.ny = d.shell.cy + ny * shRad;
            s.vx = -s.vx * 0.7;
            s.vy = -s.vy * 0.7;
          }
        }
        // Ice-to-ice clink collision
        for (let i = 0; i < state.iceShards.length; i++) {
          for (let j = i + 1; j < state.iceShards.length; j++) {
            const a = state.iceShards[i];
            const b = state.iceShards[j];
            const dx = b.nx - a.nx;
            const dy = b.ny - a.ny;
            const dist = Math.hypot(dx, dy) || 0.001;
            const minD = 0.072;
            if (dist < minD) {
              const nx = dx / dist;
              const ny = dy / dist;
              const overlap = (minD - dist) * 0.5;
              a.nx -= nx * overlap;
              a.ny -= ny * overlap;
              b.nx += nx * overlap;
              b.ny += ny * overlap;
              a.vx -= nx * 0.08;
              a.vy -= ny * 0.08;
              b.vx += nx * 0.08;
              b.vy += ny * 0.08;
            }
          }
        }
      }

      // 2. Gold Ingot Box: 12 colliding 24K chocolate coins + smooth fortune banner fade-in
      if (state.fortuneSlip && state.fortuneAlpha < 1) {
        state.fortuneAlpha = Math.min(1, state.fortuneAlpha + dt * 3.2);
      }
      if (state.goldCoins.length > 0) {
        const boundR = d.shell.rx * 0.94;
        for (let i = 0; i < state.goldCoins.length; i++) {
          const c = state.goldCoins[i];
          c.nx += c.vx * dt;
          c.ny += c.vy * dt;
          c.vx *= Math.pow(0.18, dt);
          c.vy *= Math.pow(0.18, dt);
          c.rot += c.vrot * dt;
          c.vrot *= Math.pow(0.25, dt);
          const dx = c.nx - d.shell.cx;
          const dy = c.ny - d.shell.cy;
          const dist = Math.hypot(dx, dy);
          if (dist > boundR) {
            const nx = dx / dist;
            const ny = dy / dist;
            c.nx = d.shell.cx + nx * boundR;
            c.ny = d.shell.cy + ny * boundR;
            c.vx = -c.vx * 0.65;
            c.vy = -c.vy * 0.65;
          }
        }
        for (let i = 0; i < state.goldCoins.length; i++) {
          for (let j = i + 1; j < state.goldCoins.length; j++) {
            const a = state.goldCoins[i];
            const b = state.goldCoins[j];
            const dx = b.nx - a.nx;
            const dy = b.ny - a.ny;
            const dist = Math.hypot(dx, dy) || 0.001;
            const minD = a.r + b.r;
            if (dist < minD) {
              const nx = dx / dist;
              const ny = dy / dist;
              const overlap = (minD - dist) * 0.5;
              a.nx -= nx * overlap;
              a.ny -= ny * overlap;
              b.nx += nx * overlap;
              b.ny += ny * overlap;
              const relSpd = Math.hypot(b.vx - a.vx, b.vy - a.vy);
              a.vx -= nx * Math.max(0.05, relSpd * 0.45);
              a.vy -= ny * Math.max(0.05, relSpd * 0.45);
              b.vx += nx * Math.max(0.05, relSpd * 0.45);
              b.vy += ny * Math.max(0.05, relSpd * 0.45);
            }
          }
        }
      }

      // 3. Popping Candy Egg: 28 continuously hopping rainbow crystals + periodic CC0 crackle!
      if (state.poppingGrains.length > 0) {
        state.poppingSoundTimer -= dt;
        if (state.poppingSoundTimer <= 0 && state.oozeSoundCooldown <= 0 && !state.filling && !state.result) {
          audio.play('popping', { layer: 'filling', volume: 0.46, playbackRate: 0.94 + Math.random() * 0.16 });
          state.oozeSoundCooldown = 0.4;
          state.poppingSoundTimer = 0.58 + Math.random() * 0.45;
        }
        for (let i = 0; i < state.poppingGrains.length; i++) {
          const g = state.poppingGrains[i];
          g.z += g.vz * dt;
          g.vz -= 460 * dt;
          g.nx += g.vx * dt;
          g.ny += g.vy * dt;
          g.vx *= Math.pow(0.2, dt);
          g.vy *= Math.pow(0.2, dt);
          if (g.z <= 0) {
            g.z = 0;
            g.vz = 0;
            g.hopTimer -= dt * (1 + g.excited * 1.4);
            if (g.hopTimer <= 0) {
              g.vz = 75 + Math.random() * 115 * (0.65 + g.excited * 0.5);
              g.vx = (Math.random() - 0.5) * 0.09;
              g.vy = (Math.random() - 0.5) * 0.09;
              g.hopTimer = 0.18 + Math.random() * 0.52;
              g.excited = Math.max(0.45, g.excited - 0.08);
            }
          }
          // Keep grains snugly inside the oval egg rim
          const ux = (g.nx - d.shell.cx) / (d.shell.rx * 0.88);
          const uy = (g.ny - d.shell.cy) / (d.shell.ry * 0.88);
          const rad2 = ux * ux + uy * uy;
          if (rad2 > 1) {
            const inv = 1 / Math.sqrt(rad2);
            g.nx = d.shell.cx + ux * inv * d.shell.rx * 0.88;
            g.ny = d.shell.cy + uy * inv * d.shell.ry * 0.88;
          }
        }
      }

      // 4. Guoba & Truffle Soup simmering broth bubbles + floating puff pastry chunks
      for (let i = 0; i < state.guobaBubbles.length; i++) {
        const b = state.guobaBubbles[i];
        b.phase = (b.phase + dt * b.speed) % 1.0;
      }

      if (state.pastryChunks.length > 0) {
        const radLim = d.shell.rx * 0.82;
        for (let i = 0; i < state.pastryChunks.length; i++) {
          const ch = state.pastryChunks[i];
          ch.nx += ch.vx * dt;
          ch.ny += ch.vy * dt;
          ch.vx *= Math.pow(0.18, dt);
          ch.vy *= Math.pow(0.18, dt);
          ch.rot += ch.vrot * dt;
          ch.vrot *= Math.pow(0.3, dt);
          const dx = ch.nx - d.shell.cx;
          const dy = ch.ny - d.shell.cy;
          const dist = Math.hypot(dx, dy);
          if (dist > radLim) {
            const nx = dx / dist;
            const ny = dy / dist;
            ch.nx = d.shell.cx + nx * radLim;
            ch.ny = d.shell.cy + ny * radLim;
            ch.vx = -ch.vx * 0.6;
            ch.vy = -ch.vy * 0.6;
          }
        }
      }

      // 5. Galette des Rois hidden crown reveal animation
      if (state.galetteCrown && state.galetteCrown.found) {
        if (state.galetteCrown.popAnim < 1) {
          state.galetteCrown.popAnim = Math.min(1, state.galetteCrown.popAnim + dt * 3.8);
        }
        if (state.crownBannerAlpha < 1) {
          state.crownBannerAlpha = Math.min(1, state.crownBannerAlpha + dt * 3.2);
        }
      }
    }

    // Update caramel/matcha strands
    for (let i = state.caramelStrands.length - 1; i >= 0; i--) {
      state.caramelStrands[i].life += dt;
      if (state.caramelStrands[i].life >= state.caramelStrands[i].maxLife) {
        state.caramelStrands.splice(i, 1);
      }
    }

    // Update minimalist callouts
    for (let i = state.callouts.length - 1; i >= 0; i--) {
      const cl = state.callouts[i];
      cl.life += dt;
      cl.y += cl.vy * dt;
      cl.vy *= Math.pow(0.18, dt);
      if (cl.life >= cl.maxLife) state.callouts.splice(i, 1);
    }
  }

  function traceNormPoly(ctx, poly, rx, ry, size, offsetX, offsetY) {
    const ox = offsetX || 0;
    const oy = offsetY || 0;
    ctx.beginPath();
    for (let i = 0; i < poly.length; i++) {
      const px = rx + poly[i].x * size + ox;
      const py = ry + poly[i].y * size + oy;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function renderBackground(ctx, cw, ch) {
    // Full-bleed cover fit across 100% physical canvas (ZERO letterbox bars!)
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (bgImg.complete && bgImg.naturalWidth > 0) {
      const imgAspect = bgImg.naturalWidth / bgImg.naturalHeight;
      const canAspect = cw / ch;
      let dw, dh, dx, dy;
      if (canAspect > imgAspect) {
        dw = cw;
        dh = cw / imgAspect;
        dx = 0;
        dy = (ch - dh) * 0.5;
      } else {
        dh = ch;
        dw = ch * imgAspect;
        dx = (cw - dw) * 0.5;
        dy = 0;
      }
      ctx.drawImage(bgImg, dx, dy, dw, dh);
    } else {
      const g = ctx.createLinearGradient(0, 0, cw, ch);
      g.addColorStop(0, '#F1E9DC');
      g.addColorStop(1, '#DFD2C0');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cw, ch);
    }

    // Subtle soft warm spotlight focusing eye softly on hero dish center
    const d = currentDish();
    const rad = Math.max(cw, ch) * 0.62;
    const vig = ctx.createRadialGradient(cw * 0.5, ch * 0.48, rad * 0.12, cw * 0.5, ch * 0.48, rad);
    vig.addColorStop(0, d.softBgTint || 'rgba(255, 250, 240, 0.12)');
    vig.addColorStop(0.68, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(42, 30, 18, 0.14)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, cw, ch);
    ctx.restore();
  }

  function drawBrokenShell(ctx, r, imgs, d) {
    // First pass: soft drop shadow + 3D shell thickness rim for cells bordering exposed ooze
    for (let i = 0; i < state.cells.length; i++) {
      const cell = state.cells[i];
      if (cell.state === 'broken') continue;
      let bordersBroken = false;
      for (let k = 0; k < cell.neighbors.length; k++) {
        const nb = state.cells[cell.neighbors[k]];
        if (nb && nb.state === 'broken') {
          bordersBroken = true;
          break;
        }
      }
      if (!bordersBroken) continue;

      // Cast soft shadow onto glistening ooze below
      ctx.save();
      traceNormPoly(ctx, cell.poly, r.x, r.y, r.size, 4.5, 6.5);
      ctx.fillStyle = 'rgba(28, 16, 8, 0.34)';
      ctx.fill();

      // Physical 3D shell thickness edge
      traceNormPoly(ctx, cell.poly, r.x, r.y, r.size, 1.5, 4.0);
      ctx.fillStyle = d.thicknessColor;
      ctx.fill();
      ctx.restore();
    }

    // Second pass: clip & draw REAL INTACT FOOD PHOTOGRAPH onto every remaining Voronoi cell!
    for (let i = 0; i < state.cells.length; i++) {
      const cell = state.cells[i];
      if (cell.state === 'broken') continue;

      let bordersBroken = false;
      for (let k = 0; k < cell.neighbors.length; k++) {
        const nb = state.cells[cell.neighbors[k]];
        if (nb && nb.state === 'broken') {
          bordersBroken = true;
          break;
        }
      }

      const wobX = cell.wobble > 0 ? Math.sin(state.time * 55 + i) * cell.wobble * 1.6 : 0;
      const wobY = cell.wobble > 0 ? Math.cos(state.time * 50 + i) * cell.wobble * 1.6 : 0;

      ctx.save();
      const clipPoly = bordersBroken ? cell.poly : cell.expanded;
      traceNormPoly(ctx, clipPoly, r.x, r.y, r.size, wobX, wobY);
      ctx.clip();
      ctx.drawImage(imgs.intact, r.x + wobX, r.y + wobY, r.size, r.size);

      drawVeins(ctx, cell, r, wobX, wobY, d);
      ctx.restore();

      // Specular fractured edge highlight on exposed broken rim
      if (bordersBroken) {
        ctx.save();
        traceNormPoly(ctx, cell.poly, r.x, r.y, r.size, wobX, wobY);
        ctx.strokeStyle = d.crackGlowColor;
        ctx.lineWidth = 1.35;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function renderDish(ctx, options) {
    const opts = options || {};
    const d = currentDish();
    const imgs = dishImages[d.id];
    const intactReady = Boolean(imgs && imgs.intact && imgs.intact.complete && imgs.intact.naturalWidth > 0);
    const innerReady = Boolean(imgs && imgs.inner && imgs.inner.complete && imgs.inner.naturalWidth > 0);

    const r = dishScreenRect();
    const recoilScale = 1.0 - state.recoil * 0.022;
    const recoilY = state.recoil * 5.5;
    // White Peach Oolong whole-bowl elastic Q-bouncy jelly wobble!
    const jSquashX = state.jellyWobble > 0 ? (1 + Math.sin(state.jellyPhase) * state.jellyWobble * 0.036) : 1;
    const jSquashY = state.jellyWobble > 0 ? (1 - Math.sin(state.jellyPhase) * state.jellyWobble * 0.036) : 1;

    ctx.save();
    ctx.translate(r.cx + state.shakeX, r.cy + state.shakeY + recoilY);
    ctx.scale(recoilScale * jSquashX, recoilScale * jSquashY);
    ctx.translate(-r.cx, -r.cy);

    // 1. Grounded Michelin studio contact shadow beneath ceramic/wooden dish
    ctx.save();
    const shR = r.size * 0.41;
    const shG = ctx.createRadialGradient(r.cx + 14, r.cy + 24, shR * 0.55, r.cx + 14, r.cy + 24, shR * 1.15);
    shG.addColorStop(0, 'rgba(45, 32, 18, 0.30)');
    shG.addColorStop(0.65, 'rgba(45, 32, 18, 0.14)');
    shG.addColorStop(1, 'rgba(45, 32, 18, 0)');
    ctx.fillStyle = shG;
    ctx.beginPath();
    ctx.arc(r.cx + 14, r.cy + 24, shR * 1.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. Draw Inner Ooze Base Photo (includes intact outer ceramic/wood plate rim seamlessly!)
    if (innerReady) {
      ctx.save();
      if (d.shell.innerOutline && state.stage === 1 && intactReady) {
        ctx.drawImage(imgs.intact, r.x, r.y, r.size, r.size);
        traceNormPoly(ctx, state.boundary, r.x, r.y, r.size);
        ctx.clip();
      }
      ctx.drawImage(imgs.inner, r.x, r.y, r.size, r.size);
      if (state.stage === 1 && bites.length) {
        traceNormPoly(ctx, state.boundary, r.x, r.y, r.size);
        ctx.clip();
        drawBites(ctx, r, imgs.inner, d.shell);
      }
      ctx.restore();
    } else if (intactReady) {
      ctx.drawImage(imgs.intact, r.x, r.y, r.size, r.size);
    }

    // 3. Stage 2 Persistent Ooze Layer + Bespoke Dish Actors clipped strictly inside food boundary!
    if (state.stage >= 2 && state.boundary.length >= 3) {
      ctx.save();
      traceNormPoly(ctx, state.boundary, r.x, r.y, r.size);
      ctx.clip();
      if (innerReady) drawBites(ctx, r, imgs.inner, d.shell);
      if (state.filling) {
        const image = secretImages[state.filling.id];
        if (image.complete && image.naturalWidth) {
          const center = normToScreen(d.shell.cx, d.shell.cy);
          const radius = Math.min(d.shell.rx, d.shell.ry) * r.size * 0.82;
          const reveal = 1 - Math.pow(Math.max(0, 1 - state.stage2Time * 3), 3);
          const size = radius * (0.7 + 0.3 * reveal);
          ctx.globalAlpha = reveal;
          ctx.drawImage(image, center.x - size, center.y - size, size * 2, size * 2);
          ctx.globalAlpha = 1;
        }
      }
      ctx.drawImage(oozeCanvas, r.x, r.y, r.size, r.size);
      // Sample real mince and scallion from the aligned 640px filling photo.
      if (innerReady && d.id === 'eggplant') {
        for (const bit of mince) {
          const w = bit.size * r.size;
          ctx.save();
          ctx.translate(r.x + r.size * bit.x, r.y + r.size * bit.y);
          ctx.rotate(bit.angle);
          ctx.beginPath();
          ctx.ellipse(0, 0, w * 0.48, w * (bit.scallion ? 0.29 : 0.43), 0, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(imgs.inner, bit.scallion ? 286 : 244, bit.scallion ? 244 : 155,
            14, 13, -w / 2, -w / 2, w, w);
          ctx.restore();
        }
      }
      if (d.id === 'guobaorou') {
        // Short grain bundles fan out from the tear and snap back as the glaze settles.
        for (const st of state.caramelStrands) {
          const dx = st.x2 - st.x1, dy = st.y2 - st.y1;
          const len = Math.max(1, Math.hypot(dx, dy));
          const fade = Math.min(1, (st.maxLife - st.life) * 5);
          ctx.save();
          ctx.translate(st.x1, st.y1);
          ctx.rotate(Math.atan2(dy, dx));
          ctx.globalAlpha = fade * 0.86;
          ctx.lineCap = 'round';
          for (let i = -2; i <= 2; i++) {
            const end = len * fade * (0.98 - 0.08 * Math.abs(i));
            ctx.beginPath();
            ctx.moveTo(0, i * 3);
            ctx.quadraticCurveTo(end * 0.52, i * 6 - 3, end, i * 1.7);
            ctx.strokeStyle = 'rgba(108,49,16,.56)';
            ctx.lineWidth = 4;
            ctx.stroke();
            ctx.strokeStyle = i % 2 ? '#F5C999' : '#FFF1D7';
            ctx.lineWidth = 2.3;
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // 3a. Guoba & Truffle Soup simmering broth bubbles
      for (let i = 0; i < state.guobaBubbles.length; i++) {
        const b = state.guobaBubbles[i];
        const bx = r.x + b.nx * r.size;
        const by = r.y + b.ny * r.size;
        const br = b.maxR * Math.sin(b.phase * Math.PI);
        if (br < 1.5) continue;
        ctx.save();
        ctx.globalAlpha = Math.sin(b.phase * Math.PI) * 0.72;
        ctx.fillStyle = b.isCream ? 'rgba(255, 250, 236, 0.50)' : 'rgba(255, 224, 134, 0.42)';
        ctx.strokeStyle = 'rgba(255, 250, 228, 0.88)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // 3a2. Truffle Soup floating golden puff-pastry shards soaking in velouté
      for (let i = 0; i < state.pastryChunks.length; i++) {
        const ch = state.pastryChunks[i];
        const px = r.x + ch.nx * r.size;
        const py = r.y + ch.ny * r.size;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(ch.rot);
        ctx.globalAlpha = 0.92 - ch.soaked * 0.24;
        const pg = ctx.createLinearGradient(-ch.size * 0.5, -ch.size * 0.4, ch.size * 0.5, ch.size * 0.4);
        pg.addColorStop(0, '#F6CC78');
        pg.addColorStop(0.55, '#CF8428');
        pg.addColorStop(1, '#8C4810');
        ctx.fillStyle = pg;
        ctx.strokeStyle = 'rgba(255, 240, 200, 0.75)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(-ch.size * 0.55, -ch.size * 0.40, ch.size * 1.1, ch.size * 0.80, 5);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // 3a3. Galette des Rois hidden French porcelain Fève / 24K golden crown easter egg!
      if (state.galetteCrown) {
        const cr = state.galetteCrown;
        const cx = r.x + cr.nx * r.size;
        const cy = r.y + cr.ny * r.size;
        if (!cr.found) {
          // Subtle warm golden porcelain glint peeking through almond frangipane as a tease
          const pulse = 0.4 + 0.6 * Math.sin(state.time * 4.2);
          ctx.save();
          ctx.globalAlpha = 0.22 + pulse * 0.28;
          const sg = ctx.createRadialGradient(cx, cy, 2, cx, cy, 22 + pulse * 8);
          sg.addColorStop(0, 'rgba(255, 246, 198, 0.95)');
          sg.addColorStop(1, 'rgba(255, 214, 110, 0)');
          ctx.fillStyle = sg;
          ctx.beginPath();
          ctx.arc(cx, cy, 22 + pulse * 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          // Popped-up gleaming porcelain Fève golden crown resting inside the almond cream!
          const pop = cr.popAnim;
          const bounce = pop < 0.7 ? (pop / 0.7) * 1.16 : 1.16 - ((pop - 0.7) / 0.3) * 0.16;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.scale(bounce, bounce);
          // Warm golden aura halo
          const halo = ctx.createRadialGradient(0, 0, 6, 0, 0, 48);
          halo.addColorStop(0, 'rgba(255, 242, 180, 0.85)');
          halo.addColorStop(0.55, 'rgba(240, 182, 48, 0.36)');
          halo.addColorStop(1, 'rgba(240, 182, 48, 0)');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(0, 0, 48, 0, Math.PI * 2);
          ctx.fill();
          // Cream porcelain Fève medallion disc
          ctx.shadowColor = 'rgba(66, 36, 8, 0.45)';
          ctx.shadowBlur = 10;
          ctx.shadowOffsetY = 5;
          const discG = ctx.createRadialGradient(-8, -8, 3, 0, 0, 28);
          discG.addColorStop(0, '#FFFDF7');
          discG.addColorStop(0.65, '#F4E5C0');
          discG.addColorStop(1, '#D2B172');
          ctx.fillStyle = discG;
          ctx.beginPath();
          ctx.arc(0, 0, 27, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowColor = 'transparent';
          ctx.strokeStyle = '#C68B1C';
          ctx.lineWidth = 2.4;
          ctx.stroke();
          // Sculpted 24K golden royal crown silhouette in the porcelain fève center
          const crG = ctx.createLinearGradient(-16, -12, 16, 12);
          crG.addColorStop(0, '#FFF4B8');
          crG.addColorStop(0.5, '#E4A826');
          crG.addColorStop(1, '#9E680E');
          ctx.fillStyle = crG;
          ctx.beginPath();
          ctx.moveTo(-15, 9);
          ctx.lineTo(-17, -7);
          ctx.lineTo(-7, 0);
          ctx.lineTo(0, -13);
          ctx.lineTo(7, 0);
          ctx.lineTo(17, -7);
          ctx.lineTo(15, 9);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#FFF9DC';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          // 3 tiny ruby/pearl jewels along crown tips
          ctx.fillStyle = '#FFFDF5';
          ctx.beginPath();
          ctx.arc(0, -14, 2.6, 0, Math.PI * 2);
          ctx.arc(-17, -8, 2.1, 0, Math.PI * 2);
          ctx.arc(17, -8, 2.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // 3b. White Peach Oolong floating crystal ice shards
      for (let i = 0; i < state.iceShards.length; i++) {
        const sh = state.iceShards[i];
        const sx = r.x + sh.nx * r.size;
        const sy = r.y + sh.ny * r.size;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(sh.rot);
        ctx.fillStyle = 'rgba(242, 252, 255, 0.44)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.90)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.scale(sh.size, sh.size);
        ctx.lineWidth = 0.055;
        ctx.moveTo(-0.56, -0.18);
        ctx.lineTo(-0.12, -0.52);
        ctx.lineTo(0.54, -0.32);
        ctx.lineTo(0.36, 0.22);
        ctx.lineTo(-0.24, 0.46);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
        ctx.beginPath();
        ctx.moveTo(-0.5, -0.18);
        ctx.lineTo(-0.12, -0.52);
        ctx.lineTo(0.31, -0.36);
        ctx.lineTo(-0.12, -0.3);
        ctx.lineTo(-0.22, 0.39);
        ctx.fill();
        ctx.restore();
      }

      // 3c. Gold Ingot Box: 12 gleaming embossed "福" 24K chocolate coins
      for (let i = 0; i < state.goldCoins.length; i++) {
        const c = state.goldCoins[i];
        const cx = r.x + c.nx * r.size;
        const cy = r.y + c.ny * r.size;
        const rad = c.r * r.size;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(c.rot);
        ctx.shadowColor = 'rgba(42, 18, 6, 0.42)';
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 4;
        const cg = ctx.createRadialGradient(-rad * 0.3, -rad * 0.3, rad * 0.1, 0, 0, rad);
        cg.addColorStop(0, '#FFF5C0');
        cg.addColorStop(0.45, '#E9B946');
        cg.addColorStop(0.85, '#B67D1A');
        cg.addColorStop(1, '#82550D');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = 'rgba(255, 246, 204, 0.85)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, rad * 0.76, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(130, 82, 12, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.font = `700 ${Math.round(rad * 0.92)}px ${FONT_STACK}`;
        ctx.fillStyle = 'rgba(124, 74, 10, 0.75)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('福', 0, 1);
        ctx.restore();
      }

      // 3d. Popping Candy Egg: 28 continuously hopping rainbow popping candy crystals!
      for (let i = 0; i < state.poppingGrains.length; i++) {
        const g = state.poppingGrains[i];
        const gx = r.x + g.nx * r.size;
        const gy = r.y + g.ny * r.size;
        // Shadow on cream below
        ctx.save();
        ctx.fillStyle = 'rgba(60, 28, 38, 0.22)';
        ctx.beginPath();
        ctx.ellipse(gx + 2, gy + 3, g.size * 0.9, g.size * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        // Hopping sparkling crystal elevated by g.z
        const sc = 1 + Math.min(0.45, g.z * 0.015);
        ctx.translate(gx, gy - g.z);
        ctx.rotate(i * 2.4 + g.z * 0.03);
        ctx.scale(sc, sc * (0.55 + (i % 5) * 0.1));
        ctx.fillStyle = g.color;
        ctx.beginPath();
        ctx.moveTo(0, -g.size);
        ctx.lineTo(g.size * 0.88, -g.size * 0.2);
        ctx.lineTo(g.size * 0.55, g.size * 0.85);
        ctx.lineTo(-g.size * 0.65, g.size * 0.72);
        ctx.lineTo(-g.size * 0.85, -g.size * 0.35);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
        ctx.beginPath();
        ctx.arc(-g.size * 0.22, -g.size * 0.28, g.size * 0.28, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
    }

    // 4. REAL PHOTOGRAPHIC VORONOI SHELL LAYER (intact + cracked cells with 3D thickness & inner shadow)
    if (intactReady && state.stage === 1) {
      const anyBroken = state.brokenArea > 1e-6;
      if (!anyBroken) {
        // 100% pristine photograph before first tap (ZERO grid seam!)
        ctx.drawImage(imgs.intact, r.x, r.y, r.size, r.size);
      } else {
        if (!shellCached && !state.burst && !state.cells.some(c => c.wobble > 0)) {
          oozeCtx.clearRect(0, 0, OOZE_RES, OOZE_RES);
          drawBrokenShell(oozeCtx, { x: 0, y: 0, size: OOZE_RES }, imgs, d);
          shellCached = true;
        }
        if (shellCached) ctx.drawImage(oozeCanvas, r.x, r.y, r.size, r.size);
        else drawBrokenShell(ctx, r, imgs, d);
      }

      // 5. Stage 1 Sweet-Spot "琥珀张力点" delicate breathing starlight glints
      if (opts.showSweetSpots !== false) {
        for (let k = 0; k < state.sweetSpots.length; k++) {
          const sp = state.cells[state.sweetSpots[k]];
          if (!sp || sp.state === 'broken') continue;
          const sx = r.x + sp.cx * r.size;
          const sy = r.y + sp.cy * r.size;
          const pulse = 0.5 + 0.5 * Math.sin(state.time * 3.6 + k * 2.1);
          drawTensionGlint(ctx, sx, sy, pulse, d.crackGlowColor);
        }
      }
    }

    // 6. Subtle rising warm steam curls on hot Crème Brûlée
    if (d.hasSteam) {
      ctx.save();
      for (let i = 0; i < state.steamWisps.length; i++) {
        const w = state.steamWisps[i];
        const prog = (state.time * w.speed + w.phase) % 1.0;
        const alpha = Math.sin(prog * Math.PI) * 0.13;
        if (alpha <= 0.01) continue;
        const bx = r.cx + w.offsetX + Math.sin(prog * 5 + w.phase) * w.amp;
        const by = r.cy - 20 - prog * 185;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(Math.sin(prog * 6 + w.phase) * 0.4);
        ctx.scale(0.46 + prog * 0.32, 1.8);
        const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 34 + prog * 28);
        g.addColorStop(0, `rgba(255, 252, 246, ${alpha})`);
        g.addColorStop(1, 'rgba(255, 252, 246, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 34 + prog * 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    ctx.restore(); // End dish recoil/shake group

    // 7. Caramel / Matcha / Basque Cheese / S'mores Marshmallow stretchy silk strands (Stage 2)
    for (let i = Math.max(0, state.caramelStrands.length - 2); d.id !== 'guobaorou' && i < state.caramelStrands.length; i++) {
      const st = state.caramelStrands[i];
      const a = Math.max(0, 1 - st.life / st.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = st.color;
      ctx.lineWidth = (st.width || 2.6) * a;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(st.x1, st.y1);
      ctx.quadraticCurveTo(
        (st.x1 + st.x2) * 0.5,
        (st.y1 + st.y2) * 0.5 + 14 * (1 - a),
        cutlery.actor.dragging ? cutlery.actor.x : st.x2,
        cutlery.actor.dragging ? cutlery.actor.y : st.y2
      );
      ctx.stroke();
      ctx.restore();
    }

    // 8. Stage 2 dynamic ooze particles (oil ripples, cocoa dust, broth bubbles, sizzle sparks, crystal stars, juice, gold foil)
    for (let i = 0; i < state.oozeParticles.length; i++) {
      const pt = state.oozeParticles[i];
      const p = pt.life / pt.maxLife;
      const a = Math.max(0, 1 - p);
      ctx.save();
      ctx.globalAlpha = a;
      if (pt.type === 'oil_ripple') {
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = 1.8 * a;
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, pt.r, pt.r * 0.74, pt.x, 0.2, 2.5);
        ctx.stroke();
      } else if (pt.type === 'mist') {
        const fog = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, pt.r);
        fog.addColorStop(0, 'rgba(239,249,255,.52)');
        fog.addColorStop(1, 'rgba(249,252,255,0)');
        ctx.fillStyle = fog;
        ctx.fillRect(pt.x - pt.r, pt.y - pt.r, pt.r * 2, pt.r * 2);
      } else if (pt.type === 'cocoa_dust') {
        const cg = ctx.createRadialGradient(pt.x, pt.y, 1, pt.x, pt.y, pt.r);
        cg.addColorStop(0, `rgba(92, 48, 24, ${0.42 * a})`);
        cg.addColorStop(1, 'rgba(92, 48, 24, 0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, pt.r, pt.r * 0.74, pt.x, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(65,28,8,.68)';
        for (let j = 0; j < 12; j++) {
          ctx.fillRect(pt.x + Math.cos(j * 4) * pt.r * j / 8, pt.y + Math.sin(j * 9) * pt.r, 1.6, 1.4);
        }
      } else if (pt.type === 'broth_bubble') {
        ctx.fillStyle = 'rgba(255, 224, 128, 0.45)';
        ctx.strokeStyle = 'rgba(255, 250, 224, 0.9)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, pt.r * 0.6, pt.r * 0.48, pt.x, 3.3, 4.95);
        ctx.stroke();
      } else if (pt.type === 'sizzle_spark') {
        ctx.fillStyle = '#FFE286';
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, pt.r, pt.r * 0.46, Math.atan2(pt.vy, pt.vx), 0, Math.PI * 2);
        ctx.fill();
      } else if (pt.type === 'crystal_star') {
        const arm = pt.size * (0.65 + 0.55 * Math.sin(p * Math.PI));
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y - arm);
        ctx.quadraticCurveTo(pt.x + 2, pt.y - 2, pt.x + arm, pt.y);
        ctx.quadraticCurveTo(pt.x + 2, pt.y + 2, pt.x, pt.y + arm);
        ctx.quadraticCurveTo(pt.x - 2, pt.y + 2, pt.x - arm, pt.y);
        ctx.quadraticCurveTo(pt.x - 2, pt.y - 2, pt.x, pt.y - arm);
        ctx.closePath();
        ctx.fill();
      } else if (pt.type === 'berry_bubble') {
        ctx.fillStyle = 'rgba(255, 195, 208, 0.45)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (pt.type === 'gold_foil') {
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.rot);
        ctx.scale(pt.size, pt.size * Math.cos(pt.rot));
        ctx.fillStyle = Math.sin(pt.rot) > 0 ? '#fff2a7' : '#c68814';
        ctx.beginPath();
        ctx.moveTo(-0.7, -0.3);
        ctx.lineTo(0.15, -0.5);
        ctx.lineTo(0.56, 0.18);
        ctx.lineTo(-0.18, 0.51);
        ctx.fill();
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.ellipse(pt.x, pt.y, pt.r * 1.2, pt.r * 0.66, Math.atan2(pt.vy, pt.vx), 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.beginPath();
        ctx.arc(pt.x - pt.r * 0.3, pt.y - pt.r * 0.3, pt.r * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 8b. Gold Ingot Box: Floating Lunar New Year Fortune Slip banner in Stage 2!
    if (state.stage === 2 && state.fortuneSlip && state.fortuneAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = state.fortuneAlpha;
      const fw = 380;
      const fh = 76;
      const fx = state.dishCX - fw * 0.5;
      const fy = state.dishCY - r.size * 0.42 - 36;
      drawGlassPill(ctx, fx, fy, fw, fh, {
        radius: 22,
        fillTop: 'rgba(182, 34, 24, 0.94)',
        fillBottom: 'rgba(142, 20, 16, 0.96)',
        borderColor: 'rgba(250, 218, 130, 0.78)',
      });
      drawFittedText(ctx, `🧧 新春吉签 ·「${state.fortuneSlip.title}」`, state.dishCX, fy + 28, fw - 36, 25, '700', '#FCE7A8', 'center');
      drawFittedText(ctx, state.fortuneSlip.sub, state.dishCX, fy + 56, fw - 36, 18, '500', 'rgba(255, 240, 214, 0.92)', 'center');
      ctx.restore();
    }

    // 8c. Galette des Rois: Royal Crown Easter Egg celebration banner in Stage 2!
    if (state.stage === 2 && state.galetteCrown && state.galetteCrown.found && state.crownBannerAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = state.crownBannerAlpha;
      const fw = 446;
      const fh = 76;
      const fx = state.dishCX - fw * 0.5;
      const fy = state.dishCY - r.size * 0.42 - 36;
      drawGlassPill(ctx, fx, fy, fw, fh, {
        radius: 22,
        fillTop: 'rgba(186, 132, 24, 0.94)',
        fillBottom: 'rgba(136, 90, 14, 0.96)',
        borderColor: 'rgba(255, 244, 198, 0.86)',
      });
      drawFittedText(ctx, '👑 挖到幸运瓷偶 · 今日加冕国王！', state.dishCX, fy + 28, fw - 34, 24, '700', '#FFF9E0', 'center');
      drawFittedText(ctx, '法式主显节隐藏 Fève 瓷偶彩蛋已收入赏味卡', state.dishCX, fy + 56, fw - 34, 18, '500', 'rgba(255, 244, 214, 0.92)', 'center');
      ctx.restore();
    }
    // 9. Impact ripples
    for (let i = 0; i < state.ripples.length; i++) {
      const rp = state.ripples[i];
      ctx.save();
      ctx.globalAlpha = rp.alpha * 0.45;
      ctx.strokeStyle = rp.color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 3.14, 4.82);
      ctx.stroke();
      ctx.restore();
    }

    // 10. AIRBORNE TUMBLING REAL-TEXTURE VORONOI SHARDS!
    for (let i = 0; i < state.flyingShards.length; i++) {
      const sh = state.flyingShards[i];
      const shImgs = dishImages[sh.dishId];
      const texture = shImgs && shImgs[sh.layer];
      if (!texture || !texture.complete || !texture.naturalWidth) continue;
      const or = sh.originRect;
      const pivotX = or.x + sh.cx * or.size;
      const pivotY = or.y + sh.cy * or.size;

      // Soft airborne shadow
      ctx.save();
      ctx.globalAlpha = sh.alpha * 0.24;
      ctx.translate(pivotX + sh.x + 12, pivotY + sh.y + 18);
      ctx.rotate(sh.rot);
      ctx.scale(sh.scale, sh.scale * (0.2 + 0.8 * Math.abs(Math.cos(sh.life * sh.spin))));
      ctx.translate(-pivotX, -pivotY);
      traceNormPoly(ctx, sh.poly, or.x, or.y, or.size);
      ctx.fillStyle = '#26170C';
      ctx.fill();
      ctx.restore();

      // Textured shard with 3D thickness backing + specular edge
      ctx.save();
      ctx.globalAlpha = sh.alpha;
      ctx.translate(pivotX + sh.x, pivotY + sh.y);
      ctx.rotate(sh.rot);
      ctx.scale(sh.scale, sh.scale * (0.2 + 0.8 * Math.abs(Math.cos(sh.life * sh.spin))));
      ctx.translate(-pivotX, -pivotY);

      // 3D dark underside thickness
      traceNormPoly(ctx, sh.poly, or.x, or.y, or.size, 2, 4.5);
      ctx.fillStyle = d.thicknessColor;
      ctx.fill();

      // Clipped real food shell photograph!
      traceNormPoly(ctx, sh.poly, or.x, or.y, or.size);
      ctx.clip();
      ctx.drawImage(texture, or.x, or.y, or.size, or.size);
      ctx.restore();

      // Bright edge glint
      ctx.save();
      ctx.globalAlpha = sh.alpha * 0.85;
      ctx.translate(pivotX + sh.x, pivotY + sh.y);
      ctx.rotate(sh.rot);
      ctx.scale(sh.scale, sh.scale * (0.2 + 0.8 * Math.abs(Math.cos(sh.life * sh.spin))));
      ctx.translate(-pivotX, -pivotY);
      traceNormPoly(ctx, sh.poly, or.x, or.y, or.size);
      ctx.strokeStyle = d.crackGlowColor;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }

    // 11. Micro sugar/eggshell/chocolate flying crumbs
    for (let i = 0; i < state.crumbs.length; i++) {
      const c = state.crumbs[i];
      ctx.save();
      ctx.globalAlpha = c.alpha;
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      if (c.sesame) {
        ctx.fillStyle = '#FFFAE1';
        ctx.strokeStyle = '#AD782F';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.ellipse(0, 0, c.size, c.size * 0.47, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        continue;
      }
      if (profile === pastry) {
        ctx.scale(1.45, 0.72);
        ctx.fillStyle = '#96501a';
        ctx.fillRect(-c.size * 0.56, 0, c.size, 2.8);
        ctx.fillStyle = '#ffe4a2';
        ctx.fillRect(-c.size * 0.55, -1, c.size * 0.88, 1.8);
      }
      ctx.fillStyle = c.color;
      ctx.beginPath();
      ctx.moveTo(-c.size * 0.6, -c.size * 0.4);
      ctx.lineTo(c.size * 0.7, -c.size * 0.2);
      ctx.lineTo(c.size * 0.2, c.size * 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 12. Subtle golden specular flash on crit/burst
    if (state.flashAlpha > 0.01) {
      ctx.save();
      const fg = ctx.createRadialGradient(r.cx, r.cy, 20, r.cx, r.cy, r.size * 0.55);
      fg.addColorStop(0, `rgba(255, 248, 224, ${state.flashAlpha})`);
      fg.addColorStop(1, 'rgba(255, 248, 224, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(r.cx, r.cy, r.size * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 13. Floating cutlery actor (hidden only when Stage 3 Tasting Card is open)
    if (state.stage !== 3 && opts.showCutlery !== false) {
      cutlery.render(ctx, currentCutleryId());
    }

    // 14. Minimalist floating combo/crit callouts
    for (let i = 0; i < state.callouts.length; i++) {
      const cl = state.callouts[i];
      const p = cl.life / cl.maxLife;
      const alpha = p < 0.15 ? p / 0.15 : Math.max(0, 1 - (p - 0.15) / 0.85);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = `700 28px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(255, 252, 246, 0.92)';
      ctx.shadowBlur = 12;
      ctx.fillStyle = cl.color;
      ctx.fillText(cl.text, cl.x, cl.y);
      ctx.restore();
    }
  }

  function drawTensionGlint(ctx, x, y, pulse, glowColor) {
    ctx.save();
    // Soft warm amber halo
    const rOuter = 45 - pulse * 14;
    const g = ctx.createRadialGradient(x, y, 2, x, y, rOuter);
    g.addColorStop(0, 'rgba(255, 252, 238, 0.92)');
    g.addColorStop(0.35, 'rgba(255, 224, 148, 0.52)');
    g.addColorStop(1, 'rgba(255, 210, 120, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rOuter, 0, Math.PI * 2);
    ctx.fill();

    // Whisper-thin breathing specular ring
    ctx.strokeStyle = glowColor || 'rgba(255, 244, 210, 0.82)';
    ctx.globalAlpha = 0.32 + (1 - pulse) * 0.45;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, y, 30 - pulse * 15, 2.7, 7.6);
    ctx.stroke();

    // Delicate 4-point starlight sparkle
    ctx.globalAlpha = 0.72 + pulse * 0.28;
    ctx.fillStyle = '#FFFDF5';
    const arm = 10 + pulse * 6;
    const thick = 2.4;
    ctx.beginPath();
    ctx.moveTo(x, y - arm);
    ctx.quadraticCurveTo(x + thick, y - thick, x + arm, y);
    ctx.quadraticCurveTo(x + thick, y + thick, x, y + arm);
    ctx.quadraticCurveTo(x - thick, y + thick, x - arm, y);
    ctx.quadraticCurveTo(x - thick, y - thick, x, y - arm);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function isReadyToRender() {
    const d = currentDish();
    const imgs = dishImages[d.id];
    return Boolean(bgImg.naturalWidth && imgs && imgs.intact && imgs.intact.naturalWidth);
  }

  // Initialize dish 0 (Crème Brûlée) immediately
  resetDish(0, true);

  return {
    state,
    dishImages,
    cutlery,
    currentDish,
    currentCutleryId,
    ensureDishImages,
    preloadCategory,
    resetDish,
    enterStage2Direct,
    setDishAnchor,
    tapDish,
    beginOozeDrag,
    moveOozeDrag,
    endOozeDrag,
    finishTasting,
    update,
    renderBackground,
    renderDish,
    isReadyToRender,
  };
}
