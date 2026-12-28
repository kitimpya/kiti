#!/usr/bin/env python3
"""Makes Kiti's two sounds from scratch, so they belong to Kiti: python3 scripts/build-sounds.py (needs numpy and ffmpeg).
Pure round tones, dry and close, each one started by a short low knock. No echo and nearly nothing above 1 kHz: that is what makes it soft but easy to notice."""
import subprocess,numpy as np
R=44100
def tone(f,sec,loud,knock,sub=0.0):
  t=np.arange(int(R*sec))/R
  # Opens within 4 ms, jumps a little above its level, then fades faster and faster.
  shape=(1-np.exp(-t/.0016))*(1+1.15*np.exp(-t/.0065))*np.exp(-t/.42-(t/1.15)**2)
  x=loud*shape*(np.sin(2*np.pi*f*t)+.012*np.sin(4*np.pi*f*t))
  # A quiet tone one octave lower gives the body its weight.
  x+=loud*sub*np.sin(np.pi*f*t)*(1-np.exp(-t/.006))*np.exp(-t/.16)
  # The knock: one low push that drops from about 170 to 48 Hz in a few hundredths of a second.
  drop=48+125*np.exp(-t/.007);x+=knock*np.sin(2*np.pi*np.cumsum(drop)/R)*np.exp(-t/.015)*(1-np.exp(-t/.0012));return x
def song(notes,length):
  x=np.zeros(int(R*length))
  for at,n in notes:
    i=int(at*R);k=min(len(n),len(x)-i);x[i:i+k]+=n[:k]
  x*=np.minimum(1,(len(x)-np.arange(len(x)))/(R*.12));return np.concatenate([np.zeros(int(R*.01)),x/np.abs(x).max()*.62])
D4,A4,D5=293.66,440.0,587.33
SONGS={'visitor':([(0,tone(D4,1.5,.72,.62,.42)),(.082,tone(A4,1.4,1.0,.42,.22))],1.45),
 'contact':([(0,tone(D4,1.6,.72,.62,.42)),(.082,tone(A4,1.5,.85,.42,.22)),(.205,tone(D5,1.5,1.0,.4,.2))],1.6)}
for name,(notes,length) in SONGS.items():
  x=song(notes,length);subprocess.run(['ffmpeg','-v','error','-y','-f','s16le','-ar',str(R),'-ac','1','-i','-','-c:a','libmp3lame','-b:a','128k',f'public/sounds/{name}.mp3'],input=(x*32767).astype('<i2').tobytes(),check=True)
