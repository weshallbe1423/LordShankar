const fs=require('fs');
const p='lord-shiva-v25.2-complete.js';
let c=fs.readFileSync(p,'utf8');
let ok=true;
function rep(a,b,label){if(!c.includes(a)){console.error('MISS: '+label);ok=false;return}c=c.replace(a,b);console.log('OK: '+label)}

rep(
"if((l.type==='SLIDING_PANEL'||l.type==='CALENDAR_GAP'||l.type==='ONE_DROP')&&l.source===lp)trig=true;",
"if((l.type==='SLIDING_PANEL'||l.type==='ONE_DROP')&&l.source===lp)trig=true;",
"A: CALENDAR_GAP no longer fires (self-repeat bias)"
);

rep(
"if(scp){const agg={};for(const lc of scp){const cT=s.cpTrans[lc]||{};for(const[nc,c]of Object.entries(cT))agg[nc]=(agg[nc]||0)+c}const e=Object.entries(agg).sort((a,b)=>b[1]-a[1]);for(const[nc]of e){const cd=ALL.filter(p=>C.cp(p).includes(nc));if(cd.length){pv.CP=cd[0];break}}}",
"if(scp){const agg={};for(const lc of scp){const cT=s.cpTrans[lc]||{};for(const[nc,c]of Object.entries(cT))agg[nc]=(agg[nc]||0)+c}const e=Object.entries(agg).sort((a,b)=>b[1]-a[1]);if(e.length)pv.CP=e[0][0]}",
"B: CP signal = CP pair directly (not panel)"
);

rep(
"if(panel){V_sig.openAnk=C.ank(panel);V_sig.family=C.fam(panel);V_sig.cp=C.cp(panel)[0]||null}else{V_sig.openAnk=null;V_sig.family=null;V_sig.cp=null}",
"if(panel){V_sig.openAnk=C.ank(panel);V_sig.family=C.fam(panel);V_sig.cp=(sig==='CP'&&pv.CP)?pv.CP:(C.cp(panel)[0]||null)}else{V_sig.openAnk=null;V_sig.family=null;V_sig.cp=(sig==='CP'&&pv.CP)?pv.CP:null}",
"C: CP signal uses CP pair; others use first CP of panel"
);

rep(
"const aTop=t1(s.ankTrans[String(sa)]||{});if(aTop!==null)for(const p of(A2P[+aTop]||[])){pv.ANK=p;break}",
"const aTop=t1(s.ankTrans[String(sa)]||{});if(aTop!==null){const cands=A2P[+aTop]||[];let pick=cands[0]||null;if(pick&&sf){const fm=cands.find(x=>C.fam(x)===sf);if(fm)pick=fm}if(pick)pv.ANK=pick}",
"D: ANK prefers family-matched panel"
);

rep(
"let arr=[...agg.values()].sort((a,b)=>b.score-a.score);",
"let arr=[...agg.values()].sort((a,b)=>b.score-a.score);if((metric==='openPanel'||metric==='closePanel')&&arr.length>1){const filt=arr.filter(x=>x.value!==this.st.panel);if(filt.length>0)arr=filt}",
"E: anti-sp filter for openPanel/closePanel"
);

rep(
"const actual={openPanel:C.sp(tg.openPanel),closePanel:C.sp(tg.closePanel),openAnk:C.ank(C.sp(tg.openPanel)),closeAnk:C.ank(C.sp(tg.closePanel)),jodi:tg.jodi,family:C.fam(C.sp(tg.openPanel)),cp:C.cp(C.sp(tg.openPanel))[0]||null};",
"const actualPanel=C.sp(tg.openPanel);const actual={openPanel:actualPanel,closePanel:C.sp(tg.closePanel),openAnk:C.ank(actualPanel),closeAnk:C.ank(C.sp(tg.closePanel)),jodi:tg.jodi,family:C.fam(actualPanel),cpSet:C.cp(actualPanel)};",
"F: actual object carries full cpSet (3 pairs)"
);

rep(
"const actualVal=actual[metric];if(actualVal===null||actualVal===undefined||actualVal==='---'||actualVal==='--'){hits[metric]=null;continue}const predVals=pred[metric]||[];hits[metric]=predVals.includes(actualVal);",
"let actualVal=actual[metric];if(metric==='cp'){const predVals=pred.cp||[];hits.cp=Array.isArray(actual.cpSet)&&actual.cpSet.length>0&&predVals.some(p=>actual.cpSet.includes(p))}else{if(actualVal===null||actualVal===undefined||actualVal==='---'||actualVal==='--'){hits[metric]=null;continue}const predVals=pred[metric]||[];hits[metric]=predVals.includes(actualVal)}",
"G: CP hit = overlap with actual cpSet (was exact-first-CP)"
);

rep(
"for(const sig of SIGS){const sv=pred._votes[sig][metric];if(sv===null||sv===undefined)continue;const l=this.learn[metric][sig];l.t++;if(sv===actualVal)l.h++}",
"for(const sig of SIGS){const sv=pred._votes[sig][metric];if(sv===null||sv===undefined)continue;const l=this.learn[metric][sig];l.t++;if(metric==='cp'){if(Array.isArray(actual.cpSet)&&actual.cpSet.includes(sv))l.h++}else if(sv===actualVal)l.h++}",
"H: per-signal CP learning uses overlap"
);

if(!ok){console.error('PATCH FAILED — no changes applied');process.exit(1)}
fs.writeFileSync(p,c);
console.log('\n=== v25.2 PATCHED SUCCESSFULLY ===');
