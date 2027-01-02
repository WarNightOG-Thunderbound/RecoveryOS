exec(open('train.py').read().split("# cross-validation inside")[0])
from sklearn.neural_network import MLPClassifier as M
MLPClassifier=lambda *a,**k:M((64,32),alpha=1e-2,max_iter=40,batch_size=256,random_state=k['random_state'],early_stopping=False)
models=pickle.load(open('model.pkl','rb'))
ub=ubicomp()
for r in ub: W[r[0]]=windows(r[1],r[2])
def pack(recs,segs):
    m={r[0]:r for r in recs};return [{"ref":s[3],"model":float(np.median([b for b,c in s[2]])),"conf":float(np.median([c for b,c in s[2]])),"a":[{"t":i/FS,"r":float(v[0]),"g":float(v[1]),"b":float(v[2])} for i,v in enumerate(m[s[0]][1][s[1]*FS:(s[1]+32)*FS])]} for s in segs]
oof=[]
for f in range(5): oof+=pack(dev,segments(dev[f::5],[fit([r for i,r in enumerate(dev) if i%5!=f],0)]))
json.dump(oof,open('h_dev.json','w'));json.dump(pack(test,segments(test,models)),open('h_test.json','w'));json.dump(pack(ub,segments(ub,models)),open('h_ub.json','w'))
