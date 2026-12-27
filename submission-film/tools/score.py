"""The film's score, written in code: original, no samples. Makes audio/score.wav and audio/mix.wav.
One beat is 0.775 s. Scenes 4, 5, 7 and 8 land on it."""
import os, numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, fftconvolve
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'); SR=48000; DUR=92.0; N=int(SR*DUR); BEAT=.775
rs=np.random.default_rng(4); music=np.zeros((N,2)); fx=np.zeros((N,2)); wet=np.zeros((N,2))
f=lambda n:440*2**((n-69)/12)                                   # midi → Hz
tt=lambda d:np.arange(int(d*SR))/SR
def bp(x,a,b,o=2): return sosfilt(butter(o,[a,min(b,23000)],'band',fs=SR,output='sos'),x)
def lp(x,a,o=2): return sosfilt(butter(o,a,'low',fs=SR,output='sos'),x)
def put(bus,x,t,g=1,pan=0,send=.3):
    i=int(t*SR); 
    if i<0: x=x[-i:]; i=0
    x=x[:max(0,N-i)]; a=(pan+1)*np.pi/4; s=np.stack([x*np.cos(a),x*np.sin(a)],1)*1.2*g if x.ndim==1 else x*g
    bus[i:i+len(s)]+=s; wet[i:i+len(s)]+=s*send
def env(d,a,r):
    t=tt(d); return np.clip(t/a,0,1)**1.6*np.clip((d-t)/r,0,1)**1.4
def pad(notes,t0,t1,a=1.2,r=1.6,g=.05,bright=1.0,send=.5):
    d=t1-t0; t=tt(d); e=env(d,a,r); out=np.zeros((len(t),2))
    for n in notes:
        for c in (0,1):
            s=np.zeros(len(t))
            for k in range(1,9):
                fr=f(n)*k
                if fr>5200*bright+500: break
                w=1/k**(2.1-.5*bright); dt=1+(rs.random()-.5)*.0045; s+=w*np.sin(2*np.pi*fr*dt*t+rs.random()*6.28)*(1+.25*np.sin(2*np.pi*(.09+.07*rs.random())*t+rs.random()*6))
            out[:,c]+=s
    put(music,out*e[:,None],t0,g/np.sqrt(len(notes)),send=send)
def bell(n,t,g=.1,d=3.2,pan=0,hard=1.0,send=.6,bus=None):
    x=tt(d); fr=f(n); m=np.sin(2*np.pi*fr*3.01*x)*1.4*hard*np.exp(-x*7)+np.sin(2*np.pi*fr*7.03*x)*.35*hard*np.exp(-x*16)
    s=(np.sin(2*np.pi*fr*x+m)*np.exp(-x*(1.7+fr/1400))+.35*np.sin(2*np.pi*fr*2.003*x)*np.exp(-x*3.5))*np.clip(x/.004,0,1)*np.clip((d-x)/.3,0,1); put(music if bus is None else bus,s,t,g,pan,send)
def impact(t,g=.6,low=36,d=3.2,air=.35,send=.35):
    x=tt(d); fr=low+95*np.exp(-x*26); s=np.sin(2*np.pi*np.cumsum(fr)/SR)*np.exp(-x*2.1); s=np.tanh(s*1.7)*.8; n=lp(rs.standard_normal(len(x)),900)*np.exp(-x*15)*1.3; h=bp(rs.standard_normal(len(x)),2500,9000)*np.exp(-x*7)*air
    put(fx,(s+n+h)*np.clip(x/.002,0,1)*np.clip((d-x)/.4,0,1),t,g,0,send)
