"""Быстрая проверка: игра грузится, бой с ботом доходит до конца, печатает нагрузку на видеокарту.
pip install playwright && playwright install chromium
python tests/smoke.py            один бой, программная отрисовка
GPU=1 python tests/smoke.py      то же на видеокарте, быстрее"""
import asyncio, functools, http.server, os, threading
from playwright.async_api import async_playwright

GAME = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'game')
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer.request_queue_size = 128  # иначе при двух тестах сразу часть файлов не грузится
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=GAME))
threading.Thread(target=srv.serve_forever, daemon=True).start()

# __stop выключает обычный цикл кадров, __Q подменяет настройки качества
INIT = """window.__stop=1;window.__Q={low:[1,0,512,128,16,512]};localStorage.setItem('sea_q','"low"')"""
STATS = """()=>{const i=__s.G3.info;i.autoReset=false;const o={};
 for(const [n,f] of [['frame',()=>__s.frame(.016)]]){i.reset();f();o[n]={calls:i.render.calls,triangles:i.render.triangles}}
 i.autoReset=true;o.geometries=i.memory.geometries;o.textures=i.memory.textures;o.programs=i.programs.length;return JSON.stringify(o)}"""
PLAY = """async()=>{const s=__s;s.post.render=()=>{};s.oc.reflect=()=>{};s.oc.update=T=>s.oc.casc.forEach(c=>c.w.forEach(q=>q.cp=(q.ph-q.om*T)%6.283));
 for(let k=0;k<60000&&!s.g?.over;k++){s.frame(.12);if(k%4===0)await new Promise(r=>setTimeout(r));
  if(s.inR&&s.g.wantInput){const b=s.g.b[1],q=b.ships.find(q=>!q.sunk),free=[];b.shot.forEach((v,i)=>v||free.push(i));
   let i=free[Math.random()*free.length|0];if(Math.random()<.5){const c=s.cellsOf(q).find(c=>!b.shot[c[1]*10+c[0]]);i=c[1]*10+c[0]}
   s.inR({k:s.g.ch[0]>=4?'air':s.g.ch[0]>=3?'torp':'gun',x:i%10,y:i/10|0})}}
 return JSON.stringify([s.g.over,...s.g.b.map(b=>b.ships.filter(q=>q.sunk).length)])}"""

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**(
            {'channel': 'chromium', 'args': ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']} if os.environ.get('GPU')
            else {'args': ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']}))
        pg = await b.new_page(viewport={'width': 960, 'height': 540})
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.add_init_script(INIT)
        await pg.goto(f'http://127.0.0.1:{srv.server_port}/')
        await pg.wait_for_function('document.getElementById("boot").className=="off"', timeout=240000, polling=200)
        await pg.evaluate("document.getElementById('boot').remove()")
        await pg.click('#playb'); await pg.click('#solo'); await pg.click('[data-o="map:MAP"]'.replace('MAP', os.environ.get('MAP', 'sea'))); await pg.click('#sgo')
        await pg.wait_for_function("__s.g&&__s.g.phase==='place'&&document.getElementById('ld').hidden", timeout=240000, polling=200)
        await pg.evaluate("()=>{__s.frame(.016)}")
        print('нагрузка', await pg.evaluate(STATS))
        await pg.click('#go')
        print('бой [конец, потоплено у меня, у бота]', await pg.evaluate(PLAY))
        print('ошибки', errors or 'нет')
        await b.close()
        return bool(errors)
raise SystemExit(asyncio.run(main()))
