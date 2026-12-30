// Complete 29-Dish ASMR Tasting Lab Scene (scenes/detail.js)
// Stage 1: Sweet-spot tension cracking (85% dramatic auto-shatter) + 3-spoon Chef's Challenge
// Stage 2: Bespoke swipe/tap ooze climax per dish + hidden secret fillings
// Stage 3: Apple-minimalist frosted Tasting Card, Daily Special stamps, Receipt & 29 photographic saucers.

import { CATEGORIES, CUTLERY, DISHES, getDishesByCategory } from '../game/config.js';
import { dateOf, localDay, special } from '../game/chef.js';
import { chefBar, chefPanel } from '../game/chef-ui.js';
import {
  FONT_STACK,
  INK_PRIMARY,
  drawCategoryTabs,
  drawCutleryBar,
  drawDishSaucers,
  drawFittedText,
  drawGlassPill,
  drawMuteButton,
  drawSlimProgress,
  drawTastingCard,
  hitTestRect,
} from '../game/ui.js';

export function createDetailScene(engine, audio, store) {
  let app = null;
  let readyPlayable = false;
  let activeCategoryId = engine.currentDish().category || CATEGORIES[0].id;

  // Interactive hitboxes recomputed on safeArea layout
  let muteRect = { x: 604, y: 44, w: 92, h: 92 };
  let cutleryRects = [];
  let categoryRects = [];
  let saucerRects = [];
  let saucerPage = 0, pageButton = null, tray = null;
  let shownDishes = [];
  let finishStage2Rect = null;
  let cardLayout = null;
  let chefRects = [], panelButtons = [];
  let panel = null, ticketDay = null;
  let day = localDay(), today = special(day), month = day.slice(0, 7);
  let clockCheck = 0;
  let resultAge = 0;
  let lockHintTimer = 0;
  let lockHintText = '';

  let activePointerId = null;
  let draggingOoze = false;
  let downPos = null;
  let dishAge = 1;
  let cardAge = 0;
  let exitIndex = null;
  let exitAge = 0;
  let tabPosition = CATEGORIES.findIndex(c => c.id === activeCategoryId);
  let tabFrom = tabPosition;
  const spring = t => Math.exp(-12 * t) * (Math.cos(15 * t) + 0.8 * Math.sin(15 * t));

  function currentCategoryDishes() {
    return getDishesByCategory(activeCategoryId).filter(available);
  }

  function available(d) {
    return !d.availableFrom || d.availableFrom <= day;
  }

  function showSelectedPage() {
    const dishes = currentCategoryDishes();
    saucerPage = dishes.length > 5 ? Math.max(0, Math.floor(dishes.indexOf(engine.currentDish()) / 4)) : 0;
    computeLayout();
  }

  function flipTray(direction) {
    const pages = Math.ceil(currentCategoryDishes().length / 4);
    saucerPage = (saucerPage + direction + pages) % pages;
    computeLayout();
    audio.play('ui_tap', { volume: 0.48 });
  }

  function refreshDay() {
    const key = localDay();
    if (day === key) return;
    day = key;
    today = special(day);
    month = day.slice(0, 7);
    showSelectedPage();
  }

  function chooseDaily() {
    refreshDay();
    panel = null;
    if (engine.currentDish() !== today || engine.state.challenge || engine.state.stage === 3) {
      selectDishByGlobalIndex(DISHES.indexOf(today));
    } else showSelectedPage();
  }

  function panelTap(tapped) {
    const button = panelButtons.find(tapped);
    if (!button) return;
    const action = button.action;
    panel = null;
    if (action === 'daily') chooseDaily();
    if (action === 'start' || action === 'free') {
      selectDishByGlobalIndex(engine.state.dishIndex, action === 'start');
    }
    if (action === 'continue') engine.state.result = null;
    if (action === 'calendar' || action === 'prev' || action === 'next') {
      const cursor = dateOf(action === 'calendar' ? day : month + '-01');
      if (action !== 'calendar') cursor.setMonth(cursor.getMonth() + (action === 'prev' ? -1 : 1));
      month = localDay(cursor).slice(0, 7);
      panel = 'calendar';
    }
    if (action === 'ticket' && store.state.stamps[day]) {
      ticketDay = day;
      engine.ensureDishImages(store.state.stamps[day].id, false);
      panel = 'receipt';
    }
    panelButtons = [];
    audio.play('ui_tap', { volume: 0.55 });
  }

  function computeLayout() {
    if (!app) return;
    const safe = app.regions.safe;
    const cx = 360;
    const topY = safe.top + 8;

    // Top-right mute button (>= 88x88)
    muteRect = {
      x: Math.min(safe.right - 92, 616),
      y: topY,
      w: 92,
      h: 92,
    };

    // Cutlery selector pill strip below top title
    const cutY = topY + 104;
    const cutBand = app.centeredBand(cutY, cutY + 88, 6);
    const totalW = Math.min(620, Math.max(460, cutBand.width));
    const gap = 10;
    const itemW = (totalW - gap * (CUTLERY.length - 1)) / CUTLERY.length;
    const startX = cx - totalW * 0.5;
    cutleryRects = CUTLERY.map((_, i) => ({
      x: startX + i * (itemW + gap),
      y: cutY,
      w: itemW,
      h: 88,
    }));
    const chefW = (totalW - 20) / 3;
    chefRects = [0, 1, 2].map(i => ({
      x: startX + i * (chefW + 10), y: cutY + 88, w: chefW, h: 88,
    }));

    // Photographic dish saucers for the active category
    const saucerH = 146;
    const saucerY = Math.min(safe.bottom - saucerH - 8, 1342);
    const sBand = app.centeredBand(saucerY, saucerY + saucerH, 8);
    const visibleDishes = currentCategoryDishes();
    const paged = visibleDishes.length > 5;
    shownDishes = paged ? visibleDishes.slice(saucerPage * 4, saucerPage * 4 + 4) : visibleDishes;
    const sCount = Math.max(1, shownDishes.length);
    const sGap = 12;
    const sTotalW = Math.min(paged ? 660 : 628, Math.max(488, sBand.width));
    const sW = (sTotalW - (paged ? 100 : 0) - sGap * (sCount - 1)) / sCount;
    const sStartX = cx - sTotalW * 0.5;
    tray = { x: sStartX, y: saucerY, w: sTotalW, h: saucerH };
    pageButton = paged ? { x: sStartX + sTotalW - 88, y: saucerY, w: 88, h: saucerH } : null;
    saucerRects = shownDishes.map((_, i) => ({
      x: sStartX + i * (sW + sGap),
      y: saucerY,
      w: sW,
      h: saucerH,
    }));

    // Keep the full touch band separate from the saucers.
    const catVisualH = 52;
    const catVisualY = saucerY - catVisualH - 28;
    const catBand = app.centeredBand(catVisualY - 20, catVisualY + 68, 6);
    const catTotalW = Math.min(628, Math.max(88 * CATEGORIES.length + 30, catBand.width));
    const catGap = 6;
    const catW = (catTotalW - catGap * (CATEGORIES.length - 1)) / CATEGORIES.length;
    const catStartX = cx - catTotalW * 0.5;
    categoryRects = CATEGORIES.map((_, i) => ({
      x: catStartX + i * (catW + catGap),
      y: catVisualY - 20, // Expanded generous >=88px vertical touch hitbox without touching saucers below
      w: catW,
      h: 88,
      vy: catVisualY,
      vh: catVisualH,
    }));

    // Optional early-finish pill in Stage 2 (sits cleanly above category bar)
    finishStage2Rect = app.placeCenteredHitbox({
      width: 320,
      height: 88,
      hardMinWidth: 200,
      preferredY: catVisualY - 142,
      avoidGap: 8,
    });

    // Hero studio dish centered with generous negative space
    const stageTop = cutY + 176;
    const stageBottom = finishStage2Rect.y;
    const availH = Math.max(420, stageBottom - stageTop);
    const dishSize = Math.min(652, Math.max(420, availH * 0.88));
    const dishCY = stageTop + availH * 0.51;
    engine.setDishAnchor(cx, dishCY, dishSize);

    // Stage 3 Frosted Tasting Card layout
    const cardW = Math.min(612, Math.max(460, safe.right - safe.left - 24));
    const cardH = 716;
    const cardX = cx - cardW * 0.5;
    const cardY = Math.max(safe.top + 36, Math.min(safe.bottom - cardH - 28, (safe.top + safe.bottom - cardH) * 0.5));
    const btnGap = 18;
    const btnW = (cardW - 68 - btnGap) * 0.5;
    const btnY = cardY + cardH - 110;
    cardLayout = {
      receipt: { x: cx - 150, y: cardY + cardH + 12, w: 300, h: 88 },
      card: { x: cardX, y: cardY, w: cardW, h: cardH },
      btnReplay: { x: cardX + 34, y: btnY, w: btnW, h: 88 },
      btnNext: { x: cardX + 34 + btnW + btnGap, y: btnY, w: btnW, h: 88 },
    };
  }

  function mount(hostApp) {
    app = hostApp;
    refreshDay();
    panel = null;
    exitIndex = null;
    cardAge = exitAge = 0;
    activePointerId = null;
    draggingOoze = false;
    downPos = null;
    activeCategoryId = engine.currentDish().category || CATEGORIES[0].id;
    tabFrom = tabPosition = CATEGORIES.findIndex(c => c.id === activeCategoryId);
    engine.preloadCategory(activeCategoryId, available);
    showSelectedPage();
    readyPlayable = true;
  }

  function unmount() {
    cancel();
  }

  function cancel() {
    activePointerId = null;
    if (draggingOoze) {
      engine.endOozeDrag();
      draggingOoze = false;
    }
    downPos = null;
  }

  function onLayout() {
    computeLayout();
  }

  function update(dt) {
    clockCheck -= dt;
    if (clockCheck <= 0) {
      refreshDay();
      clockCheck = 0.5;
    }
    engine.update(dt);
    dishAge += dt;
    const target = CATEGORIES.findIndex(c => c.id === activeCategoryId);
    tabPosition = target + (tabFrom - target) * spring(dishAge);
    if (engine.state.result && !engine.state.burst) {
      resultAge += dt;
      if (resultAge > 0.45) panel = 'result';
    }
    if (engine.state.stage === 3) {
      if (!cardAge && engine.state.stage3Summary.daily) {
        ticketDay = null;
        panel = 'receipt';
      }
      cardAge += dt;
    }
    if (exitIndex !== null) {
      exitAge += dt;
      if (exitAge >= 0.18) selectDishByGlobalIndex(exitIndex);
    }
    if (lockHintTimer > 0) lockHintTimer = Math.max(0, lockHintTimer - dt);
  }

  function selectDishByGlobalIndex(idx, challenge = false) {
    panel = null;
    resultAge = 0;
    dishAge = cardAge = exitAge = lockHintTimer = 0;
    exitIndex = null;
    tabFrom = tabPosition;
    engine.resetDish(idx, false, challenge);
    activeCategoryId = engine.currentDish().category || CATEGORIES[0].id;
    engine.preloadCategory(activeCategoryId, available);
    showSelectedPage();
  }

  function handleStage3Tap(p) {
    if (!cardLayout || cardAge < 0.24 || exitIndex !== null) return false;
    if (hitTestRect(p, cardLayout.btnReplay)) {
      audio.play('ui_tap', { volume: 0.78 });
      exitIndex = engine.state.dishIndex;
      return true;
    }
    if (hitTestRect(p, cardLayout.btnNext)) {
      audio.play('ui_tap', { volume: 0.78 });
      exitIndex = engine.state.dishIndex;
      do {
        exitIndex = (exitIndex + 1) % DISHES.length;
      } while (!available(DISHES[exitIndex]));
      return true;
    }
    return false;
  }

  function onPointer(type, p, e) {
    if (!p || !app) return false;
    const pid = e && e.pointerId !== undefined ? e.pointerId : 0;

    if (type === 'pointerdown') {
      if (activePointerId !== null || exitIndex !== null || !app.isPointInteractive(p, 0)) return false;
      activePointerId = pid;
      refreshDay();
      downPos = { x: p.x, y: p.y, stage: engine.state.stage, panel, moved: false };
      audio.unlock();
      if (panel || engine.state.result) return true;

      // Stage 2 swipe/drag starts immediately on pointerdown inside the dish!
      if (engine.state.stage === 2 && !hitTestAnyChrome(p)) {
        if (engine.beginOozeDrag(p.x, p.y)) {
          draggingOoze = true;
          return true;
        }
      }
      return true;
    }

    if (type === 'pointermove') {
      if (pid !== activePointerId) return false;
      if (Math.hypot(p.x - downPos.x, p.y - downPos.y) > 32) downPos.moved = true;
      if (draggingOoze && engine.state.stage === 2) {
        engine.moveOozeDrag(p.x, p.y);
        return true;
      }
      return false;
    }

    if (type === 'pointercancel') {
      if (pid === activePointerId) cancel();
      return true;
    }

    if (type === 'pointerup') {
      if (pid !== activePointerId) return false;
      const wasDragging = draggingOoze;
      const start = downPos;
      cancel();

      if (wasDragging) {
        return true;
      }

      const moved = start ? Math.hypot(p.x - start.x, p.y - start.y) : 0;
      if (!start || start.stage !== engine.state.stage || !app.isPointInteractive(p, 0)) return false;
      if (pageButton && !start.panel && !panel && !engine.state.result && start.stage !== 3 &&
          hitTestRect(start, tray) && Math.abs(p.x - start.x) > Math.max(64, Math.abs(p.y - start.y) * 2)) {
        flipTray(p.x < start.x ? 1 : -1);
        return true;
      }
      if (start.moved || moved >= 32) return false;
      const tapped = rect => hitTestRect(start, rect) && hitTestRect(p, rect);
      if (start.panel !== panel) return true;
      if (panel) {
        panelTap(tapped);
        return true;
      }
      if (engine.state.result) return true;

      // 1. Mute toggle
      if (tapped(muteRect)) {
        const nextMuted = !audio.isMuted();
        audio.setMuted(nextMuted);
        if (store) store.setMuted(nextMuted);
        if (!nextMuted) audio.play('ui_tap', { volume: 0.72 });
        return true;
      }

      // 2. Stage 3 Tasting Card buttons
      if (engine.state.stage === 3) {
        if (tapped(cardLayout.receipt)) {
          ticketDay = null;
          panel = 'receipt';
          return true;
        }
        if (handleStage3Tap(p)) return true;
        return false;
      }

      if (tapped(chefRects[0])) {
        chooseDaily();
        return true;
      }
      if (tapped(chefRects[1])) {
        month = day.slice(0, 7);
        panel = 'calendar';
        return true;
      }
      if (tapped(chefRects[2])) {
        if (engine.state.challenge) selectDishByGlobalIndex(engine.state.dishIndex);
        else panel = 'intro';
        return true;
      }

      // 4. Cutlery switcher bar
      const unlockedCount = store ? store.unlockedCutleryCount() : 1;
      for (let i = 0; i < cutleryRects.length; i++) {
        if (tapped(cutleryRects[i])) {
          const tool = CUTLERY[i];
          if (i < unlockedCount) {
            if (store) store.setCutlery(tool.id);
            audio.selectTool(tool.sfx);
            lockHintText = `已换用「${tool.name}」· ${tool.desc}`;
            lockHintTimer = 2.0;
          } else {
            audio.play('ui_tap', { volume: 0.5 });
            const need = Math.max(1, tool.unlockAt - (store ? store.state.totalTastings : 0));
            lockHintText = `再完成 ${need} 次赏味即可解锁「${tool.name}」`;
            lockHintTimer = 2.2;
          }
          return true;
        }
      }

      // 5. Stage 2 optional early-finish pill (once ooze >= 40%)
      if (engine.state.stage === 2 && engine.state.oozeProgress >= 0.40 && tapped(finishStage2Rect)) {
        engine.finishTasting();
        return true;
      }

      // Lazy-load only the active category.
      for (let i = 0; i < categoryRects.length; i++) {
        if (tapped(categoryRects[i])) {
          const nextCat = CATEGORIES[i].id;
          if (nextCat !== activeCategoryId) {
            selectDishByGlobalIndex(DISHES.findIndex(x => x.category === nextCat && available(x)));
            audio.play('ui_tap', { volume: 0.78 });
          }
          return true;
        }
      }

      // Dish saucers
      if (tapped(pageButton)) {
        flipTray(1);
        return true;
      }
      for (let i = 0; i < saucerRects.length; i++) {
        if (tapped(saucerRects[i])) {
          const picked = shownDishes[i];
          if (!picked) continue;
          const globalIdx = DISHES.findIndex((x) => x.id === picked.id);
          if (globalIdx >= 0 && globalIdx !== engine.state.dishIndex) {
            selectDishByGlobalIndex(globalIdx);
            audio.play('ui_tap', { volume: 0.78 });
          } else if (engine.state.stage === 2 && engine.state.oozeProgress >= 0.15) {
            selectDishByGlobalIndex(engine.state.dishIndex);
            audio.play('ui_tap', { volume: 0.72 });
          }
          return true;
        }
      }

      // Stage 2 is handled on down; lifting from the rim must not start a bite.
      if (engine.state.stage === 1 && moved < 32 && app.isPointInteractive(p, 2)) {
        engine.tapDish(p.x, p.y, { allowStage2Transition: true });
        return true;
      }
    }

    return false;
  }

  function hitTestAnyChrome(p) {
    if (pageButton && hitTestRect(p, tray)) return true;
    if (chefRects.some(r => hitTestRect(p, r))) return true;
    if (hitTestRect(p, muteRect)) return true;
    if (engine.state.stage === 2 && engine.state.oozeProgress >= 0.40 && finishStage2Rect && hitTestRect(p, finishStage2Rect)) return true;
    for (let i = 0; i < cutleryRects.length; i++) {
      if (hitTestRect(p, cutleryRects[i])) return true;
    }
    for (let i = 0; i < categoryRects.length; i++) {
      if (hitTestRect(p, categoryRects[i])) return true;
    }
    for (let i = 0; i < saucerRects.length; i++) {
      if (hitTestRect(p, saucerRects[i])) return true;
    }
    return false;
  }

  function render(ctx) {
    if (!app) return;
    const safe = app.regions.safe;
    const d = engine.currentDish();
    const cx = 360;
    const topY = safe.top + 8;
    const unlockedCount = store ? store.unlockedCutleryCount() : 1;
    const tastedIds = store ? store.state.tastedDishes : [];
    const padTasted = String(tastedIds.length).padStart(2, '0');
    const padTotal = String(DISHES.length).padStart(2, '0');

    // 1. Studio hero dish + Voronoi shatter + Stage 2 bespoke interactions + animated cutlery
    ctx.save();
    const shift = spring(dishAge);
    ctx.translate(cx, engine.state.dishCY + shift * 26);
    ctx.scale(1 - shift * 0.12, 1 - shift * 0.12);
    ctx.translate(-cx, -engine.state.dishCY);
    engine.renderDish(ctx, {
      showSweetSpots: engine.state.stage === 1,
      showCutlery: engine.state.stage !== 3,
    });
    ctx.restore();

    // 2. Top header bar
    drawMuteButton(ctx, muteRect, audio.isMuted());

    const stageLabel = engine.state.filling ? `隐藏内馅 · ${engine.state.filling.name}`
      : engine.state.challenge && engine.state.stage === 1 ? `主厨挑战 · 剩余 ${3 - engine.state.taps} 勺`
      : d === today && engine.state.stage === 1 ? `阶段 1 · 今日限定 · 已赏味 ${padTasted}/${padTotal}`
      : engine.state.stage === 1
      ? `阶段 1/3 · 已赏味 ${padTasted}/${padTotal}`
      : (engine.state.stage === 2 ? `阶段 2/3 · ${d.stage2Title} · ${padTasted}/${padTotal}` : `阶段 3/3 · 已赏味 ${padTasted}/${padTotal}`);

    const titleMaxW = 480;
    if (engine.state.stage !== 3) {
      drawFittedText(ctx, stageLabel, cx, topY + 22, titleMaxW, 20, '600', d.accentColor, 'center');
      drawFittedText(ctx, d.name, cx, topY + 62, titleMaxW, 35, '700', INK_PRIMARY, 'center');
    }

    // 3. Cutlery switcher strip (when not covered by Stage 3 card)
    if (engine.state.stage !== 3) {
      drawCutleryBar(ctx, CUTLERY, cutleryRects, engine.currentCutleryId(), unlockedCount);
      chefBar(ctx, chefRects, today, store.state.stamps[day], engine.state.challenge);

      if (lockHintTimer > 0 && lockHintText) {
        const a = Math.min(1, lockHintTimer * 1.6);
        ctx.save();
        ctx.globalAlpha = a;
        const hw = 430;
        const hy = chefRects[0].y + 88;
        drawGlassPill(ctx, cx - hw * 0.5, hy, hw, 42, { radius: 21 });
        drawFittedText(ctx, lockHintText, cx, hy + 22, hw - 28, 21, '500', INK_PRIMARY, 'center');
        ctx.restore();
      }
    }

    // 4. Stage 1 / Stage 2 minimalist progress hairline & whisper prompt
    const catTop = categoryRects.length ? categoryRects[0].vy : 1264;
    if (engine.state.stage === 1) {
      const pct = Math.floor(engine.state.crackedRatio * 100);
      const barY = catTop - 79;
      drawSlimProgress(
        ctx,
        cx,
        barY,
        490,
        engine.state.crackedRatio,
        d.accentColor,
        engine.state.challenge ? '点中星心 · 三勺破壳 85%' :
          engine.state.combo >= 2 ? `连击 ×${engine.state.combo} · ${d.stage1Hint}` : d.stage1Hint,
        `${pct}%`
      );
    } else if (engine.state.stage === 2) {
      const pct = Math.round(engine.state.oozeProgress * 100);
      const showFinish = engine.state.oozeProgress >= 0.40;
      if (!showFinish) drawSlimProgress(
        ctx,
        cx,
        catTop - 79,
        490,
        engine.state.oozeProgress,
        d.accentColor,
        engine.state.filling ? `划开${engine.state.filling.name} · 已收入月历` : d.stage2Hint,
        `${pct}%`
      );

      if (engine.state.oozeProgress < 0.08 && (!engine.state.filling || engine.state.stage2Time > 2)) {
        drawSwipeGuide(ctx, engine.state.dishCX, engine.state.dishCY, engine.state.time, d.accentColor);
      }

      if (showFinish && finishStage2Rect) {
        const { x, y, w, h } = finishStage2Rect;
        drawGlassPill(ctx, x, y + 6, w, h - 12, { radius: 38 });
        ctx.save();
        ctx.lineWidth = 4;
        ctx.strokeStyle = d.accentColor;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(x + 42, y + h / 2, 23, -Math.PI / 2, Math.PI * (2 * engine.state.oozeProgress - 0.5));
        ctx.stroke();
        ctx.restore();
        drawFittedText(ctx, `${pct}`, x + 42, y + h / 2, 38, 19, '600', INK_PRIMARY, 'center');
        drawFittedText(ctx, '完成品鉴  ›', cx + 23, y + h / 2, w - 98, 27, '600', INK_PRIMARY, 'center');
      }
    }

    // Categories and photographic dish saucers
    if (engine.state.stage !== 3) {
      drawCategoryTabs(ctx, CATEGORIES, categoryRects, activeCategoryId, tastedIds, DISHES, tabPosition);
      drawDishSaucers(ctx, shownDishes, saucerRects, d.id, engine.dishImages, tastedIds);
      if (pageButton) {
        const x = pageButton.x + 44, y = pageButton.y;
        drawGlassPill(ctx, x - 40, y + 20, 80, 80);
        drawFittedText(ctx, saucerPage ? '‹' : '›', x, y + 56, 56, 50, '500', INK_PRIMARY, 'center');
        drawFittedText(ctx, saucerPage ? '返回' : '更多', x, y + 132, 84, 20, '600', INK_PRIMARY, 'center');
      }
    }

    // Tasting card
    if (!panel && engine.state.stage === 3 && engine.state.stage3Summary && cardLayout) {
      drawTastingCard(
        ctx,
        cardLayout,
        engine.state.stage3Summary,
        d,
        CUTLERY,
        unlockedCount,
        tastedIds.length,
        DISHES.length,
        store ? store.state.totalTastings : 0,
        cardAge, spring(cardAge), Math.min(1, exitAge / 0.18)
      );
      const r = cardLayout.receipt;
      drawGlassPill(ctx, r.x, r.y + 6, r.w, r.h - 12);
      drawFittedText(ctx, '赏味小票  ›', cx, r.y + 44, r.w - 20, 25, '600', INK_PRIMARY);
    }
    if (panel) {
      panelButtons = chefPanel(ctx, panel, engine, store, day, month, ticketDay, today);
    }
  }

  function drawSwipeGuide(ctx, cx, cy, t, accent) {
    const p = (t * 0.65) % 1.0;
    const alpha = Math.sin(p * Math.PI) * 0.85;
    const x0 = cx - 95;
    const y0 = cy + 28;
    const x1 = cx + 95;
    const y1 = cy - 28;
    const gx = x0 + (x1 - x0) * p;
    const gy = y0 + (y1 - y0) * p - Math.sin(p * Math.PI) * 28;

    ctx.save();
    ctx.globalAlpha = alpha * 0.55;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 3.5;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx, cy - 38, x1, y1);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = accent || 'rgba(0,0,0,0.25)';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(gx, gy, 13, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = `600 22px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.shadowColor = 'rgba(24, 16, 8, 0.55)';
    ctx.shadowBlur = 10;
    ctx.fillText('指尖轻划', cx, cy + 82);
    ctx.restore();
  }

  function playable() {
    return readyPlayable && engine.isReadyToRender();
  }

  return {
    name: 'detail',
    mount,
    unmount,
    cancel,
    onLayout,
    update,
    onPointer,
    render,
    playable,
  };
}
