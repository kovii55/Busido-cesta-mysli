import asyncio
from playwright.async_api import async_playwright
from PIL import Image
T=open('node_modules/three/build/three.module.js','rb').read()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--use-gl=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg=await b.new_page(viewport={'width':390,'height':780},has_touch=True)
        errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m: m.type=='error' and errs.append(m.text))
        await pg.route('**/three.module.js',lambda r:r.fulfill(body=T,content_type='text/javascript'))
        await pg.goto('file://'+__import__('os').path.abspath('dist/index.html')); await pg.wait_for_timeout(2500)
        await pg.screenshot(path='/tmp/1.png')
        await pg.click('#go'); await pg.screenshot(path='/tmp/2.png')
        await pg.click('[data-ex="2"]'); await pg.click('#send'); await pg.wait_for_timeout(2000)
        await pg.click('#top'); await pg.wait_for_timeout(5000); await pg.screenshot(path='/tmp/3.png')
        await pg.click('[data-who="velitel"]')
        for i in range(3):
            await pg.click('#send'); await pg.wait_for_timeout(6500)
        await pg.screenshot(path='/tmp/4.png')
        print('errors',errs); await b.close()
    c=Image.new('RGB',(1590,780))
    for i in range(4): c.paste(Image.open(f'/tmp/{i+1}.png'),(i*400,0))
    c.save('/tmp/all.png')
asyncio.run(main())
