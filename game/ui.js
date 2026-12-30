// Apple-minimalist translucent frosted glass UI renderer (zero loud outlines, 80%+ focus on hero dish).

export const FONT_STACK = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Helvetica Neue", sans-serif';
export const INK_PRIMARY = '#1D1D1F';
export const INK_SECONDARY = '#5E564C';
export const INK_MUTED = '#8A8074';

export function hitTestRect(p, r) {
  if (!p || !r) return false;
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}

export function drawFittedText(ctx, text, x, y, maxW, baseSize, weight, color, align) {
  ctx.save();
  let size = baseSize;
  const wStr = weight || '500';
  ctx.font = `${wStr} ${size}px ${FONT_STACK}`;
  let tw = ctx.measureText(text).width;
  while (tw > maxW && size > 18) {
    size -= 1.5;
    ctx.font = `${wStr} ${size}px ${FONT_STACK}`;
    tw = ctx.measureText(text).width;
  }
  ctx.fillStyle = color || INK_PRIMARY;
  ctx.textAlign = align || 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
  ctx.restore();
}

export function drawGlassPill(ctx, x, y, w, h, opts) {
  const o = opts || {};
  const radius = Number.isFinite(o.radius) ? o.radius : h * 0.5;
  const dark = Boolean(o.dark);
  const pressed = Boolean(o.pressed);

  ctx.save();
  if (pressed) {
    ctx.translate(x + w * 0.5, y + h * 0.5);
    ctx.scale(0.975, 0.975);
    ctx.translate(-(x + w * 0.5), -(y + h * 0.5));
  }

  // Whisper-soft studio drop shadow
  ctx.shadowColor = dark ? 'rgba(24, 17, 12, 0.24)' : 'rgba(54, 40, 26, 0.10)';
  ctx.shadowBlur = dark ? 10 : 5;
  ctx.shadowOffsetY = dark ? 5 : 2;

  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  if (dark) {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, 'rgba(38, 33, 30, 0.90)');
    g.addColorStop(1, 'rgba(24, 21, 19, 0.94)');
    ctx.fillStyle = g;
  } else {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, o.fillTop || 'rgba(255, 255, 255, 0.80)');
    g.addColorStop(1, o.fillBottom || 'rgba(248, 245, 240, 0.68)');
    ctx.fillStyle = g;
  }
  ctx.fill();

  // Ultra-crisp 0.5-1px specular glass edge
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = o.borderColor || (dark ? 'rgba(255, 244, 224, 0.22)' : 'rgba(255, 255, 255, 0.86)');
  ctx.lineWidth = 1;
  ctx.stroke();

  // Subtle top inner sheen line
  ctx.beginPath();
  ctx.roundRect(x + 1.5, y + 1, w - 3, h * 0.44, radius);
  ctx.fillStyle = dark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(255, 255, 255, 0.26)';
  ctx.fill();
  ctx.restore();
}

export function drawMuteButton(ctx, rect, muted) {
  const cx = rect.x + rect.w * 0.5;
  const cy = rect.y + rect.h * 0.5;
  const r = Math.min(rect.w, rect.h) * 0.42;

  drawGlassPill(ctx, cx - r, cy - r, r * 2, r * 2, { radius: r });

  ctx.save();
  ctx.strokeStyle = INK_PRIMARY;
  ctx.fillStyle = INK_PRIMARY;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Speaker cone
  ctx.beginPath();
  ctx.moveTo(cx - 11, cy - 5);
  ctx.lineTo(cx - 5, cy - 5);
  ctx.lineTo(cx + 2, cy - 11);
  ctx.lineTo(cx + 2, cy + 11);
  ctx.lineTo(cx - 5, cy + 5);
  ctx.lineTo(cx - 11, cy + 5);
  ctx.closePath();
  ctx.fill();

  if (muted) {
    ctx.strokeStyle = '#B84B39';
    ctx.beginPath();
    ctx.moveTo(cx + 7, cy - 5);
    ctx.lineTo(cx + 15, cy + 5);
    ctx.moveTo(cx + 15, cy - 5);
    ctx.lineTo(cx + 7, cy + 5);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(cx + 3, cy, 8, -0.68, 0.68);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 3, cy, 13.5, -0.62, 0.62);
    ctx.globalAlpha = 0.6;
    ctx.stroke();
  }
  ctx.restore();
}

