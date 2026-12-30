// Offline 44.1kHz 128kbps CC0 ASMR MP3 audio pool.
// Pure pre-baked MP3 playback only (strictly compliant with common.runtime-audio).
// iOS Safari first-touch unlock, non-repeating variant rotation, and anti-crosstalk isolation.

const SOUND_FILES = {
  brulee: [
    './assets/audio/brulee_crack_1.mp3',
    './assets/audio/brulee_crack_2.mp3',
    './assets/audio/brulee_crack_3.mp3',
    './assets/audio/brulee_crack_4.mp3',
    './assets/audio/brulee_crack_5.mp3',
  ],
  egg: [
    './assets/audio/egg_crack_1.mp3',
    './assets/audio/egg_crack_2.mp3',
    './assets/audio/egg_crack_3.mp3',
    './assets/audio/egg_crack_4.mp3',
    './assets/audio/egg_crack_5.mp3',
  ],
  tanghulu: [
    './assets/audio/tanghulu_crack_1.mp3',
    './assets/audio/tanghulu_crack_2.mp3',
    './assets/audio/tanghulu_crack_3.mp3',
    './assets/audio/tanghulu_crack_4.mp3',
    './assets/audio/tanghulu_crack_5.mp3',
  ],
  matcha: [
    './assets/audio/matcha_crack_1.mp3',
    './assets/audio/matcha_crack_2.mp3',
    './assets/audio/matcha_crack_3.mp3',
    './assets/audio/matcha_crack_4.mp3',
    './assets/audio/matcha_crack_5.mp3',
  ],
  roast: [
    './assets/audio/roast_crack_1.mp3',
    './assets/audio/roast_crack_2.mp3',
    './assets/audio/roast_crack_3.mp3',
    './assets/audio/roast_crack_4.mp3',
    './assets/audio/roast_crack_5.mp3',
  ],
  ice: [
    './assets/audio/ice_crack_1.mp3',
    './assets/audio/ice_crack_2.mp3',
    './assets/audio/ice_crack_3.mp3',
    './assets/audio/ice_crack_4.mp3',
    './assets/audio/ice_crack_5.mp3',
  ],
  crystal: [
    './assets/audio/crystal_crack_1.mp3',
    './assets/audio/crystal_crack_2.mp3',
    './assets/audio/crystal_crack_3.mp3',
    './assets/audio/crystal_crack_4.mp3',
    './assets/audio/crystal_crack_5.mp3',
  ],
  wax: [
    './assets/audio/wax_crack_1.mp3',
    './assets/audio/wax_crack_2.mp3',
    './assets/audio/wax_crack_3.mp3',
    './assets/audio/wax_crack_4.mp3',
    './assets/audio/wax_crack_5.mp3',
  ],
  coin: [
    './assets/audio/coin_clink_1.mp3',
    './assets/audio/coin_clink_2.mp3',
    './assets/audio/coin_clink_3.mp3',
    './assets/audio/coin_clink_4.mp3',
  ],
  popping: [
    './assets/audio/popping_crackle_1.mp3',
    './assets/audio/popping_crackle_2.mp3',
    './assets/audio/popping_crackle_3.mp3',
    './assets/audio/popping_crackle_4.mp3',
  ],
  pastry: [
    './assets/audio/pastry_crack_1.mp3',
    './assets/audio/pastry_crack_2.mp3',
    './assets/audio/pastry_crack_3.mp3',
    './assets/audio/pastry_crack_4.mp3',
    './assets/audio/pastry_crack_5.mp3',
  ],
  crit: [
    './assets/audio/crit_shatter_1.mp3',
    './assets/audio/crit_shatter_2.mp3',
    './assets/audio/crit_shatter_3.mp3',
  ],
  shell_burst: ['./assets/audio/shell_burst.mp3'],
  ooze_scoop: [
    './assets/audio/ooze_scoop_1.mp3',
    './assets/audio/ooze_scoop_2.mp3',
    './assets/audio/ooze_scoop_3.mp3',
  ],
  ooze_cream: [
    './assets/audio/ooze_cream_1.mp3',
    './assets/audio/ooze_cream_2.mp3',
    './assets/audio/ooze_cream_3.mp3',
  ],
  ooze_oil: [
    './assets/audio/ooze_oil_1.mp3',
    './assets/audio/ooze_oil_2.mp3',
    './assets/audio/ooze_oil_3.mp3',
  ],
  ooze_juice: [
    './assets/audio/ooze_juice_1.mp3',
    './assets/audio/ooze_juice_2.mp3',
    './assets/audio/ooze_juice_3.mp3',
  ],
  ooze_matcha: [
    './assets/audio/ooze_matcha_1.mp3',
    './assets/audio/ooze_matcha_2.mp3',
    './assets/audio/ooze_matcha_3.mp3',
  ],
  ooze_sizzle: [
    './assets/audio/ooze_sizzle_1.mp3',
    './assets/audio/ooze_sizzle_2.mp3',
    './assets/audio/ooze_sizzle_3.mp3',
  ],
  ooze_jelly: [
    './assets/audio/ooze_jelly_1.mp3',
    './assets/audio/ooze_jelly_2.mp3',
    './assets/audio/ooze_jelly_3.mp3',
  ],
  utensil_silver: ['./assets/audio/utensil_silver.mp3'],
  utensil_gold: ['./assets/audio/utensil_gold.mp3'],
  utensil_wood: ['./assets/audio/utensil_wood.mp3'],
  utensil_jade: ['./assets/audio/utensil_jade.mp3'],
  tasting_chime: ['./assets/audio/tasting_chime.mp3'],
  crown_chime: ['./assets/audio/crown_chime.mp3'],
  ui_tap: ['./assets/audio/ui_tap.mp3'],
};