def thump(t,g=.3,low=48): x=tt(.6); put(fx,np.sin(2*np.pi*np.cumsum(low+60*np.exp(-x*40))/SR)*np.exp(-x*8),t,g,0,.12)
def whoosh(t,d=.9,g=.25,lo=300,hi=5000,peak=.55,p0=-.5,p1=.5,send=.35):
    x=tt(d); u=x/d; e=np.where(u<peak,(u/peak)**2.4,((1-u)/(1-peak))**1.7); n=rs.standard_normal(len(x)); s=np.zeros(len(x)); B=6
    for b in range(B):
        c=lo*(hi/lo)**(b/(B-1)); s+=bp(n,c*.75,c*1.35)*np.exp(-((u*1.15-.05-(b/(B-1)) )/.24)**2)*2.2
    a=(np.linspace(p0,p1,len(x))+1)*np.pi/4; s=s*e; put(fx,np.stack([s*np.cos(a),s*np.sin(a)],1),t,g,send=send)
def riser(t0,t1,g=.2,n=62):
    d=t1-t0; x=tt(d); u=x/d; s=bp(rs.standard_normal(len(x)),500,9000)*u**3*.6
    for k in (0,7,12): s+=np.sin(2*np.pi*np.cumsum(f(n+k)*(1+u**2*.5))/SR)*u**2.5*.35
    put(fx,s*np.clip((d-x)/.03,0,1),t0,g,0,.3)
def tick(t,g=.05,fr=3800,pan=0,send=.2): x=tt(.06); put(fx,np.sin(2*np.pi*fr*x)*np.exp(-x*110)+bp(rs.standard_normal(len(x)),3000,9000)*np.exp(-x*160)*.5,t,g,pan,send)
def click(t,g=.16): tick(t,g,1500,.3,.05); tick(t+.075,g*.6,2100,.3,.05)
def pulse(t0,t1,seq,g=.05,step=BEAT/4,cut=1500,ramp=1.5):
    i=0; t=t0
    while t<t1:
        n=seq[i%len(seq)]
        if n: x=tt(.34); fr=f(n); s=sum(np.sin(2*np.pi*fr*k*x)/k**1.5 for k in range(1,6))*np.exp(-x*13)*np.clip(x/.003,0,1); put(music,lp(s,cut,1),t,g*min(1,(t-t0)/ramp+.15)*(1.25 if i%4==0 else .8),.45*np.sin(i*1.9),.28)
        i+=1; t+=step
def air(t0,t1,g=.02): d=t1-t0; e=env(d,1.5,1.5); put(music,np.stack([bp(rs.standard_normal(len(e)),200,2400)*e for _ in '12'],1),t0,g,send=.2)
def sub(n,t0,t1,g=.16,a=.6,r=.8): d=t1-t0; x=tt(d); put(music,(np.sin(2*np.pi*f(n)*x)+.3*np.sin(2*np.pi*f(n)*2*x))*env(d,a,r),t0,g,0,.05)

