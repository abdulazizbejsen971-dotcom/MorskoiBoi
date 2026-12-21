// Счётчик кадров и замер. Пока выключен, на игру не влияет.
const $ = (i) => document.getElementById(i);
const WARM = 3, // секунд прогрева перед записью
  REC = 8; // секунд записи на сцену
const QN = { low: 'Слабый комп', mid: 'Средняя', high: 'Максимум' };
let H, // доступ к игре из main.js
  gl,
  ext,
  info,
  shown = false,
  bench = null, // идущий замер
  rec = null, // куда пишем кадры
  win = null, // окно счётчика на экране
  q = null, // запрос времени видеокарты
  c0 = 0,
  wait = []; // запросы, на которые видеокарта ещё не ответила

const box = () => ({ dt: [], cpu: 0, n: 0, gpu: 0, gn: 0, calls: 0, tri: 0 });
const f1 = (x) => x.toFixed(1).replace('.', ',');
const mln = (x) => (x / 1e6).toFixed(2).replace('.', ',') + ' млн';

function sum(b) {
  const d = [...b.dt].sort((a, c) => a - c),
    all = d.reduce((a, c) => a + c, 0),
    k = Math.max(1, Math.ceil(d.length * 0.01)),
    worst = d.slice(-k).reduce((a, c) => a + c, 0) / k;
  return {
    fps: d.length ? d.length / all : 0,
    low: d.length ? 1 / worst : 0,
    cpu: b.n ? b.cpu / b.n : 0,
    gpu: b.gn ? b.gpu / b.gn : null,
    calls: b.n ? Math.round(b.calls / b.n) : 0,
    tri: b.n ? b.tri / b.n : 0,
  };
}
const line = (s) =>
  `FPS ${f1(s.fps)}, худший 1% ${f1(s.low)}\n` +
  `процессор ${f1(s.cpu)} мс, видеокарта ${s.gpu === null ? 'не измерить' : f1(s.gpu) + ' мс'}\n` +
  `вызовов ${s.calls}, треугольников ${mln(s.tri)}`;

// Ответы видеокарты приходят через несколько кадров
function poll() {
  if (!ext) return;
  const bad = gl.getParameter(ext.GPU_DISJOINT_EXT);
  wait = wait.filter((w) => {
    if (!bad && !gl.getQueryParameter(w.q, gl.QUERY_RESULT_AVAILABLE)) return true;
    if (!bad) {
      const ms = gl.getQueryParameter(w.q, gl.QUERY_RESULT) / 1e6;
      for (const b of w.to) {
        b.gpu += ms;
        b.gn++;
      }
    }
    gl.deleteQuery(w.q);
    return false;
  });
}

export const Perf = {
  get shown() {
    return shown;
  },
  get locked() {
    return !!bench;
  },
  init(h) {
    H = h;
    gl = H.G3.getContext();
    ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    info = H.G3.info;
    H.G3.getContext().canvas.addEventListener('webglcontextlost', () => stop('Видеокарта сбросила игру'));
  },
  show(v) {
    shown = v;
    win = null;
    $('fps').hidden = !v;
    $('fps').textContent = 'считаю…';
  },
  begin(raw) {
    if (!shown && !rec) return;
    if (shown && !win) win = { b: box(), t: 0 };
    if (raw < 1) {
      if (win) {
        win.b.dt.push(raw);
        win.t += raw;
      }
      rec?.dt.push(raw);
    }
    poll();
    info.autoReset = false;
    info.reset();
    if (ext && wait.length < 12) gl.beginQuery(ext.TIME_ELAPSED_EXT, (q = gl.createQuery()));
    c0 = performance.now();
  },
  end() {
    if (info.autoReset) return;
    const ms = performance.now() - c0,
      to = [win?.b, rec].filter(Boolean);
    if (q) {
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      wait.push({ q, to });
      q = null;
    }
    for (const b of to) {
      b.cpu += ms;
      b.n++;
      b.calls += info.render.calls;
      b.tri += info.render.triangles;
    }
    info.autoReset = true;
    if (win && win.t > 0.5) {
      const v = H.G3.domElement;
      $('fps').textContent = `${line(sum(win.b))}\nкартинка ${v.width}×${v.height}`;
      win = null;
    }
  },
  run: measure,
};

const sleep = (s) =>
  new Promise((ok, no) => {
    const t = performance.now(),
      id = setInterval(() => {
        if (bench.stop) no(new Error(bench.stop));
        else if (performance.now() - t < s * 1000) return;
        else ok();
        clearInterval(id);
      }, 50);
  });
