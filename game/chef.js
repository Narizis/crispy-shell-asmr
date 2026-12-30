import { DISHES } from './config.js';

// Schedule by local opening date, e.g. '2027-02-01': 'grape'.
// For future releases set availableFrom: 'YYYY-MM-DD' on the dish as well.
export const schedule = {};
const pad = n => String(n).padStart(2, '0');

export function localDay(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function dateOf(day) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

export function special(day) {
  const date = dateOf(day);
  const serial = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
  // A mid-day menu addition must not change the dish on an existing stamp.
  const eligible = DISHES.filter(d => (!d.availableFrom || d.availableFrom <= day)
    && (!d.dailyFrom || d.dailyFrom <= day));
  const planned = eligible.find(d => d.id === schedule[day]);
  return planned || eligible[((serial % eligible.length) + eligible.length) % eligible.length];
}

export function streak(stamps, day) {
  const cursor = dateOf(day);
  if (!stamps[day]) cursor.setDate(cursor.getDate() - 1);
  let count = 0;
  while (stamps[localDay(cursor)]) {
    count++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

export const fillings = [
  { id: 'blueberry', name: '紫莓凝露', src: './assets/img/secret-berry.webp' },
  { id: 'matcha', name: '抹茶金箔', src: './assets/img/secret-tea.webp' },
  { id: 'lava_cake', name: '覆盆子黑巧', src: './assets/img/secret-cocoa.webp' },
];

export function drawFilling(dish) {
  if (dish.category === 'savory' || dish.id === 'gold_ingot' || Math.random() >= 0.08) return null;
  const pool = fillings.filter(f => f.id !== dish.id);
  return pool[Math.floor(Math.random() * pool.length)];
}