air(0,9.3,.03); air(9.7,92,.014)
# 01 a point of light, then everything
sub(26,.3,6.0,.17,2.4,.15); pad([50,57],.8,6.0,3,.2,.05,.5); bell(86,.62,.05,4); [tick(1.1+i*.11+.03*np.sin(i*7),.018,2600+i*70,np.sin(i)) for i in range(16)]
bell(74,3.2,.05,3); riser(4.6,5.95,.13); impact(5.98,.62,34,3.4,.5); [bell(n,6.02+i*.07,.035,2.6,np.sin(i*2.1)*.8) for i,n in enumerate([74,77,81,84,86,89,93,96])]
pad([38,50,57,60,64],5.98,9.35,.05,.12,.12,1.0); pulse(6.2,9.2,[74,None,81,77,84,None,81,86],.03,.1,3500,.6); sub(26,5.98,9.3,.15,.05,.1)
# 02 stillness: the good futures ring high, the bad ones low and close together
bell(81,9.98,.075,3.4,.3); bell(86,10.35,.06,3.2,.5); bell(50,11.22,.12,3,-.2); bell(51,11.4,.09,3,.2); thump(11.2,.3,42); pad([38,45],9.9,15.9,2.5,1.2,.06,.35)
for i in range(9): tick(13.75+i*.19+.05*np.sin(i*5),.03,900+300*np.sin(i*3),np.sin(i*2)*.8)
pad([46,53,57,62,65],15.4,19.0,1.6,.12,.10,.8); bell(77,15.65,.06); bell(74,16.1,.05); riser(17.6,19.02,.17,57); whoosh(18.2,.9,.34,250,6000,.93,.4,0)
# 03 the theme: four notes, left open here, resolved at the very end
impact(19.08,.5,32,3.4,.12); pad([46,53,60,62,69],19.5,23.1,1.2,1.0,.11,.75); pad([41,53,57,60,67],22.4,25.2,.9,1.0,.11,.8); pad([48,55,60,64,67],24.6,28.3,.9,.9,.11,.8); sub(34,19.5,23.0,.12); sub(29,22.6,25.0,.12); sub(36,24.8,28.1,.12)
for n,t in [(74,19.95),(81,20.4),(77,21.0),(76,22.85)]: bell(n,t,.085,4)
whoosh(21.7,1.1,.16,250,3000,.5,-.3,.5); bell(84,22.4,.04,2.4,-.5); whoosh(26.8,.95,.16,250,3000,.6,.5,0)
# 04 one arrival per beat, one note each
T4=28.15; A=[62,65,67,69,72,74,77]
for i,n in enumerate(A): t=T4+i*BEAT; bell(n+12,t+.3,.085,3,np.cos(-1.57+(i+1)*.8976)*.7); thump(t+.02,.26,46); whoosh(t-.18,.62,.10,500,5000,.5,0,np.cos(-1.57+(i+1)*.8976)*.8)
pulse(T4,37.3,[50,None,57,None,62,57,None,65],.05,BEAT/4,1500,5); pad([38,50,57,65],28.1,31.4,.6,.7,.08,.6); pad([46,53,62,65],31.0,34.4,.6,.7,.09,.7); pad([41,53,60,69],34.0,37.45,.6,.4,.10,.8); sub(26,28.15,31.2,.12); sub(34,31.25,34.3,.12); sub(29,34.35,37.3,.12); impact(34.35,.3,38,2.4,.1); whoosh(36.75,.8,.24,250,6000,.75,0,0)
# 05 four hits, four marks on the same sentence
T5=37.45
for i,(n,p) in enumerate([(77,.6),(74,-.1),(70,-.6),(69,.6)]):
    t=T5+i*BEAT*2; impact(t,.42,40,1.7,.2); bell(n,t+.5,.075,2.4,p); thump(t+BEAT,.22,50); whoosh(t-.2,.55,.12,700,7000,.45,.8,-.2)
    for j in range(8): tick(t+.12+j*BEAT/8*1.0,.026,3000+j*160+i*300,p*.6)