const until = async (f, s, e) => {
  for (let t = 0; !f(); t += 0.1) {
    if (t > s) throw new Error(e);
    await new Promise((r) => setTimeout(r, 100));
  }
};
const stop = (why) => bench && (bench.stop ||= why);
const hid = () => document.hidden && stop('Игра была свёрнута, цифры не засчитаны');
const key = (e) => {
  e.stopImmediatePropagation();
  e.preventDefault();
  if (e.code === 'Escape') stop('Замер отменён');
};

// Одинаковая расстановка в каждом замере
function sameFleet() {
  const r = Math.random;
  let s = 20261221;
  Math.random = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  try {
    H.scatter(H.g.b[0]);
  } finally {
    Math.random = r;
  }
  H.recheck();
}
const SCENES = [
  ['Флот сверху', () => H.camPlace(0, 0)],
  [
    'Вблизи, 6 пожаров',
    () => {
      for (const s of H.fleets[0].slice(0, 6)) {
        const l = H.V(0, s.m.deckY(0) + 0.4, 0);
        s.fires.push({ l, w: H.V(s.lx, 0, s.lz + H.FZ) });
        s.m.ms.burn.value[0].set(l.x, l.y, l.z, 6);
      }
      H.go(H.V(-70, 26, H.FZ + 120), H.V(0, 4, H.FZ - 10), 0, 46);
    },
  ],
];

async function measure() {
  if (bench) return;
  bench = { stop: null };
  const was = [H.opt.map, H.opt.w];
  addEventListener('keydown', key, true);
  document.addEventListener('visibilitychange', hid);
  H.fresh();
  H.show(null);
  $('pm').hidden = false;
  $('pm').classList.remove('full');
  $('fps').hidden = !shown;
  $('pr').hidden = $('pe').hidden = true;
  $('px').hidden = false;
  const out = [];
  let err = null;
  try {
    for (const [map, name] of [
      ['sea', 'Открытое море'],
      ['fjord', 'Фьорд'],
    ]) {
      $('pt').textContent = `Замер: ${name}`;
      H.opt.map = map;
      H.opt.w = 'day';
      H.start(false, false);
      await until(() => H.cur.map === map && H.g?.phase === 'place', 180, 'Карта не загрузилась');
      if (bench.stop) throw new Error(bench.stop);
      H.g.wantInput = false;
      sameFleet();
      for (const [sn, set] of SCENES) {
        $('pt').textContent = `Замер: ${name}, ${sn.toLowerCase()}`;
        set();
        await sleep(WARM);
        const b = (rec = box());
        await sleep(REC);
        rec = null;
        await sleep(0.3);
        out.push(`${name}. ${sn}\n${line(sum(b))}`);
      }
      H.toMenu();
      H.show(null);
    }
  } catch (e) {
    err = e.message;
  }
  rec = null;
  [H.opt.map, H.opt.w] = was;
  removeEventListener('keydown', key, true);
  document.removeEventListener('visibilitychange', hid);
  const v = H.G3.domElement,
    d = gl.getExtension('WEBGL_debug_renderer_info');
  const text = [
    `Графика: ${QN[H.opt.q]}, картинка ${v.width}×${v.height}`,
    `Экран ${innerWidth}×${innerHeight}, плотность ${f1(devicePixelRatio)}`,
    gl.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
    '',
    out.join('\n\n'),
  ].join('\n');
  bench = null;
  H.toMenu();
  H.show(null);
  $('pt').textContent = err || 'Замер готов';
  $('pr').textContent = err ? '' : text;
  $('pm').classList.add('full');
  $('fps').hidden = true;
  $('pr').hidden = $('pc').hidden = !!err;
  $('pc').textContent = 'Скопировать';
  $('px').hidden = true;
  $('pe').hidden = false;
}

$('px').onclick = () => stop('Замер отменён');
$('pk').onclick = () => {
  $('pm').hidden = true;
  $('fps').hidden = !shown;
  H.show('menu');
};
// По Wi-Fi страница открыта без https, обычное копирование там запрещено
$('pc').onclick = () => {
  const r = document.createRange();
  r.selectNodeContents($('pr'));
  const s = getSelection();
  s.removeAllRanges();
  s.addRange(r);
  $('pc').textContent = document.execCommand('copy') ? 'Скопировано' : 'Не вышло, сделай снимок экрана';
  s.removeAllRanges();
};
