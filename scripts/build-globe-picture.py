"""Makes lib/globe-picture-data.mjs: the parts of the picture people see when a globe link is posted.
Needs a running copy of Kiti (npm run build && PORT=3111 npm start), Python with Playwright and Pillow. The picture itself is put together in lib/globe-picture.mjs."""
import base64,io,json,sys
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright
HOST=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:3111'
ROOT=Path(__file__).resolve().parent.parent
FACE=56;TALL=44
CSS=""".g-panel,.g-by,.g-notes,.g-say,.g-faces{display:none!important}
.ttl{position:absolute;left:36px;bottom:32px;margin:0!important;color:#fff!important;font:850 46px/1.08 'Mona Sans Variable','Onest Variable',sans-serif!important;letter-spacing:-.02em}"""
# The share button is only on the owner's own globe, so it is added here.
import subprocess
icon=subprocess.run(['node','-e',"const R=require('react'),D=require('react-dom/server'),O=require('@primer/octicons-react');console.log(D.renderToStaticMarkup(R.createElement(O.ShareAndroidIcon,{size:16})))"],cwd=ROOT,capture_output=True,text=True,check=True).stdout.strip()
# Letters are kept as light and dark only. The colour is chosen when the picture is made.
LETTERS="""([tall])=>{const out={},c=document.createElement('canvas'),g=c.getContext('2d',{willReadFrequently:true});
const cut=(font,text)=>{g.font=font;const wide=g.measureText(text).width,w=Math.ceil(wide)+4;c.width=w;c.height=tall;g.font=font;g.fillStyle='#fff';g.textBaseline='alphabetic';g.fillText(text,2,32);const d=g.getImageData(0,0,w,tall).data;let s='';for(let i=3;i<d.length;i+=4)s+=String.fromCharCode(d[i]);return [w,Math.round(wide*100)/100,btoa(s)]};
const sets={name:['700 30px "Onest Variable"',[...'abcdefghijklmnopqrstuvwxyz0123456789.-…']],count:['850 34px "Mona Sans Variable"',[...'0123456789,']],words:['500 28px "Onest Variable"',['person on','people on','Live on']],badge:['700 20px "Onest Variable"',[...'0123456789']]};
for(const [k,[font,list]] of Object.entries(sets))out[k]=Object.fromEntries(list.map(t=>[t,cut(font,t)]));return out}"""
def jpg(im,q):
    b=io.BytesIO();im.convert('RGB').save(b,'JPEG',quality=q,optimize=True,subsampling=0);return base64.b64encode(b.getvalue()).decode()
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    pg=b.new_page(viewport=dict(width=1000,height=525),device_scale_factor=1.2)
    pg.route('**/api/globe/*',lambda r:r.fulfill(json=dict(domain='kiti.co.ke',music='kiti:calm',count=0,visitors=[])))
    pg.goto(HOST+'/globe/'+'0'*32);pg.add_style_tag(content=CSS);pg.wait_for_selector('.g-say',state='attached',timeout=60000);pg.wait_for_timeout(3500)
    pg.evaluate("""icon=>{const s=document.querySelector('.g-side>div:last-child'),b=s.lastElementChild.cloneNode(true);b.innerHTML=icon;s.append(b);const t=document.createElement('p');t.className='ttl';t.innerHTML='Watch this<br>website live';document.querySelector('.globe').append(t)}""",icon)
    pg.click('text=World');pg.mouse.move(400,500);pg.wait_for_timeout(8000)
    base=Image.open(io.BytesIO(pg.screenshot()))
    pg.evaluate("Promise.all(['700 30px \"Onest Variable\"','850 34px \"Mona Sans Variable\"'].map(f=>document.fonts.load(f)))")
    letters=pg.evaluate(LETTERS,[TALL]);b.close()
faces=sorted((ROOT/'public/faces').glob('*.webp'),key=lambda f:int(f.stem));sheet=Image.new('RGB',(FACE*10,FACE*-(-len(faces)//10)),'white')
for i,f in enumerate(faces):
    im=Image.open(f).convert('RGBA').resize((FACE,FACE),Image.LANCZOS);sheet.paste(im,(i%10*FACE,i//10*FACE),im)
places={w[0]:[w[2],w[3]] for w in json.loads((ROOT/'public/map/names.json').read_text())['world'] if w[0]}
out=ROOT/'lib/globe-picture-data.mjs'
out.write_text('// Made by scripts/build-globe-picture.py. Do not edit.\n'+''.join(f'export const {k}={json.dumps(v,ensure_ascii=False,separators=(",",":"))};\n' for k,v in dict(BASE=jpg(base,90),SHEET=jpg(sheet,85),FACE=FACE,TALL=TALL,LETTERS=letters,PLACES=places).items()))
print(out.stat().st_size)
