// Radius, food colour, shadow colour, concave profile.
const materials = {
  grape: [15, 0xd6ed70, 0x637b16],
  blueberry: [23, 0xb32a69, 0x390727],
  banana: [30, 0xffdf87, 0x9d4d0d, true],
  magnum: [38, 0xfff9e9, 0xa87f55, true],
  lamb: [24, 0xffe5df, 0xdf4866],
  carrot: [22, 0xffae19, 0xb74100],
  scoop: [35, 0xffdf94, 0x8d3907, true],
  tiramisu: [39, 0xfbe5bf, 0x55260f, true],
  basque: [36, 0xffedb1, 0xb56920, true],
  galette: [33, 0xf7cc79, 0x823710, true],
  roast_pork: [13, 0xffb938, 0x993206],
  guobaorou: [16, 0xffbd48, 0x913e0b],
  eggplant: [23, 0xffda83, 0x61220f, true],
  green_eggplant: [29, 0xfff9da, 0x9e7727, true],
  croissant: [25, 0xb6c754, 0x45520c],
  oil: [17, 0xff7614, 0xa01502],
  matcha: [22, 0x8fae38, 0x233907],
  lava_cake: [24, 0x78391e, 0x210904],
  juice: [16, 0xf42a49, 0x910925],
  wax_candy: [19, 0xef478b, 0x661050],
  choux: [26, 0xffe7ad, 0x642a0f],
  millefeuille: [24, 0xfff2cf, 0xbd731c],
  smores: [21, 0xfffcf4, 0x763619],
  popping_egg: [17, 0xff869a, 0xba1743],
  kohakutou: [11, 0xffebff, 0x9777c8],
  gold_ingot: [13, 0x904916, 0x491902],
  guoba: [15, 0xffbd50, 0xb34806],
  truffle_soup: [18, 0xf3dfb5, 0x92673d],
};