export function createAudioEngine() {
  let muted = false;
  let paused = false;
  const primed = new WeakSet();
  const sessions = new WeakMap();
  let dishKeys = [];

  // One reusable element per recorded variant.
  const pools = {};
  const lastVariantIndex = {};
  const activePlaying = new Map();
  const delayed = new Map();
  let lastImpact = -Infinity;

  function makeAudio(src) {
    try {
      const a = new Audio(src);
      a.preload = 'auto';
      a.playsInline = true;
      return a;
    } catch (error) {
      console.warn('[audio] load', src, error);
      return null;
    }
  }

  function ensurePool(key) {
    if (pools[key]) return pools[key];
    const files = SOUND_FILES[key];
    if (!files) return null;
    const entries = files.map(makeAudio).filter(Boolean);
    pools[key] = entries;
    return entries;
  }

  function preloadCore() {
    ensurePool('crit');
    ensurePool('shell_burst');
    ensurePool('ui_tap');
  }

  function preloadDish(crackKey, oozeKey, toolKey) {
    dishKeys = [crackKey, oozeKey, toolKey];
    for (const key of dishKeys) ensurePool(key);
    ensurePool('tasting_chime');
  }

  function unlock() {
    if (muted || paused) return;
    // Safari grants playback per element. Never let a late prime pause a real hit.
    for (const key of [...dishKeys, 'crit', 'shell_burst', 'ui_tap', 'tasting_chime', 'crown_chime']) {
      for (const v of ensurePool(key)) {
        if (!v || primed.has(v) || activePlaying.has(v)) continue;
        primed.add(v);
        const token = {};
        sessions.set(v, token);
        v.muted = true;
        const finish = () => {
          if (sessions.get(v) !== token) return;
          v.pause();
          v.currentTime = 0;
          v.muted = false;
        };
        try {
          Promise.resolve(v.play()).then(finish, () => {
            if (sessions.get(v) === token) primed.delete(v);
            finish();
          });
        } catch (error) {
          primed.delete(v);
          finish();
          console.warn('[audio] prime', error);
        }
      }
    }
  }

  function stopVoice(voice) {
    sessions.delete(voice);
    activePlaying.delete(voice);
    voice.pause();
  }

  function stopAll() {
    for (const timer of delayed.values()) clearTimeout(timer);
    delayed.clear();
    for (const voice of activePlaying.keys()) stopVoice(voice);
    lastImpact = -Infinity;
  }

  function strike(tool, food, pitch, combo, finale) {
    if (muted || paused) return;
    const now = performance.now();
    const gap = now - lastImpact;
    lastImpact = now;
    const quick = gap < 155;
    const gain = { silver: 0.68, gold: 0.58, wood: 0.93, jade: 0.76 }[tool.id];
    play(tool.sfx, { layer: 'contact', volume: gain * (quick ? 0.8 : 1) });
    play(food, { layer: 'shell', delay: tool.id === 'wood' ? 17 : 26,
      volume: quick ? 0.43 : combo ? 0.59 : 0.65, playbackRate: pitch, comboStep: combo });
    if (finale || (combo && !quick)) {
      play(finale ? 'shell_burst' : 'crit', { layer: 'accent', delay: 56,
        volume: finale ? 0.36 : 0.28, comboStep: combo, playbackRate: Math.min(1.18, 1 + combo * 0.035) });
    }
  }

  function pickVariant(key, count, comboStep) {
    if (count <= 1) return 0;
    const prev = lastVariantIndex[key];
    // For rising combo, bias gently upward through variants while avoiding back-to-back repeat
    let idx;
    if (typeof comboStep === 'number' && comboStep > 0) {
      idx = (comboStep - 1) % count;
      if (idx === prev) idx = (idx + 1) % count;
    } else {
      idx = Math.floor(Math.random() * count);
      if (idx === prev) idx = (idx + 1 + Math.floor(Math.random() * (count - 1))) % count;
    }
    lastVariantIndex[key] = idx;
    return idx;
  }

  function play(key, options = {}) {
    if (muted || paused) return;
    const layer = options.layer || 'ui';
    if (delayed.has(layer)) {
      clearTimeout(delayed.get(layer));
      delayed.delete(layer);
    }
    if (options.delay) {
      delayed.set(layer, setTimeout(() => {
        delayed.delete(layer);
        play(key, { ...options, delay: 0 });
      }, options.delay));
      return;
    }
    const entries = ensurePool(key);
    if (!entries || !entries.length) return;
    const variantIdx = pickVariant(key, entries.length, options.comboStep);
    const voice = entries[variantIdx];
    // Only fracture tails can overlap. A long scoop must not pile up on a drag.
    const previous = [];
    for (const [v, bus] of activePlaying) {
      if (bus === layer) previous.push(v);
    }
    if (previous.length >= (layer === 'shell' ? 2 : 1)) stopVoice(previous[0]);
    const token = {};
    sessions.set(voice, token);

    try {
      voice.pause();
      voice.muted = false;
      voice.currentTime = 0;
      const gain = Number.isFinite(options.volume) ? options.volume : 0.88;
      voice.volume = Math.max(0, Math.min(1, gain * (0.96 + Math.random() * 0.08)));
      const rate = Number.isFinite(options.playbackRate) ? options.playbackRate : 1.0;
      if ('playbackRate' in voice) {
        if ('preservesPitch' in voice) voice.preservesPitch = false;
        voice.playbackRate = Math.max(0.86, Math.min(1.25, rate + Math.random() * 0.044 - 0.022));
      }
      activePlaying.set(voice, layer);
      voice.onended = () => {
        if (voice.ended) activePlaying.delete(voice);
      };
      const p = voice.play();
      if (p && typeof p.catch === 'function') {
        p.catch((error) => {
          if (sessions.get(voice) !== token) return;
          activePlaying.delete(voice);
          if (error.name === 'NotAllowedError') primed.delete(voice);
          else if (error.name !== 'AbortError') console.warn('[audio]', key, error);
        });
      }
    } catch (error) {
      activePlaying.delete(voice);
      console.warn('[audio]', key, error);
    }
  }

  function setMuted(val) {
    muted = Boolean(val);
    if (muted) stopAll();
  }

  function selectTool(key) {
    dishKeys[2] = key;
    play(key, { layer: 'contact', volume: 0.42 });
  }

  function setPaused(val) {
    paused = Boolean(val);
    if (paused) stopAll();
  }

  function isMuted() {
    return muted;
  }

  return {
    preloadCore,
    preloadDish,
    selectTool,
    strike,
    unlock,
    play,
    stopAll,
    setMuted,
    setPaused,
    isMuted,
  };
}
