/**
 * Countdown sounds — synthesized with WebAudio, no audio files needed.
 * One beep per countdown tick (3, 2, 1), then a shutter "click".
 */

let ctx: AudioContext | null = null;

function audio(): AudioContext {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** Must be called from a user gesture on iOS/Safari before beeps will play. */
export function unlockAudio(): void {
  audio();
}

function beep(ac: AudioContext, when: number, freq: number, dur: number, gain = 0.25): void {
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = 'sine';
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(gain, when + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  osc.connect(g).connect(ac.destination);
  osc.start(when);
  osc.stop(when + dur + 0.05);
}

/** Single countdown beep (higher pitch = closer to capture). */
export function playBeep(step: number): void {
  const ac = audio();
  beep(ac, ac.currentTime, step <= 1 ? 1320 : 880, 0.15);
}

/**
 * Shutter sound: two short noise bursts (mirror-slap approximation).
 * Uses a noise buffer — no assets required.
 */
export function playShutter(): void {
  const ac = audio();
  const t = ac.currentTime;
  const dur = 0.06;
  const buffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / data.length); // decaying noise
  }
  for (const offset of [0, 0.09]) {
    const src = ac.createBufferSource();
    src.buffer = buffer;
    const g = ac.createGain();
    g.gain.value = 0.5;
    const filter = ac.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1200;
    src.connect(filter).connect(g).connect(ac.destination);
    src.start(t + offset);
  }
}