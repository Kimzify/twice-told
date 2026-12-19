"""Compare search by text, by card and by both on all test stories. Free. Run from the project folder: .venv/bin/python trial/compare_cards.py"""
import json,numpy as np
from twice_told.evaluate import *; from twice_told.cards import load_card_vectors
SETS={'Gemini':('eval/model_choice.json','queries'),'Claude long':('eval/independent.json','queries-independent'),'Claude short':('eval/independent_short.json','queries-independent_short')}
ids,V=load_vectors(); V=shorten(V,1536); ci,W=load_card_vectors(); W=shorten(W,1536); own=np.searchsorted(ids,ci); assert (ids[own]==ci).all()
starts=np.flatnonzero(np.r_[True,own[1:]!=own[:-1]]); R={}
def both(q,k=60):
    t=q@V.T; c=np.full_like(t,-1); c[:,own[starts]]=np.maximum.reduceat(q@W.T,starts,axis=1)
    p=lambda s:(-s).argsort(axis=1,kind='stable').argsort(axis=1)+1
    return {'text':t,'card':c,'both':1/(k+p(t))+1/(k+p(c))}
for n,(path,name) in SETS.items():
    S=json.load(open(path)); right=np.searchsorted(ids,[s['passage_id'] for s in S])
    for l in('en','fa'):
        for w,s in both(shorten(load_queries(S,l,name=name),1536)).items():
            r=R[n,l,w]=(s>s[np.arange(len(S)),right][:,None]).sum(axis=1)+1
            print(f'{n:13}{l} {w:5}'+''.join(f' @{k} {recall(r,k):.2f}' for k in(1,3,10,20,30))+f'  MRR {mrr(r):.3f}  worst {sorted(map(int,r))[-5:]}')
def diff(a,b,f):
    d=np.mean([f(a[i])-f(b[i]) for i in(0,1)],axis=0); x=np.random.default_rng(0).choice(d,(10000,len(d))).mean(axis=1); return f'{d.mean():+.3f} ({np.percentile(x,2.5):+.3f} to {np.percentile(x,97.5):+.3f})'
for n in SETS:
    for w in('card','both'):
        a,b=([R[n,l,x] for l in('en','fa')] for x in(w,'text')); print(n,w,'minus text: MRR',diff(a,b,lambda r:1/r),'| recall@20',diff(a,b,lambda r:(r<=20).astype(float)))
