// Organic Voronoi shell fracture generator clipped accurately to circle or rounded-square dish shells.
// Coordinates live in normalized dish image space [0..1] x [0..1] so textures clip 1:1 with zero drift.

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Sutherland-Hodgman half-plane clip: keep points where dot(p - mid, dir) <= 0
function clipPolygonHalfPlane(poly, mx, my, nx, ny) {
  if (!poly || poly.length < 3) return [];
  const out = [];
  const len = poly.length;
  for (let i = 0; i < len; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % len];
    const da = (a.x - mx) * nx + (a.y - my) * ny;
    const db = (b.x - mx) * nx + (b.y - my) * ny;
    const aIn = da <= 1e-6;
    const bIn = db <= 1e-6;
    if (aIn) {
      out.push(a);
      if (!bIn) {
        const t = da / (da - db);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    } else if (bIn) {
      const t = da / (da - db);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  return out;
}

function buildBoundaryPolygon(shell) {
  const pts = [];
  if (shell.shape === 'roundrect') {
    const cx = shell.cx;
    const cy = shell.cy;
    const rx = shell.rx;
    const ry = shell.ry;
    const r = Math.min(shell.corner || 0.05, rx * 0.45, ry * 0.45);
    const corners = [
      { cx: cx + rx - r, cy: cy - ry + r, a0: -Math.PI / 2, a1: 0 },
      { cx: cx + rx - r, cy: cy + ry - r, a0: 0, a1: Math.PI / 2 },
      { cx: cx - rx + r, cy: cy + ry - r, a0: Math.PI / 2, a1: Math.PI },
      { cx: cx - rx + r, cy: cy - ry + r, a0: Math.PI, a1: Math.PI * 1.5 },
    ];
    const segsPerCorner = 9;
    for (let c = 0; c < corners.length; c++) {
      const k = corners[c];
      for (let s = 0; s <= segsPerCorner; s++) {
        const a = k.a0 + (k.a1 - k.a0) * (s / segsPerCorner);
        pts.push({ x: k.cx + Math.cos(a) * r, y: k.cy + Math.sin(a) * r });
      }
    }
  } else {
    const segs = 48;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push({
        x: shell.cx + Math.cos(a) * shell.rx,
        y: shell.cy + Math.sin(a) * shell.ry,
      });
    }
  }
  return pts;
}

function polygonAreaAndCentroid(poly) {
  let area2 = 0;
  let cx = 0;
  let cy = 0;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const cross = a.x * b.y - b.x * a.y;
    area2 += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  const area = Math.abs(area2) * 0.5;
  if (Math.abs(area2) < 1e-8) {
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < n; i++) {
      sx += poly[i].x;
      sy += poly[i].y;
    }
    return { area: 0, cx: sx / Math.max(1, n), cy: sy / Math.max(1, n) };
  }
  return { area, cx: cx / (3 * area2), cy: cy / (3 * area2) };
}

export function isInsideShell(shell, nx, ny) {
  const dx = nx - shell.cx;
  const dy = ny - shell.cy + (shell.bend || 0) * dx * dx;
  if (shell.shape === 'roundrect') {
    const r = Math.min(shell.corner || 0.05, shell.rx * 0.45, shell.ry * 0.45);
    const ix = Math.max(0, Math.abs(dx) - (shell.rx - r));
    const iy = Math.max(0, Math.abs(dy) - (shell.ry - r));
    return ix * ix + iy * iy <= r * r;
  }
  const u = dx / shell.rx;
  const v = dy / shell.ry;
  return u * u + v * v <= 1.0;
}

