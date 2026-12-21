// Связь двух компов по Wi-Fi через маленький сервер из папки игры.
export class Net {
  constructor() {
    this.q = [];
    this.w = [];
    this.peer = false;
    this.on = () => {};
  }
  // Игры, которые сейчас ждут второго игрока. null: сервера нет
  static async games() {
    try {
      const j = await (await fetch('/games')).json();
      return Array.isArray(j) ? j : null;
    } catch {
      return null;
    }
  }
  static async info() {
    if (!/^http:$/.test(location.protocol)) return null;
    try {
      const c = new AbortController(),
        t = setTimeout(() => c.abort(), 1500);
      const r = await fetch('/info', { signal: c.signal });
      clearTimeout(t);
      const j = await r.json();
      return j?.game === 'sea' ? j : null;
    } catch {
      return null;
    }
  }
  // args: { map, w } создать игру, { join } войти. host пустой: игра на этом же сервере
  open(args, host) {
    this.close();
    const s = (this.s = new WebSocket(`ws://${host || location.host}/ws?${new URLSearchParams(args)}`));
    s.onmessage = (e) => {
      if (s !== this.s) return;
      let m;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'role') {
        this.n = m.n;
        this.on('role');
        return;
      }
      if (m.t === 'full') {
        this.on('full');
        this.close();
        return;
      }
      if (m.t === 'peer') {
        const was = this.peer;
        this.peer = !!m.on;
        if (this.peer) {
          this.q = [];
          this.on('peer');
        } else if (was) this.lost();
        return;
      }
      const i = this.w.findIndex((w) => w.t === m.t && w.r === m.r);
      if (i >= 0) this.w.splice(i, 1)[0].ok(m);
      else if (this.q.length < 200) this.q.push(m);
    };
    s.onclose = () => {
      if (s === this.s) {
        this.s = null;
        this.peer = false;
        this.lost('server');
      }
    };
  }
  lost(k = 'peer') {
    const w = this.w;
    this.w = [];
    w.forEach((x) => x.no(new Error('net')));
    this.on('lost', k);
  }
  send(m) {
    if (this.s?.readyState === 1) this.s.send(JSON.stringify(m));
  }
  next(t, r) {
    const i = this.q.findIndex((m) => m.t === t && m.r === r);
    if (i >= 0) return Promise.resolve(this.q.splice(i, 1)[0]);
    return new Promise((ok, no) => this.w.push({ t, r, ok, no }));
  }
  drop() {
    this.w = [];
    this.q = [];
  }
  close() {
    const s = this.s;
    this.s = null;
    this.peer = false;
    this.w = [];
    this.q = [];
    if (s) s.close();
  }
}
