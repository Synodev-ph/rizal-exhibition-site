// Synthesized sound effects for the Match the Artifacts card game, built with
// the Web Audio API. No audio files: every cue is generated from a shared
// white-noise buffer and short decaying sine partials, tuned to a D major
// pentatonic scale so the melodic cues always agree with each other.

const STORAGE_KEY = "match-sound";
const MASTER_GAIN = 0.8;

// D major pentatonic from D4 to A6.
const SCALE = [
  293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99, 880.0,
  987.77, 1174.66, 1318.51, 1479.98, 1760.0,
];

// Kalimba-like partials: [frequency ratio, amplitude ratio, decay ratio].
const PARTIALS = [
  [1, 1, 1],
  [2, 0.26, 0.55],
  [3.01, 0.07, 0.35],
];

let ctx = null;
let master = null;
let noiseBuffer = null;
let muted = readMuted();
const lastAt = new Map();

function readMuted() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "off";
  } catch {
    return false;
  }
}

function storeMuted(value) {
  try {
    localStorage.setItem(STORAGE_KEY, value ? "off" : "on");
  } catch {
    // Storage unavailable: keep the in-memory state only.
  }
}

function ensure() {
  if (ctx) return ctx;
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) return null;
  ctx = new AudioCtor();
  // A plain master gain: a DynamicsCompressor attenuates the first ~80 ms of a
  // fresh context in Chromium, which would swallow the very first card flip.
  // Cue peaks are mixed well below clipping without one.
  master = ctx.createGain();
  master.gain.value = MASTER_GAIN;
  master.connect(ctx.destination);

  const length = Math.ceil(ctx.sampleRate * 1);
  noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  return ctx;
}

// Whether the page has been (or is being) touched by a user gesture. `null`
// when the browser does not expose the User Activation API.
function activation() {
  const ua = globalThis.navigator?.userActivation;
  return ua ? ua.isActive || ua.hasBeenActive : null;
}

// Resumes the audio context on the first gesture, so cues in that interaction
// start as soon as the context is allowed to run.
function unlock() {
  let c;
  try {
    c = ensure();
  } catch {
    return;
  }
  if (c && c.state !== "running") c.resume?.()?.catch?.(() => {});
}

// Runs a cue unless muted, rate-limited, or Web Audio is unavailable.
function play(name, gapMs, fn) {
  if (muted) return;
  const now = performance.now();
  if (now - (lastAt.get(name) ?? -Infinity) < gapMs) return;
  let c;
  try {
    c = ensure();
  } catch {
    return;
  }
  if (!c) return;

  const run = () => {
    if (muted || ctx !== c) return;
    lastAt.set(name, now);
    try {
      fn(c, c.currentTime + 0.006);
    } catch {
      // Audio graph unsupported: play silently.
    }
  };

  if (c.state === "running") {
    run();
    return;
  }
  const active = activation();
  // Chrome keeps Web Audio suspended until the first gesture on the page. Before
  // one (e.g. the deal on load), drop the cue instead of queueing it, and leave
  // resuming to the first click or key press.
  if (active === false) return;
  // Inside a gesture (or without the activation API): resume and play as soon
  // as the context runs, allowing for a slow audio device start.
  const asked = performance.now();
  const resume = c.resume?.();
  if (resume?.then) {
    resume
      .then(() => {
        if (active === true || performance.now() - asked <= 250) run();
      })
      .catch(() => {});
  }
}

function route(c, node, pan) {
  if (pan && typeof c.createStereoPanner === "function") {
    const panner = c.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    node.connect(panner).connect(master);
  } else {
    node.connect(master);
  }
}

// Filtered noise burst: `attack` rises to `gain`, then decays over `dur`.
function noise(c, t, { dur = 0.06, gain = 0.1, type = "bandpass", freq = 1600, freqEnd, q = 0.9, attack = 0.002, delay = 0, pan = 0 }) {
  const start = t + delay;
  const source = c.createBufferSource();
  source.buffer = noiseBuffer;
  source.loop = true;
  const filter = c.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(freq, start);
  if (freqEnd) filter.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), start + attack + dur);
  const amp = c.createGain();
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + attack + dur);
  source.connect(filter).connect(amp);
  route(c, amp, pan);
  source.start(start, Math.random() * 0.7);
  source.stop(start + attack + dur + 0.05);
}

