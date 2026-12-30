// Browser localStorage persistence with graceful in-memory fallback for sandboxed iframes.
// Tracks tasted dishes (29 total), daily chef stamps, hidden filling discoveries, unlocked cutlery, best combo, and mute preference.

import { CUTLERY, DISHES } from './game/config.js';
import { special, localDay, dateOf, fillings } from './game/chef.js';

const STORAGE_KEY = 'crispy_shell_asmr_v1';
const VALID_DISH_IDS = new Set(DISHES.map((d) => d.id));
const VALID_CUTLERY_IDS = new Set(CUTLERY.map((c) => c.id));

function readStorage() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw || !raw.trim()) return null;
    return JSON.parse(raw);
  } catch (_err) {
    return null;
  }
}

function writeStorage(payload) {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch (_err) {
    // Sandboxed iframe or private mode — keep running cleanly in memory.
  }
}

export function createLocalStore() {
  const state = {
    tastedDishes: [],
    totalTastings: 0,
    bestCombo: 0,
    selectedDishId: DISHES[0].id,
    selectedCutleryId: CUTLERY[0].id,
    muted: false,
    stamps: {},
    discoveries: {},
  };

  function unlockedCutleryCount() {
    let count = 0;
    for (let i = 0; i < CUTLERY.length; i++) {
      if (state.totalTastings >= CUTLERY[i].unlockAt) count++;
    }
    return count;
  }

  function isCutleryUnlocked(id) {
    const item = CUTLERY.find((c) => c.id === id);
    if (!item) return false;
    return state.totalTastings >= item.unlockAt;
  }

  function mergeSnapshot(parsed) {
    if (!parsed || typeof parsed !== 'object') return;
    for (const [day, entry] of Object.entries(parsed.stamps || {})) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && localDay(dateOf(day)) === day &&
          entry && VALID_DISH_IDS.has(entry.id) && ['S', 'SS', 'SSS'].includes(entry.grade)) {
        state.stamps[day] = entry;
      }
    }
    for (const f of fillings) {
      const entry = parsed.discoveries?.[f.id];
      if (entry && VALID_DISH_IDS.has(entry.id) && typeof entry.day === 'string' &&
          localDay(dateOf(entry.day)) === entry.day) {
        state.discoveries[f.id] = entry;
      }
    }
    if (Array.isArray(parsed.tastedDishes)) {
      const merged = new Set(state.tastedDishes);
      for (let i = 0; i < parsed.tastedDishes.length; i++) {
        const id = parsed.tastedDishes[i];
        if (typeof id === 'string' && VALID_DISH_IDS.has(id)) merged.add(id);
      }
      state.tastedDishes = Array.from(merged);
    }
    if (typeof parsed.totalTastings === 'number' && Number.isFinite(parsed.totalTastings)) {
      state.totalTastings = Math.max(state.totalTastings, Math.floor(parsed.totalTastings));
    }
    if (typeof parsed.bestCombo === 'number' && Number.isFinite(parsed.bestCombo)) {
      state.bestCombo = Math.max(state.bestCombo, Math.floor(parsed.bestCombo));
    }
    if (typeof parsed.selectedCutleryId === 'string' && VALID_CUTLERY_IDS.has(parsed.selectedCutleryId)) {
      if (isCutleryUnlocked(parsed.selectedCutleryId)) {
        state.selectedCutleryId = parsed.selectedCutleryId;
      }
    }
    if (typeof parsed.muted === 'boolean') {
      state.muted = parsed.muted;
    }
  }

  function persist() {
    writeStorage({
      v: 1,
      stamps: state.stamps,
      discoveries: state.discoveries,
      tastedDishes: state.tastedDishes,
      totalTastings: state.totalTastings,
      bestCombo: state.bestCombo,
      selectedCutleryId: state.selectedCutleryId,
      muted: state.muted,
    });
  }

  function start(onUpdate) {
    const saved = readStorage();
    if (saved) mergeSnapshot(saved);
    if (typeof onUpdate === 'function') onUpdate();
  }

  function discover(filling, id) {
    if (!filling || state.discoveries[filling.id]) return;
    state.discoveries[filling.id] = { id, day: localDay() };
    persist();
  }

  function recordTasting(dishId, maxCombo, grade, filling, won) {
    const day = localDay();
    const daily = special(day).id === dishId;
    const stamped = daily && !state.stamps[day];
    if (stamped) state.stamps[day] = { id: dishId, grade, maxCombo, filling: filling?.id, won };
    const prevUnlocked = unlockedCutleryCount();
    if (VALID_DISH_IDS.has(dishId) && state.tastedDishes.indexOf(dishId) === -1) {
      state.tastedDishes.push(dishId);
    }
    state.totalTastings += 1;
    if (maxCombo > state.bestCombo) state.bestCombo = maxCombo;
    persist();
    const afterUnlocked = unlockedCutleryCount();
    let newlyUnlocked = null;
    if (afterUnlocked > prevUnlocked) {
      newlyUnlocked = CUTLERY[afterUnlocked - 1] || null;
    }
    return { newlyUnlocked, day, daily, stamped };
  }

  function setCutlery(id) {
    if (!isCutleryUnlocked(id)) return false;
    state.selectedCutleryId = id;
    persist();
    return true;
  }

  function setMuted(val) {
    state.muted = Boolean(val);
    persist();
  }

  return {
    state,
    start,
    recordTasting,
    discover,
    isCutleryUnlocked,
    unlockedCutleryCount,
    setCutlery,
    setMuted,
  };
}
