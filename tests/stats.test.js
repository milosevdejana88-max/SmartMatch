const S=require('../frontend/js/stats.js'); const R=require('./ref.json'); let fails=0;
function close(name,a,b,tol){const ok=Math.abs(a-b)<=tol; if(!ok)fails++; console.log((ok?'PASS':'FAIL')+' '+name+' js='+a.toFixed(6)+' ref='+b.toFixed(6));}
close('t-dist p', S.tTestP(2.1,30), R.tp, 1e-9);
close('cronbach alpha', S.cronbachAlpha(R.items), R.alpha, 1e-9);
const o=S.ols(R.Y,[R.X1,R.X2]); o.beta.forEach((v,i)=>close('ols b'+i,v,R.b[i],1e-9)); o.se.forEach((v,i)=>close('ols se'+i,v,R.se[i],1e-9)); o.p.forEach((v,i)=>close('ols p'+i,v,R.p[i],1e-9));
const rel=S.reliability(R.items); close('CR',rel.cr,R.cr,1e-6); close('AVE',rel.ave,R.ave,1e-6);
const {xs,ys}=(()=>{const idx=R.nx.map((_,i)=>i).sort((a,b)=>R.nx[a]-R.nx[b]);return{xs:idx.map(i=>R.nx[i]),ys:idx.map(i=>R.ny[i])}})();
const n=S.nca(R.nx,R.ny,{permutations:500}); close('NCA CE-FDH d',n.d,R.d,2e-3); console.log('  p=',n.p,'dCR=',n.dCR.toFixed(3),'necessary=',n.necessary, 'bottleneck50=',n.bottleneck[5].label);
// necessity should be absent for independent data
const r=S.rng(5); const a=[],b=[]; for(let i=0;i<400;i++){a.push(r());b.push(r());}
const n2=S.nca(a,b,{permutations:500}); console.log((n2.p>0.05?'PASS':'FAIL')+' independent data p='+n2.p.toFixed(3)+' d='+n2.d.toFixed(3)); if(n2.p<=0.05)fails++;
// path model + bootstrap indirect
const paths=[{from:'X1',to:'X2'},{from:'X1',to:'Y'},{from:'X2',to:'Y'}];
const fit=S.fitPathModel({X1:R.X1,X2:R.X2,Y:R.Y},paths); console.log('  coefs',fit.coefs.map(c=>c.from+'→'+c.to+' β='+c.beta.toFixed(3)).join(', '));
const bi=S.bootstrapIndirect({X1:R.X1,X2:R.X2,Y:R.Y},paths,{B:500}); console.log('  indirect',JSON.stringify(bi));
const expected=fit.coefs.find(c=>c.from==='X1'&&c.to==='X2').beta*fit.coefs.find(c=>c.from==='X2'&&c.to==='Y').beta; close('indirect = a*b',bi[0].effect,expected,1e-12);
// poređenje grupa (referentne vrednosti iz scipy.stats)
const w=S.welch([3,4,5,4,3,5,4,4,2,5,4],[2,3,3,4,2,3,3,2,4]); close('welch t',w.t,2.6439247026357813,1e-9); close('welch df',w.df,17.990202467852814,1e-9); close('welch p',w.p,0.01650440993443778,1e-9);
close('normal cdf',S.normCdf(1.96),0.9750021048517795,2e-7); close('coef diff p',S.coefDiff(0.5,0.1,0.2,0.12).p,0.054788060214944645,1e-6);
console.log(fails?fails+' FAILED':'ALL PASSED'); process.exit(fails?1:0);