// Decaying sine partial; an optional `freqEnd` glides the pitch during the decay.
function tone(c, t, { freq, gain = 0.1, dur = 0.3, attack = 0.004, delay = 0, pan = 0, freqEnd, glide = 0.6 }) {
  const start = t + delay;
  const osc = c.createOscillator();
  osc.frequency.setValueAtTime(Math.max(20, freq), start);
  if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), start + attack + dur * glide);
  const amp = c.createGain();
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), start + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + attack + dur);
  osc.connect(amp);
  route(c, amp, pan);
  osc.start(start);
  osc.stop(start + attack + dur + 0.05);
}

// Soft kalimba voice: fundamental plus two quieter partials and a mallet tick.
function kalimba(c, t, freq, gain, decay, pan = 0, echo = false) {
  for (const [ratio, rel, life] of PARTIALS) {
    tone(c, t, { freq: freq * ratio, gain: gain * rel, dur: decay * life, attack: 0.004, pan });
  }
  noise(c, t, { dur: 0.016, gain: gain * 0.1, freq: Math.min(6500, freq * 4), q: 1.2, attack: 0.001, pan });
  if (echo) {
    for (const [ratio, rel, life] of PARTIALS) {
      tone(c, t, { freq: freq * ratio, gain: gain * rel * 0.18, dur: decay * life, attack: 0.01, delay: 0.17, pan });
    }
  }
}

// Card turned face up: a quick bandpass flick with a small card-stock body.
function flipUp(pan = 0) {
  play("flipUp", 35, (c, t) => {
    const f = 1600 * (0.95 + Math.random() * 0.1);
    noise(c, t, { dur: 0.065, gain: 0.24, freq: f * 0.85, freqEnd: f * 1.15, q: 0.9, attack: 0.002, pan });
    noise(c, t, { dur: 0.07, gain: 0.07, freq: 440, q: 0.8, attack: 0.004, pan });
  });
}

// Mismatched cards turned back down: duller and lower than a face-up flip.
function flipDown(pan = 0) {
  play("flipDown", 35, (c, t) => {
    const f = 1050 * (0.94 + Math.random() * 0.12);
    noise(c, t, { dur: 0.085, gain: 0.15, freq: f, freqEnd: f * 0.68, q: 0.85, attack: 0.003, pan });
    noise(c, t, { dur: 0.08, gain: 0.055, freq: 320, q: 0.8, attack: 0.004, pan });
  });
}

// Control button tap.
function tap() {
  play("tap", 40, (c, t) => {
    noise(c, t, { dur: 0.022, gain: 0.085, freq: 2300 + Math.random() * 500, q: 1.5, attack: 0.001 });
    tone(c, t, { freq: 620 + Math.random() * 60, gain: 0.032, dur: 0.035, attack: 0.001 });
  });
}

// Empty-space tap in Eye Spy: a quiet, hollow thud.
function miss() {
  play("miss", 70, (c, t) => {
    noise(c, t, { dur: 0.05, gain: 0.06, freq: 520, freqEnd: 320, q: 0.9, attack: 0.002 });
    tone(c, t, { freq: 196, freqEnd: 150, gain: 0.055, dur: 0.12, attack: 0.003 });
  });
}

// Hint: a light two-note woodblock blip (A5 -> E6).
function hint() {
  play("hint", 120, (c, t) => {
    noise(c, t, { dur: 0.014, gain: 0.025, freq: 2600, q: 1.3, attack: 0.001 });
    tone(c, t, { freq: 880, gain: 0.085, dur: 0.11, attack: 0.003, freqEnd: 835, pan: -0.1 });
    tone(c, t, { freq: 1760, gain: 0.02, dur: 0.045, attack: 0.002, pan: -0.1 });
    tone(c, t, { freq: 1318.51, gain: 0.05, dur: 0.17, attack: 0.003, delay: 0.095, pan: 0.1 });
  });
}

// Pair found: a warm rising arpeggio that steps up the pentatonic scale with
// every consecutive match.
function match(streak = 0) {
  play("match", 150, (c, t) => {
    const step = Math.max(0, Math.min(3, Math.floor(streak)));
    kalimba(c, t, SCALE[5 + step], 0.1, 0.4, -0.15);
    kalimba(c, t + 0.09, SCALE[7 + step], 0.105, 0.48, 0, true);
    kalimba(c, t + 0.18, SCALE[8 + step], 0.06, 0.5, 0.15);
  });
}

