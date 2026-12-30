import { drawFittedText, drawGlassPill, INK_PRIMARY, INK_SECONDARY } from './ui.js';
import { dateOf, localDay, streak, fillings } from './chef.js';
import { getDishById } from './config.js';

const red = '#A63720';
const paper = '#FFFAF0';

export function chefBar(ctx, rects, today, stamped, challenge) {
  const labels = [stamped ? '今日已集章' : '今日主厨限定', '集章月历', challenge ? '退出挑战' : '三勺挑战'];
  rects.forEach(({ x, y, w }, i) => {
    const dark = i === 2 && challenge;
    drawGlassPill(ctx, x, y + 7, w, 74, { dark, radius: 25, fillTop: i ? undefined : '#FFF2D4' });
    drawFittedText(ctx, labels[i], x + w / 2, y + (i ? 45 : 29), w - 14, 23, '700', dark ? paper : i ? INK_PRIMARY : red);
    if (!i) drawFittedText(ctx, today.shortLabel + '  ›', x + w / 2, y + 59, w - 16, 21, '500', INK_SECONDARY);
  });
}

export function chefPanel(ctx, panel, engine, store, day, month, ticketDay, today) {
  const buttons = [];
  const { stamps, discoveries } = store.state;
  const { result, stage3Summary: summary } = engine.state;
  const height = panel === 'calendar' ? 1050 : panel === 'receipt' ? 912 : 590;
  const top = (1560 - height) / 2;
  const text = (s, y, size = 26, color = INK_PRIMARY, x = 360, width = 530, weight = '600') =>
    drawFittedText(ctx, s, x, top + y, width, size, weight, color);
  function button(action, label, x, y, w, dark = false) {
    buttons.push({ action, x, y: top + y, w, h: 88 });
    drawGlassPill(ctx, x, top + y + 4, w, 80, { dark });
    text(label, y + 44, 26, dark ? paper : INK_PRIMARY, x + w / 2, w - 18);
  }
  function rule(y) {
    ctx.fillStyle = '#DDCEB7';
    for (let x = 102; x < 620; x += 16) ctx.fillRect(x, top + y, 9, 2);
  }
  ctx.save();
  ctx.fillStyle = 'rgba(36,24,15,.44)';
  ctx.fillRect(-720, -780, 2160, 3120);
  ctx.fillStyle = paper;
  ctx.beginPath();
  ctx.roundRect(54, top, 612, height, 42);
  ctx.fill();
  if (panel === 'calendar') {
    const cursor = dateOf(month + '-01');
    const currentMonth = day.slice(0, 7);
    const offset = (cursor.getDay() + 6) % 7;
    const count = Object.keys(stamps).filter(k => k.startsWith(month)).length;
    text('赏味月历', 61, 30, red);
    text(`${cursor.getFullYear()} 年 ${cursor.getMonth() + 1} 月`, 122, 40);
    button('prev', '‹', 86, 72, 88);
    if (month < currentMonth) button('next', '›', 546, 72, 88);
    text(`连续 ${streak(stamps, day)} 天    /    本月 ${count} 枚`, 184, 24, INK_SECONDARY);
    rule(224);
    const xAt = i => 132 + i % 7 * 76;
    [...'一二三四五六日'].forEach((s, i) => text(s, 266, 21, INK_SECONDARY, xAt(i)));
    for (let i = offset; i < offset + 31; i++) {
      const key = localDay(cursor);
      if (!key.startsWith(month)) break;
      const x = xAt(i), y = 326 + Math.floor(i / 7) * 63;
      if (stamps[key] || key === day) {
        ctx.beginPath();
        ctx.arc(x, top + y, 26, 0, Math.PI * 2);
        ctx.lineWidth = 2;
        ctx.strokeStyle = ctx.fillStyle = red;
        if (stamps[key]) ctx.fill();
        else ctx.stroke();
      }
      text(String(cursor.getDate()), y, 24, stamps[key] ? paper : key > day ? '#AA9F91' : INK_PRIMARY, x);
      cursor.setDate(cursor.getDate() + 1);
    }
    rule(687);
    text(`隐藏内馅  ·  ${Object.keys(discoveries).length}/${fillings.length}`, 730, 24, red);
    fillings.forEach((f, i) => {
      const found = discoveries[f.id], x = 179 + i * 181;
      text(found ? f.name : '待发现', 780, 23, found ? INK_PRIMARY : '#897C6A', x, 174);
      text(found ? found.day.replace(/-/g, '.') : '—', 816, 18, INK_SECONDARY, x);
    });
    text(`今日 · ${today.shortLabel}   ${stamps[day] ? '已集章' : '完成品鉴自动集章'}`, 878, 24);
    button('close', '返回', 92, 922, 196);
    button(stamps[day] ? 'ticket' : 'daily', stamps[day] ? '今日小票  ›' : '品尝今日限定  ›', 306, 922, 322, true);
  } else if (panel === 'receipt') {
    const entry = ticketDay ? stamps[ticketDay] : summary;
    const date = ticketDay || summary.day;
    const dish = ticketDay ? getDishById(entry.id) : engine.currentDish();
    const filling = ticketDay ? fillings.find(f => f.id === entry.filling) : summary.filling;
    const daily = ticketDay || summary.daily;
    text('CRISPY   /   LAB      •      赏味小票', 58, 24, red);
    text(date.replace(/-/g, '  .  '), 115, 32);
    rule(158);
    const image = engine.dishImages[dish.id]?.intact;
    if (image?.naturalWidth) ctx.drawImage(image, 222, top + 167, 276, 276);
    ctx.save();
    ctx.translate(525, top + 348);
    ctx.rotate(-0.19);
    ctx.strokeStyle = red;
    for (const radius of [65, 58]) {
      ctx.lineWidth = radius === 65 ? 4 : 1;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    drawFittedText(ctx, entry.grade, 0, -12, 100, 36, '800', red);
    drawFittedText(ctx, daily ? '已集章' : '已赏味', 0, 23, 98, 21, '700', red);
    ctx.restore();
    text(dish.name, 477, 36);
    text(`${entry.won ? '三勺挑战成功' : daily ? '今日主厨限定' : '随心赏味'}    /    完美连击 ×${entry.maxCombo}`, 540, 25, INK_SECONDARY);
    text(filling ? `隐藏内馅 · ${filling.name}` : dish.enName, 592, 23, red);
    rule(641);
    text(daily ? `连续集章  ${streak(stamps, date)}  天` : '万物脆脆壳 · 赏味实验室', 693, 30);
    text(daily ? (ticketDay || summary.stamped ? '一日一枚  ·  已收入月历' : '今日已集章  ·  不重复计数') : '今日限定完成后可集章', 745, 22, INK_SECONDARY);
    button('calendar', '集章月历', 92, 790, 253);
    button('close', ticketDay ? '返回赏味' : '查看评分  ›', 361, 790, 267, true);
  } else {
    const intro = panel === 'intro';
    text('CHEF’S   CHALLENGE', 68, 22, red);
    text(intro ? '主厨三勺挑战' : result.won ? '挑战成功' : '挑战未通过', 147, 46);
    text(engine.currentDish().name, 216, 26, INK_SECONDARY);
    rule(262);
    text(intro ? '3 勺内敲破 85% 的脆壳' : `${engine.state.taps} 勺  ·  破壳 ${Math.floor(result.ratio * 100)}%  /  目标 85%`, 318, 31, red);
    text(intro || !result.won ? '瞄准发光星心，连续命中三次即可过关。' : '脆壳已开，继续划动内馅完成品鉴。', 384, 23, INK_SECONDARY);
    button(intro ? 'close' : 'free', intro ? '取消' : '回随心模式', 90, 456, 246);
    button(intro ? 'start' : result.won ? 'continue' : 'start', intro ? '开始挑战' : result.won ? '继续品鉴  ›' : '再试一次', 352, 456, 278, true);
  }
  ctx.restore();
  return buttons;
}
