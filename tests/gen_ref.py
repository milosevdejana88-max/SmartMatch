import numpy as np, json
from scipy import stats
rs=np.random.default_rng(1)
n=300
X1=rs.normal(size=n); X2=0.4*X1+rs.normal(size=n); Y=0.5*X1+0.2*X2+rs.normal(size=n)
items=[np.clip(np.round(3+X1+rs.normal(scale=.8,size=n)),1,5) for _ in range(4)]
def alpha(cols):
    k=len(cols); M=np.array(cols); return k/(k-1)*(1-M.var(axis=1,ddof=1).sum()/M.sum(axis=0).var(ddof=1))
Xm=np.column_stack([np.ones(n),X1,X2]); b,_,_,_=np.linalg.lstsq(Xm,Y,rcond=None)
res=Y-Xm@b; df=n-3; s2=res@res/df; se=np.sqrt(np.diag(np.linalg.inv(Xm.T@Xm))*s2); t=b/se; p=2*stats.t.sf(abs(t),df)
R=np.corrcoef(np.array(items)); w,v=np.linalg.eigh(R); l=np.abs(v[:,-1])*np.sqrt(w[-1])
cr=l.sum()**2/(l.sum()**2+(1-l**2).sum()); ave=(l**2).mean()
# brute-force CE-FDH
x=np.round(rs.uniform(1,5,size=200),1); y=np.minimum(np.round(rs.uniform(1,5,size=200),1), x+0.5)
xmin,xmax,ymin,ymax=x.min(),x.max(),y.min(),y.max()
grid=np.linspace(xmin,xmax,200001)[:-1]+ (xmax-xmin)/400000
ceil=np.array([y[x<=g].max() for g in grid[::100]])
zone=((ymax-ceil)*(xmax-xmin)/len(ceil)).sum(); d=zone/((xmax-xmin)*(ymax-ymin))
json.dump(dict(X1=X1.tolist(),X2=X2.tolist(),Y=Y.tolist(),items=[i.tolist() for i in items],alpha=alpha(items),b=b.tolist(),se=se.tolist(),p=p.tolist(),cr=cr,ave=ave,l=l.tolist(),nx=x.tolist(),ny=y.tolist(),d=d,tp=2*stats.t.sf(2.1,30)),open('ref.json','w'))
print('ok',alpha(items),b,p,cr,ave,d)
