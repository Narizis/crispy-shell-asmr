// Browser localStorage persistence with graceful in-memory fallback for sandboxed iframes (e.g. itch.io).
// Tracks tasted dishes (26 total), unlocked cutlery, best combo, and mute preference.

import { CUTLERY, DISHES } from './game/config.js';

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

  function recordTasting(dishId, maxCombo) {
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
    return newlyUnlocked;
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
    isCutleryUnlocked,
    unlockedCutleryCount,
    setCutlery,
    setMuted,
  };
}
