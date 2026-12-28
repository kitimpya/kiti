"""Draws every logo and icon file from one set of shapes, then zips them. Run: python3 scripts/build-brand.py (needs cairosvg, fonttools, brotli, pillow)."""
import io,os,zipfile
import cairosvg
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from PIL import Image,ImageDraw
ROOT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','public');B=os.path.join(ROOT,'brand');os.makedirs(B,exist_ok=True)
DEEP,BAR='#053b25','#b0f07b'
bars=lambda a,b,x=0,y=0:f'<path fill="{a}" d="M{x} {y+400}h224v626H{x}zM{x+526} {y}h224v1026H{x+526}z"/><path fill="{b}" d="M{x+262} {y+200}h226v826H{x+262}z"/>'
# The word, as shapes, so nobody needs the font. Same proportions as the logo in the menu: 19 px letters next to a 26 px mark.
f=instantiateVariableFont(TTFont(os.path.join(ROOT,'fonts','onest.woff2')),{'wght':750});gs,cmap,upm=f.getGlyphSet(),f.getBestCmap(),f['head'].unitsPerEm
S=1026/26*22/upm;x=750+300;base=1026-(1026-f['OS/2'].sCapHeight*S)/2;d=''
for c in 'Kiti':
  n=cmap[ord(c)];p=SVGPathPen(gs,ntos=lambda v:('%.1f'%v).rstrip('0').rstrip('.'));gs[n].draw(TransformPen(p,(S,0,0,-S,x,base)));d+=p.getCommands();x+=(gs[n].width-.02*upm)*S
W=round(x);files={}
def svg(name,w,h,body,png):
  s=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}">{body}</svg>\n';files[name+'.svg']=s.encode();files[name+'.png']=cairosvg.svg2png(bytestring=s.encode(),output_width=png)
for name,a,b,t in (('green',BAR,DEEP,DEEP),('light',BAR,'#ffffff','#ffffff'),('dark',DEEP,DEEP,DEEP),('white','#ffffff','#ffffff','#ffffff')):
  svg('kiti-logo-'+name,W,1026,bars(a,b)+f'<path fill="{t}" d="{d}"/>',1600);svg('kiti-mark-'+name,750,1026,bars(a,b),750)
square=lambda bg,a,b,r=0:f'<rect width="1250" height="1250" rx="{r}" fill="{bg}"/>'+f'<g transform="translate(317.5 204.3) scale(.82)">{bars(a,b)}</g>'  # Small enough that a round frame does not cut the corners.
svg('kiti-icon-white',1250,1250,square('#ffffff',BAR,DEEP),1024);svg('kiti-icon-green',1250,1250,square(DEEP,BAR,'#ffffff'),1024)
for n,b in files.items():open(os.path.join(B,n),'wb').write(b)
# Browser and search icons. Small sizes sit exactly on the pixels, so the bars stay sharp.
def small(n):
  u=n/16;im=Image.new('RGBA',(n,n),(0,0,0,0));q=ImageDraw.Draw(im);q.rounded_rectangle((0,0,n-1,n-1),round(3*u),fill='#fff')
  for x,h,c in ((3,9,BAR),(7,11,DEEP),(11,14,BAR)):q.rectangle((round(x*u),round((15-h)*u),round((x+3)*u)-1,round(15*u)-1),fill=c)
  return im
def big(n):return Image.open(io.BytesIO(cairosvg.svg2png(bytestring=files['kiti-icon-white.svg'],output_width=n))).convert('RGB')
sizes=[small(n) for n in (16,32,48)];sizes[2].save(os.path.join(ROOT,'favicon.ico'),sizes=[(16,16),(32,32),(48,48)],append_images=sizes[:2])
big(96).save(os.path.join(ROOT,'favicon-96.png'),optimize=True);big(192).save(os.path.join(ROOT,'favicon-192.png'),optimize=True);big(180).save(os.path.join(ROOT,'apple-touch-icon.png'),optimize=True);big(512).save(os.path.join(ROOT,'logo.png'),optimize=True)
open(os.path.join(ROOT,'icon.svg'),'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1250 1250">{square("#fff",BAR,DEEP,240)}</svg>\n')
with zipfile.ZipFile(os.path.join(B,'kiti-brand.zip'),'w',zipfile.ZIP_DEFLATED) as z:
  for n in sorted(files):z.writestr(zipfile.ZipInfo(n,(2026,12,29,0,0,0)),files[n],zipfile.ZIP_DEFLATED)
print('word width',W,'files',len(files))