export function drawSlimProgress(ctx, cx, y, width, ratio, accentColor, leftText, rightText) {
  const x = cx - width * 0.5;
  const clamped = Math.max(0, Math.min(1, ratio));

  ctx.save();
  // Labels above the hairline bar (guaranteed non-overlapping!)
  if (leftText) {
    const rightReserve = rightText ? 82 : 0;
    drawFittedText(ctx, leftText, x, y - 20, Math.max(120, width - rightReserve), 21, '500', INK_SECONDARY, 'left');
  }
  if (rightText) {
    ctx.font = `600 22px ${FONT_STACK}`;
    ctx.fillStyle = accentColor || INK_PRIMARY;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(rightText, x + width, y - 20);
  }

  // Hairline track
  ctx.beginPath();
  ctx.roundRect(x, y, width, 6, 3);
  ctx.fillStyle = 'rgba(29, 29, 31, 0.10)';
  ctx.fill();

  // Fill bar
  if (clamped > 0.005) {
    const fw = Math.max(10, width * clamped);
    ctx.beginPath();
    ctx.roundRect(x, y, fw, 6, 3);
    ctx.fillStyle = accentColor || INK_PRIMARY;
    ctx.fill();
  }
  ctx.restore();
}

export function drawCutleryBar(ctx, items, rects, selectedId, unlockedCount) {
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const r = rects[i];
    if (!r) continue;
    const unlocked = i < unlockedCount;
    const active = item.id === selectedId;

    drawGlassPill(ctx, r.x, r.y + (r.h - 54) / 2, r.w, 54, {
      dark: active,
      radius: 27,
      fillTop: unlocked ? 'rgba(255,255,255,0.78)' : 'rgba(240,236,230,0.48)',
      fillBottom: unlocked ? 'rgba(248,244,238,0.64)' : 'rgba(232,226,218,0.38)',
      borderColor: active ? 'rgba(255,235,195,0.45)' : 'rgba(255,255,255,0.78)',
    });

    // Small material dot
    const dotX = r.x + 22;
    const dotY = r.y + r.h * 0.5;
    ctx.save();
    ctx.beginPath();
    ctx.arc(dotX, dotY, 7, 0, Math.PI * 2);
    ctx.fillStyle = unlocked ? item.tint : 'rgba(138, 128, 116, 0.35)';
    ctx.fill();
    ctx.strokeStyle = unlocked ? item.accent : 'rgba(138, 128, 116, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    const text = unlocked ? item.shortName : `${item.shortName}·锁`;
    const color = active ? '#FFF9F0' : (unlocked ? INK_PRIMARY : INK_MUTED);
    drawFittedText(ctx, text, r.x + r.w * 0.5 + 10, dotY + 1, r.w - 42, 22, active ? '600' : '500', color, 'center');
  }
}

export function drawCategoryTabs(ctx, categories, rects, activeCatId, tastedIds, allDishes, position) {
  if (!rects || !rects.length) return;
  const first = rects[0];
  const last = rects[rects.length - 1];
  const barX = first.x - 6;
  const barY = first.vy - 5;
  const barW = (last.x + last.w) - first.x + 12;
  const barH = first.vh + 10;

  // Shared frosted tray.
  drawGlassPill(ctx, barX, barY, barW, barH, {
    radius: barH * 0.5,
    fillTop: 'rgba(255, 255, 255, 0.72)',
    fillBottom: 'rgba(245, 240, 232, 0.58)',
    borderColor: 'rgba(255, 255, 255, 0.90)',
  });

  const slider = first.x + Math.max(0, Math.min(rects.length - 1, position)) * (rects[1].x - first.x);
  drawGlassPill(ctx, slider, first.vy, first.w, first.vh, { dark: true });
  for (let i = 0; i < categories.length; i++) {
    const cat = categories[i];
    const r = rects[i];
    if (!r) continue;
    const active = cat.id === activeCatId;


    // Count tasted dishes in this category (0..4)
    let doneCount = 0;
    let totalInCat = 0;
    if (allDishes && tastedIds) {
      for (let k = 0; k < allDishes.length; k++) {
        if (allDishes[k].category === cat.id) {
          totalInCat++;
          if (tastedIds.indexOf(allDishes[k].id) !== -1) doneCount++;
        }
      }
    }

    const cx = r.x + r.w * 0.5;
    const cy = r.vy + r.vh * 0.5 + 1;
    drawFittedText(
      ctx,
      cat.name,
      cx,
      cy,
      r.w - 14,
      20,
      active ? '700' : '500',
      Math.abs(r.x - slider) < r.w / 2 ? '#FFF9F0' : INK_PRIMARY,
      'center'
    );

    // Subtle golden completion dot tucked cleanly at top-right corner of the pill (zero text overlap)
    if (doneCount > 0) {
      const fullDone = totalInCat > 0 && doneCount >= totalInCat;
      ctx.save();
      ctx.beginPath();
      ctx.arc(r.x + r.w - 12, r.vy + 11, fullDone ? 4.8 : 3.6, 0, Math.PI * 2);
      ctx.fillStyle = fullDone ? '#E6B242' : (active ? 'rgba(246, 214, 138, 0.90)' : cat.accent);
      ctx.fill();
      ctx.restore();
    }
  }
}

