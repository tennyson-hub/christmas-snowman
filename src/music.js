// "Jingle Bells" (James Lord Pierpont, 1857 — public domain), synthesized as soft bells.
const N = { C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, C5: 523.25, G3: 196.0 };
const MELODY = [
  ['E4', 1], ['E4', 1], ['E4', 2], ['E4', 1], ['E4', 1], ['E4', 2],
  ['E4', 1], ['G4', 1], ['C4', 1.5], ['D4', 0.5], ['E4', 4],
  ['F4', 1], ['F4', 1], ['F4', 1.5], ['F4', 0.5], ['F4', 1], ['E4', 1], ['E4', 1], ['E4', 0.5], ['E4', 0.5],
  ['E4', 1], ['D4', 1], ['D4', 1], ['E4', 1], ['D4', 2], ['G4', 2],
  ['E4', 1], ['E4', 1], ['E4', 2], ['E4', 1], ['E4', 1], ['E4', 2],
  ['E4', 1], ['G4', 1], ['C4', 1.5], ['D4', 0.5], ['E4', 4],
  ['F4', 1], ['F4', 1], ['F4', 1.5], ['F4', 0.5], ['F4', 1], ['E4', 1], ['E4', 1], ['E4', 0.5], ['E4', 0.5],
  ['G4', 1], ['G4', 1], ['F4', 1], ['D4', 1], ['C4', 4],
];
const BEAT = 60 / 132;

let ctx, master, bus, timer, playing = false;

function bell(freq, time, dur) {
  const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
  o1.type = 'sine'; o2.type = 'sine';
  o1.frequency.value = freq * 2; o2.frequency.value = freq * 4.01;
  const g2 = ctx.createGain(); g2.gain.value = 0.25;
  o1.connect(g); o2.connect(g2).connect(g); g.connect(bus);
  g.gain.setValueAtTime(0.0001, time);
  g.gain.exponentialRampToValueAtTime(0.5, time + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(0.6, dur * 1.6));
  o1.start(time); o2.start(time); o1.stop(time + dur * 1.7 + 0.7); o2.stop(time + dur * 1.7 + 0.7);
}

function scheduleLoop(start) {
  let tt = start;
  for (const [n, b] of MELODY) { bell(N[n], tt, b * BEAT); tt += b * BEAT; }
  // gentle bass on beats
  for (let i = 0; i < Math.round((tt - start) / BEAT); i += 2) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle';
    o.frequency.value = i % 8 < 4 ? N.C4 / 2 : N.G3 / 1;
    g.gain.setValueAtTime(0.0001, start + i * BEAT); g.gain.exponentialRampToValueAtTime(0.12, start + i * BEAT + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, start + i * BEAT + BEAT * 1.6);
    o.connect(g).connect(bus); o.start(start + i * BEAT); o.stop(start + i * BEAT + BEAT * 1.8);
  }
  return tt + BEAT * 2;
}

export function toggleMusic() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.16;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3800;
    master.connect(lp).connect(ctx.destination);
  }
  if (playing) {
    playing = false; clearTimeout(timer);
    const b = bus; b.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
    setTimeout(() => b.disconnect(), 1200);
    return false;
  }
  ctx.resume(); playing = true;
  bus = ctx.createGain(); bus.connect(master);
  let next = ctx.currentTime + 0.1;
  const loop = () => {
    if (!playing) return;
    next = scheduleLoop(next);
    timer = setTimeout(loop, (next - ctx.currentTime - 1) * 1000);
  };
  loop();
  return true;
}

export function chime() {
  if (!ctx || !playing) return;
  const t0 = ctx.currentTime;
  [N.C5, N.E4 * 2, N.G4 * 2, N.C5 * 2].forEach((f, i) => bell(f / 2, t0 + i * 0.09, 0.5));
}
