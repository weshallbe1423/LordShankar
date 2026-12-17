const {C,LE,PatternLib,Profit,METRICS,SIGS,PAYOUT,CFG,A2P,ALL,LINETYPES,DW,JTC,BRAIN_FILE,OUT_DIR,MKTS,BOOT,loadAll,nD,pR,nP,nJ,parseAll} = require('./core');
const {Brain,walkBackwardAnalysis,crossMarketLearn,crossMarketBoost,persistedMarketState} = require('./brain-learn');
const fs = require('fs'),path = require('path');
(async()=>{
const t0=Date.now();
const percentage=(value,total,digits=1)=>(total?value*100/total:0).toFixed(digits);
console.log('='.repeat(60));
console.log('LORD SHIVA GAME v28.1 — COMPLETE BRAIN');
console.log('='.repeat(60));
const persisted=Brain.load();
const runNumber=(persisted&&persisted.runs||0)+1;
const marketBrains={...(persisted&&persisted.markets||{})};
console.log(persisted?'[Brain] Loaded (run '+runNumber+')':'[Brain] Fresh start');
console.log('[1/4] Loading HTML...');
const bm=loadAll();
console.log('  Markets: '+Object.keys(bm).length);
console.log('[2/4] Walk-backward analysis...');
const results=[];
for(const m of MKTS){
if(!bm[m]){results.push({market:m,chart:[],note:'no data'});continue}
const br=new Brain(persistedMarketState(persisted,m));
for(let i=0;i<Math.min(BOOT,bm[m].length);i++)br.add(bm[m][i]);
walkBackwardAnalysis(bm[m],br);
results.push({market:m,brain:br,history:bm[m]});
}
console.log('[3/4] Walk-forward training + prediction...');
for(const r of results){
if(!r.history)continue;
const br=r.brain,h=r.history;
const le=new LE();le.build(h);
const chart=[];
const auditT={openPanelExact:0,openPanelFamily:0,closePanelExact:0,closePanelFamily:0,openAnkMatch:0,closeAnkMatch:0,jodiMatch:0,jodiCutToFamily:0,openCPMatch:0,closeCPMatch:0,half50Match:0,full100Match:0,fieldCoverage50:0,fieldCoverage100:0};
const start=Math.min(BOOT,h.length);
for(let i=start;i<h.length;i++){
const tg=h[i];
const lineSigs=le.predict(h.slice(0,i));
const V=br.votes(lineSigs);
let set=br.buildSet(V);
set=br.imagine(set,V);
const actual={openPanel:C.sp(tg.openPanel),closePanel:C.sp(tg.closePanel),openAnk:C.ank(C.sp(tg.openPanel)),closeAnk:C.ank(C.sp(tg.closePanel)),jodi:tg.jodi,family:C.fam(C.sp(tg.openPanel))};
const A=br.audit(set,actual);
br.learn(V,actual,A,lineSigs);
br.recordResult(A,tg.date);
crossMarketLearn(br,r.market,tg.date,bm);
chart.push({date:tg.date,actual:tg.openPanel+' / '+tg.jodi+' / '+tg.closePanel,set:Object.fromEntries(METRICS.map(m=>[m,set[m].map(x=>x.value)])),audit:A,conf:Object.fromEntries(METRICS.map(m=>[m,br.scoreMetricConfidence(m,set)]))});
br.add(tg);
}
r.chart=chart;r.auditTotals=auditT;
for(const row of chart)for(const k of Object.keys(auditT))if(row.audit[k])auditT[k]++;
const lineSigs=le.predict(h);
const V=br.votes(lineSigs);
let set=br.buildSet(V);
set=br.imagine(set,V);
const crossBoost=crossMarketBoost(br,r.market,br.st.date,bm);
if(Object.keys(crossBoost).length){for(const x of set.openPanel)if(crossBoost[x.value])x.score+=crossBoost[x.value]}
r.nextDate=C.add(br.st.date,1);r.nextSet=set;r.lastDate=br.st.date;r.cons=br.cons;r.risk=br.riskLevel();r.fifty=br.fiftyRate();r.profit=br.profit.state();
r.integrity=br.integrity(set);
r.nextConf=Object.fromEntries(METRICS.map(m=>[m,br.scoreMetricConfidence(m,set)]));
r.nbPred=br.bayesPredict(V);
marketBrains[r.market]=br.toJSON();
console.log('  '+r.market.padEnd(18)+' '+String(chart.length).padStart(4)+'d · 50%cov='+auditT.fieldCoverage50);
}
fs.writeFileSync(BRAIN_FILE,JSON.stringify({version:2,runs:runNumber,markets:marketBrains,updated:new Date().toISOString()},null,2));
console.log('[4/4] Writing report...');
const md=[];
md.push('# Lord Shiva Game v28.1 — Complete Brain Report');md.push('');
md.push('**Generated:** '+new Date().toISOString());md.push('**Run #'+runNumber+'**');md.push('');
md.push('## Confidence Score Legend');
md.push('- **HIGH** (≥60): strong multi-signal agreement');
md.push('- **MED** (35-59): moderate signals');
md.push('- **LOW** (15-34): weak signals');
md.push('- **NO_PRED** (<15): insufficient confidence');
md.push('');
md.push('## Coverage Summary');md.push('');
md.push('| Market | Days | Fields≥50% | Open Ex | Open Fam | Close Ex | Close Fam | OAnk | CAnk | Jodi | OCP | CCP | Half 50% | Half 100% |');
md.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
const ov={t:0,fieldCoverage50:0,openPanelExact:0,openPanelFamily:0,closePanelExact:0,closePanelFamily:0,openAnkMatch:0,closeAnkMatch:0,jodiMatch:0,openCPMatch:0,closeCPMatch:0,half50Match:0,full100Match:0};
for(const r of results){
if(!r.chart||!r.chart.length)continue;
const t=r.chart.length;const c=r.auditTotals;
md.push('| '+r.market+' | '+t+' | '+c.fieldCoverage50+' ('+percentage(c.fieldCoverage50,t)+'%) | '+c.openPanelExact+' | '+c.openPanelFamily+' | '+c.closePanelExact+' | '+c.closePanelFamily+' | '+c.openAnkMatch+' | '+c.closeAnkMatch+' | '+c.jodiMatch+' | '+c.openCPMatch+' | '+c.closeCPMatch+' | '+c.half50Match+' | '+c.full100Match+' |');
for(const k of Object.keys(ov))ov[k]+=c[k]||0;ov.t+=t;
}
md.push('| **TOTAL** | '+ov.t+' | '+ov.fieldCoverage50+' ('+percentage(ov.fieldCoverage50,ov.t)+'%) | '+ov.openPanelExact+' | '+ov.openPanelFamily+' | '+ov.closePanelExact+' | '+ov.closePanelFamily+' | '+ov.openAnkMatch+' | '+ov.closeAnkMatch+' | '+ov.jodiMatch+' | '+ov.openCPMatch+' | '+ov.closeCPMatch+' | '+ov.half50Match+' | '+ov.full100Match+' |');
md.push('');
md.push('## Today Predictions (with Confidence)');md.push('');
for(const r of results){
if(!r.nextSet)continue;
md.push('### '+r.market+' — '+r.nextDate);md.push('');
md.push('**Last:** '+r.lastDate+' · **Risk:** '+r.risk+' · **50% rate:** '+(r.fifty*100).toFixed(1)+'% · **NB P:** '+(r.nbPred?((r.nbPred.hit*100).toFixed(1)+'%'):'-'));
md.push('');
md.push('**Integrity:** '+(r.integrity.ok?'✓ PASS':'⚠ '+r.integrity.issues.join(', ')));
md.push('');
md.push('| Field | Cand 1 | Conf | Cand 2 | Conf |');
md.push('|---|---|---|---|---|');
for(const m of METRICS){
const vals=r.nextSet[m]||[];
const c1=vals[0]?vals[0].value:'—';const c2=vals[1]?vals[1].value:'—';
const conf1=r.nextConf[m]?r.nextConf[m].score+' ('+r.nextConf[m].level+')':'—';
const conf2=vals[1]?Math.max(0,r.nextConf[m].score*0.5).toFixed(1)+' LOW':'—';
md.push('| '+m+' | **'+c1+'** | '+conf1+' | '+c2+' | '+conf2+' |');
}
md.push('');
md.push('**Sources (open panel #1):** '+(r.nextSet.openPanel[0]?r.nextSet.openPanel[0].sigs.join(', '):'-'));
md.push('');
}
fs.writeFileSync(path.join(OUT_DIR,'v28-report.md'),md.join('\n'));
fs.writeFileSync(path.join(OUT_DIR,'v28-summary.json'),JSON.stringify(results.map(r=>({market:r.market,lastDate:r.lastDate,nextDate:r.nextDate,nextSet:r.nextSet,nextConf:r.nextConf,auditTotals:r.auditTotals,cons:r.cons,risk:r.risk,fifty:r.fifty,profit:r.profit,integrity:r.integrity,nbPred:r.nbPred,chartLen:r.chart?r.chart.length:0})),null,2));
const today={generated:new Date().toISOString(),markets:{}};
for(const r of results)if(r.nextSet)today.markets[r.market]={predictFor:r.nextDate,set:Object.fromEntries(METRICS.map(m=>[m,{values:r.nextSet[m].map(x=>x.value),confidence:r.nextConf[m]}])),risk:r.risk,integrity:r.integrity,nbProbability:r.nbPred?+(r.nbPred.hit*100).toFixed(1):null};
fs.writeFileSync(path.join(OUT_DIR,'v28-today.json'),JSON.stringify(today,null,2));
console.log('');
console.log('='.repeat(60));
console.log('COVERAGE ('+ov.t+' days):');
console.log('  Fields≥50% (4+): '+ov.fieldCoverage50+' ('+percentage(ov.fieldCoverage50,ov.t,2)+'%)');
console.log('  Open exact: '+ov.openPanelExact+' · Open family: '+ov.openPanelFamily);
console.log('  Close exact: '+ov.closePanelExact+' · Close family: '+ov.closePanelFamily);
console.log('  OAnk: '+ov.openAnkMatch+' · CAnk: '+ov.closeAnkMatch);
console.log('  Jodi: '+ov.jodiMatch+' · OCP: '+ov.openCPMatch+' · CCP: '+ov.closeCPMatch);
console.log('='.repeat(60));
console.log('TODAY:');
for(const r of results){if(!r.nextSet)continue;const p=r.nextSet;const conf=r.nextConf.openPanel?r.nextConf.openPanel.score+'/'+r.nextConf.openPanel.level:'-';console.log('  '+r.market.padEnd(18)+' Open:'+p.openPanel.map(x=>x.value).join('/')+' ['+conf+']');}
console.log('='.repeat(60));
console.log('Saved: ./output-v28/v28-report.md');
console.log('Saved: ./output-v28/v28-summary.json');
console.log('Saved: ./output-v28/v28-today.json');
console.log('Saved: ./brain-v28.json');
console.log('Time: '+((Date.now()-t0)/1000).toFixed(1)+'s');
})().catch(e=>{console.error('ERROR:',e.message);console.error(e.stack);process.exit(1)});
