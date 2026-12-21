// То же, что server.cs, но для Electron: файлы игры, поиск игр в сети, пересылка ходов.
// Наружу ничего не отправляет, читает только файлы из папки game.
const http = require('http'),
  fs = require('fs'),
  path = require('path'),
  os = require('os'),
  dgram = require('dgram'),
  crypto = require('crypto');
const FIND = 41808,
  uid = crypto.randomBytes(6).toString('hex'),
  types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.mp3': 'audio/mpeg',
    '.woff2': 'font/woff2',
    '.txt': 'text/plain; charset=utf-8',
  };
const clean = (v, n) =>
  String(v ?? '')
    .replace(/[^\p{L}\p{N}\-_ ]/gu, '')
    .slice(0, n);
const loop = (a) => /^(::1|127\.|::ffff:127\.)/.test(a || '');
const nets = () =>
  Object.values(os.networkInterfaces())
    .flat()
    .filter((a) => a.family === 'IPv4' && !a.internal);

const rooms = [],
  found = new Map();
let port = 0;
const open = () => rooms.filter((r) => !r.started && r.p[0]);

// ---------- Поиск ----------
function answer() {
  const u = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  u.on('error', () => {
    try {
      u.close();
    } catch {}
    setTimeout(answer, 2000).unref();
  });
  u.on('message', (b, from) => {
    const m = b.toString('utf8');
    if (!m.startsWith('SEA?|') || m === 'SEA?|' + uid) return;
    for (const r of open())
      u.send(['SEA!', uid, port, r.id, r.map, r.w, r.name].join('|'), from.port, from.address, () => {});
  });
  u.bind(FIND, '0.0.0.0');
}
let scanning = null,
  scanned = 0;
function scan() {
  if (scanning) return scanning;
  if (Date.now() - scanned < 700) return Promise.resolve();
  return (scanning = new Promise((done) => {
    const all = [];
    for (const a of nets()) {
      const u = dgram.createSocket('udp4');
      all.push(u);
      u.on('error', () => {});
      u.on('message', (b, from) => {
        const f = b.toString('utf8').split('|'),
          p = +f[2];
        if (f.length !== 7 || f[0] !== 'SEA!' || f[1] === uid || !(p >= 8080 && p <= 8089)) return;
        const id = clean(f[3], 16),
          key = clean(f[1], 16) + id;
        if (found.size < 50 || found.has(key))
          found.set(key, {
            seen: Date.now(),
            host: `${from.address}:${p}`,
            id,
            name: clean(f[6], 32),
            map: clean(f[4], 12),
            w: clean(f[5], 12),
          });
      });
      u.bind(0, a.address, () => {
        u.setBroadcast(true);
        const m = a.netmask.split('.'),
          bc = a.address.split('.').map((v, i) => (+v | (~m[i] & 255)) & 255).join('.');
        for (const to of ['255.255.255.255', bc]) u.send('SEA?|' + uid, FIND, to, () => {});
      });
    }
    setTimeout(() => {
      for (const u of all)
        try {
          u.close();
        } catch {}
      for (const [k, v] of found) if (Date.now() - v.seen > 2500) found.delete(k);
      scanned = Date.now();
      scanning = null;
      done();
    }, 400);
  }));
}

