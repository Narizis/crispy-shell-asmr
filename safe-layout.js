// Safe-area & centered-priority layout helper for mobile (viewport-fit=cover) and desktop/iframe stages.
export const DESIGN_W = 720;
export const DESIGN_H = 1560;

export function fallbackSafeRect(W, H) {
  return {
    left: W * 0.035,
    top: H * 0.024,
    right: W * 0.965,
    bottom: H * 0.982,
  };
}

function clampRect(r, W, H) {
  const left = Math.max(0, Math.min(W, r.left));
  const top = Math.max(0, Math.min(H, r.top));
  const right = Math.max(left, Math.min(W, r.right));
  const bottom = Math.max(top, Math.min(H, r.bottom));
  return { left, top, right, bottom };
}

function normalizeAvoidAreas(rawAreas, toDesign, W, H) {
  if (!Array.isArray(rawAreas)) return [];
  const out = [];
  for (let i = 0; i < rawAreas.length; i++) {
    const a = rawAreas[i];
    if (!a) continue;
    const x1 = Number.isFinite(a.left) ? a.left : (Number.isFinite(a.x) ? a.x : null);
    const y1 = Number.isFinite(a.top) ? a.top : (Number.isFinite(a.y) ? a.y : null);
    const x2 = Number.isFinite(a.right) ? a.right : (x1 !== null && Number.isFinite(a.width) ? x1 + a.width : null);
    const y2 = Number.isFinite(a.bottom) ? a.bottom : (y1 !== null && Number.isFinite(a.height) ? y1 + a.height : null);
    if (x1 === null || y1 === null || x2 === null || y2 === null) continue;
    const p1 = toDesign(x1, y1);
    const p2 = toDesign(x2, y2);
    const rect = clampRect({ left: p1.x, top: p1.y, right: p2.x, bottom: p2.y }, W, H);
    if (rect.right - rect.left > 1 && rect.bottom - rect.top > 1) {
      out.push(rect);
    }
  }
  return out;
}

export function resolveSafeRegions(W, H, snapshot, toDesign) {
  const fallback = fallbackSafeRect(W, H);
  let safe = fallback;
  if (snapshot && snapshot.safeArea) {
    const s = snapshot.safeArea;
    const x1 = Number.isFinite(s.left) ? s.left : (Number.isFinite(s.x) ? s.x : null);
    const y1 = Number.isFinite(s.top) ? s.top : (Number.isFinite(s.y) ? s.y : null);
    const x2 = Number.isFinite(s.right) ? s.right : (x1 !== null && Number.isFinite(s.width) ? x1 + s.width : null);
    const y2 = Number.isFinite(s.bottom) ? s.bottom : (y1 !== null && Number.isFinite(s.height) ? y1 + s.height : null);
    if (x1 !== null && y1 !== null && x2 !== null && y2 !== null) {
      const p1 = toDesign(x1, y1);
      const p2 = toDesign(x2, y2);
      const mapped = clampRect({
        left: Math.max(fallback.left, p1.x),
        top: Math.max(fallback.top, p1.y),
        right: Math.min(fallback.right, p2.x),
        bottom: Math.min(fallback.bottom, p2.y),
      }, W, H);
      if (mapped.right - mapped.left >= 220 && mapped.bottom - mapped.top >= 360) {
        safe = mapped;
      }
    }
  }

  const avoids = normalizeAvoidAreas(snapshot && snapshot.avoidAreas, toDesign, W, H);
  const cx = W * 0.5;

  function centeredBand(yTop, yBottom, gap) {
    const pad = Number.isFinite(gap) ? gap : 10;
    let sL = safe.left;
    let sR = safe.right;
    let centerBlocked = false;
    for (let i = 0; i < avoids.length; i++) {
      const a = avoids[i];
      if (a.bottom + pad <= yTop || a.top - pad >= yBottom) continue;
      if (a.left - pad <= cx && a.right + pad >= cx) {
        centerBlocked = true;
      } else if (a.right + pad <= cx) {
        sL = Math.max(sL, a.right + pad);
      } else if (a.left - pad >= cx) {
        sR = Math.min(sR, a.left - pad);
      }
    }
    const half = Math.max(0, Math.min(cx - sL, sR - cx));
    return {
      left: cx - half,
      right: cx + half,
      width: half * 2,
      cx,
      top: yTop,
      bottom: yBottom,
      centerBlocked,
      rawLeft: sL,
      rawRight: sR,
    };
  }

  function isPointInteractive(point, margin) {
    if (!point) return false;
    const pad = Number.isFinite(margin) ? margin : 0;
    if (point.x < safe.left + pad || point.x > safe.right - pad || point.y < safe.top + pad || point.y > safe.bottom - pad) {
      return false;
    }
    for (let i = 0; i < avoids.length; i++) {
      const a = avoids[i];
      if (point.x >= a.left - pad && point.x <= a.right + pad && point.y >= a.top - pad && point.y <= a.bottom + pad) {
        return false;
      }
    }
    return true;
  }

  function placeCenteredHitbox(opts) {
    const desiredW = Math.max(88, opts.width || 240);
    const height = Math.max(88, opts.height || 92);
    const hardMinW = Math.max(88, opts.hardMinWidth || 120);
    const avoidGap = Number.isFinite(opts.avoidGap) ? opts.avoidGap : 10;
    let y = Number.isFinite(opts.preferredY) ? opts.preferredY : safe.bottom - height - (opts.bottomGap || 16);
    y = Math.max(safe.top + 4, Math.min(safe.bottom - height - 4, y));

    const band = centeredBand(y, y + height, avoidGap);
    if (!band.centerBlocked && band.width >= desiredW) {
      return { x: cx - desiredW / 2, y, w: desiredW, h: height, collided: false, reason: 'fit' };
    }
    if (!band.centerBlocked && band.width >= hardMinW) {
      const w = Math.min(desiredW, band.width);
      return { x: cx - w / 2, y, w, h: height, collided: false, reason: 'narrowed' };
    }
    if (band.centerBlocked) {
      const step = 18;
      for (let d = step; d <= 360; d += step) {
        const candidates = [y - d, y + d];
        for (let k = 0; k < candidates.length; k++) {
          const cyTop = candidates[k];
          if (cyTop < safe.top + 4 || cyTop + height > safe.bottom - 4) continue;
          const b = centeredBand(cyTop, cyTop + height, avoidGap);
          if (!b.centerBlocked && b.width >= hardMinW) {
            const w = Math.min(desiredW, b.width);
            return { x: cx - w / 2, y: cyTop, w, h: height, collided: false, reason: 'center-blocked' };
          }
        }
      }
    }
    const fallbackW = Math.max(hardMinW, Math.min(desiredW, safe.right - safe.left));
    return {
      x: cx - fallbackW / 2,
      y,
      w: fallbackW,
      h: height,
      collided: true,
      reason: 'below-min-width',
    };
  }

  const stageBand = centeredBand(safe.top + 90, safe.bottom - 120, 8);
  const symHalf = stageBand.width > 240 ? stageBand.width * 0.5 : Math.min(cx - safe.left, safe.right - cx);
  const box = {
    left: cx - symHalf,
    right: cx + symHalf,
    top: safe.top,
    bottom: safe.bottom,
    width: symHalf * 2,
    height: safe.bottom - safe.top,
    cx,
    cy: (safe.top + safe.bottom) * 0.5,
  };

  return { safe, avoids, box, centeredBand, isPointInteractive, placeCenteredHitbox };
}