export function generateShellCells(shell, count, seed) {
  const rand = mulberry32(seed || 1337);
  const seeds = [];

  // Organic concentric rings + slight golden-angle jitter for super natural shattering chunks
  const rings = count >= 28 ? [1, 7, 13, count - 21] : [1, 6, 10, count - 17];
  const radii = [0.05, 0.34, 0.64, 0.88];

  for (let rIdx = 0; rIdx < rings.length; rIdx++) {
    const n = Math.max(1, rings[rIdx]);
    const baseR = radii[rIdx];
    const phase = rand() * Math.PI * 2;
    for (let k = 0; k < n; k++) {
      const angle = phase + (k / n) * Math.PI * 2 + (rand() - 0.5) * (0.42 / Math.max(1, rIdx));
      const rad = baseR * (0.86 + rand() * 0.24);
      let sx = shell.cx + Math.cos(angle) * shell.rx * rad;
      let sy = shell.cy + Math.sin(angle) * shell.ry * rad;
      if (shell.shape === 'roundrect') {
        sx = Math.max(shell.cx - shell.rx * 0.88, Math.min(shell.cx + shell.rx * 0.88, sx));
        sy = Math.max(shell.cy - shell.ry * 0.88, Math.min(shell.cy + shell.ry * 0.88, sy));
      }
      seeds.push({ x: sx, y: sy });
    }
  }

  const boundary = buildBoundaryPolygon(shell);
  const cells = [];

  for (let i = 0; i < seeds.length; i++) {
    const si = seeds[i];
    let poly = boundary.slice();
    for (let j = 0; j < seeds.length; j++) {
      if (i === j) continue;
      const sj = seeds[j];
      const mx = (si.x + sj.x) * 0.5;
      const my = (si.y + sj.y) * 0.5;
      const nx = sj.x - si.x;
      const ny = sj.y - si.y;
      poly = clipPolygonHalfPlane(poly, mx, my, nx, ny);
      if (poly.length < 3) break;
    }
    if (poly.length < 3) continue;
    const stats = polygonAreaAndCentroid(poly);
    if (stats.area < 1e-5) continue;

    // Canonical endpoint ordering makes both faces share the same chipped edge.
    const chipped = [];
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k], b = poly[(k + 1) % poly.length];
      chipped.push(a);
      const dx = b.x - a.x, dy = b.y - a.y;
      if (dx * dx + dy * dy < 0.0016) continue;
      const sign = Math.abs(dx) > Math.abs(dy) ? Math.sign(dx) : Math.sign(dy);
      const rough = Math.min(0.004, Math.hypot(dx, dy) * 0.045) / Math.hypot(dx, dy);
      for (let j = 1; j < 6; j++) {
        const notch = (j % 2 ? 1 : -0.7) * rough * sign;
        chipped.push({ x: a.x + dx * j / 6 - dy * notch, y: a.y + dy * j / 6 + dx * notch });
      }
    }
    poly = chipped;
    const expanded = poly.map((p) => {
      const vx = p.x - stats.cx;
      const vy = p.y - stats.cy;
      const dist = Math.hypot(vx, vy) || 1;
      return {
        x: p.x + (vx / dist) * 0.0022,
        y: p.y + (vy / dist) * 0.0022,
      };
    });

    cells.push({
      id: cells.length,
      poly,
      expanded,
      cx: stats.cx,
      cy: stats.cy,
      area: stats.area,
      state: 'intact', // 'intact' | 'cracked' | 'broken'
      crackLevel: 0,   // 0 = pristine, 1 = hairline web, 2 = deep crack
      neighbors: [],
      wobble: 0,
      fractureLines: [],
    });
  }

  // Build neighbor graph by vertex proximity between polygons
  for (let i = 0; i < cells.length; i++) {
    const pi = cells[i].poly;
    for (let j = i + 1; j < cells.length; j++) {
      const pj = cells[j].poly;
      let shared = 0;
      for (let a = 0; a < pi.length; a++) {
        for (let b = 0; b < pj.length; b++) {
          const dx = pi[a].x - pj[b].x, dy = pi[a].y - pj[b].y;
          if (dx * dx + dy * dy < 0.00003025) {
            shared++;
            break;
          }
        }
        if (shared >= 2) break;
      }
      if (shared >= 2) {
        cells[i].neighbors.push(j);
        cells[j].neighbors.push(i);
      }
    }
  }

  // Tessellate the straight edges before bending; the same inverse maps touches.
  if (shell.bend) {
    const bend = p => ({ x: p.x, y: p.y - shell.bend * (p.x - shell.cx) ** 2 });
    const contour = [];
    for (let i = 0; i < boundary.length; i++) {
      const a = boundary[i], b = boundary[(i + 1) % boundary.length];
      const count = Math.max(1, Math.ceil(Math.abs(b.x - a.x) * 48));
      for (let j = 0; j < count; j++) {
        contour.push(bend({ x: a.x + (b.x - a.x) * j / count, y: a.y + (b.y - a.y) * j / count }));
      }
    }
    for (const cell of cells) {
      cell.poly = cell.poly.map(bend);
      cell.expanded = cell.expanded.map(bend);
      cell.cy -= shell.bend * (cell.cx - shell.cx) ** 2;
    }
    return { cells, boundary: contour };
  }
  return { cells, boundary };
}

export function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}