// ---------- Страницы ----------
async function page(root, q, s) {
  const send = (code, type, body) => {
    s.writeHead(code, {
      'Content-Type': type,
      'Content-Length': Buffer.byteLength(body),
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    s.end(body);
  };
  let p;
  try {
    p = decodeURIComponent(q.url.split('?')[0]);
  } catch {
    return send(400, 'text/plain', '400');
  }
  if (q.method !== 'GET') return send(405, 'text/plain', '405');
  if (p === '/info')
    return send(200, 'application/json', JSON.stringify({ game: 'sea', urls: nets().map((a) => `http://${a.address}:${port}`) }));
  if (p === '/games') {
    const l = open().map((r) => ({ host: '', id: r.id, name: r.name, map: r.map, w: r.w }));
    // чужие компы показываем только тому, кто сидит за этим
    if (loop(q.socket.remoteAddress)) {
      await scan();
      for (const { seen, ...v } of found.values()) l.push(v);
    }
    return send(200, 'application/json', JSON.stringify(l));
  }
  const full = path.join(root, p === '/' ? 'index.html' : p),
    type = types[path.extname(full).toLowerCase()];
  if (!full.startsWith(root + path.sep) || !type || p.includes('\0')) return send(404, 'text/plain', '404');
  fs.readFile(full, (e, b) => (e ? send(404, 'text/plain', '404') : send(200, type, b)));
}

// ---------- Игра вдвоём ----------
const goodOrigin = (o, host) => o === 'http://' + host || /^http:\/\/(localhost|127\.0\.0\.1):808\d$/.test(o || '');
function frame(c, op, d) {
  if (c.destroyed) return;
  const n = d.length,
    h = n < 126 ? Buffer.from([128 | op, n]) : Buffer.from([128 | op, 126, n >> 8, n & 255]);
  c.write(Buffer.concat([h, d]));
}
const text = (c, o) => frame(c, 1, Buffer.from(JSON.stringify(o)));
function play(q, c, head) {
  const key = q.headers['sec-websocket-key'];
  c.on('error', () => c.destroy());
  if (q.url.split('?')[0] !== '/ws' || !key || !goodOrigin(q.headers.origin, q.headers.host))
    return c.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
  const acc = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  c.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acc}\r\n\r\n`,
  );
  c.setNoDelay(true);
  const a = new URL(q.url, 'http://x').searchParams,
    join = clean(a.get('join'), 16);
  let room,
    n = 0;
  if (join) {
    room = open().find((r) => r.id === join);
    n = 1;
  } else if (rooms.length < 16) {
    const ua = q.headers['user-agent'] || '';
    room = {
      id: crypto.randomBytes(4).toString('hex'),
      map: clean(a.get('map'), 12),
      w: clean(a.get('w'), 12),
      name: loop(c.remoteAddress) ? clean(os.hostname(), 32) : /Android|iPhone/.test(ua) ? 'Телефон' : 'Компьютер',
      started: false,
      p: [null, null],
    };
    rooms.push(room);
  }
  if (!room) {
    text(c, { t: 'full' });
    return c.end();
  }
  room.p[n] = c;
  if (n) room.started = true;
  text(c, { t: 'role', n });
  if (n) for (const x of room.p) text(x, { t: 'peer', on: true });
  const ping = setInterval(() => frame(c, 9, Buffer.alloc(0)), 15000);
  c.setTimeout(45000, () => c.destroy());
  let buf = head,
    msg = Buffer.alloc(0);
  const eat = () => {
    while (buf.length >= 2) {
      const fin = buf[0] & 128,
        op = buf[0] & 15;
      let len = buf[1] & 127,
        i = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2);
        i = 4;
      }
      if (len === 127 || !(buf[1] & 128) || msg.length + len > 65536) return c.destroy();
      if (buf.length < i + 4 + len) return;
      const k = buf.subarray(i, i + 4),
        d = Buffer.from(buf.subarray(i + 4, i + 4 + len));
      for (let j = 0; j < len; j++) d[j] ^= k[j & 3];
      buf = buf.subarray(i + 4 + len);
      if (op === 8) return c.end();
      if (op === 9) frame(c, 10, d);
      else if (op !== 10) {
        msg = Buffer.concat([msg, d]);
        if (fin) {
          if (room.p[1 - n]) frame(room.p[1 - n], 1, msg);
          msg = Buffer.alloc(0);
        }
      }
    }
  };
  c.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    eat();
  });
  c.on('end', () => c.end());
  c.on('close', () => {
    clearInterval(ping);
    room.p[n] = null;
    const o = room.p[1 - n];
    if (o) text(o, { t: 'peer', on: false });
    else rooms.splice(rooms.indexOf(room), 1);
  });
  eat();
}

exports.start = async (dir) => {
  const root = path.resolve(dir);
  for (port = 8080; port < 8090; port++) {
    const s = http.createServer((q, r) => page(root, q, r).catch(() => r.destroy()));
    s.on('upgrade', play);
    const ok = await new Promise((done) => {
      s.once('error', () => done(false));
      s.listen({ port, host: '0.0.0.0', exclusive: true }, () => done(true));
    });
    if (ok) {
      answer();
      return port;
    }
  }
  return 0;
};
if (require.main === module) exports.start(path.join(__dirname, '../game')).then((p) => console.log('PORT ' + p));
