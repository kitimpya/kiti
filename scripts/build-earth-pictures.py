"""Makes public/map/earth-*.webp and sea.webp from NASA Blue Marble and height pictures (public domain, as shipped in the npm package three-globe).
Usage: python3 scripts/build-earth-pictures.py <folder with earth-blue-marble.jpg and earth-topology.png>. Needs numpy, scipy, pillow."""
import json,sys
import numpy as np
from PIL import Image,ImageDraw
from scipy import ndimage as nd
src,out=sys.argv[1],'public/map/';W,H=4096,2048
a=np.asarray(Image.open(src+'/earth-blue-marble.jpg').convert('RGB').resize((W,H))).astype(np.float32)/255
top=np.asarray(Image.open(src+'/earth-topology.png').convert('L').resize((W,H),Image.BICUBIC)).astype(np.float32)/255
# Water is where blue wins, or where it is nearly black (lakes)
r,g,b=a[...,0],a[...,1],a[...,2];lum=.3*r+.59*g+.11*b;water=((b>r*1.12)&(b>g*1.02)&(lum<.62))|(lum<.05);water=nd.binary_opening(water,iterations=1)
# Land: lighter and softer, green stays green, desert turns to sand
land=np.clip(a,0,1)**.62;l=land.mean(2,keepdims=True);green=np.clip((g-np.maximum(r,b)*.97)*9,0,1)[...,None]*np.clip((.42-lum)*5,0,1)[...,None];dry=np.clip((lum-.3)*2.4,0,1)[...,None];snow=np.clip((lum-.72)*5,0,1)[...,None]*np.clip(1-(a.max(2)-a.min(2))*5,0,1)[...,None]
base=np.array([.72,.82,.55]);deep=np.array([.44,.70,.37]);sand=np.array([.93,.875,.735]);ice=np.array([.97,.98,.985])
paint=base*(1-green)+deep*green;paint=paint*(1-dry)+sand*dry;paint=paint*(1-snow)+ice*snow;local=lum-nd.gaussian_filter(lum,18);paint=paint*.8+land*.2*np.array([1.08,1.06,.96]);paint*=1+np.clip(local,-.16,.16)[...,None]*1.15
# Light from the north-west on the mountains
h=nd.gaussian_filter(top,.8);dy,dx=np.gradient(h);paint*=1+np.clip((-dx*.7-dy*.7)*-1*7,-.2,.17)[...,None]
wet=nd.binary_dilation(water,iterations=2);i=nd.distance_transform_edt(wet,return_distances=False,return_indices=True);paint=np.where((nd.distance_transform_edt(wet)<14)[...,None],paint[i[0],i[1]],base);soft=np.stack([nd.gaussian_filter(paint[...,c],2) for c in range(3)],2);paint=np.where(wet[...,None],soft,paint)
im=Image.fromarray((np.clip(paint,0,1)*255).astype(np.uint8))
for name,w,q in (('earth-large',3072,74),('earth-small',2048,70)):im.resize((w,w//2),Image.LANCZOS).save(out+name+'.webp',quality=q,method=6)
# Sea: how shallow, as one grey picture
sea=np.clip((b-.13)*2.1,0,1);dry2=~water|(nd.uniform_filter(water.astype(np.float32),3)<.99);j=nd.distance_transform_edt(dry2,return_distances=False,return_indices=True);sea=nd.gaussian_filter(sea[j[0],j[1]],1.2);Image.fromarray((sea*255).astype(np.uint8)).resize((1536,768),Image.LANCZOS).save(out+'sea.webp',quality=60,method=6)
