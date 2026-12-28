"""Makes public/sounds/calm.mp3: Kiti's own quiet music, a loop without a seam. Every note is made here, so it belongs to Kiti. Needs numpy and ffmpeg."""
import subprocess,numpy as np
R=44100;BEAT=60/66;BARS=24;N=int(R*BEAT*4*BARS);rng=np.random.default_rng(47);L=np.zeros(N);Rr=np.zeros(N)
hz=lambda m:440*2**((m-69)/12)
def add(at,s,gain,pan):
  i=(int(at*R)+np.arange(len(s)))%N;np.add.at(L,i,s*gain*np.cos(pan*np.pi/2));np.add.at(Rr,i,s*gain*np.sin(pan*np.pi/2))
def pluck(m,long=3.2):
  t=np.arange(int(R*long))/R;f=hz(m);return (np.sin(2*np.pi*f*t)*np.exp(-t*1.9)+.28*np.sin(2*np.pi*2*f*t)*np.exp(-t*3.6)+.10*np.sin(2*np.pi*5.4*f*t)*np.exp(-t*16))*np.minimum(1,t/.004)*np.minimum(1,(long-t)/.2)
def pad(m,long):
  t=np.arange(int(R*long))/R;f=hz(m);s=sum(np.sin(2*np.pi*f*d*t+p)+.25*np.sin(4*np.pi*f*d*t+p) for d,p in ((1,0),(1.0025,1.3),(.9975,2.6)));return s/3*np.sin(np.pi*np.clip(t/long,0,1))**.8
def bass(m,long):t=np.arange(int(R*long))/R;return np.sin(2*np.pi*hz(m)*t)*np.minimum(1,t/.06)*np.exp(-t*.55)*np.minimum(1,(long-t)/.3)
# D, B minor, G, A: two bars each. The melody uses only five notes, so nothing clashes.
CH=[(38,[62,66,69,76]),(35,[62,66,71,74]),(31,[62,67,71,74]),(33,[61,64,69,76])];FIVE=[74,76,78,81,83,86,88]
for b in range(0,BARS,2):
  root,notes=CH[(b//2)%4];at=b*4*BEAT
  for i,m in enumerate(notes):add(at-.6,pad(m,8*BEAT+1.6),.055,.25+.17*i)
  add(at,bass(root+12,4*BEAT),.11,.5);add(at+4*BEAT,bass(root+12,4*BEAT),.08,.5)
  for s in range(16):
    if s%2==0 and rng.random()<.8 or s%2 and rng.random()<.22:add(at+s*BEAT/2+rng.normal(0,.008),pluck(int(rng.choice(notes))+12*(rng.random()<.3)),.085*rng.uniform(.6,1),rng.uniform(.25,.75))
  if (b//2)%3!=2:
    k=int(rng.integers(1,5))
    for s in sorted(rng.choice(np.arange(0,14),4,replace=False)):k=int(np.clip(k+rng.integers(-2,3),0,6));add(at+s*BEAT/2,pluck(FIVE[k],4),.10*rng.uniform(.75,1),.5)
# A soft room, added in a circle so the end runs into the start
def room(x,seed):
  g=np.random.default_rng(seed);t=np.arange(int(R*2.8))/R;h=np.zeros(N);h[:len(t)]=g.normal(0,1,len(t))*np.exp(-t*2.3)*np.minimum(1,t/.02);H=np.fft.rfft(h);f=np.fft.rfftfreq(N,1/R);H*=1/(1+(f/2600)**2);w=np.fft.irfft(np.fft.rfft(x)*H,N);return x+w*(.42*x.std()/w.std())
x=np.stack([room(L,1),room(Rr,2)],1);x=np.tanh(x/np.abs(x).max()*1.1)*.62
print('seconds',N/R,'peak',np.abs(x).max(),'rms',20*np.log10(x.std()),'join',np.abs(x[0]-x[-1]).max(),'biggest step',np.abs(np.diff(x,axis=0)).max())
subprocess.run(['ffmpeg','-y','-loglevel','error','-f','f32le','-ar',str(R),'-ac','2','-i','-','-c:a','libmp3lame','-b:a','96k','public/sounds/calm.mp3'],input=x.astype(np.float32).tobytes(),check=True)
