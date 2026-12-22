global.Stats=require('../frontend/js/stats.js'); const M=require('../frontend/js/model.js'); const S=Stats;
const st=M.sponsorshipTemplate(); const rs=M.demoResponses(st,650,4242); const ds=M.buildDataset(st,rs);
console.log('n',ds.n,'excluded',ds.excluded);
for(const c of st.constructs){const r=S.reliability(c.items.map((_,i)=>ds.itemCols[c.code+'_'+(i+1)]));console.log(c.code,'α',r.alpha.toFixed(3),'CR',r.cr.toFixed(3),'AVE',r.ave.toFixed(3));}
['REC','RCL','TP'].forEach(v=>console.log(v,JSON.stringify(S.describe(ds.data[v]))));
const fit=S.fitPathModel(ds.data,st.paths); fit.coefs.forEach(c=>console.log(c.label,c.from+'→'+c.to,'β',c.beta.toFixed(3),'p',c.p.toFixed(4)));
Object.entries(fit.equations).forEach(([k,e])=>console.log('R2',k,e.r2.toFixed(3)));
let t=Date.now(); const bi=S.bootstrapIndirect(ds.data,st.paths,{B:1000}); console.log('bootstrap ms',Date.now()-t); bi.forEach(b=>console.log('ind',b.from,'→',b.to,b.effect.toFixed(3),'['+b.ciLow.toFixed(3)+','+b.ciHigh.toFixed(3)+']'));
t=Date.now(); st.paths.forEach(p=>{const r=S.nca(ds.data[p.from],ds.data[p.to],{permutations:2000});console.log('NCA',p.from,'→',p.to,'d',r.d.toFixed(3),'p',r.p.toFixed(4),r.necessary?'NUŽAN':'');}); console.log('nca ms',Date.now()-t);
// recall matching tests
const ok=[['beosport',['Beosport']],['Akva gala',['Aqua Gala','Akva Gala']],['Skulcandy',['Skullcandy']],['Super fm',['SuperFM']]].every(([g,a])=>M.recallMatch(g,a));
const bad=[['Nike',['Beosport']],['',['Frutabela']],['ne znam',['Zottprotein']]].some(([g,a])=>M.recallMatch(g,a));
console.log(ok&&!bad?'PASS recall matching':'FAIL recall matching');
