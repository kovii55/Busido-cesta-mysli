# Scénky, pohoří a hlášení nepřítele v prohlížeči: python3 test/v23.py scenes|ai|hills|mark
import asyncio,os,json,sys
from playwright.async_api import async_playwright
from PIL import Image
T=open('node_modules/three/build/three.module.js','rb').read(); U='file://'+os.path.abspath('dist/index.html'); part=sys.argv[1]
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg=await b.new_page(viewport={'width':390,'height':760},has_touch=True,is_mobile=True); pg.set_default_timeout(90000)
        errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: m.type=='error' and errs.append(m.text[:300]))
        await pg.route('**/three.module.js',lambda r:r.fulfill(body=T,content_type='text/javascript')); shots=[]
        async def shot(ms=900):
            await pg.wait_for_timeout(ms); f=f'/tmp/q{len(shots)}.jpg'; await pg.screenshot(path=f,type='jpeg',quality=80); shots.append(f)
        def sheet(out,cols):
            im=[Image.open(f) for f in shots]; w,h=im[0].size; c=Image.new('RGB',((w+4)*cols,(h+4)*-(-len(im)//cols)))
            for i,x in enumerate(im): c.paste(x,(i%cols*(w+4),i//cols*(h+4)))
            c.save(out); shots.clear()
        await pg.goto(U); await pg.wait_for_timeout(1200)
        async def story(node,honor=70):
            await pg.evaluate("""([n,h])=>{const s={v:1,node:n,step:'scene',honor:h,wins:4,losses:1,last:'win',style:{cestny:3},flags:['mizuno','rin','klaster'],allies:{hattori:{trust:75},takeda:{trust:40}},rival:40,intel:[],log:['Zkouška.'],found:[]};localStorage.setItem('busido.pribeh',JSON.stringify(s))}""",[node,honor])
            await pg.reload(); await pg.wait_for_timeout(600); await pg.click('[data-go="story"]'); await pg.click('[data-story]'); await pg.wait_for_selector('#next')
        if part=='scenes':
            for n,h in [(0,70),(1,70),(2,70),(3,70),(4,70),(5,70),(6,70),(6,20)]:
                await story(n,h); await shot(2600)
                for k in range(3): await pg.click('#next'); await shot(1900)
            sheet('/tmp/scenes.jpg',8)
        if part=='ai':
            n=[]; SC={"title":"Dva druhy dluhu","theme":"zima","mood":"noc","place":"Rybářská osada u zamrzlého jezera, sítě visí jako závoje.","npcs":[{"id":"n1","name":"Tama","role":"starec","armor":"#34506b","lace":"#d9b45a","helmet":"kasa"},{"id":"n2","name":"Juki","role":"posel"}],"lines":[{"who":"vypravec","text":"Led praská celou noc."},{"who":"Tama","text":"Kurogane mi vzali tři lodě.","mood":"vztek"},{"who":"takeda","text":"Tak na co čekáme?"},{"who":"n2","text":"Pane! Jdou přes led!"},{"who":"hattori","text":"Kolik jich je?"},{"who":"velitel","text":"Zhasněte světla."}],"clues":[{"name":"Lano","text":"Je čerstvě přeříznuté.","gives":"lecka"},{"name":"Pádlo","text":"Ještě mokré.","gives":"plan"}],"decision":{"question":"Co s loděmi?","options":[{"label":"Potopit je","text":"Lodě jdou ke dnu.","honor":-3,"style":"lstivy","battle":{"theme":"zima","doctrine":"vypad","twist":"zaskoceni"}},{"label":"Nechat být","text":"Lodě zůstaly.","honor":3,"style":"cestny","battle":{"theme":"zima","doctrine":"vlny","twist":"nic"}}]}}
            bad={"backdrop":"reka","set":[],"beats":[]}
            DR={"backdrop":"reka","weather":"snih","set":[{"key":"ohniste","at":[0,1]},{"key":"lod","at":[-4,4.4],"turn":25},{"key":"sudy","at":[4,3.6]},{"key":"drevo","at":[3,5.4]},{"key":"dum","at":[-3,3]},{"key":"borovice","at":[5.4,5],"size":1.3}],"actors":{"n1":{"at":[-1.4,2],"pose":"sedi","face":"velitel"},"n2":{"at":[-0.2,3.4],"enter":"vlevo"},"velitel":{"at":[1.4,1.7],"face":"n1"},"takeda":{"at":[2.7,2.4]},"hattori":{"at":[-3.1,2.9]}},"crowd":[{"role":"rolnik","count":3,"at":[3.4,4.6],"pose":"kleci"}],
              "beats":[{"line":1,"do":[],"shot":{"type":"jizda"}},{"line":2,"do":[{"who":"n1","act":"vstan"},{"who":"n1","act":"ukaz","at":[-4,8]}],"shot":{"type":"detail","on":"n1"}},{"line":3,"do":[{"who":"takeda","act":"jdi","to":[0.6,1.2]},{"who":"takeda","act":"tas"}],"shot":{"type":"podhled","on":"takeda"}},{"line":4,"do":[{"who":"n2","act":"bez","to":[0.1,2.2]},{"who":"n2","act":"poklekni"},{"who":"n1","act":"lekni"}],"shot":{"type":"celek"}},{"line":5,"do":[{"who":"hattori","act":"jdi","to":"n2"}],"shot":{"type":"dvojice","on":"hattori","with":"n2"}},{"line":6,"do":[{"who":"velitel","act":"mavni"},{"who":"n2","act":"odejdi","to":"vlevo"}],"shot":{"type":"pres_rameno","on":"velitel","with":"n2"}}]}
            async def gem(rt):
                t=json.loads(rt.request.post_data)['contents'][-1]['parts'][0]['text']; full=rt.request.post_data
                if 'filmov' in full and 'zkušen' not in full: k='REZIE'; out=bad if 'REZIE' not in n else DR
                elif 'zku\\u0161en' in full or 'zkušen' in full: k='SCENAR'; out=SC
                else: k='REZIE' ; out=bad if 'REZIE' not in n else DR
                n.append(k); await rt.fulfill(content_type='application/json',body=json.dumps({"candidates":[{"content":{"parts":[{"text":json.dumps(out)}]}}]}))
            await pg.route('**/generativelanguage.googleapis.com/**',gem)
            await pg.evaluate("localStorage.clear();localStorage.setItem('busido.ai',JSON.stringify({provider:'gemini',geminiKey:'FAKE'}))"); await story(1); await shot(2500)
            for k in range(5): await pg.click('#next'); await shot(2300)
            await pg.click('#next'); await shot(2000); await pg.click('[data-clue="0"]'); await shot(2500); print(n, await pg.evaluate("Object.keys(JSON.parse(localStorage.getItem('busido.pribeh')).scene.dir)")); sheet('/tmp/ai2.jpg',8)
        if part=='hills':
            for s in [12,13,16,18]:
                await pg.goto('about:blank'); await pg.goto(U+f'#mapa={s}&tym=3'); await pg.wait_for_selector('#go'); await pg.click("#fold") if await pg.locator("#fold").count() else None; await shot(500); await pg.click("#fold") if await pg.locator("#fold").count() else None; await pg.click("#go"); await pg.click("[data-mode=\"map\"]"); await shot(700)
            sheet('/tmp/hills.jpg',7)
        if part=='mark':
            await pg.goto('about:blank'); await pg.goto(U+'#mapa=14&tym=5'); await pg.wait_for_selector('#go'); await pg.click('#go'); await pg.click('[data-mode="map"]'); await pg.click('[data-act="spot"]'); await shot(500)
            for y in range(120,400,22):
                for x in range(40,360,26):
                    if await pg.locator('.label.alarm').count(): break
                    await pg.touchscreen.tap(x,y); await pg.wait_for_timeout(25)
            await shot(600); await pg.click('[data-all]'); await pg.click('[data-act="column"]')
            for _ in range(6): await pg.click('[data-act="tighter"]')
            await pg.touchscreen.tap(200,250); await shot(500); print((await pg.inner_text('#cardBody'))[-500:]); await pg.click('#confirm'); await shot(4200); sheet('/tmp/mark.jpg',4)
        print('chyby',set(errs)); await b.close()
asyncio.run(main())
