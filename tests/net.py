"""Проверка мультиплеера: два сервера как на двух компах, поиск игры, вход из списка, бой до конца, сверка досок.
Только Windows. python tests/net.py [папка для снимков экрана]
NODE=1: второй сервер из desktop/server.js, проверяет exe против PLAY.bat"""
import asyncio, os, re, socket, subprocess, sys, json, urllib.request
from playwright.async_api import async_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
PS = r"""$c=[IO.File]::ReadAllText((Join-Path $env:SEA 'server.cs'),[Text.Encoding]::UTF8);Add-Type -TypeDefinition $c -Language CSharp;
$p=[SeaServer]::Start((Join-Path $env:SEA 'game'),8080);[Console]::Out.WriteLine("PORT $p");while($true){Start-Sleep 60}"""

def server(node=False):
    p = subprocess.Popen(['node', os.path.join(ROOT, 'desktop', 'server.js')] if node else ['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', PS], env={**os.environ, 'SEA': ROOT},
                         stdout=subprocess.PIPE, stdin=subprocess.DEVNULL)
    for l in p.stdout:
        m = re.search(rb'PORT (\d+)', l)
        if m and m[1] != b'0': return p, int(m[1])
    raise SystemExit('сервер не запустился')

def games(port): return json.load(urllib.request.urlopen(f'http://127.0.0.1:{port}/games'))
def ws(host, port, origin, q):
    s = socket.create_connection((host, port), 5); s.settimeout(3)
    s.sendall(f'GET /ws?{q} HTTP/1.1\r\nHost: {host}:{port}\r\nOrigin: {origin}\r\nUpgrade: websocket\r\nSec-WebSocket-Key: AAAAAAAAAAAAAAAAAAAAAA==\r\n\r\n'.encode())
    d = s.recv(4096)
    while b' 101 ' in d and not d.endswith(b'}'): d += s.recv(4096)
    s.close(); return d

INIT = """localStorage.setItem('sea_q','"low"');localStorage.setItem('sea_cine','false');localStorage.setItem('sea_map','"sea"');localStorage.setItem('sea_w2','"day"')"""
PUMP = """()=>{const s=__s;window.__stop=1;s.post.render=()=>{};s.oc.reflect=()=>{};
 s.oc.update=T=>s.oc.casc.forEach(c=>c.w.forEach(q=>q.cp=(q.ph-q.om*T)%6.283));let k=0;
 (async()=>{while(!s.g?.over){for(let i=0;i<4;i++)s.frame(.1);
  if(s.inR&&s.g.wantInput&&s.g.phase!=='place'){const b=s.g.b[1],free=[];b.shot.forEach((v,i)=>v||free.push(i));
   let i=free[Math.random()*free.length|0];if(Math.random()<.5){const q=b.ships.find(q=>!q.sunk),c=q&&s.cellsOf(q).find(c=>!b.shot[c[1]*10+c[0]]);if(c)i=c[1]*10+c[0]}
   s.inR({k:s.g.ch[0]>=4?'air':s.g.ch[0]>=3?'torp':'gun',x:i%10,y:i/10|0})}
  await new Promise(r=>setTimeout(r))}})().catch(e=>window.__err=String(e))}"""
BOARD = "()=>__s.g.b.map(b=>[...b.shot].map(v=>v||0))"
bad = []
def ok(name, v):
    print('OK ' if v else 'НЕТ', name)
    if not v: bad.append(name)

async def main():
    loop = asyncio.get_running_loop()
    (sa, pa), (sb, pb) = await asyncio.gather(loop.run_in_executor(None, server), loop.run_in_executor(None, server, bool(os.environ.get('NODE'))))
    try:
        async with async_playwright() as p:
            br = await p.chromium.launch(channel='chromium', args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'])
            async def page(port):
                pg = await (await br.new_context(viewport={'width': 960, 'height': 540})).new_page()
                pg.on('pageerror', lambda e: bad.append(str(e)))
                await pg.add_init_script(INIT)
                await pg.goto(f'http://localhost:{port}/')
                await pg.wait_for_function('document.getElementById("boot").className=="off"', timeout=120000)
                await pg.click('#playb'); await pg.click('#lan_')
                return pg
            async def shot(pg, n):
                if SHOTS: await pg.screenshot(path=os.path.join(SHOTS, n + '.png'))
            a, b = await asyncio.gather(page(pa), page(pb))
            await b.wait_for_function("document.getElementById('lg').textContent.includes('Пока игр нет')", timeout=8000)
            ok('пустой список, пока игр нет', True)
            await a.click('#lc'); await a.click('#sgo')
            await b.wait_for_selector('#lg button', timeout=8000)
            ok('игра с другого сервера появилась в списке', len(games(pb)) == 1 and games(pb)[0]['host'] != '')
            await asyncio.sleep(1.2); await shot(a, 'host'); await shot(b, 'list')
            await a.click('#lx'); await b.wait_for_function("!document.querySelector('#lg button')", timeout=8000)
            ok('отменённая игра пропала из списка', True)
            await a.click('#playb'); await a.click('#lan_'); await a.click('#lc'); await a.click('#sgo')
            await b.wait_for_selector('#lg button', timeout=8000)
            g = games(pb)[0]; h, hp = g['host'].split(':')
            ok('чужой сайт не пускает', b' 403 ' in ws(h, int(hp), 'http://evil.example', 'join=' + g['id']))
            await b.click('#lg button')
            for q in (a, b): await q.wait_for_function("__s.g&&__s.g.net&&__s.g.phase==='place'&&document.getElementById('ld').hidden", timeout=60000)
            ok('вход одним нажатием, у обоих расстановка', True)
            ok('начатая игра не видна в списке', games(pa) == [] and b'full' in ws(h, int(hp), f'http://localhost:{pb}', 'join=' + g['id']))
            await a.click('#go'); await b.click('#go')
            for q in (a, b): await q.evaluate(PUMP)
            for q in (a, b): await q.wait_for_function('__s.g?.over||window.__err', timeout=150000, polling=300)
            A, B = await a.evaluate(BOARD), await b.evaluate(BOARD)
            ok('бой до конца, доски совпали с поворотом', A[0] == B[1][::-1] and A[1] == B[0][::-1] and sum(map(bool, A[0] + A[1])) > 20)
            await b.reload(); await asyncio.sleep(1)
            ok('выход друга виден', 'вышел' in await a.evaluate("document.getElementById('ep').textContent") or 'отключился' in await a.evaluate("document.getElementById('ls').textContent"))
            await br.close()
    finally:
        sa.kill(); sb.kill()
    print('ошибки', bad or 'нет')
    return bool(bad)
raise SystemExit(asyncio.run(main()))
