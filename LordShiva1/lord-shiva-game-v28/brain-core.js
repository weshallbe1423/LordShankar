const {C,LE,PatternLib,Profit,METRICS,SIGS,PAYOUT,CFG,A2P,ALL,LINETYPES,DW,JTC,BRAIN_FILE} = require('./core');
const fs = require('fs');
class Brain{
constructor(persisted){
this.s=this.blank();this.st=this.bs();
this.pat=new PatternLib(persisted&&persisted.pat);
this.sigHit=persisted&&persisted.sigHit?persisted.sigHit:(()=>{const o={};for(const sig of SIGS){o[sig]={};for(const m of METRICS)o[sig][m]={h:0,t:0}}return o})();
this.cons=persisted&&persisted.cons?persisted.cons:{w:0,l:0,st:0,r:[]};
this.profit=new Profit(persisted&&persisted.profit?persisted.profit:null);
this.dowLine=persisted&&persisted.dowLine?persisted.dowLine:(()=>{const o={};for(let d=0;d<7;d++){o[d]={};for(const lt of LINETYPES)o[d][lt]={h:0,t:0}}return o})();
this.calib=persisted&&persisted.calib?persisted.calib:{};
this.seq=persisted&&persisted.seq?persisted.seq:{};
this.nb=persisted&&persisted.nb?persisted.nb:{prior:{hit:0,miss:0},feat:{}};
this.crossMkt=persisted&&persisted.crossMkt?persisted.crossMkt:{};
this.attrLog=persisted&&persisted.attrLog?persisted.attrLog:[];
this.missLog=persisted&&persisted.missLog?persisted.missLog:[];
this.runs=persisted&&persisted.runs?persisted.runs+1:1;
this.walkBack=persisted&&persisted.walkBack?persisted.walkBack:{favorable:{}};
this.outcomeHist=persisted&&persisted.outcomeHist?persisted.outcomeHist:[];
}
blank(){return{panelTrans:{},ankTrans:{},famTrans:{},jodiTrans:{},cpTrans:{},cutTrans:{},rotTrans:{},chain2:{},chain3:{},dowP:[[],[],[],[],[],[],[]],freq:{panel:{},ank:{},jodi:{},fam:{}},afterSangam:{panels:{}},afterHalfSangam:{panels:{}},posChanges:[{},{},{}],forwardLog:{},backwardLog:{},berijTrans:{},farakTrans:{},recent:[]}}
bs(){return{panel:null,ank:null,jodi:null,fam:null,cp:null,date:null,closeAnk:null,closePanel:null,sangam:false,half:false}}
u(m,k,v){if(k==null||v==null)return;if(!m[k])m[k]={};m[k][v]=(m[k][v]||0)+1}
add(r){
const s=this.s,p=C.sp(r.openPanel);if(!p)return;
const c=r.closePanel&&C.ok(r.closePanel)?C.sp(r.closePanel):null;
const ank=C.ank(p),fam=C.fam(p),cp=C.cp(p),cut=C.cut(p),jodi=r.jodi,dow=C.dow(r.date);
const sg=c&&p===c,hf=c&&fam===C.fam(c)&&p!==c;
if(this.st.panel){
this.u(s.panelTrans,this.st.panel,p);this.u(s.ankTrans,String(this.st.ank),String(ank));
if(this.st.fam&&fam)this.u(s.famTrans,this.st.fam,fam);
if(this.st.jodi&&jodi&&jodi!=='--')this.u(s.jodiTrans,this.st.jodi,jodi);
if(cut)this.u(s.cutTrans,cut,p);
if(this.st.cp)for(const lc of this.st.cp)for(const nc of cp)this.u(s.cpTrans,lc,nc);
this.u(s.rotTrans,C.rot(this.st.panel,p),p);
if(this.st.sangam)this.u(s.afterSangam.panels,p,1);
if(this.st.half)this.u(s.afterHalfSangam.panels,p,1);
if(!s.forwardLog[this.st.panel])s.forwardLog[this.st.panel]=[];
s.forwardLog[this.st.panel].push(p);
if(!s.backwardLog[p])s.backwardLog[p]=[];
s.backwardLog[p].push(this.st.panel);
const diffs=[];for(let i=0;i<3;i++)if(this.st.panel[i]!==p[i])diffs.push(i);
for(const pos of diffs)s.posChanges[pos][p[pos]]=(s.posChanges[pos][p[pos]]||0)+1;
if(this.st.jodi&&jodi&&jodi!=='--'){const lb=C.berij(this.st.jodi),nb=C.berij(jodi);if(lb!=null&&nb!=null)this.u(s.berijTrans,String(lb),String(nb))}
}
if(dow>=0)s.dowP[dow].push(p);
if(s.recent.length>=2){const l=s.recent.slice(-2).map(x=>x.openPanel);this.u(s.chain2,l.join('|'),p)}
if(s.recent.length>=3){const l=s.recent.slice(-3).map(x=>x.openPanel);this.u(s.chain3,l.join('|'),p)}
s.freq.panel[p]=(s.freq.panel[p]||0)+1;if(ank!=null)s.freq.ank[ank]=(s.freq.ank[ank]||0)+1;if(jodi&&jodi!=='--')s.freq.jodi[jodi]=(s.freq.jodi[jodi]||0)+1;if(fam)s.freq.fam[fam]=(s.freq.fam[fam]||0)+1;
s.recent.push({date:r.date,openPanel:p,jodi,closePanel:c});if(s.recent.length>500)s.recent.shift();
this.st={panel:p,ank,jodi,fam,cp,date:r.date,closeAnk:c?C.ank(c):null,closePanel:c,sangam:sg,half:hf};
}
votes(lineSigs){
const s=this.s,sp=this.st.panel,sa=this.st.ank,sf=this.st.fam,sj=this.st.jodi,scp=this.st.cp;
const V={};const t1=m=>{const e=Object.entries(m).sort((a,b)=>b[1]-a[1]);return e.length?e[0][0]:null};
V.PANEL={openPanel:t1(s.panelTrans[sp]||{})};
const at=t1(s.ankTrans[String(sa)]||{});
if(at!==null){const cands=A2P[+at]||[];if(cands.length){const pick=sf?cands.find(x=>C.fam(x)===sf):null;V.ANK={openPanel:pick||cands[0]}}}
const ft=t1(s.famTrans[sf]||{});
if(ft){const fams=CFG.panelFamilies[ft]||[];if(fams.length)V.FAMILY={openPanel:fams[0]}}
if(s.recent.length>=2){const l=s.recent.slice(-2).map(x=>x.openPanel);V.CHAIN2={openPanel:t1(s.chain2[l.join('|')]||{})}}
if(s.recent.length>=3){const l=s.recent.slice(-3).map(x=>x.openPanel);V.CHAIN3={openPanel:t1(s.chain3[l.join('|')]||{})}}
const dw=C.dow(this.st.date);
if(dw>=0&&s.dowP[dw].length>0){const f={};for(const p of s.dowP[dw])f[p]=(f[p]||0)+1;V.DOW={openPanel:t1(f)}}
if(sp){const tr={FWD_1:[...sp].map(d=>(+d+1)%10).join(''),BWD_1:[...sp].map(d=>(+d+9)%10).join(''),CUT:[...sp].map(d=>(+d+5)%10).join('')},agg={};for(const tp of Object.keys(tr)){const nx=s.rotTrans[tp]||{};for(const[n,c]of Object.entries(nx))agg[n]=(agg[n]||0)+c}V.ROT={openPanel:t1(agg)}}
if(sp){const cut=C.cut(sp);V.CUT={openPanel:t1(s.cutTrans[cut]||{})}}
if(scp){const agg={};for(const lc of scp){const cT=s.cpTrans[lc]||{};for(const[nc,c]of Object.entries(cT))agg[nc]=(agg[nc]||0)+c}const e=Object.entries(agg).sort((a,b)=>b[1]-a[1]);for(const[nc]of e){const cd=ALL.filter(p=>C.cp(p).includes(nc));if(cd.length){V.CP={openPanel:cd[0],cp:nc};break}}}
if(sj&&sj!=='--'){const e=Object.entries(s.jodiTrans[sj]||{}).sort((a,b)=>b[1]-a[1]);if(e.length){const nj=e[0][0];const ps=A2P[+nj[0]]||[];if(ps.length)V.JODI={openPanel:ps[0],jodi:nj}}}
const r28=s.recent.slice(-28),rF={};for(const r of r28)if(r.openPanel)rF[r.openPanel]=(rF[r.openPanel]||0)+1;
V.RECENT={openPanel:t1(rF)};
if(this.st.sangam)V.AFTER_SANGAM={openPanel:t1(s.afterSangam.panels||{})};
if(this.st.half)V.AFTER_HALF={openPanel:t1(s.afterHalfSangam.panels||{})};
V.FREQ_PANEL={openPanel:t1(s.freq.panel)};
const faT=Object.values(s.freq.ank).reduce((a,b)=>a+b,0);
if(faT>0){let b1=null,bc=0;for(const[ak,c]of Object.entries(s.freq.ank))if(c>bc){bc=c;b1=ak}if(b1!==null){const ps=A2P[+b1]||[];if(ps.length)V.FREQ_ANK={openPanel:ps[0]}}}
const fjT=Object.values(s.freq.jodi).reduce((a,b)=>a+b,0);
if(fjT>0){let b1=null,bc=0;for(const[nj,c]of Object.entries(s.freq.jodi))if(c>bc){bc=c;b1=nj}if(b1!==null){const ps=A2P[+b1[0]]||[];if(ps.length)V.FREQ_JODI={openPanel:ps[0]}}}
const ffT=Object.values(s.freq.fam).reduce((a,b)=>a+b,0);
if(ffT>0){let b1=null,bc=0;for(const[nf,c]of Object.entries(s.freq.fam))if(c>bc){bc=c;b1=nf}if(b1!==null){const ps=CFG.panelFamilies[b1]||[];if(ps.length)V.FREQ_FAM={openPanel:ps[0]}}}
if(sp){const pcp=sp.split('').map((d,i)=>{const m=s.posChanges[i]||{},top=Object.entries(m).sort((a,b)=>b[1]-a[1])[0];return top?top[0]:d}).join('');if(C.ok(pcp))V.POS_CHANGE={openPanel:pcp}}
if(s.backwardLog[sp]){const bl=s.backwardLog[sp],bm={};for(const p of bl)bm[p]=(bm[p]||0)+1;V.BACKWARD={openPanel:t1(bm)}}
if(s.forwardLog[sp]){const fl=s.forwardLog[sp],fm={};for(const p of fl)fm[p]=(fm[p]||0)+1;V.FORWARD_LOG={openPanel:t1(fm)}}
if(sj&&sj!=='--'){const lb=C.berij(sj);if(lb!=null&&s.berijTrans[String(lb)]){const bT=s.berijTrans[String(lb)];let b1=null,bc=0;for(const[nb,c]of Object.entries(bT))if(c>bc){bc=c;b1=nb}if(b1!==null){const ps=A2P[+b1]||[];if(ps.length)V.BERIJ={openPanel:ps[0]}}}}
if(s.recent.length>=5){const md=s.recent.slice(-5).map(x=>x.openPanel),mdF={};for(const p of md)if(p)mdF[p]=(mdF[p]||0)+1;V.MULTI_DAY={openPanel:t1(mdF)}}
if(s.recent.length>=15){const seen=new Set(s.recent.slice(-15).map(x=>x.openPanel)),popT=Object.values(s.freq.panel).reduce((a,b)=>a+b,0);if(popT>0){let b1=null,bc=0;for(const[p,c]of Object.entries(s.freq.panel))if(!seen.has(p)&&c>bc){bc=c;b1=p}if(b1)V.IMAGINE={openPanel:b1}}}
if(lineSigs)for(const li of lineSigs){
if(li.field==='openPanel'&&li.targetValue&&!V.LINE_PANEL)V.LINE_PANEL={openPanel:li.targetValue,lineType:li.type};
else if(li.field==='openAnk'&&li.targetValue!==undefined&&!V.LINE_ANK){for(const p of(A2P[li.targetValue]||[])){V.LINE_ANK={openPanel:p,lineType:li.type};break}}
else if(li.field==='family'&&li.targetValue&&!V.LINE_FAM){for(const p of(CFG.panelFamilies[li.targetValue]||[])){V.LINE_FAM={openPanel:p,lineType:li.type};break}}
}
for(const sig of SIGS){const v=V[sig];if(!v||!v.openPanel)continue;const op=v.openPanel;v.openAnk=C.ank(op);v.family=C.fam(op);if(!v.closePanel)v.closePanel=op;if(!v.closeAnk)v.closeAnk=C.ank(op);v.jodi=v.jodi||(sj&&sj!=='--'?sj:null);v.cp=v.cp||C.cp(op)[0]||null}
return V;
}
signalWeight(sig,metric){
const sh=this.sigHit[sig]&&this.sigHit[sig][metric];
if(!sh||sh.t<15)return 1;
const rate=sh.h/sh.t;
const rand=(metric==='openAnk'||metric==='closeAnk')?0.1:(metric==='jodi'?0.01:(metric==='openCP'||metric==='closeCP'?0.067:1/220));
return Math.max(0.2,Math.min(3,rate/rand));
}
dowMult(metric){
const d=C.dow(this.st.date);if(d<0)return 1;
const row=this.dowLine[d];if(!row)return 1;
let h=0,t=0;for(const lt of LINETYPES){if(row[lt]){h+=row[lt].h;t+=row[lt].t}}
if(t<20)return 1;
const rate=h/t;const rand=metric==='openAnk'?0.1:(metric==='jodi'?0.01:1/220);
return Math.max(0.5,Math.min(2,rate/rand));
}
consMult(){if(this.cons.st<=-3)return 0.75;if(this.cons.st<=-1)return 0.9;if(this.cons.st>=2)return 1.1;return 1.0}
riskLevel(){const r=this.cons.r.slice(-10);if(!r.length)return'MED';const mr=r.filter(x=>x===0).length/r.length;if(this.cons.st<=-3||mr>0.7)return'HIGH';if(this.cons.st>=2||mr<0.3)return'LOW';return'MED'}
fiftyRate(){const rec=this.s.recent.slice(-30);if(rec.length<10)return 0;let cnt=0,str=0;for(const r of rec){if(r.closePanel){cnt++;if(r.openPanel&&r.closePanel)str++}}return cnt>0?str/cnt:0}
seqMultiplier(metric){const last3=this.outcomeHist.slice(-3);if(last3.length<3)return 1;const key=last3.map(x=>x?1:0).join('');const s=this.seq[key+'_'+metric];if(!s||s.t<15)return 1;const rate=s.h/s.t;const rand=metric==='openAnk'?0.1:(metric==='jodi'?0.01:1/220);return Math.max(0.5,Math.min(1.8,rate/rand))}
confidenceMultiplier(sigCount){const bucket=Math.min(sigCount,15);const b=this.calib[bucket];if(!b||b.t<30)return 1;const rate=b.h/b.t;return Math.max(0.7,Math.min(1.5,rate/(1/220)))}
buildSet(V){
const out={};
for(const metric of METRICS){
const agg=new Map();
for(const[sig,v]of Object.entries(V)){
if(!v)continue;
let pv=null;
if(metric==='openCP')pv=v.cp||null;
else if(metric==='closeCP')pv=v.closePanel?C.cp(v.closePanel)[0]:null;
else pv=v[metric];
if(pv==null||pv==='---'||pv==='--'||pv==='—')continue;
if(!agg.has(pv))agg.set(pv,{value:pv,score:0,sigs:new Set()});
const e=agg.get(pv);
const w=this.signalWeight(sig,metric);
const pl=this.pat.lift(sig,metric,pv);
e.score+=w*pl;e.sigs.add(sig);
}
let arr=[...agg.values()].sort((a,b)=>b.score-a.score);
if((metric==='openPanel'||metric==='closePanel')&&arr.length>1){const sp=this.st.panel;const filt=arr.filter(x=>x.value!==sp);if(filt.length>0)arr=filt}
if(arr.length>1&&metric==='openPanel'){const f1=C.fam(arr[0].value);const alt=arr.slice(1).find(x=>C.fam(x.value)!==f1);if(alt){const idx=arr.indexOf(alt);if(idx>1){arr.splice(idx,1);arr.splice(1,0,alt)}}}
if(arr.length>1&&metric==='jodi'){const d1=String(arr[0].value)[0];const alt=arr.slice(1).find(x=>String(x.value)[0]!==d1);if(alt){const idx=arr.indexOf(alt);if(idx>1){arr.splice(idx,1);arr.splice(1,0,alt)}}}
out[metric]=arr.slice(0,2).map(x=>({value:x.value,score:+x.score.toFixed(2),sigs:[...x.sigs]}));
while(out[metric].length<2){const first=out[metric][0];if(first)out[metric].push({value:first.value,score:first.score*0.5,sigs:first.sigs.slice(0,3)});else out[metric].push({value:'—',score:0,sigs:[]})}
}
return out;
}
imagine(set,V){
const topSigScore=set.openPanel[0]?set.openPanel[0].score:0;
if(topSigScore>=5)return set;
const imagines=new Set();
if(set.openPanel[0]&&set.openPanel[0].value!=='—'){
const top=set.openPanel[0].value;
for(const perm of this.permutations(top)){if(perm!==top&&C.ok(perm))imagines.add(perm)}
const fam=C.fam(top);if(fam)for(const sib of(CFG.panelFamilies[fam]||[]))if(sib!==top)imagines.add(sib);
const cut=C.cut(top);if(cut&&C.ok(cut))imagines.add(cut);
}
const imaginesArr=[...imagines].filter(p=>!set.openPanel.some(x=>x.value===p)).slice(0,3);
if(imaginesArr.length>0){const first=imaginesArr[0];set.openPanel[1]={value:first,score:set.openPanel[0].score*0.7,sigs:['IMAGINE']}}
return set;
}
permutations(p){if(!p||p.length!==3)return[];const a=p.split('');return[...new Set([a[0]+a[1]+a[2],a[0]+a[2]+a[1],a[1]+a[0]+a[2],a[1]+a[2]+a[0],a[2]+a[0]+a[1],a[2]+a[1]+a[0]])]}
scoreMetricConfidence(metric,set){
const top=set[metric]&&set[metric][0]?set[metric][0]:null;
if(!top||top.value==='—')return{score:0,level:'NO_PRED'};
const sigCount=top.sigs.length;
const raw=top.score;
const base=Math.min(100,raw*3+sigCount*4);
const calib=this.confidenceMultiplier(sigCount);
const dow=this.dowMult(metric);
const cons=this.consMult();
const seq=this.seqMultiplier(metric);
const final=Math.min(100,base*calib*dow*cons*seq);
let level='NO_PRED';
if(final>=60)level='HIGH';else if(final>=35)level='MED';else if(final>=15)level='LOW';
return{score:Math.round(final*10)/10,level};
}
}
module.exports={Brain};
