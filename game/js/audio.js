// Мягкие звуки и музыка в духе стратегий. Файлы лежат в папке snd.
const F = {
  click: ['click'],
  pick: ['pick'],
  place: ['place'],
  no: ['no'],
  turn: ['turn'],
  wait: ['wait'],
  load: ['load'],
  gun: ['gun1', 'gun2', 'gun3'],
  far: ['far1', 'far2'],
  fly: ['fly'],
  splash: ['splash1', 'splash2'],
  boom: ['boom1', 'boom2', 'boom3'],
  hitme: ['hitme'],
  magazine: ['magazine'],
  sink: ['sink'],
  radar: ['radar'],
  plane: ['plane'],
  torp: ['torp'],
  start: ['start'],
  win: ['win'],
  lose: ['lose'],
  sea: ['sea'],
};
const VOL = {
  gun: 1.25,
  load: 0.9,
  far: 0.85,
  fly: 0.7,
  splash: 0.8,
  boom: 0.9,
  hitme: 0.95,
  magazine: 1,
  sink: 0.8,
  start: 0.8,
  win: 0.9,
  lose: 0.85,
  turn: 0.8,
  wait: 0.6,
  plane: 0.8,
  torp: 0.8,
  sea: 0.55,
};
let A,
  fx,
  mu,
  duck,
  raw = null,
  cur = null,
  want = 'menu';
const buf = {},
  tr = {};
const get = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem('sea_' + k)) ?? d;
  } catch {
    return d;
  }
};
export const vol = { m: get('vm', 0.5), f: get('vf', 0.8) };
export function setVol(k, v) {
  vol[k] = v;
  try {
    localStorage.setItem('sea_v' + k, v);
  } catch {}
  if (A) {
    (k === 'm' ? mu : fx).gain.setTargetAtTime(v, A.currentTime, 0.05);
  }
}
export function preload() {
  return (raw ??= Promise.all(
    Object.values(F)
      .flat()
      .map(async (n) => {
        try {
          const r = await fetch(`snd/${n}.mp3`);
          if (r.ok) buf[n] = await r.arrayBuffer();
        } catch {}
      }),
  ));
}
export function init() {
  if (A) {
    if (A.state !== 'running') A.resume();
    return;
  }
  try {
    A = new (window.AudioContext || window.webkitAudioContext)();
  } catch {
    return;
  }
  const c = A.createDynamicsCompressor();
  c.threshold.value = -12;
  c.ratio.value = 3;
  c.attack.value = 0.01;
  c.connect(A.destination);
  fx = A.createGain();
  fx.gain.value = vol.f;
  fx.connect(c);
  mu = A.createGain();
  mu.gain.value = vol.m;
  duck = A.createGain();
  duck.connect(mu);
  mu.connect(c);
  for (const k of ['menu', 'game']) {
    const e = new Audio(`snd/music_${k}.mp3`);
    e.loop = true;
    e.preload = 'auto';
    const g = A.createGain();
    g.gain.value = 0;
    A.createMediaElementSource(e).connect(g).connect(duck);
    tr[k] = { e, g };
  }
  preload().then(async () => {
    for (const n in buf)
      if (buf[n] instanceof ArrayBuffer)
        try {
          buf[n] = await A.decodeAudioData(buf[n]);
        } catch {
          delete buf[n];
        }
    if (buf.sea) {
      const s = A.createBufferSource();
      s.buffer = buf.sea;
      s.loop = true;
      s.loopStart = 0.03;
      s.loopEnd = buf.sea.duration - 0.03;
      const g = A.createGain();
      g.gain.value = 0;
      g.gain.setTargetAtTime(VOL.sea, A.currentTime, 1.5);
      s.connect(g).connect(fx);
      s.start();
    }
  });
  A.resume();
  music(want);
}
export function music(k) {
  want = k;
  if (!A) return;
  const t = A.currentTime;
  for (const n in tr) {
    const q = tr[n];
    if (n === k) {
      q.e.play().catch(() => {});
      q.g.gain.setTargetAtTime(0.62, t, 0.9);
    } else {
      q.g.gain.setTargetAtTime(0, t, 0.5);
      setTimeout(() => {
        if (want !== n) q.e.pause();
      }, 2500);
    }
  }
}
export const mute = (m) => {
  if (!A) return;
  if (m) {
    A.suspend();
    for (const n in tr) tr[n].e.pause();
  } else {
    A.resume();
    tr[want]?.e.play().catch(() => {});
  }
};
export function snd(k, v = 1) {
  if (A?.state !== 'running') return;
  const l = (F[k] || []).filter((n) => buf[n] instanceof AudioBuffer);
  if (!l.length) return;
  const s = A.createBufferSource(),
    g = A.createGain();
  s.buffer = buf[l[(Math.random() * l.length) | 0]];
  if (['gun', 'boom', 'splash', 'far'].includes(k)) s.playbackRate.value = 0.94 + Math.random() * 0.12;
  g.gain.value = (VOL[k] ?? 0.9) * v;
  s.connect(g).connect(fx);
  s.start();
  if (['win', 'lose', 'start', 'sink', 'magazine'].includes(k)) {
    const t = A.currentTime;
    duck.gain.cancelScheduledValues(t);
    duck.gain.setTargetAtTime(0.35, t, 0.15);
    duck.gain.setTargetAtTime(1, t + Math.min(4, s.buffer.duration * 0.6), 1.2);
  }
}
