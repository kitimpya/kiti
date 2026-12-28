#!/usr/bin/env python3
"""Makes Kiti's two sounds from scratch, so they belong to Kiti: python3 scripts/build-sounds.py (needs numpy, scipy and ffmpeg).
A round synth pluck with a soft bass under it. The bass is gently driven, so small laptop speakers can still suggest it."""
import subprocess,numpy as np
from scipy.signal import butter,sosfilt
R=44100;rng=np.random.default_rng(4)
def pluck(f,sec=.75,bright=1.0):
  """Two slightly detuned voices per side. The tone opens and closes quickly, like a finger leaving a key."""
  t=np.arange(int(R*sec))/R;out=[]
  for side in (-1,1):
    x=np.zeros_like(t)
    for cents,g in ((side*5,1),(-side*3,.7)):
      w=2*np.pi*f*2**(cents/1200)*t
      # Upper tones fade much faster than the note itself: that is what makes it round, not sharp.
      for k,a in ((1,1),(2,.42),(3,.2),(4,.09),(5,.05),(6,.025)):x+=g*a*np.sin(k*w+side*.3*k)*np.exp(-t*(5.2+bright*5.5*(k-1)))
    out.append(x*(1-np.exp(-t/.0035)))
  return np.stack(out)
def bass(f,sec=.7):
  t=np.arange(int(R*sec))/R;drop=f*(1+.55*np.exp(-t/.022));x=np.sin(2*np.pi*np.cumsum(drop)/R)*np.exp(-t/.2)*(1-np.exp(-t/.004))
  x=np.tanh(2.1*x)*.7;return np.stack([x,x])
def song(notes,length):
  x=np.zeros((2,int(R*length)))
  for at,n,g in notes:
    i=int(at*R);k=min(n.shape[1],x.shape[1]-i);x[:,i:i+k]+=g*n[:,:k]
  # A little air around it: a short, dark room, different on each side. The bass stays dry and in the middle.
  high=sosfilt(butter(2,300,'high',fs=R,output='sos'),x);m=int(R*.45);wet=[]
  for s in (0,1):
    room=sosfilt(butter(2,3200,fs=R,output='sos'),rng.normal(size=m)*np.exp(-np.arange(m)/R/.11));room[:int(R*.012)]=0;room/=np.sqrt((room**2).sum());wet.append(np.fft.irfft(np.fft.rfft(high[s],2**18)*np.fft.rfft(room,2**18))[:x.shape[1]])
  x=x+.17*np.array(wet);x=np.tanh(1.15*x/np.abs(x).max());x*=np.minimum(1,(x.shape[1]-np.arange(x.shape[1]))/(R*.18));return x/np.abs(x).max()*.6
D2,A2,D4,FS4,A4,D5=73.42,110.0,293.66,369.99,440.0,587.33
SONGS={'visitor':([(0,bass(A2),.95),(0,pluck(A4),.5),(.095,pluck(D5,.85),.62),(.095,pluck(D4,.7,.7),.3)],1.05),
 'contact':([(0,bass(D2*2),1.0),(0,pluck(D4,.6),.5),(.085,pluck(FS4,.6),.5),(.17,pluck(A4,.7),.55),(.275,bass(A2),.6),(.275,pluck(D5,1.0),.68)],1.35)}
for name,(notes,length) in SONGS.items():
  x=song(notes,length);subprocess.run(['ffmpeg','-v','error','-y','-f','s16le','-ar',str(R),'-ac','2','-i','-','-c:a','libmp3lame','-b:a','128k',f'public/sounds/{name}.mp3'],input=(x.T*32767).astype('<i2').tobytes(),check=True)
