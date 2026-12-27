# Verze 2.1 v prohlížeči: přilby, okno formace, následování, příběh, vzdání paměti (spouštět z pracovní složky s node_modules)
import asyncio,os,json,sys
from playwright.async_api import async_playwright
from PIL import Image
T=open('node_modules/three/build/three.module.js','rb').read(); U='file://'+os.path.abspath('dist/index.html')
part=sys.argv[1] if len(sys.argv)>1 else 'all'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg=await b.new_page(viewport={'width':390,'height':760},has_touch=True,is_mobile=True); pg.set_default_timeout(60000)
        errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: m.type=='error' and errs.append(m.text[:300]))
        await pg.route('**/three.module.js',lambda r:r.fulfill(body=T,content_type='text/javascript'))
        await pg.goto(U); await pg.wait_for_timeout(1500); shots=[]
        async def shot(ms=900,clip=None):
            await pg.wait_for_timeout(ms); f=f'/tmp/s{len(shots)}.png'; await pg.screenshot(path=f,**({'clip':clip} if clip else {})); shots.append(f)
        def sheet(out,cols):
            im=[Image.open(f) for f in shots]; w,h=im[0].size; c=Image.new('RGB',((w+4)*cols,(h+4)*-(-len(im)//cols)))
            for i,x in enumerate(im): c.paste(x,(i%cols*(w+4),i//cols*(h+4)))
            c.save(out); shots.clear()
        if part in('all','look'):
            days=[{'d':f'2026-12-{10+i}','size':10 if i%3 else 5,'win':True,'memory':100,'logic':95,'top':False} for i in range(16)]
            await pg.evaluate("d=>localStorage.setItem('busido.bitvy',JSON.stringify(d))",days)
            C={'x':60,'y':90,'width':270,'height':300}
            for h,c,bk,m,turn in [('kasa','srpek','none','kruh',0),('kabuto','srpek','none','kruh',0),('kabuto','rohy','none','kruh',0),('rohata','slunce','none','kruh',0),('celenka','none','none','kruh',0),('celenka','kriz','none','kruh',0),('kabuto','vejir','none','kruh',0),('rohata','rohy','none','kruh',0),
                ('kabuto','kriz','none','kvet',1),('celenka','none','none','supiny',1),('rohata','none','plast','hvezda',1),('kasa','none','prapor','kruh',1),('kabuto','none','plast','vlna',1),('kabuto','srpek','none','kriz',2),('celenka','rohy','none','kruh',2),('rohata','vejir','prapor','kruh',2)]:
                await pg.evaluate("v=>localStorage.setItem('busido.velitel',JSON.stringify(v))",{'helmet':h,'crest':c,'armor':'cervena','lace':'zlata','back':bk,'mon':m,'monColor':'bila','weapon':'katana'}); await pg.reload(); await pg.wait_for_selector('[data-go="editor"]'); await pg.click('[data-go="editor"]'); await pg.wait_for_timeout(500)
                if turn:
                    await pg.mouse.move(100,250); await pg.mouse.down(); await pg.mouse.move(100+(232 if turn==1 else 100),250,steps=5); await pg.mouse.up()
                await shot(400,C)
            sheet('/tmp/look.png',8)
        if part in('all','order'):
            await pg.goto('about:blank'); await pg.goto(U+'#mapa=77&tym=10'); await pg.wait_for_selector('#go'); await pg.click('#go'); await pg.click('[data-mode="map"]')
            for i in ['kiso','mori','asano','ikeda']: await pg.click(f'[data-pick="{i}"]')
            await pg.click('[data-act="move:1"]'); await pg.click('[data-form]'); await shot(); 
            await pg.evaluate("()=>{const g=document.querySelector('#gap');g.value=3.5;g.dispatchEvent(new Event('input'))}"); await shot(200); await pg.click('[data-do="ok"]')
            await pg.click('[data-act="follow"]'); await pg.click('[data-act="behind:0"]'); await pg.click('[data-act="followmore"]'); await shot(); await pg.click('[data-act="followok"]')
            await pg.click('[data-act="squad:0"]'); await pg.click('[data-all]'); await pg.click('[data-form]'); await pg.click('[data-shape="circle"]'); await shot(); await pg.click('[data-do="ok"]'); await pg.touchscreen.tap(150,300); await shot(); print(await pg.inner_text('#cardBody'))
            await pg.click('#confirm'); await shot(3500); await pg.wait_for_function("document.querySelector('#cardTitle').textContent.includes('pauza')"); await shot()
            await pg.click('#quit'); await pg.click('#quit'); await shot(300); await pg.click('#on')
            await pg.wait_for_function("document.querySelector('#cardTitle').textContent.includes('2. pauza')"); await pg.click('#shout'); await pg.click('[data-mode="map"]'); await pg.click('[data-all]'); await pg.click('[data-act="wedge"]'); await shot(); print(await pg.inner_text('#cardBody')); sheet('/tmp/order.png',5)
        if part in('all','story'):
            await pg.goto('about:blank'); await pg.goto(U); await pg.evaluate("localStorage.removeItem('busido.pribeh')"); await pg.wait_for_timeout(1200); await shot(); await pg.click('[data-go="story"]'); await shot(200); await pg.click('[data-story]'); await shot(5000)
            await pg.click('#next'); await shot(2500); await pg.click('#next'); await pg.click('#next'); await shot(2500); await pg.click('#skip'); await shot(2500); await pg.click('[data-clue="1"]'); await shot(3500); await pg.click('#ok'); await pg.click('[data-clue="0"]'); await pg.click('#ok'); await shot(1500); await pg.click('[data-opt="2"]'); await shot(1500)
            await pg.click('#fight'); await pg.wait_for_selector('#go'); await shot(1500); print(await pg.inner_text('#cardBody')); await pg.click('#house'); await shot(1200)
            for node in range(1,7): # ostatní scénky
                await pg.evaluate("""n=>{const s={v:1,node:n,step:'scene',honor:70,wins:4,losses:1,last:'win',style:{cestny:3},flags:['mizuno','rin','klaster'],allies:{hattori:{trust:75},takeda:{trust:40}},rival:40,intel:[],log:['Zkouška.'],found:[]};localStorage.setItem('busido.pribeh',JSON.stringify(s))}""",node)
                await pg.reload(); await pg.wait_for_timeout(800); await pg.click('[data-go="story"]'); await pg.click('[data-story]'); await shot(5500)
            sheet('/tmp/story.png',9)
        if part in('all','ai'):
            n=[]
            async def gem(rt):
                t=json.loads(rt.request.post_data)['contents'][0]['parts'][0]['text']; k='?'
                if 'scenárista' in t: k='SCENA'; out={"title":"Noc u brodu","theme":"zima","mood":"noc","props":["ohniste","vuz"],"npcs":[{"id":"n1","name":"Tama","role":"starec"}],"lines":[{"who":"vypravec","text":"Řeka mrzne."},{"who":"Tama","text":"Viděl jsem tři lodě."},{"who":"takeda","text":"Tak na co čekáme?"}],"clues":[{"name":"Lano","text":"Je čerstvě přeříznuté.","gives":"lecka"},{"name":"Pádlo","text":"Ještě mokré.","gives":"plan"}],"decision":{"question":"Co s loděmi?","options":[{"label":"Potopit je","text":"Lodě jdou ke dnu.","honor":-3,"style":"lstivy","trust":{"takeda":4},"battle":{"theme":"zima","doctrine":"vypad","twist":"zaskoceni"}},{"label":"Nechat být","text":"Lodě zůstaly.","honor":3,"style":"cestny","battle":{"theme":"zima","doctrine":"vlny","twist":"nic"}}]}}
                elif 'rozhodl po svém' in t: k='VLASTNI'; out={"label":"Zapálit lodě","text":"Oheň je vidět na míle.","honor":-5,"style":"bezohledny","trust":{},"battle":{"theme":"zima","doctrine":"vypad","twist":"pripraveni"}}
                elif 'autor bitev' in t: k='SCENAR'+('+pribeh' if 'PŘÍBĚH (' in t else ''); out={"title":"Oheň na ledu","briefing":"Lodě hoří.","doctrine":"kleste","ambush":None,"reports":[{"who":"Tama","text":"Slyšel v noci podivné praskání.","items":["strelec"]},{"who":"Uhlíř","text":"Počítal otisky u vyhaslého ohně.","items":["pocet"]},{"who":"Vdova","text":"Mluvili o tom, že vyrazí hned.","items":["plan"]},{"who":"Dítě","text":"Našlo na cestě velkou třísku.","items":["pocet"]}]}
                elif 'Bitva skončila' in t: k='R'; out={"grades":[],"logic":{"score":66,"comment":"Odvážné."},"overall":"Dobře."}
                else: k='T'; out={"summary":"útok","units":{"all":{"steps":[{"type":"engage","target":"nearest"}]}}}
                n.append(k); await rt.fulfill(content_type='application/json',body=json.dumps({"candidates":[{"content":{"parts":[{"text":json.dumps(out)}]}}]}))
            await pg.route('**/generativelanguage.googleapis.com/**',gem); await pg.goto('about:blank'); await pg.goto(U)
            await pg.evaluate("localStorage.clear();localStorage.setItem('busido.ai',JSON.stringify({provider:'gemini',geminiKey:'FAKE'}))"); await pg.reload(); await pg.wait_for_timeout(800); await pg.click('[data-go="story"]'); await pg.click('[data-story]'); await pg.wait_for_selector('#next'); await pg.click('#next'); await shot(3000)
            await pg.click('#skip') if await pg.locator('#skip').count() else await pg.click('#next')
            if await pg.locator('#next').count(): await pg.click('#next')
            await pg.click('[data-clue="0"]'); await shot(3500); await pg.click('#ok'); await pg.click('#enough'); await pg.fill('#own','Zapálíme je'); await pg.click('#mine'); await pg.wait_for_selector('#fight'); await shot(1500); await pg.click('#fight'); await pg.wait_for_selector('#go'); await shot(); print((await pg.inner_text('#cardBody'))[:900])
            await pg.reload(); await pg.wait_for_timeout(800); await pg.click('[data-go="story"]'); await pg.click('[data-story]'); await pg.wait_for_selector('#go'); await pg.click('#go'); await pg.fill('#order','Zaútočte'); await pg.click('#send'); first=True
            for i in range(40):
                await pg.wait_for_function("(document.querySelector('#cardTitle').textContent.includes('pauza')&&!document.querySelector('#card').classList.contains('closed'))||document.querySelector('#again')")
                if await pg.locator('#again').count(): break
                if await pg.locator('#quit').count(): await pg.click('#quit'); await pg.click('#quit')
                await pg.click('#on' if await pg.locator('#on').count() else '#send'); await pg.wait_for_timeout(500)
            await pg.wait_for_selector('.big'); print(await pg.inner_text('#cardBody')); print(await pg.evaluate("localStorage.getItem('busido.bitvy')")); await pg.click('#again'); await pg.wait_for_selector('#next'); await shot(2500); await pg.click('#house'); await pg.click('[data-go="story"]'); await shot(500); sheet('/tmp/ai.png',6); print(n)
        print('chyby',set(errs)); await b.close()
asyncio.run(main())