pulse(T5,43.6,[50,57,62,57,65,57,62,69],.055,BEAT/4,1900,.8); pad([38,50,57,62],T5,40.6,.1,.4,.09,.7); pad([34,46,53,62,65],40.55,43.8,.1,.4,.10,.8); sub(26,T5,40.5,.12); sub(34,40.55,43.7,.12)
whoosh(43.65,1.1,.22,200,4000,.5,0,0); pad([41,53,60,64],44.0,46.9,.6,.5,.07,.7); bell(72,44.6,.05); click(46.3); whoosh(46.6,1.0,.26,200,5000,.45,0,0); impact(47.7,.3,36,2.6,.06)
# 06 tension: two notes that will not agree
pad([38,45],46.9,55.2,1.4,.3,.07,.4); sub(26,47.5,55.0,.11,1.5,.3)
i=0
while 47.8+i*BEAT/2<55.0: t=47.8+i*BEAT/2; put(music,lp(sum(np.sin(2*np.pi*f(n)*tt(.5)) for n in ([50,51] if i%4==3 else [50]))*np.exp(-tt(.5)*8),700,1),t,.05,.3*(-1)**i,.2); i+=1
bell(75,48.2,.05,2.6,.6); bell(69,50.92,.05,2.6,-.6); riser(54.0,55.13,.12,50); impact(55.15,.55,33,2.6,.4)
for j in range(7): thump(55.15+j*BEAT/2,.2+j*.02,46)
pulse(55.15,57.8,[62,63,62,69,62,63,74,69],.075,BEAT/8,2800,1.6); pad([38,50,51,57,62],55.15,58.0,.05,.25,.11,1.0)
# 07 the noise drains away and one voice is left
whoosh(57.55,1.4,.24,200,5000,.35,.6,0); pad([46,58,62,65],58.0,61.0,1.0,.7,.08,.55); pad([43,55,62,65,70],60.6,63.0,.7,.1,.10,.7); sub(34,58.2,60.8,.1); sub(31,60.8,63.0,.11,.5,.08); bell(74,58.8,.05); bell(77,60.8,.06); riser(62.0,63.0,.13,60)
impact(63.02,.6,34,3.6,.35); pad([41,53,60,65,67,72],63.02,66.6,.04,1.1,.13,.95); pad([46,53,58,62,65,69],66.0,69.1,.7,.5,.11,.8); sub(29,63.02,66.4,.14,.03,.8); sub(34,66.3,68.9,.12); bell(84,63.05,.06,4); 
for i in range(4): bell([77,79,81,84][i],65.8+i*.13,.035,2.2,-.6+i*.4)
whoosh(68.3,1.0,.3,300,6500,.92,0,-.6); thump(69.28,.35,52); bell(86,69.3,.05,3.4,-.6)
# 08 three futures, three notes; then all of them
pad([50,57],69.5,71.8,1.2,.7,.05,.4)
for t,n,p in [(70.95,69,.3),(71.35,76,.5),(71.75,62,.4)]: bell(n,t+.5,.085,3,p); whoosh(t,.9,.09,400,4000,.5,-.5,p); thump(t+.02,.2,48)
pulse(71.0,78.1,[57,None,64,None,69,64,None,72],.045,BEAT/4,1700,3); pad([45,57,60,64],71.0,74.4,.8,.7,.08,.6); pad([41,53,57,64],74.0,78.2,.8,.3,.08,.65); sub(33,71.2,74.2,.1); sub(29,74.3,78.1,.1)
click(74.7); tick(75.27,.06,1300,.3); [tick(75.35+i*.05,.02,2400-i*70,.3) for i in range(9)]; click(76.38); bell(81,76.72,.09,3,.2); bell(88,76.86,.06,3,.3)
riser(76.9,78.2,.15,57); whoosh(77.75,1.0,.3,250,7000,.5,0,0); impact(78.2,.42,33,3,.2)
impact(79.3,.68,32,4,.45); pad([38,50,57,62,65,69,74],78.2,81.3,.6,.6,.13,1.0); pad([34,46,53,62,65,69,77],80.8,83.0,.4,.5,.13,1.05); pad([41,53,60,64,67,72,76],82.5,84.9,.4,.9,.12,1.0); sub(26,78.3,80.9,.15,.05,.4); sub(34,80.95,82.7,.15,.1,.4); sub(29,82.75,84.6,.14,.1,.6)
pulse(78.4,84.0,[62,69,74,77,81,77,74,69],.075,BEAT/8,4200,.8); pulse(79.3,84.0,[74,None,81,None,86,None,89,None],.04,BEAT/4,6000,.5); [thump(79.3+j*BEAT,.34,46) for j in range(6)]
for i,n in enumerate([86,89,93,98]): bell(n,79.32+i*.12,.045,3,np.sin(i*2)*.7)
bell(81,81.75,.05); bell(84,82.45,.07,2.6,.5); whoosh(83.85,1.45,.36,250,6500,.95,.7,0); 
# 09 the theme again, and this time it comes home (D major)
impact(85.3,.42,33,4,.08); pad([38,50,57,62,66],85.35,92,.9,3.6,.13,.75,.6); pad([43,55,62,66,71],86.8,89.4,1,1.2,.06,.7); sub(26,85.35,91.6,.14,.3,3.2)
for n,t,g in [(74,85.5,.09),(81,86.0,.085),(78,86.8,.085),(74,88.4,.11),(86,88.45,.06),(90,88.7,.04)]: bell(n,t,g,4.5 if t<89 else 2.8+.1)

