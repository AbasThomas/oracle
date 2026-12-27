"""Trims, levels and places every voice line; writes audio/vo.wav, captions and src/voice-data.js."""
import json, os, numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, resample_poly
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'); S=json.load(open(f'{R}/tools/schedule.json')); L=json.load(open(f'{R}/tools/lines.json'))
SR=48000; mix=np.zeros(int(S['duration']*SR)); fps=S['fps']; env={}; rows=[]; prev=0
hp=butter(2,75,'high',fs=SR,output='sos'); pres=butter(1,[2500,5500],'band',fs=SR,output='sos')
for l in L:
    a,sr=sf.read(f"{R}/audio/narration/{l['id']}.wav"); a=resample_poly(a,SR//sr,1) if sr!=SR else a
    e=np.abs(a); th=e.max()*0.02; i=np.where(e>th)[0]; a=a[max(0,i[0]-900):i[-1]+4000]
    a=sosfilt(hp,a); a=a+0.18*sosfilt(pres,a)
    v=a[np.abs(a)>0.02]; a*=0.115/np.sqrt((v**2).mean()); a=np.tanh(a*1.25)/1.25
    f=int(.012*SR); a[:f]*=np.linspace(0,1,f); a[-f*4:]*=np.linspace(1,0,f*4)
    t=S['vo'][l['id']]; end=t+len(a)/SR; assert t>=prev-0.001,(l['id'],t,prev); prev=end
    k=int(t*SR); mix[k:k+len(a)]+=a; rows.append((l['id'],t,end,l['text']))
    n=int(np.ceil(len(a)/SR*fps)); env[l['id']]=[t,[round(float(min(1,np.sqrt((a[int(j*SR/fps):int((j+1)*SR/fps)+1]**2).mean())/0.2)),2) for j in range(n)]]
sf.write(f'{R}/audio/vo.wav',mix,SR); open(f'{R}/src/voice-data.js','w').write('window.VOICE='+json.dumps(env,separators=(',',':'))+';\n')
def ts(x): return f"{int(x//3600):02}:{int(x//60)%60:02}:{int(x%60):02},{int(x*1000)%1000:03}"
open(f'{R}/ORACLE_Launch_Film.srt','w').write('\n'.join(f"{i+1}\n{ts(a)} --> {ts(b)}\n{t.replace('Oracle','ORACLE')}\n" for i,(_,a,b,t) in enumerate(rows)))
for r in rows: print(r[0],round(r[1],2),round(r[2],2),r[3])