// Found pair landing in its tray slot: wood tock with a faint ceramic ping.
function tray() {
  play("tray", 80, (c, t) => {
    noise(c, t, { dur: 0.024, gain: 0.055, freq: 1700, q: 1.1, attack: 0.001 });
    tone(c, t, { freq: 245, freqEnd: 150, gain: 0.15, dur: 0.12, attack: 0.002 });
    tone(c, t, { freq: 430, gain: 0.04, dur: 0.05, attack: 0.002 });
    tone(c, t, { freq: 1870, gain: 0.018, dur: 0.07, attack: 0.001 });
    tone(c, t, { freq: 2810, gain: 0.011, dur: 0.05, attack: 0.001 });
  });
}

// Reveal card opens: a soft upward paper-air swell.
function revealOpen() {
  play("revealOpen", 150, (c, t) => {
    noise(c, t, { dur: 0.14, gain: 0.085, freq: 520, freqEnd: 2100, q: 0.6, attack: 0.15 });
    tone(c, t, { freq: 587.33, gain: 0.028, dur: 0.14, attack: 0.13 });
  });
}

// Reveal card shrinks away: the same swell swept back down.
function revealClose() {
  play("revealClose", 150, (c, t) => {
    noise(c, t, { dur: 0.26, gain: 0.07, freq: 2000, freqEnd: 440, q: 0.6, attack: 0.03 });
    tone(c, t, { freq: 494, freqEnd: 392, gain: 0.022, dur: 0.24, attack: 0.025 });
  });
}

// New game: a short riffle of cards.
function shuffle() {
  play("shuffle", 200, (c, t) => {
    let offset = 0;
    for (let i = 0; i < 7; i += 1) {
      offset += 0.03 + Math.random() * 0.02;
      noise(c, t, {
        delay: offset,
        dur: 0.026,
        gain: 0.09 + Math.random() * 0.04,
        freq: 1500 + Math.random() * 1100,
        q: 1.1,
        attack: 0.001,
        pan: Math.random() * 0.8 - 0.4,
      });
    }
    noise(c, t, { delay: offset + 0.055, dur: 0.06, gain: 0.115, freq: 1150, freqEnd: 900, q: 0.9, attack: 0.002 });
  });
}

// Cards dealt onto the board: one soft card-stock "fwip" per card, timed to
// each card's take-off in the deal animation (55 ms between cards) and panned
// across the board. Starts at once so the sound lands with the first card.
function deal(count, cols = 4, startDelay = 0.02) {
  if (!(count > 0)) return;
  play("deal", 150, (c, t) => {
    for (let i = 0; i < count; i += 1) {
      const col = cols > 1 ? i % cols : 0;
      const pan = cols > 1 ? (col / (cols - 1)) * 1.1 - 0.55 : 0;
      const delay = startDelay + i * 0.055 + (Math.random() - 0.5) * 0.012;
      const f = 1500 * (0.85 + Math.random() * 0.3);
      noise(c, t, { delay, dur: 0.05, gain: 0.11 + Math.random() * 0.03, freq: f * 0.8, freqEnd: f * 1.1, q: 0.85, attack: 0.004, pan });
      noise(c, t, { delay, dur: 0.055, gain: 0.035, freq: 340, q: 0.8, attack: 0.005, pan });
    }
  });
}

// All pairs found: a short D major kalimba cadence (D5 F#5 A5 D6) over a low D4.
function win() {
  play("win", 400, (c, t) => {
    const notes = [
      [0, 5, 0.1, 0.48, -0.2],
      [0.13, 7, 0.1, 0.52, -0.05],
      [0.26, 8, 0.11, 0.62, 0.1],
      [0.4, 10, 0.125, 0.95, 0],
    ];
    for (const [delay, index, gain, decay, pan] of notes) {
      kalimba(c, t + delay, SCALE[index], gain, decay, pan, index >= 8);
    }
    tone(c, t + 0.4, { freq: SCALE[0], gain: 0.05, dur: 1.1, attack: 0.008 });
  });
}

export const sfx = {
  flipUp,
  flipDown,
  tap,
  miss,
  hint,
  match,
  tray,
  revealOpen,
  revealClose,
  shuffle,
  deal,
  win,
  unlock,
  get muted() {
    return muted;
  },
  setMuted(value) {
    muted = Boolean(value);
    storeMuted(muted);
    if (ctx && master) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(muted ? 0 : MASTER_GAIN, now, 0.015);
    }
  },
};
