const {Brain} = require('./brain-core');
const {C,LE,PatternLib,Profit,METRICS,SIGS,PAYOUT,CFG,A2P,ALL,LINETYPES,DW,JTC,BRAIN_FILE,MKTS} = require('./core');
const fs = require('fs');
Brain.prototype.audit=function(predSet,actual){
const A={};
const predOpenAnks=predSet.openAnk.map(x=>x.value);
const predCloseAnks=predSet.closeAnk.map(x=>x.value);
A.openAnkMatch=actual.openAnk!==null&&predOpenAnks.includes(actual.openAnk);
A.openAnkCut=!A.openAnkMatch;
A.closeAnkMatch=actual.closeAnk!==null&&predCloseAnks.includes(actual.closeAnk);
A.closeAnkCut=!A.closeAnkMatch;
const predJodis=predSet.jodi.map(x=>x.value);
A.jodiMatch=actual.jodi&&actual.jodi!=='--'&&predJodis.includes(actual.jodi);
if(!A.jodiMatch&&actual.jodi&&actual.jodi!=='--'){const aJf=C.jfam(actual.jodi);A.jodiCutToFamily=aJf?predJodis.some(j=>C.jfam(j)===aJf):false}else A.jodiCutToFamily=false;
const predOPs=predSet.openPanel.map(x=>x.value);
const predCPs=predSet.closePanel.map(x=>x.value);
A.openPanelExact=actual.openPanel&&predOPs.includes(actual.openPanel);
A.openPanelFamily=!A.openPanelExact&&actual.openPanel&&predOPs.some(p=>C.fam(p)===actual.family);
A.closePanelExact=actual.closePanel&&predCPs.includes(actual.closePanel);
A.closePanelFamily=!A.closePanelExact&&actual.closePanel&&predCPs.some(p=>C.fam(p)===C.fam(actual.closePanel));
const predOpenCPs=predSet.openCP.map(x=>x.value);
const actualOpenCPs=actual.openPanel?C.cp(actual.openPanel):[];
A.openCPMatch=predOpenCPs.some(p=>actualOpenCPs.includes(p));
const predCloseCPs=predSet.closeCP.map(x=>x.value);
const actualCloseCPs=actual.closePanel?C.cp(actual.closePanel):[];
A.closeCPMatch=predCloseCPs.some(p=>actualCloseCPs.includes(p));
const half1Hit=(A.openPanelExact||A.openPanelFamily)&&A.jodiMatch;
const half2Hit=A.jodiMatch&&(A.closePanelExact||A.closePanelFamily);
A.half50Match=half1Hit||half2Hit;
A.full100Match=half1Hit&&half2Hit;
A.fieldsMatched=[A.openPanelExact||A.openPanelFamily,A.closePanelExact||A.closePanelFamily,A.openAnkMatch,A.closeAnkMatch,A.jodiMatch,A.openCPMatch,A.closeCPMatch].filter(Boolean).length;
A.fieldCoverage50=A.fieldsMatched>=4;
A.fieldCoverage100=A.fieldsMatched===7;
A.attr={};
if(A.openPanelExact||A.openPanelFamily){const w=predSet.openPanel.find(x=>x.value===actual.openPanel||C.fam(x.value)===actual.family);if(w)A.attr.openPanel=w.sigs||[]}
if(A.closePanelExact||A.closePanelFamily){const w=predSet.closePanel.find(x=>x.value===actual.closePanel||C.fam(x.value)===C.fam(actual.closePanel));if(w)A.attr.closePanel=w.sigs||[]}
if(A.openAnkMatch){const w=predSet.openAnk.find(x=>x.value===actual.openAnk);if(w)A.attr.openAnk=w.sigs||[]}
if(A.closeAnkMatch){const w=predSet.closeAnk.find(x=>x.value===actual.closeAnk);if(w)A.attr.closeAnk=w.sigs||[]}
if(A.jodiMatch){const w=predSet.jodi.find(x=>x.value===actual.jodi);if(w)A.attr.jodi=w.sigs||[]}
if(A.openCPMatch){const w=predSet.openCP.find(x=>actualOpenCPs.includes(x.value));if(w)A.attr.openCP=w.sigs||[]}
if(A.closeCPMatch){const w=predSet.closeCP.find(x=>actualCloseCPs.includes(x.value));if(w)A.attr.closeCP=w.sigs||[]}
return A;
};
Brain.prototype.metricHit=function(metric,pv,actual){
if(pv==null)return false;
if(metric==='openPanel')return pv===actual.openPanel;
if(metric==='closePanel')return pv===actual.closePanel;
if(metric==='openAnk')return pv===actual.openAnk;
if(metric==='closeAnk')return pv===actual.closeAnk;
if(metric==='jodi')return pv===actual.jodi;
if(metric==='openCP')return actual.openPanel?C.cp(actual.openPanel).includes(pv):false;
if(metric==='closeCP')return actual.closePanel?C.cp(actual.closePanel).includes(pv):false;
return false;
};
Brain.prototype.learn=function(V,actual,A,lineSigs){
const dow=C.dow(this.st.date);
if(dow>=0&&lineSigs){for(const ls of lineSigs){const lt=ls.type.startsWith('JUMP')?'JUMP':ls.type;if(!this.dowLine[dow][lt])this.dowLine[dow][lt]={h:0,t:0};this.dowLine[dow][lt].t++;if(ls.field==='openPanel'&&actual.openPanel&&ls.targetValue===actual.openPanel)this.dowLine[dow][lt].h++;else if(ls.field==='openAnk'&&actual.openAnk!==null&&ls.targetValue===actual.openAnk)this.dowLine[dow][lt].h++}}
for(const[sig,v]of Object.entries(V)){if(!v)continue;for(const metric of METRICS){let pv=null;if(metric==='openCP')pv=v.cp;else if(metric==='closeCP')pv=v.closePanel?C.cp(v.closePanel)[0]:null;else pv=v[metric];if(pv==null)continue;const hit=this.metricHit(metric,pv,actual);this.sigHit[sig][metric].t++;if(hit)this.sigHit[sig][metric].h++;this.pat.rec(sig,metric,pv,hit)}}
const cnt=Object.values(V).filter(v=>v&&v.openPanel===actual.openPanel).length;
const bucket=Math.min(cnt,15);
if(!this.calib[bucket])this.calib[bucket]={h:0,t:0};
this.calib[bucket].t++;if(A.openPanelExact)this.calib[bucket].h++;
const lastOutcomes=this.outcomeHist.slice(-3).map(x=>x?1:0).join('');
if(lastOutcomes.length===3){for(const metric of METRICS){const k=lastOutcomes+'_'+metric;if(!this.seq[k])this.seq[k]={h:0,t:0};this.seq[k].t++;const topV=V.PANEL&&V.PANEL[metric];if(this.metricHit(metric,topV,actual))this.seq[k].h++}}
const features=this.extractFeatures(V);
if(features.length){const label=A.openPanelExact?1:0;if(label)this.nb.prior.hit++;else this.nb.prior.miss++;for(const[fk,fv]of features){const k=fk+'='+fv;if(!this.nb.feat[k])this.nb.feat[k]={hit:0,miss:0};if(label)this.nb.feat[k].hit++;else this.nb.feat[k].miss++}}
this.outcomeHist.push(A.openPanelExact?1:0);if(this.outcomeHist.length>50)this.outcomeHist.shift();
};
Brain.prototype.extractFeatures=function(V){
const f=[];const dow=C.dow(this.st.date);f.push(['dow',dow]);
let agree=0,topScore=0;for(const[sig,v]of Object.entries(V)){if(v&&v.openPanel){agree++;const sc=this.signalWeight(sig,'openPanel');if(sc>topScore)topScore=sc}}
f.push(['agree_bucket',Math.min(Math.floor(agree/3),5)]);
f.push(['score_bucket',Math.min(Math.floor(topScore),5)]);
const r10=this.cons.r.slice(-10);const recentRate=r10.length?Math.round(r10.reduce((a,b)=>a+b,0)/r10.length*3):1;f.push(['recent_bucket',recentRate]);
f.push(['streak_bucket',Math.max(-3,Math.min(3,this.cons.st))]);
f.push(['risk_bucket',this.riskLevel()==='HIGH'?0:(this.riskLevel()==='LOW'?2:1)]);
return f;
};
Brain.prototype.bayesPredict=function(V){
const features=this.extractFeatures(V);
const total=this.nb.prior.hit+this.nb.prior.miss;
if(total<50)return{hit:0.5};
const priorHit=this.nb.prior.hit/total;
let logHit=Math.log(priorHit),logMiss=Math.log(1-priorHit);
for(const[fk,fv]of features){const k=fk+'='+fv;const f=this.nb.feat[k];if(!f)continue;const pHit=(f.hit+1)/(this.nb.prior.hit+2);const pMiss=(f.miss+1)/(this.nb.prior.miss+2);logHit+=Math.log(pHit);logMiss+=Math.log(pMiss)}
const maxLog=Math.max(logHit,logMiss);
const pHit=Math.exp(logHit-maxLog)/(Math.exp(logHit-maxLog)+Math.exp(logMiss-maxLog));
return{hit:pHit};
};
Brain.prototype.recordResult=function(A,date){
const overall=A.fieldCoverage50;
this.cons.r.push(overall?1:0);if(this.cons.r.length>100)this.cons.r.shift();
if(overall){this.cons.w++;this.cons.st=this.cons.st<0?1:this.cons.st+1}else{this.cons.l++;this.cons.st=this.cons.st>0?-1:this.cons.st-1}
this.profit.bet('panel',A.openPanelExact);
this.profit.bet('jodi',A.jodiMatch);
this.profit.bet('ank',A.openAnkMatch);
this.profit.bet('family',A.openPanelFamily);
this.profit.bet('cp',A.openCPMatch);
for(const metric of METRICS){let hit=false;if(metric==='openPanel')hit=A.openPanelExact||A.openPanelFamily;else if(metric==='closePanel')hit=A.closePanelExact||A.closePanelFamily;else if(metric==='openAnk')hit=A.openAnkMatch;else if(metric==='closeAnk')hit=A.closeAnkMatch;else if(metric==='jodi')hit=A.jodiMatch;else if(metric==='openCP')hit=A.openCPMatch;else if(metric==='closeCP')hit=A.closeCPMatch;if(!hit)this.missLog.push({date,metric})}
if(this.missLog.length>500)this.missLog=this.missLog.slice(-500);
if(Object.keys(A.attr).length){this.attrLog.push({date,attr:A.attr,fields:A.fieldsMatched});if(this.attrLog.length>500)this.attrLog=this.attrLog.slice(-500)}
};
Brain.prototype.integrity=function(predSet){
const issues=[];
for(const metric of METRICS){const c=predSet[metric];if(!c||!c.length)issues.push(metric+':empty');else if(!c[0]||c[0].value==='—')issues.push(metric+':no_primary')}
const op=predSet.openPanel&&predSet.openPanel[0]&&predSet.openPanel[0].value;
if(op&&op!=='—'&&!C.ok(op))issues.push('openPanel:invalid');
const oa=predSet.openAnk&&predSet.openAnk[0]?predSet.openAnk[0].value:null;
const j=predSet.jodi&&predSet.jodi[0]?predSet.jodi[0].value:null;
if(oa!==null&&oa!=='—'&&j&&j!=='—'&&+String(j)[0]!==oa)issues.push('jodi_ank_mismatch');
return{ok:issues.length===0,issues};
};
Brain.prototype.toJSON=function(){
const sigHit={};for(const s of SIGS){sigHit[s]={};for(const m of METRICS)sigHit[s][m]={h:this.sigHit[s][m].h,t:this.sigHit[s][m].t}}
return{pat:this.pat.toJSON(),sigHit,cons:this.cons,profit:this.profit.bets,dowLine:this.dowLine,calib:this.calib,seq:this.seq,nb:this.nb,crossMkt:this.crossMkt,attrLog:this.attrLog.slice(-500),missLog:this.missLog.slice(-500),runs:this.runs,walkBack:this.walkBack,outcomeHist:this.outcomeHist,updated:new Date().toISOString()};
};
Brain.load=function(){if(!fs.existsSync(BRAIN_FILE))return null;try{return JSON.parse(fs.readFileSync(BRAIN_FILE,'utf8'))}catch(e){console.warn('Brain load failed: '+e.message);return null}};
Brain.prototype.save=function(){fs.writeFileSync(BRAIN_FILE,JSON.stringify(this.toJSON(),null,2))};
function walkBackwardAnalysis(history,brain){
const wb=brain.walkBack;if(!wb.favorable)wb.favorable={};
for(let i=10;i<history.length;i++){
const tg=history[i];const aP=C.sp(tg.openPanel);if(!aP)continue;
const aF=C.fam(aP),aA=C.ank(aP);
const prior=history.slice(Math.max(0,i-10),i);
for(const p of prior){const pp=C.sp(p.openPanel);if(!pp)continue;const key='rot|'+C.rot(pp,aP);if(!wb.favorable[key])wb.favorable[key]={h:0,t:0};wb.favorable[key].t++;if(pp===aP)wb.favorable[key].h++;const pf=C.fam(pp);if(pf&&aF){const k2='fam|'+pf+'->'+aF;if(!wb.favorable[k2])wb.favorable[k2]={h:0,t:0};wb.favorable[k2].t++;if(pf===aF)wb.favorable[k2].h++}const pa=C.ank(pp);if(pa!==null&&aA!==null){const k3='ank|'+pa+'->'+aA;if(!wb.favorable[k3])wb.favorable[k3]={h:0,t:0};wb.favorable[k3].t++;if(pa===aA)wb.favorable[k3].h++}}
if(i>0){const prev=history[i-1];const pP=C.sp(prev.openPanel),pC=C.sp(prev.closePanel);if(pP&&pC&&pP===pC){const k='after_sangam';if(!wb.favorable[k])wb.favorable[k]={h:0,t:0};wb.favorable[k].t++;if(pP===aP)wb.favorable[k].h++}}
if(i>1){const p1=C.sp(history[i-1].openPanel),p2=C.sp(history[i-2].openPanel);if(p1&&p1===p2){const k='same2';if(!wb.favorable[k])wb.favorable[k]={h:0,t:0};wb.favorable[k].t++;if(p1===aP)wb.favorable[k].h++}}
}
}
function lowerBoundDate(rows,dateMs){
let lo=0,hi=rows.length;
while(lo<hi){const mid=(lo+hi)>>1;if(C.ms(rows[mid].date)<dateMs)lo=mid+1;else hi=mid}
return lo;
}
function latestBefore(rows,dateMs){
const i=lowerBoundDate(rows,dateMs);
return i?rows[i-1]:null;
}
function onDate(rows,dateMs){
const i=lowerBoundDate(rows,dateMs);
return i<rows.length&&C.ms(rows[i].date)===dateMs?rows[i]:null;
}
function crossMarketLearn(brain,market,date,bm){
const key='xMkt|'+market;if(!brain.crossMkt[key])brain.crossMkt[key]={pairs:{}};
const mi=MKTS.indexOf(market);
if(mi<0||!bm[market])return;
const dateMs=C.ms(date),cur=onDate(bm[market],dateMs);
if(!cur)return;
for(let j=0;j<mi;j++){
const pm=MKTS[j];if(!bm[pm])continue;
const prior=latestBefore(bm[pm],dateMs);if(!prior)continue;
const pa=C.ank(prior.openPanel);
const ca=C.ank(cur.openPanel);
if(pa!==null&&ca!==null){const pk=pm+'|'+pa+'->'+ca;if(!brain.crossMkt[key].pairs[pk])brain.crossMkt[key].pairs[pk]={h:0,t:0};brain.crossMkt[key].pairs[pk].t++;if(pa===ca)brain.crossMkt[key].pairs[pk].h++}
}
}
function crossMarketBoost(brain,market,date,bm){
const boost={};const key='xMkt|'+market;if(!brain.crossMkt[key])return boost;
const mi=MKTS.indexOf(market);
if(mi<0)return boost;
const dateMs=C.ms(date),pairs=brain.crossMkt[key].pairs||{};
for(let j=0;j<mi;j++){
const pm=MKTS[j];if(!bm[pm])continue;
const prior=latestBefore(bm[pm],dateMs);if(!prior)continue;
const pa=C.ank(prior.openPanel);if(pa===null)continue;
let total=0;
for(let ca=0;ca<10;ca++){const p=pairs[pm+'|'+pa+'->'+ca];if(p)total+=p.t||0}
if(total<=20)continue;
for(let ca=0;ca<10;ca++){
const p=pairs[pm+'|'+pa+'->'+ca];if(!p)continue;
const rate=p.t/total;
if(rate>0.15)for(const panel of(A2P[ca]||[]))boost[panel]=(boost[panel]||0)+rate*5;
}
}
return boost;
}
function persistedMarketState(persisted,market){
if(!persisted)return null;
if(persisted.markets)return persisted.markets[market]||null;
return persisted;
}
module.exports={Brain,walkBackwardAnalysis,crossMarketLearn,crossMarketBoost,persistedMarketState};
