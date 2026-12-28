"""Makes public/map/earth-*.webp and sea.webp.
Land: Natural Earth II, 10 m, high resolution, with shaded relief and water (naturalearthdata.com, public domain), mixed with the greener colours of NASA Blue Marble.
Sea: NASA Blue Marble (public domain, as shipped in the npm package three-globe).
Usage: python3 scripts/build-earth-pictures.py <NE2_HR_LC_SR_W.tif> <folder with earth-blue-marble.jpg>. Needs numpy, scipy, pillow."""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
Image.MAX_IMAGE_PIXELS=None
tif,src,out=sys.argv[1],sys.argv[2],'public/map/';full=Image.open(tif).convert('RGB');P=full.width/360
near_box=(28,48,-8,10) # The close picture: Kenya and its neighbours. The same numbers are in lib/globe-gl.ts.
blur=lambda a,s:np.stack([nd.gaussian_filter(a[...,c],s) for c in range(a.shape[2])],2)
def fill(paint,water):
  """Puts the nearest land colour under the water, so no blue shows along the coast. The coast itself is drawn as a shape."""
  wet=nd.binary_dilation(water,iterations=2)
  if not wet.any():return paint
  far,i=nd.distance_transform_edt(wet,return_indices=True);p=paint[i[0],i[1]];p=np.where((far<60)[...,None],p,np.array([.72,.82,.55],np.float32));soft=blur(p,3);return np.where(wet[...,None],soft,paint)
# Soft colours from Blue Marble: green stays green, desert turns to sand
W,H=2048,1024;a=np.asarray(Image.open(src+'/earth-blue-marble.jpg').convert('RGB').resize((W,H),Image.LANCZOS)).astype(np.float32)/255
r,g,b=a[...,0],a[...,1],a[...,2];lum=.3*r+.59*g+.11*b;water=((b>r*1.12)&(b>g*1.02)&(lum<.62))|(lum<.05);water=nd.binary_opening(water,iterations=1)
green=np.clip((g-np.maximum(r,b)*.97)*9,0,1)[...,None]*np.clip((.42-lum)*5,0,1)[...,None];dry=np.clip((lum-.3)*2.4,0,1)[...,None];snow=np.clip((lum-.72)*5,0,1)[...,None]*np.clip(1-(a.max(2)-a.min(2))*5,0,1)[...,None]
tone=np.array([.70,.82,.52])*(1-green)+np.array([.42,.69,.34])*green;tone=tone*(1-dry)+np.array([.93,.875,.72])*dry;tone=tone*(1-snow)+np.array([.97,.98,.985])*snow
tone=blur(fill(tone.astype(np.float32),water),2.2);tone_im=[Image.fromarray(tone[...,c].astype(np.float32),'F') for c in range(3)]
def make(im,box,px):
  """im: the part of Natural Earth. box: where it is on the Earth, in degrees. px: how many of its pixels make 7 at full size."""
  n=np.asarray(im).astype(np.float32)/255;wet=n[...,2]>n[...,0]*1.2;n=fill(n,wet);l0,l1,b0,b1=box
  t=np.stack([np.asarray(c.resize(im.size,Image.BICUBIC,box=((l0+180)/360*W,(90-b1)/180*H,(l1+180)/360*W,(90-b0)/180*H))) for c in tone_im],2)
  grey=n.mean(2,keepdims=True);rich=grey+(n-grey)*1.35;light=n@np.array([.3,.59,.11],np.float32);fine=light-nd.gaussian_filter(light,px*2)
  return Image.fromarray((np.clip((rich*.42+t*.58+fine[...,None]*1.1)*np.array([1.01,1.,.93],np.float32),0,1)*255).astype(np.uint8))
for name,w,q in (('earth-huge',5400,76),('earth-large',3072,76),('earth-small',2048,72)):
  im=full.resize((w,w//2),Image.LANCZOS);make(im,(-180,180,-90,90),max(1.2,7*w/21600)).save(out+name+'.webp',quality=q,method=6)
l0,l1,b0,b1=near_box;make(full.crop((round((l0+180)*P),round((90-b1)*P),round((l1+180)*P),round((90-b0)*P))),near_box,7).save(out+'earth-near.webp',quality=80,method=6)
# Sea: how shallow, as one grey picture
if '--sea' in sys.argv:
  sea=np.clip((b-.13)*2.1,0,1);dry2=~water|(nd.uniform_filter(water.astype(np.float32),3)<.99);j=nd.distance_transform_edt(dry2,return_distances=False,return_indices=True);sea=nd.gaussian_filter(sea[j[0],j[1]],1.2);Image.fromarray((sea*255).astype(np.uint8)).resize((1536,768),Image.LANCZOS).save(out+'sea.webp',quality=60,method=6)