# rooms, balance, ducking
x=tt(3.4); ir=np.stack([lp(rs.standard_normal(len(x)),5200,1)*np.exp(-x*2.0)*np.clip(x/.012,0,1) for _ in '12'],1); ir/=np.sqrt((ir**2).sum(0)); rv=np.stack([fftconvolve(wet[:,c],ir[:,c])[:N] for c in (0,1)],1); rv=sosfilt(butter(2,170,'high',fs=SR,output='sos'),rv,axis=0)
vo,_=sf.read(f'{R}/audio/vo.wav'); vo=vo[:N]; e=np.convolve(np.abs(vo[::48]),np.hanning(220)/110,'same'); e=np.clip(e/.05,0,1); lead=np.maximum.accumulate; k=np.interp(np.arange(N),np.arange(len(e))*48,np.convolve(e,np.hanning(160)/80,'same')).clip(0,1)
bed=music*1.0+rv*.55; score=bed*(1-.52*k)[:,None]+fx*(1-.32*k)[:,None]; score[int(9.32*SR):int(9.9*SR)]*=.35+.65*np.linspace(0,1,int(9.9*SR)-int(9.32*SR))[:,None]
sm=tt(1.1); vr=fftconvolve(vo,lp(rs.standard_normal(len(sm)),4200,1)*np.exp(-sm*6.5))[:N]; vr*=.045/ (np.abs(vr).max()+1e-9)*np.abs(vo).max()*2.2
v=np.stack([vo+vr,vo+np.roll(vr,331)],1); fade=np.ones(N); q=int(.9*SR); fade[-q:]=np.linspace(1,0,q)**1.5; fade[:480]=np.linspace(0,1,480); lift=np.ones(N); lift[int(78.2*SR):int(84.4*SR)]=1.3; lift[int(55.1*SR):int(57.8*SR)]=1.15; lift=np.convolve(lift[::480],np.ones(40)/40,'same'); lift[:40]=1; lift[-40:]=1; score*=np.interp(np.arange(N),np.arange(len(lift))*480,lift)[:,None]
score*=fade[:,None]; mix=score*.62+v*1.35; mix=np.tanh(mix*1.05)/1.05
sf.write(f'{R}/audio/score.wav',np.clip(score*.62,-1,1),SR); rms=lambda y:20*np.log10(np.sqrt((y**2).mean())+1e-9)
for a,b in [(0,6),(6,9.2),(9.4,15.5),(19,28),(28,37),(37.4,43.6),(47,55),(55.1,58),(58,63),(63,68),(69,74),(74,78),(78.2,84),(85,91)]: print(f'{a:5}-{b:5} score {rms(score[int(a*SR):int(b*SR)]*.62):6.1f}  mix {rms(mix[int(a*SR):int(b*SR)]):6.1f}')
kk=k>.6; print('while speaking: voice',round(rms(vo[kk]*1.35*1.0),1),'score',round(rms(score[kk]*.62),1),'peak',np.abs(mix).max())
# one fixed gain to -15 LUFS and a peak limiter, so the quiet scenes stay quiet
import subprocess, re, tempfile
pre=os.path.join(tempfile.gettempdir(),'oracle-premix.wav'); sf.write(pre,mix,SR)
lu=float(re.findall(r'I:\s+(-?[\d.]+) LUFS',subprocess.run(['ffmpeg','-hide_banner','-i',pre,'-af','ebur128','-f','null','-'],capture_output=True,text=True).stderr)[-1])
subprocess.run(['ffmpeg','-y','-loglevel','error','-i',pre,'-af',f'volume={-15-lu}dB,alimiter=limit=0.84:level=false:attack=3:release=80','-ar','48000','-c:a','pcm_s16le',f'{R}/audio/mix.wav'],check=True)