export function createSurface(ctx, size) {
  // Keep one signed distance field: overlapping tracks fuse instead of darkening.
  const field = new Float32Array(size * size);
  const pixels = ctx.getImageData(0, 0, size, size);
  const data = pixels.data;
  const drops = [];
  let travel = 0;
  let radius = 0;
  let nextDrop = 0;
  let material;

  function reset(type) {
    material = materials[type];
    field.fill(0);
    data.fill(0);
    drops.length = 0;
    ctx.clearRect(0, 0, size, size);
  }

  function deposit(x, y, r) {
    const reach = r * 1.28;
    const left = Math.max(1, Math.floor(x - reach));
    const right = Math.min(size - 2, Math.ceil(x + reach));
    const top = Math.max(1, Math.floor(y - reach));
    const bottom = Math.min(size - 2, Math.ceil(y + reach));
    for (let j = top; j <= bottom; j++) {
      const dy = (j - y) / r;
      for (let i = left; i <= right; i++) {
        const dx = (i - x) / r;
        const k = j * size + i;
        const h = 1.56 - dx * dx - dy * dy;
        if (h > field[k]) field[k] = h;
      }
    }
  }

  function shade(x, y, w, h) {
    const [base, light, dark, scoop] = material;
    const left = Math.max(1, Math.floor(x));
    const top = Math.max(1, Math.floor(y));
    const right = Math.min(size - 1, Math.ceil(x + w));
    const bottom = Math.min(size - 1, Math.ceil(y + h));
    for (let j = top; j < bottom; j++) {
      for (let i = left; i < right; i++) {
        const k = j * size + i;
        const height = field[k];
        if (!height) continue;
        const grain = ((Math.imul(k ^ (k >>> 8), 1597334677) >>> 16) / 65535) - 0.5;
        const wave = Math.sin(i * 0.31 + Math.sin(j * 0.22)) * Math.cos(j * 0.23);
        const depth = height - 0.56 + (wave + grain) * (scoop ? 0.095 : 0.044);
        const nx = (field[k + 1] - field[k - 1]) * base * 0.25;
        const ny = (field[k + size] - field[k - size]) * base * 0.25;
        const sun = (nx * 0.55 + ny * 0.83) / Math.sqrt(0.36 + nx * nx + ny * ny);
        let tone, alpha, gloss;
        if (scoop) {
          const rim = Math.exp(-95 * (depth + 0.08) ** 2);
          tone = 0.73 - 0.52 * sun - 0.36 * Math.exp(-12 * (depth - 0.27) ** 2) + rim * (0.55 + sun);
          alpha = Math.min(0.86, (depth + 0.55) * 2.1) - 0.26 * Math.max(0, depth);
          gloss = rim * (0.28 + 0.32 * wave) + Math.max(0, -sun - 0.65) * 1.6;
        } else {
          tone = 0.62 + 0.35 * sun + 0.22 * depth;
          alpha = depth < 0 ? 0.44 * (1 + depth * 1.8) : Math.min(0.91, 0.57 + depth * 2);
          if (depth < 0.08) tone *= 0.38;
          const spec = (sun - 0.72 + 0.065 * wave) ** 2 + (nx * 0.83 - ny * 0.55) ** 2 * 0.028;
          gloss = depth > 0.04 ? Math.exp(-84 * spec) * (0.86 + wave * 0.34) : 0;
          if (depth > 0.18 && depth < 0.44 && sun > 0.2) {
            gloss += Math.exp(-500 * (depth - 0.31) ** 2) * (0.52 + 0.44 * wave);
          }
        }
        tone += grain * (scoop ? 0.13 : 0.052) + wave * 0.045;
        if (material === materials.guobaorou) alpha *= 0.46 + 0.52 * gloss;
        if (material === materials.eggplant) {
          // Soft flesh piles up on the sides; soy glaze collects in the hollow.
          const sauce = Math.max(0, depth - 0.42 + wave * 0.18);
          tone -= sauce * 0.83;
          gloss += sauce * Math.max(0, sun + wave * 0.6);
          alpha = alpha * 0.58 + sauce * 0.42;
        }
        if (grain > 0.478 && depth > 0) tone *= 0.52;
        for (let c = 0; c < 3; c++) {
          const shift = 16 - c * 8;
          const lo = (dark >> shift) & 255;
          const value = lo + (((light >> shift) & 255) - lo) * tone;
          data[k * 4 + c] = value + (255 - value) * gloss;
        }
        data[k * 4 + 3] = alpha * 255;
      }
    }
    ctx.putImageData(pixels, 0, 0, left, top, right - left, bottom - top);
  }

  function trace(from, to, elapsed) {
    if (!material) return;
    const [base, , , scoop] = material;
    const x = from.nx * size, y = from.ny * size;
    const dx = to.nx * size - x, dy = to.ny * size - y;
    const dist = Math.hypot(dx, dy);
    if (!dist) {
      travel = Math.random() * 200;
      radius = base * (scoop ? 0.52 : 0.88);
      nextDrop = travel + 18;
    }
    const pressure = 1.17 - Math.min(0.58, dist / Math.max(8, elapsed) * 0.28);
    const steps = Math.max(1, Math.ceil(dist / 3));
    for (let n = 1; n <= steps; n++) {
      travel += dist / steps;
      const swell = Math.sin(travel * 0.058) * 0.31 + Math.cos(travel * 0.137) * 0.14;
      radius += (base * pressure * (1 + swell * (scoop ? 0.55 : 1)) - radius) * 0.23;
      const px = x + dx * n / steps + 3 * Math.sin(travel * 0.077);
      const py = y + dy * n / steps + 4 * Math.sin(travel * 0.047);
      deposit(px, py, radius);
      if (travel >= nextDrop) {
        nextDrop = travel + 19 + Math.random() * 49;
        const a = Math.random() * Math.PI * 2;
        const bx = px + Math.cos(a) * radius * 1.12;
        const by = py + Math.sin(a) * radius;
        const r = radius * (0.14 + Math.random() * 0.27);
        if (!scoop) deposit(bx, by, r);
        if (!scoop && drops.length < 8) drops.push({ x: bx, y: by, r, age: 0 });
      }
    }
    const pad = base * 3 + 8;
    shade(Math.min(x, x + dx) - pad, Math.min(y, y + dy) - pad, Math.abs(dx) + pad * 2, Math.abs(dy) + pad * 2);
  }

  function update(dt) {
    for (let i = drops.length - 1; i >= 0; i--) {
      const drop = drops[i];
      drop.age += dt;
      drop.y += dt * (1 - drop.age) * 26;
      drop.r += dt * 1.8;
      deposit(drop.x, drop.y, drop.r);
      const pad = drop.r * 1.4 + 2;
      shade(drop.x - pad, drop.y - pad, 2 * pad, 2 * pad);
      if (drop.age >= 1) drops.splice(i, 1);
    }
  }
  return { reset, trace, update };
}
