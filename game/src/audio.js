// Sound: a little WebAudio synth — engine hum, wind rush, ring chimes,
// stall warble and landing thumps. No audio files, everything is generated.

let ctx = null;
let engineOsc = null, engineGain = null, windGain = null, master = null;
let muted = false;

export function startAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.9;
  master.connect(ctx.destination);

  engineOsc = ctx.createOscillator();
  engineOsc.type = 'sawtooth';
  const engineFilter = ctx.createBiquadFilter();
  engineFilter.type = 'lowpass';
  engineFilter.frequency.value = 420;
  engineGain = ctx.createGain();
  engineGain.gain.value = 0.0;
  engineOsc.connect(engineFilter).connect(engineGain).connect(master);
  engineOsc.start();

  const noise = ctx.createBufferSource();
  const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  noise.buffer = buf;
  noise.loop = true;
  const windFilter = ctx.createBiquadFilter();
  windFilter.type = 'bandpass';
  windFilter.frequency.value = 900;
  windGain = ctx.createGain();
  windGain.gain.value = 0.0;
  noise.connect(windFilter).connect(windGain).connect(master);
  noise.start();
}

// Called every frame with the flight state; keeps hum and wind honest.
export function updateAudio(speedKt, throttle, boosting, flying) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const hum = flying ? 0.025 + throttle * 0.05 : 0;
  engineGain.gain.setTargetAtTime(hum, t, 0.12);
  engineOsc.frequency.setTargetAtTime(52 + throttle * 88 + (boosting ? 26 : 0), t, 0.1);
  windGain.gain.setTargetAtTime(flying ? Math.min(0.09, speedKt / 2600) : 0, t, 0.2);
}

function tone(freq, dur, type, vol, slideTo) {
  if (!ctx || muted) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  const t = ctx.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export function ringChime(combo) {
  const base = 660 * Math.pow(1.059, Math.min(combo, 8));
  tone(base, 0.28, 'sine', 0.16);
  tone(base * 1.5, 0.4, 'sine', 0.12);
}
export function missBuzz() { tone(180, 0.3, 'square', 0.05, 120); }
export function stallWarble() { tone(880, 0.16, 'triangle', 0.05, 760); }
export function thump(hard) { tone(hard ? 60 : 84, 0.35, 'sine', hard ? 0.3 : 0.16, 38); }
export function fanfare() {
  [523, 659, 784, 1047].forEach((f, i) =>
    setTimeout(() => tone(f, 0.5, 'triangle', 0.14), i * 130));
}
export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.9;
  return muted;
}