export function drawDishSaucers(ctx, dishes, rects, activeDishId, dishImages, tastedIds) {
  for (let i = 0; i < dishes.length; i++) {
    const d = dishes[i];
    const r = rects[i];
    if (!r) continue;
    const active = d.id === activeDishId;
    const cx = r.x + r.w * 0.5;
    const cy = r.y + r.h * 0.42;
    const rad = Math.min(r.w * (active ? 0.416 : 0.37), r.h * (active ? 0.37 : 0.33));

    ctx.save();
    ctx.shadowColor = active ? 'rgba(42, 28, 14, 0.24)' : 'rgba(42, 28, 14, 0.12)';
    ctx.shadowBlur = active ? 18 : 10;
    ctx.shadowOffsetY = active ? 6 : 3;

    // Frosted porcelain backing disc
    ctx.beginPath();
    ctx.arc(cx, cy, rad + 4, 0, Math.PI * 2);
    ctx.fillStyle = active ? 'rgba(255, 255, 255, 0.96)' : 'rgba(255, 255, 255, 0.68)';
    ctx.fill();
    ctx.shadowColor = 'transparent';

    if (active) {
      ctx.strokeStyle = d.accentColor;
      ctx.lineWidth = 2.8;
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Real dish studio photo thumbnail clipped neatly in saucer (lazy-loaded on demand)
    const imgObj = dishImages[d.id];
    if (imgObj && imgObj.intact && imgObj.intact.complete && imgObj.intact.naturalWidth > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.clip();
      const s = rad * 2.26;
      ctx.drawImage(imgObj.intact, cx - s * 0.5, cy - s * 0.5, s, s);
      ctx.restore();
    } else {
      // Soft porcelain tint while lazily decoding
      ctx.beginPath();
      ctx.arc(cx, cy, rad * 0.84, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(226, 216, 200, 0.45)';
      ctx.fill();
    }

    // Subtle golden tasted check dot
    if (tastedIds && tastedIds.indexOf(d.id) !== -1) {
      ctx.beginPath();
      ctx.arc(cx + rad * 0.72, cy - rad * 0.72, 9, 0, Math.PI * 2);
      ctx.fillStyle = '#D99E2C';
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }

    // Minimalist short label under saucer
    drawFittedText(
      ctx,
      d.shortLabel || d.name,
      cx,
      r.y + r.h - 14,
      r.w + 8,
      20,
      active ? '600' : '500',
      active ? INK_PRIMARY : INK_SECONDARY,
      'center'
    );
    ctx.restore();
  }
}

export function drawTastingCard(ctx, layout, summary, dish, cutleryList, unlockedCount, tastedCount, totalDishes, totalTastings, age, spring, exit) {
  const card = layout.card;
  const cx = card.x + card.w * 0.5;
  const padCount = String(tastedCount || 0).padStart(2, '0');
  const padTotal = String(totalDishes).padStart(2, '0');

  // Soft warm veil behind card so tabletop & opened dish stay faintly luminous
  ctx.save();
  ctx.globalAlpha = Math.min(1, age * 7) * (1 - exit);
  ctx.fillStyle = 'rgba(28, 22, 16, 0.29)';
  ctx.fillRect(-720, -780, 2160, 3120);
  const scale = 1 - spring * 0.15 - exit * exit * 0.1;
  const cy = card.y + card.h / 2;
  ctx.translate(cx, cy + spring * 105 + exit * exit * 86);
  ctx.scale(scale, scale);
  ctx.translate(-cx, -cy);

  // Frosted editorial glass panel
  drawGlassPill(ctx, card.x, card.y, card.w, card.h, {
    radius: 52,
    fillTop: 'rgba(255, 253, 250, 0.985)',
    fillBottom: 'rgba(249, 245, 239, 0.97)',
    borderColor: 'rgba(255, 255, 255, 0.96)',
  });

  drawFittedText(ctx, `赏味手记   /   已赏味 ${padCount}/${padTotal}`, cx, card.y + 42, card.w - 60, 20, '600', INK_SECONDARY, 'center');
  drawFittedText(ctx, dish.name, cx, card.y + 82, card.w - 60, 35, '700', INK_PRIMARY, 'center');

  // Giant refined editorial Grade medallion
  const gradeY = card.y + 178;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, gradeY, 56, 0, Math.PI * 2);
  const gGrad = ctx.createLinearGradient(cx - 48, gradeY - 48, cx + 48, gradeY + 48);
  if (summary.grade === 'SSS') {
    gGrad.addColorStop(0, '#F7DF98');
    gGrad.addColorStop(0.5, '#D49E35');
    gGrad.addColorStop(1, '#A46D1B');
  } else if (summary.grade === 'SS') {
    gGrad.addColorStop(0, '#F1D4B4');
    gGrad.addColorStop(1, '#C57B45');
  } else {
    gGrad.addColorStop(0, '#E3E7EC');
    gGrad.addColorStop(1, '#9BA5B1');
  }
  ctx.fillStyle = gGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  if (summary.grade === 'SSS') {
    const x = cx - 110 + ((age + 0.05) % 2.8) * 176;
    const shimmer = ctx.createLinearGradient(x - 30, gradeY - 10, x + 30, gradeY + 10);
    shimmer.addColorStop(0, 'rgba(255,255,255,0)');
    shimmer.addColorStop(0.5, 'rgba(255,255,236,.57)');
    shimmer.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = shimmer;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, gradeY, 49, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,249,212,.65)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  drawFittedText(ctx, summary.grade, cx, gradeY + 2, 100, 44, '800', '#FFFFFF', 'center');
  ctx.restore();

  drawFittedText(ctx, '脆度赏味评级', cx, gradeY + 76, 240, 20, '500', INK_MUTED, 'center');

  // Thin divider
  ctx.save();
  ctx.strokeStyle = 'rgba(29, 29, 31, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(card.x + 36, card.y + 280);
  ctx.lineTo(card.x + card.w - 36, card.y + 280);
  ctx.stroke();
  ctx.restore();

  // 3 clean minimalist metrics
  const metricY = card.y + 324;
  const colW = (card.w - 56) / 3;
  const count = value => Math.round(value * (1 - Math.max(0, 1 - age / 0.84) ** 3));
  const metrics = [
    { val: `${count(summary.perfection)}%`, label: '脆裂完美度' },
    { val: `×${count(summary.maxCombo)}`, label: '最大完美连击' },
    { val: `${count(summary.oozeScore)}%`, label: '流心治愈度' },
  ];
  for (let i = 0; i < 3; i++) {
    const mx = card.x + 28 + colW * (i + 0.5);
    drawFittedText(ctx, metrics[i].val, mx, metricY, colW - 10, 32, '700', INK_PRIMARY, 'center');
    drawFittedText(ctx, metrics[i].label, mx, metricY + 34, colW - 6, 20, '500', INK_MUTED, 'center');
  }

  // Special Easter Egg banners (Galette Royal Crown OR Gold Ingot Fortune Slip) or Culinary Note!
  if (summary.doubleYolk) {
    drawFittedText(ctx, '双黄暴击 · 好事成双', cx, card.y + 428, card.w - 80, 28, '700', dish.accentColor, 'center');
    drawFittedText(ctx, '一勺挑开两颗沙心，红油满溢。', cx, card.y + 466, card.w - 80, 22, '500', INK_SECONDARY, 'center');
  } else if (summary.crownFound) {
    drawGlassPill(ctx, card.x + 38, card.y + 392, card.w - 76, 94, {
      radius: 20,
      fillTop: 'rgba(188, 134, 28, 0.94)',
      fillBottom: 'rgba(138, 92, 16, 0.96)',
      borderColor: 'rgba(255, 244, 198, 0.85)',
    });
    drawFittedText(ctx, '👑 挖到幸运瓷偶 · 今日加冕国王！', cx, card.y + 426, card.w - 104, 24, '700', '#FFF9E2', 'center');
    drawFittedText(ctx, '法式主显节隐藏 Fève 彩蛋已收入赏味档案', cx, card.y + 462, card.w - 104, 19, '500', 'rgba(255, 246, 220, 0.92)', 'center');
  } else if (summary.fortune) {
    drawGlassPill(ctx, card.x + 38, card.y + 392, card.w - 76, 94, {
      radius: 20,
      fillTop: 'rgba(186, 36, 28, 0.92)',
      fillBottom: 'rgba(148, 22, 18, 0.95)',
      borderColor: 'rgba(248, 214, 122, 0.72)',
    });
    drawFittedText(ctx, `🧧 新春吉签 ·「${summary.fortune.title}」`, cx, card.y + 425, card.w - 110, 26, '700', '#FCE5A2', 'center');
    drawFittedText(ctx, summary.fortune.sub, cx, card.y + 462, card.w - 110, 20, '500', 'rgba(255, 240, 216, 0.92)', 'center');
  } else {
    const note = (dish.notes && dish.notes[summary.grade]) || dish.notes.S;
    drawWrappedCenteredText(ctx, `“${note}”`, cx, card.y + 416, card.w - 76, 23, 33, INK_SECONDARY);
  }

  // Cutlery unlock banner
  const bannerY = card.y + 516;
  if (summary.newlyUnlocked) {
    drawGlassPill(ctx, card.x + 34, bannerY, card.w - 68, 62, {
      radius: 18,
      fillTop: 'rgba(255, 246, 224, 0.92)',
      fillBottom: 'rgba(248, 233, 196, 0.88)',
      borderColor: 'rgba(212, 158, 53, 0.45)',
    });
    drawFittedText(
      ctx,
      `✨ 已解锁新餐具：${summary.newlyUnlocked.name}（${summary.newlyUnlocked.desc}）`,
      cx,
      bannerY + 32,
      card.w - 96,
      22,
      '600',
      '#7C5210',
      'center'
    );
  } else {
    const nextLocked = cutleryList.find((c, idx) => idx >= unlockedCount);
    const remain = nextLocked ? Math.max(1, nextLocked.unlockAt - (totalTastings || 0)) : 0;
    const hintText = nextLocked
      ? `再品鉴 ${remain} 道解锁「${nextLocked.name}」`
      : `已集齐 ${cutleryList.length}/${cutleryList.length} 款手工餐具`;
    drawGlassPill(ctx, card.x + 34, bannerY, card.w - 68, 56, {
      radius: 18,
      fillTop: 'rgba(255, 255, 255, 0.65)',
      fillBottom: 'rgba(242, 238, 232, 0.55)',
    });
    drawFittedText(ctx, hintText, cx, bannerY + 29, card.w - 96, 21, '500', INK_SECONDARY, 'center');
  }

  // Action buttons: 再来一碗 (light glass) + 换下一道 (obsidian champagne dark)
  const btnReplay = layout.btnReplay;
  const btnNext = layout.btnNext;
  drawGlassPill(ctx, btnReplay.x, btnReplay.y, btnReplay.w, btnReplay.h, { radius: btnReplay.h * 0.5 });
  drawFittedText(ctx, '再来一碗', btnReplay.x + btnReplay.w * 0.5, btnReplay.y + btnReplay.h * 0.5 + 1, btnReplay.w - 24, 28, '600', INK_PRIMARY, 'center');

  drawGlassPill(ctx, btnNext.x, btnNext.y, btnNext.w, btnNext.h, { dark: true, radius: btnNext.h * 0.5 });
  drawFittedText(ctx, '下一道赏味 ›', btnNext.x + btnNext.w * 0.5, btnNext.y + btnNext.h * 0.5 + 1, btnNext.w - 24, 28, '600', '#FFF9F0', 'center');
  ctx.restore();
}

function drawWrappedCenteredText(ctx, text, cx, startY, maxW, fontSize, lineHeight, color) {
  ctx.save();
  ctx.font = `400 ${fontSize}px ${FONT_STACK}`;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const chars = Array.from(text);
  const lines = [];
  let line = '';
  for (let i = 0; i < chars.length; i++) {
    const test = line + chars[i];
    if (ctx.measureText(test).width > maxW && line.length > 0) {
      lines.push(line);
      line = chars[i];
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  const capped = lines.slice(0, 3);
  for (let i = 0; i < capped.length; i++) {
    ctx.fillText(capped[i], cx, startY + i * lineHeight);
  }
  ctx.restore();
}
