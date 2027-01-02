import json,numpy as np,pickle
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
D={n:json.load(open(f'e_{n}.json')) for n in ('dev','test','ub')}
def cand(o):   # candidate = the value the most estimators support
    v=[x for x in (o['reader'],o['lib'],o['model']) if x is not None]
    sup=[sum(abs(a-b)<=5 for b in v) for a in v];k=int(np.argmax(sup));near=[b for b in v if abs(b-v[k])<=5]
    return float(np.median(near)),len(near)
def feats(o):
    c,n=cand(o);d=lambda x:min(abs(x-c),40) if x is not None else 25
    return [n,d(o['reader']),d(o['lib']),d(o['model']),d(o['libAny']),o['conf'],o['goodFrac'],o['snr']/10,o['used'],o['lib'] is None,o['reader'] is None]
X=np.array([feats(o) for o in D['dev']],float);y=np.array([abs(cand(o)[0]-o['ref'])<=5 for o in D['dev']])
sc=StandardScaler().fit(X);m=LogisticRegression(C=0.3,max_iter=2000).fit(sc.transform(X),y)
def oofp():
    p=np.zeros(len(y))
    for f in range(8):
        tr=np.arange(len(y))%8!=f;s=StandardScaler().fit(X[tr]);p[~tr]=LogisticRegression(C=0.3,max_iter=2000).fit(s.transform(X[tr]),y[tr]).predict_proba(s.transform(X[~tr]))[:,1]
    return p
p=oofp();best=None
for t in np.arange(.5,.99,.02):
    sel=p>=t
    if sel.sum()<10: continue
    acc=y[sel].mean();key=(acc>=.95,sel.sum() if acc>=.95 else acc)
    if best is None or key>best[0]: best=(key,float(t),int(sel.sum()),float(acc))
T=best[1];print('gate threshold from development only:',round(T,2),'dev answered',best[2],'of',len(y),'within5',round(best[3],3))
methods={'uploaded library (good only)':lambda o:o['lib'],'our signal reader':lambda o:o['reader'],'our trained model alone':lambda o:o['model'],
 'library + reader agree':lambda o:(o['lib']+o['reader'])/2 if None not in(o['lib'],o['reader']) and abs(o['lib']-o['reader'])<=5 else None,
 'COMBINED trained gate':lambda o:cand(o)[0] if m.predict_proba(sc.transform([feats(o)]))[0,1]>=T else None}
res={}
for split,name in (('dev','development'),('test','UNSEEN iPhone (MTHS)'),('ub','other phone')):
    print('\n==',name,len(D[split]),'segments')
    for k,f in methods.items():
        if split=='dev' and k.startswith('COMB'): continue
        pr=[(f(o),o['ref']) for o in D[split]];pr=[(a,b) for a,b in pr if a is not None]
        if not pr: print(k,'answered 0');continue
        a,b=np.array(pr).T;e=a-b;r=np.corrcoef(a,b)[0,1]
        print(f'{k:30s} answered {len(a):3d} ({len(a)/len(D[split]):4.0%}) MAE {np.abs(e).mean():5.2f} RMSE {np.sqrt((e**2).mean()):5.2f} median {np.median(np.abs(e)):4.2f} <=5bpm {np.mean(np.abs(e)<=5):5.1%} <=10% {np.mean(np.abs(e)<=.1*b):5.1%} bias {e.mean():+5.2f} LoA [{e.mean()-1.96*e.std():.1f},{e.mean()+1.96*e.std():.1f}] r {r:.3f} worst {np.abs(e).max():.1f}')
        res[split+'|'+k]=dict(answered=len(a),of=len(D[split]),mae=float(np.abs(e).mean()),within5=float(np.mean(np.abs(e)<=5)),worst=float(np.abs(e).max()))
json.dump({'threshold':T,'mean':sc.mean_.tolist(),'scale':sc.scale_.tolist(),'coef':m.coef_[0].tolist(),'intercept':float(m.intercept_[0]),'results':res},open('gate.json','w'),indent=1)
