/**
 * lord-shiva-v25.1-learned.js — Deep Learning Edition
 * Reads: config.json + historical-html/ (READ-ONLY)
 * Writes: output-v25.1/ only
 * Full walk-forward training → trained brain predicts future.
 */
const fs=require('fs'),path=require('path'),cheerio=require('cheerio');
const ROOT=__dirname,OUT=path.join(ROOT,'output-v25.1');if(!fs.existsSync(OUT))fs.mkdirSync(OUT,{recursive:true});
const CFG=JSON.parse(fs.readFileSync(path.join(ROOT,'config.json'),'utf8').replace(/^\uFEFF/,''));
const P2F={};for(const[f,l]of Object.entries(CFG.panelFamilies))for(const p of l)P2F[p]=f;
const J2F={};for(const[f,l]of Object.entries(CFG.jodiFamilies))for(const j of l)J2F[j]=f;
const A2P={};for(const[a,l]of Object.entries(CFG.ankTable))A2P[parseInt(a,10)]=l.slice();
const ALL=Object.keys(P2F).sort();
const MKTS=['SRIDEVI','TIME BAZAR','MUMBAI MORNING','RAJDHANI DAY','MILAN DAY','KALYAN','SRIDEVI NIGHT','MILAN NIGHT','RAJDHANI NIGHT','MAIN BAZAR'];
const DW=CFG.defaultWeights,MCW=CFG.marketWeights,JTC=CFG.jumpTestConfig;
const SIGS=['PANEL','ANK','FAMILY','CHAIN2','CHAIN3','DOW','ROT','CUT','CP','JODI','RECENT','AFTER_SANGAM','AFTER_HALF','FREQ_PANEL','FREQ_ANK','FREQ_JODI','FREQ_FAM','POS_CHANGE','BACKWARD','FORWARD_LOG','BERIJ','FARAK','MULTI_DAY','IMAGINE','CROSS_MARKET','LINE_PANEL','LINE_ANK','LINE_FAM'];
const BW={PANEL:(DW.position||1)*100,ANK:(DW.ank||.6)*80,FAMILY:(DW.family||.3)*80,CHAIN2:(DW.markov||.9)*150,CHAIN3:(DW.ngram||.8)*200,DOW:(DW.dowPosition||1.4)*50,ROT:(DW.rotation||.7)*50,CUT:(DW.cutBias||1.5)*30,CP:(DW.markov||.9)*40,JODI:(DW.panelToJodi||1.1)*40,RECENT:(DW.rollingDecay||1)*30,AFTER_SANGAM:(DW.sangam||.5)*100,AFTER_HALF:(DW.halfSangam||.4)*40,FORWARD_LOG:(DW.markov||.9)*40,FREQ_PANEL:20,FREQ_ANK:10,FREQ_JODI:10,FREQ_FAM:10,POS_CHANGE:15,BERIJ:(DW.bayesian||1.5)*5,FARAK:(DW.bayesian||1.5)*5,BACKWARD:25,MULTI_DAY:(DW.multiDay||1.3)*20,IMAGINE:(DW.imagine||1.2)*20,LINE_PANEL:(DW.lines||2.5)*15,LINE_ANK:(DW.lines||2.5)*6,LINE_FAM:(DW.lines||2.5)*5,CROSS_MARKET:30};
function getW(m){const W={...BW};const mw=MCW[m];if(mw){if(mw.position)W.PANEL*=mw.position;if(mw.markov){W.CHAIN2*=mw.markov;W.CP*=mw.markov;W.FORWARD_LOG*=mw.markov;W.BERIJ*=mw.markov;W.FARAK*=mw.markov}if(mw.ngram)W.CHAIN3*=mw.ngram;if(mw.lines){W.LINE_PANEL*=mw.lines/2.5;W.LINE_ANK*=mw.lines/2.5;W.LINE_FAM*=mw.lines/2.5}if(mw.sangam)W.AFTER_SANGAM*=mw.sangam;if(mw.multiDay)W.MULTI_DAY*=mw.multiDay}return W}
const C={sp(p){if(!p||!/^\d{3}$/.test(String(p)))return null;return String(p).split('').map(d=>+d).sort((a,b)=>a-b).join('')},ok(p){const s=this.sp(p);return s!==null&&P2F[s]!==undefined},ank(p){const s=this.sp(p);if(!s)return null;return(+s[0]+ +s[1]+ +s[2])%10},fam(p){const s=this.sp(p);return s?(P2F[s]||null):null},jfam(j){return(!j||j.length!==2)?null:(J2F[j]||null)},berij(j){return(!j||j.length!==2)?null:(+j[0]+ +j[1])%10},farak(j){if(!j||j.length!==2)return null;const o=+j[0],c=+j[1];return c<o?(c+10)-o:c-o},cp(p){const s=this.sp(p);if(!s)return[];return[...new Set([s.slice(0,2),s.slice(1),s[0]+s[2]])]},cut(p){const s=this.sp(p);if(!s)return null;return[...s].map(d=>(+d+5)%10).join('')},rot(a,b){const sa=String(a),sb=String(b);if(sa===sb)return'SAME';if([...sa].map(d=>(+d+1)%10).join('')===sb)return'FWD_1';if([...sa].map(d=>(+d+9)%10).join('')===sb)return'BWD_1';if([...sa].map(d=>(+d+5)%10).join('')===sb)return'CUT';return'DIFF'},dow(ds){const[d,m,y]=ds.split('/').map(x=>+x);return new Date(y,m-1,d).getDay()},add(ds,n){const[d,m,y]=ds.split('/').map(x=>+x);const dt=new Date(y,m-1,d+n);return String(dt.getDate()).padStart(2,'0')+'/'+String(dt.getMonth()+1).padStart(2,'0')+'/'+dt.getFullYear()},ms(ds){const[d,m,y]=ds.split('/').map(x=>+x);return new Date(y,m-1,d).getTime()},tr(){return{IDENTITY:v=>v,CUT:v=>[...v].map(d=>(+d+5)%10).join(''),FWD_1:v=>[...v].map(d=>(+d+1)%10).join(''),BWD_1:v=>[...v].map(d=>(+d+9)%10).join(''),ROT_L:v=>v.slice(1)+v[0],ROT_R:v=>v.slice(-1)+v.slice(0,-1),SWAP_12:v=>v[1]+v[0]+v[2],SWAP_23:v=>v[0]+v[2]+v[1],SWAP_13:v=>v[2]+v[1]+v[0],FWD_2:v=>[...v].map(d=>(+d+2)%10).join(''),BWD_2:v=>[...v].map(d=>(+d+8)%10).join('')}}};
class Cons{constructor(){this.w=0;this.l=0;this.st=0;this.r=[]}rec(h){this.r.push(h?1:0);if(this.r.length>100)this.r.shift();if(h){this.w++;this.st=this.st<0?1:this.st+1}else{this.l++;this.st=this.st>0?-1:this.st-1}}get state(){const t=this.w+this.l,r=this.r.length?this.r.reduce((a,b)=>a+b,0)/this.r.length:0;return{wins:this.w,losses:this.l,rate:t?(this.w/t*100).toFixed(1):0,recent:(r*100).toFixed(1),streak:this.st,risk:this.st<=-3?'HIGH':(this.st>=2?'LOW':'MED')}}}
class Profit{constructor(){this.t=0;this.w=0;this.n=0}bet(h){this.t++;if(h){this.w++;this.n+=9}else this.n-=1}get state(){return{trades:this.t,wins:this.w,net:this.n,ev:this.t?(this.n/this.t).toFixed(2):0,roi:this.t?(this.n/this.t*100).toFixed(1):0}}}
class LE{constructor(){this.lines=[];this.pc={}}pk(l){return l.type+'|g'+l.gap+'|'+l.source+'|'+l.targetValue}al(l){this.lines.push(l);const k=this.pk(l);this.pc[k]=(this.pc[k]||0)+1}build(h){const f=h.map(r=>{const p=C.sp(r.openPanel);if(!p)return null;const c=r.closePanel&&C.ok(r.closePanel)?C.sp(r.closePanel):null;return{p,c,ank:C.ank(p),fam:C.fam(p),jodi:r.jodi,date:r.date}}).filter(x=>x);const T=C.tr();
for(const gap of[1,2,3,5,7,14,21])for(let i=0;i+gap<f.length;i++){const a=f[i],b=f[i+gap];if(a.p===b.p)this.al({type:'SLIDING_PANEL',gap,source:a.p,targetValue:b.p,field:'openPanel'});if(a.ank===b.ank)this.al({type:'SLIDING_ANK',gap,source:a.ank,targetValue:b.ank,field:'openAnk'});if(a.fam&&a.fam===b.fam)this.al({type:'SLIDING_FAMILY',gap,source:a.fam,targetValue:b.fam,field:'family'});if(a.jodi&&a.jodi===b.jodi&&a.jodi!=='--')this.al({type:'SLIDING_JODI',gap,source:a.jodi,targetValue:b.jodi,field:'jodi'});for(const[tn,tf]of Object.entries(T)){if(tn==='IDENTITY')continue;const tr=tf(a.p);if(tr===b.p)this.al({type:'JUMP_'+tn,gap,source:a.p,targetValue:b.p,transform:tn,field:'openPanel'})}}
for(let i=0;i+1<f.length;i++){const a=f[i],b=f[i+1];if([...a.p].filter((d,k)=>d!==b.p[k]).length===1)this.al({type:'ONE_DROP',gap:1,source:a.p,targetValue:b.p,field:'openPanel'})}
for(const gd of[3,5,7,14,21])for(let i=0;i<f.length;i++){const tgt=C.add(f[i].date,gd);for(let j=i+1;j<f.length;j++){if(f[j].date===tgt){if(f[i].p===f[j].p)this.al({type:'CALENDAR_GAP',gap:gd,source:f[i].p,targetValue:f[j].p,field:'openPanel'});break}if(C.ms(f[j].date)>C.ms(tgt))break}}}
predict(h){if(h.length<2)return[];const last=h[h.length-1],lp=C.sp(last.openPanel);if(!lp)return[];const la=C.ank(lp),lf=C.fam(lp),T=C.tr(),out=[];
for(const l of this.lines){if(l.gap!==1)continue;let trig=false;if(l.type==='SLIDING_PANEL'&&l.source===lp)trig=true;else if(l.type==='SLIDING_ANK'&&l.source===la)trig=true;else if(l.type==='SLIDING_FAMILY'&&l.source===lf)trig=true;else if(l.type==='SLIDING_JODI'&&l.source===last.jodi)trig=true;else if(l.type==='ONE_DROP'&&l.source===lp)trig=true;else if(l.type.startsWith('JUMP_')&&l.transform){const tf=T[l.transform];if(tf&&l.targetValue===tf(lp))trig=true}
if(trig){const cnt=this.pc[this.pk(l)]||1;out.push({...l,confidence:Math.min(cnt/10,1)})}}return out}}
class Brain{constructor(){this.s=this.blank();this.st=this.bs();this.cons=new Cons();this.profit=new Profit();this.learn={};for(const s of SIGS)this.learn[s]={hits:0,total:0};this.lastTops={}}
blank(){return{panelTrans:{},ankTrans:{},famTrans:{},jodiTrans:{},cpTrans:{},cutTrans:{},rotTrans:{},jodiFamTrans:{},berijTrans:{},farakTrans:{},chain2:{},chain3:{},dowP:[[],[],[],[],[],[],[]],freq:{panel:{},ank:{},jodi:{},fam:{}},sangamCount:0,halfSangamCount:0,afterSangam:{panels:{}},afterHalfSangam:{panels:{}},posChanges:[{},{},{}],forwardLog:{},backwardLog:{},popularPanel:{},recent:[]}}
bs(){return{panel:null,ank:null,jodi:null,fam:null,cp:null,date:null,sangam:false,half:false,closeAnk:null,closePanel:null}}
u(m,k,v){if(k==null||v==null)return;if(!m[k])m[k]={};m[k][v]=(m[k][v]||0)+1}
add(r){const s=this.s,p=C.sp(r.openPanel);if(!p)return;const c=r.closePanel&&C.ok(r.closePanel)?C.sp(r.closePanel):null;const ank=C.ank(p),fam=C.fam(p),cp=C.cp(p),cut=C.cut(p),jodi=r.jodi,dow=C.dow(r.date);const sg=c&&p===c,hf=c&&fam===C.fam(c)&&p!==c;if(sg)s.sangamCount++;if(hf)s.halfSangamCount++;
if(this.st.panel){this.u(s.panelTrans,this.st.panel,p);this.u(s.ankTrans,String(this.st.ank),String(ank));if(this.st.fam&&fam)this.u(s.famTrans,this.st.fam,fam);if(this.st.jodi&&jodi&&jodi!=='--')this.u(s.jodiTrans,this.st.jodi,jodi);if(cut)this.u(s.cutTrans,cut,p);if(this.st.cp)for(const lc of this.st.cp)for(const nc of cp)this.u(s.cpTrans,lc,nc);this.u(s.rotTrans,C.rot(this.st.panel,p),p);
if(this.st.jodi&&jodi&&jodi!=='--'){const ljf=C.jfam(this.st.jodi),njf=C.jfam(jodi);if(ljf&&njf)this.u(s.jodiFamTrans,ljf,njf);const lb=C.berij(this.st.jodi),nb=C.berij(jodi);if(lb!=null&&nb!=null)this.u(s.berijTrans,String(lb),String(nb));const lf=C.farak(this.st.jodi),nf=C.farak(jodi);if(lf!=null&&nf!=null)this.u(s.farakTrans,String(lf),String(nf))}
if(this.st.sangam)this.u(s.afterSangam.panels,p,1);if(this.st.half)this.u(s.afterHalfSangam.panels,p,1);
if(!s.forwardLog[this.st.panel])s.forwardLog[this.st.panel]=[];s.forwardLog[this.st.panel].push(p);if(!s.backwardLog[p])s.backwardLog[p]=[];s.backwardLog[p].push(this.st.panel);
const diffs=[];for(let i=0;i<3;i++)if(this.st.panel[i]!==p[i])diffs.push(i);for(const pos of diffs)s.posChanges[pos][p[pos]]=(s.posChanges[pos][p[pos]]||0)+1}
if(dow>=0)s.dowP[dow].push(p);
if(s.recent.length>=2){const l=s.recent.slice(-2).map(x=>x.openPanel);this.u(s.chain2,l.join('|'),p)}
if(s.recent.length>=3){const l=s.recent.slice(-3).map(x=>x.openPanel);this.u(s.chain3,l.join('|'),p)}
s.freq.panel[p]=(s.freq.panel[p]||0)+1;if(ank!=null)s.freq.ank[ank]=(s.freq.ank[ank]||0)+1;if(jodi&&jodi!=='--')s.freq.jodi[jodi]=(s.freq.jodi[jodi]||0)+1;if(fam)s.freq.fam[fam]=(s.freq.fam[fam]||0)+1;
s.popularPanel[p]=(s.popularPanel[p]||0)+1;if(Object.keys(s.popularPanel).length>50){const c30=s.recent.slice(-30);const np={};for(const r of c30)if(r.openPanel)np[r.openPanel]=(np[r.openPanel]||0)+1;s.popularPanel=np}
s.recent.push({date:r.date,openPanel:p,jodi,closePanel:c});if(s.recent.length>500)s.recent.shift();
this.st={panel:p,ank,jodi,fam,cp,date:r.date,sangam:sg,half:hf,closeAnk:c?C.ank(c):null,closePanel:c}}
rec(h){this.cons.rec(h);this.profit.bet(h)}
strongAnk(a){if(a===null)return false;const s=this.s;let cnt=0;if(s.ankTrans[String(this.st.ank)]&&s.ankTrans[String(this.st.ank)][String(a)]>=2)cnt++;const pT=s.panelTrans[this.st.panel]||{};for(const[pp,c]of Object.entries(pT))if(C.ank(pp)===a&&c>=2)cnt++;const fT=s.famTrans[this.st.fam]||{};for(const[nf,c]of Object.entries(fT))if(c>=2)for(const pp of(CFG.panelFamilies[nf]||[]))if(C.ank(pp)===a)cnt++;return cnt>=3}
fiftyRate(){const rec=this.s.recent.slice(-30);if(rec.length<10)return 0;let cnt=0,str=0;for(const r of rec){if(r.closePanel){cnt++;if(r.openPanel&&r.closePanel)str++}}return cnt>0?str/cnt:0}
jumpTest(){const rec=this.s.recent.slice(-JTC.lookback);if(rec.length<JTC.lookback)return{cutBoost:1,posBoost:1};let cs=0,ps=0;for(let i=1;i<rec.length;i++){const pv=C.sp(rec[i-1].openPanel),cu=C.sp(rec[i].openPanel);if(!pv||!cu)continue;if(C.cut(pv)===cu)cs++;let d=0;for(let k=0;k<3;k++)if(pv[k]!==cu[k])d++;if(d<=1)ps++}return{cutBoost:cs/(rec.length-1)>JTC.cutShiftThreshold?JTC.inverseMultiplier:1,posBoost:ps/(rec.length-1)>JTC.positionalOffsetThreshold?JTC.inverseMultiplier:1}}
collectTops(td){const s=this.s,sp=this.st.panel,sa=this.st.ank,sf=this.st.fam,sj=this.st.jodi,scp=this.st.cp;const tops={};const t1=m=>{const e=Object.entries(m).sort((a,b)=>b[1]-a[1]);return e.length?e[0][0]:null};
tops.PANEL=t1(s.panelTrans[sp]||{});const aT=s.ankTrans[String(sa)]||{},at=t1(aT);if(at!==null){const ps=A2P[+at]||[];if(ps.length)tops.ANK=ps[0]}
const fT=s.famTrans[sf]||{},ft=t1(fT);if(ft!==null){const ps=CFG.panelFamilies[ft]||[];if(ps.length)tops.FAMILY=ps[0]}
if(s.recent.length>=2){const l=s.recent.slice(-2).map(x=>x.openPanel);tops.CHAIN2=t1(s.chain2[l.join('|')]||{})}if(s.recent.length>=3){const l=s.recent.slice(-3).map(x=>x.openPanel);tops.CHAIN3=t1(s.chain3[l.join('|')]||{})}
const dw=C.dow(td);if(dw>=0&&s.dowP[dw].length>0){const f={};for(const p of s.dowP[dw])f[p]=(f[p]||0)+1;tops.DOW=t1(f)}
if(sp){const tr={FWD_1:[...sp].map(d=>(+d+1)%10).join(''),BWD_1:[...sp].map(d=>(+d+9)%10).join(''),CUT:[...sp].map(d=>(+d+5)%10).join('')},agg={};for(const tp of Object.keys(tr)){const nx=s.rotTrans[tp]||{};for(const[n,c]of Object.entries(nx))agg[n]=(agg[n]||0)+c}tops.ROT=t1(agg)}
if(sp){const cut=C.cut(sp);tops.CUT=t1(s.cutTrans[cut]||{})}
if(scp){const agg={};for(const lc of scp){const cT=s.cpTrans[lc]||{};for(const[nc,c]of Object.entries(cT))agg[nc]=(agg[nc]||0)+c}const e=Object.entries(agg).sort((a,b)=>b[1]-a[1]);for(const[nc]of e){const cd=ALL.filter(p=>C.cp(p).includes(nc));if(cd.length){tops.CP=cd[0];break}}}
if(sj&&sj!=='--'){const e=Object.entries(s.jodiTrans[sj]||{}).sort((a,b)=>b[1]-a[1]);if(e.length){const nj=e[0][0],ps=A2P[+nj[0]]||[];if(ps.length)tops.JODI=ps[0]}}
const r28=s.recent.slice(-28),rF={};for(const r of r28)if(r.openPanel)rF[r.openPanel]=(rF[r.openPanel]||0)+1;tops.RECENT=t1(rF);
if(this.st.sangam)tops.AFTER_SANGAM=t1(s.afterSangam.panels||{});if(this.st.half)tops.AFTER_HALF=t1(s.afterHalfSangam.panels||{});
tops.FREQ_PANEL=t1(s.freq.panel);const faT=Object.values(s.freq.ank).reduce((a,b)=>a+b,0);if(faT>0){let b1=null,bc=0;for(const[ak,c]of Object.entries(s.freq.ank))if(c>bc){bc=c;b1=ak}if(b1!==null){const ps=A2P[+b1]||[];if(ps.length)tops.FREQ_ANK=ps[0]}}
const fjT=Object.values(s.freq.jodi).reduce((a,b)=>a+b,0);if(fjT>0){let b1=null,bc=0;for(const[nj,c]of Object.entries(s.freq.jodi))if(c>bc){bc=c;b1=nj}if(b1!==null){const ps=A2P[+b1[0]]||[];if(ps.length)tops.FREQ_JODI=ps[0]}}
const ffT=Object.values(s.freq.fam).reduce((a,b)=>a+b,0);if(ffT>0){let b1=null,bc=0;for(const[nf,c]of Object.entries(s.freq.fam))if(c>bc){bc=c;b1=nf}if(b1!==null){const ps=CFG.panelFamilies[b1]||[];if(ps.length)tops.FREQ_FAM=ps[0]}}
if(sp){const pcp=sp.split('').map((d,i)=>{const m=s.posChanges[i]||{},top=Object.entries(m).sort((a,b)=>b[1]-a[1])[0];return top?top[0]:d}).join('');if(C.ok(pcp))tops.POS_CHANGE=pcp}
if(s.backwardLog[sp]){const bl=s.backwardLog[sp],bm={};for(const p of bl)bm[p]=(bm[p]||0)+1;tops.BACKWARD=t1(bm)}
if(s.forwardLog[sp]){const fl=s.forwardLog[sp],fm={};for(const p of fl)fm[p]=(fm[p]||0)+1;tops.FORWARD_LOG=t1(fm)}
if(sj&&sj!=='--'){const lb=C.berij(sj);if(lb!=null&&s.berijTrans[String(lb)]){const bT=s.berijTrans[String(lb)],t=Object.values(bT).reduce((a,b)=>a+b,0);if(t>0){let b1=null,bc=0;for(const[nb,c]of Object.entries(bT))if(c>bc){bc=c;b1=nb}if(b1!==null){const ps=A2P[+b1]||[];if(ps.length)tops.BERIJ=ps[0]}}}}
if(sj&&sj!=='--'){const lf=C.farak(sj);if(lf!=null&&s.farakTrans[String(lf)]){const fT2=s.farakTrans[String(lf)],t=Object.values(fT2).reduce((a,b)=>a+b,0);if(t>0){let b1=null,bc=0;for(const[nf,c]of Object.entries(fT2))if(c>bc){bc=c;b1=nf}if(b1!==null){for(const p of ALL){const tj=String(C.ank(p)).padStart(2,'0');if(C.farak(tj)===+b1){tops.FARAK=p;break}}}}}}
if(s.recent.length>=5){const md=s.recent.slice(-5).map(x=>x.openPanel),mdF={};for(const p of md)if(p)mdF[p]=(mdF[p]||0)+1;tops.MULTI_DAY=t1(mdF)}
if(s.recent.length>=15){const seen=new Set(s.recent.slice(-15).map(x=>x.openPanel)),popT=Object.values(s.freq.panel).reduce((a,b)=>a+b,0);if(popT>0){let b1=null,bc=0;for(const[p,c]of Object.entries(s.freq.panel))if(!seen.has(p)&&c>bc){bc=c;b1=p}if(b1)tops.IMAGINE=b1}}
return tops}
updateLearning(aO){const aP=C.sp(aO);if(!aP)return;for(const sig of SIGS){const top=this.lastTops[sig];if(!top)continue;const sp2=C.sp(top);if(!sp2)continue;const l=this.learn[sig];l.total++;if(sp2===aP)l.hits++}}
multipliers(){const RANDOM=1/220,out={};for(const sig of SIGS){const l=this.learn[sig];if(l.total<30){out[sig]=1;continue}const lift=(l.hits/l.total)/RANDOM,prior=10,bl=(prior*1.0+l.total*lift)/(prior+l.total);out[sig]=Math.max(.3,Math.min(2.5,.5+.5*bl))}return out}
predictDual(td,ls,W,cb){if(!this.st.panel)return null;const s=this.s,sig=[],mult=this.multipliers(),jt=this.jumpTest();const push=(p,sc,src)=>{const sv=C.sp(p);if(!sv||!C.ok(sv))return;sig.push({panel:sv,score:sc*(mult[src]||1),src})};
const sp=this.st.panel,sa=this.st.ank,sf=this.st.fam,sj=this.st.jodi,scp=this.st.cp;
const pT=s.panelTrans[sp]||{},pTt=Object.values(pT).reduce((a,b)=>a+b,0);if(pTt>0)for(const[n,c]of Object.entries(pT))push(n,(c/pTt)*W.PANEL,'PANEL');
const aT=s.ankTrans[String(sa)]||{},aTt=Object.values(aT).reduce((a,b)=>a+b,0);if(aTt>0)for(const[n,c]of Object.entries(aT)){const ak=+n,st=this.strongAnk(ak)?W.ANK*.5:0;for(const p of(A2P[ak]||[]))push(p,(c/aTt)*W.ANK+st,'ANK')}
const fT=s.famTrans[sf]||{},fTt=Object.values(fT).reduce((a,b)=>a+b,0);if(fTt>0)for(const[n,c]of Object.entries(fT))for(const p of(CFG.panelFamilies[n]||[]))push(p,(c/fTt)*W.FAMILY,'FAMILY');
if(s.recent.length>=2){const l=s.recent.slice(-2).map(x=>x.openPanel),c2=s.chain2[l.join('|')]||{},t=Object.values(c2).reduce((a,b)=>a+b,0);if(t>0)for(const[n,c]of Object.entries(c2))push(n,(c/t)*W.CHAIN2,'CHAIN2')}
if(s.recent.length>=3){const l=s.recent.slice(-3).map(x=>x.openPanel),c3=s.chain3[l.join('|')]||{},t=Object.values(c3).reduce((a,b)=>a+b,0);if(t>0)for(const[n,c]of Object.entries(c3))push(n,(c/t)*W.CHAIN3,'CHAIN3')}
const dw=C.dow(td);if(dw>=0&&s.dowP[dw].length>0){const f={};for(const p of s.dowP[dw])f[p]=(f[p]||0)+1;const t=Object.values(f).reduce((a,b)=>a+b,0);for(const[p,c]of Object.entries(f))push(p,(c/t)*W.DOW,'DOW')}
if(sp){const tr={FWD_1:[...sp].map(d=>(+d+1)%10).join(''),BWD_1:[...sp].map(d=>(+d+9)%10).join(''),CUT:[...sp].map(d=>(+d+5)%10).join('')};for(const tp of Object.keys(tr)){const nx=s.rotTrans[tp]||{},t=Object.values(nx).reduce((a,b)=>a+b,0);if(t>0)for(const[n,c]of Object.entries(nx))push(n,(c/t)*W.ROT,'ROT')}}
if(sp){const cut=C.cut(sp),cn=s.cutTrans[cut]||{},t=Object.values(cn).reduce((a,b)=>a+b,0);if(t>0)for(const[p,c]of Object.entries(cn))push(p,(c/t)*W.CUT*jt.cutBoost,'CUT')}
if(scp)for(const lc of scp){const cT=s.cpTrans[lc]||{},t=Object.values(cT).reduce((a,b)=>a+b,0);if(t>0)for(const[nc,c]of Object.entries(cT))for(const p of ALL)if(C.cp(p).includes(nc))push(p,(c/t)*W.CP,'CP')}
if(sj&&sj!=='--'){const jT=s.jodiTrans[sj]||{},t=Object.values(jT).reduce((a,b)=>a+b,0);if(t>0)for(const[nj,c]of Object.entries(jT))for(const p of(A2P[+nj[0]]||[]))push(p,(c/t)*W.JODI,'JODI')}
const r28=s.recent.slice(-28),rF={},dk=DW.rollingDecay||1;r28.forEach((r,i)=>{if(r.openPanel)rF[r.openPanel]=(rF[r.openPanel]||0)+Math.pow(dk,r28.length-i)});const rT=Object.values(rF).reduce((a,b)=>a+b,0);if(rT>0)for(const[p,c]of Object.entries(rF))push(p,(c/rT)*W.RECENT,'RECENT');
if(this.st.sangam){const aST=s.afterSangam.panels||{},t=Object.values(aST).reduce((a,b)=>a+b,0);if(t>0)for(const[p,c]of Object.entries(aST))push(p,(c/t)*W.AFTER_SANGAM,'AFTER_SANGAM')}
if(this.st.half){const aHT=s.afterHalfSangam.panels||{},t=Object.values(aHT).reduce((a,b)=>a+b,0);if(t>0)for(const[p,c]of Object.entries(aHT))push(p,(c/t)*W.AFTER_HALF,'AFTER_HALF')}
const fpT=Object.values(s.freq.panel).reduce((a,b)=>a+b,0);if(fpT>0)for(const[p,c]of Object.entries(s.freq.panel))push(p,(c/fpT)*W.FREQ_PANEL,'FREQ_PANEL');
const faT=Object.values(s.freq.ank).reduce((a,b)=>a+b,0);if(faT>0)for(const[ak,c]of Object.entries(s.freq.ank))for(const p of(A2P[+ak]||[]))push(p,(c/faT)*W.FREQ_ANK,'FREQ_ANK');
const fjT=Object.values(s.freq.jodi).reduce((a,b)=>a+b,0);if(fjT>0)for(const[nj,c]of Object.entries(s.freq.jodi))for(const p of(A2P[+nj[0]]||[]))push(p,(c/fjT)*W.FREQ_JODI,'FREQ_JODI');
const ffT=Object.values(s.freq.fam).reduce((a,b)=>a+b,0);if(ffT>0)for(const[nf,c]of Object.entries(s.freq.fam))for(const p of(CFG.panelFamilies[nf]||[]))push(p,(c/ffT)*W.FREQ_FAM,'FREQ_FAM');
if(sp){const pcp=sp.split('').map((d,i)=>{const m=s.posChanges[i]||{},top=Object.entries(m).sort((a,b)=>b[1]-a[1])[0];return top?top[0]:d}).join('');if(C.ok(pcp))push(pcp,W.POS_CHANGE*jt.posBoost,'POS_CHANGE')}
if(s.backwardLog[sp]){const bl=s.backwardLog[sp],bm={};for(const p of bl)bm[p]=(bm[p]||0)+1;const bt=bl.length;for(const[p,c]of Object.entries(bm))push(p,(c/bt)*W.BACKWARD,'BACKWARD')}
if(s.forwardLog[sp]){const fl=s.forwardLog[sp],fm={};for(const p of fl)fm[p]=(fm[p]||0)+1;const ft=fl.length;for(const[p,c]of Object.entries(fm))push(p,(c/ft)*W.FORWARD_LOG,'FORWARD_LOG')}
if(sj&&sj!=='--'){const lb=C.berij(sj);if(lb!=null&&s.berijTrans[String(lb)]){const bT=s.berijTrans[String(lb)],t=Object.values(bT).reduce((a,b)=>a+b,0);if(t>0)for(const[nb,c]of Object.entries(bT))for(const p of(A2P[+nb]||[]))push(p,(c/t)*W.BERIJ,'BERIJ')}}
if(sj&&sj!=='--'){const lf=C.farak(sj);if(lf!=null&&s.farakTrans[String(lf)]){const fT2=s.farakTrans[String(lf)],t=Object.values(fT2).reduce((a,b)=>a+b,0);if(t>0)for(const[nf,c]of Object.entries(fT2))for(const p of ALL){const tj=String(C.ank(p)).padStart(2,'0');if(C.farak(tj)===+nf)push(p,(c/t)*W.FARAK,'FARAK')}}}
if(s.recent.length>=5){const md=s.recent.slice(-5).map(x=>x.openPanel),mdF={};for(const p of md)if(p)mdF[p]=(mdF[p]||0)+1;const t=Object.values(mdF).reduce((a,b)=>a+b,0);if(t>0)for(const[p,c]of Object.entries(mdF))push(p,(c/t)*W.MULTI_DAY,'MULTI_DAY')}
if(s.recent.length>=15){const seen=new Set(s.recent.slice(-15).map(x=>x.openPanel)),popT=Object.values(s.freq.panel).reduce((a,b)=>a+b,0);if(popT>0){let b1=null,bc=0;for(const[p,c]of Object.entries(s.freq.panel))if(!seen.has(p)&&c>bc){bc=c;b1=p}if(b1)push(b1,W.IMAGINE,'IMAGINE')}}
if(ls)for(const li of ls){if(li.field==='openPanel'&&li.targetValue)push(li.targetValue,W.LINE_PANEL*li.confidence,'LINE_PANEL');if(li.field==='openAnk'&&li.targetValue!==undefined)for(const p of(A2P[li.targetValue]||[]))push(p,W.LINE_ANK*li.confidence,'LINE_ANK');if(li.field==='family'&&li.targetValue)for(const p of(CFG.panelFamilies[li.targetValue]||[]))push(p,W.LINE_FAM*li.confidence,'LINE_FAM')}
if(cb)for(const[p,w]of Object.entries(cb))push(p,w,'CROSS_MARKET');
const bp=new Map();for(const ss of sig){if(!bp.has(ss.panel))bp.set(ss.panel,{panel:ss.panel,score:0,srcs:new Set()});const e=bp.get(ss.panel);e.score+=ss.score;e.srcs.add(ss.src)}
let arr=[...bp.values()].sort((a,b)=>{if(Math.abs(b.score-a.score)>5)return b.score-a.score;return b.srcs.size-a.srcs.size});
const filt=arr.filter(x=>x.panel!==sp);if(filt.length>0)arr=filt;
if(arr.length>0){const top=arr[0],tp=s.popularPanel[top.panel]||0;if(tp>=3){top.score*=.7}arr.sort((a,b)=>b.score-a.score)}
// Open panels: top 2
const openPanels=arr.slice(0,2).map(a=>a.panel);while(openPanels.length<2)openPanels.push(openPanels[0]||'---');
// Close panels: cpTrans-based 2
const closePanels=this.pCloseDual(s.recent,s.cpTrans,openPanels[0]);while(closePanels.length<2)closePanels.push(closePanels[0]||'---');
// Open anks: from ankTrans top 2
const openAnks=[];const aS=Object.entries(s.ankTrans[String(sa)]||{}).sort((a,b)=>b[1]-a[1]);for(const[ak]of aS){const a=+ak;if(!openAnks.includes(a))openAnks.push(a);if(openAnks.length>=2)break}
if(openAnks.length<2)for(const p of openPanels){const a=C.ank(p);if(a!==null&&!openAnks.includes(a)){openAnks.push(a);if(openAnks.length>=2)break}}
while(openAnks.length<2)openAnks.push(openAnks[0]!==undefined?openAnks[0]:0);
// Close anks: from close panels
const closeAnks=[];for(const cp of closePanels){const a=C.ank(cp);if(a!==null&&!closeAnks.includes(a)){closeAnks.push(a);if(closeAnks.length>=2)break}}
while(closeAnks.length<2)closeAnks.push(closeAnks[0]!==undefined?closeAnks[0]:0);
// Jodis: strict predAnk=openAnks[0]
const jodis=this.pJodiDual(openAnks[0],sj);while(jodis.length<2)jodis.push(jodis[0]||'--');
// Open CPs: 1 from each open panel
const openCPs=[];for(const op of openPanels){if(!op||op==='---')continue;const cps=C.cp(op);if(cps.length)openCPs.push(cps[0]);if(openCPs.length>=2)break}
while(openCPs.length<2)openCPs.push(openCPs[0]||'---');
// Close CPs: 1 from each close panel
const closeCPs=[];for(const cp of closePanels){if(!cp||cp==='---')continue;const cps=C.cp(cp);if(cps.length)closeCPs.push(cps[0]);if(closeCPs.length>=2)break}
while(closeCPs.length<2)closeCPs.push(closeCPs[0]||'---');
this.lastTops=this.collectTops(td);
return{openPanels,closePanels,openAnks,closeAnks,jodis,openCPs,closeCPs,intern:{sources:arr[0]?[...arr[0].srcs]:[],integrity:this.integrity(openPanels[0]),fifty:this.fiftyRate(),cons:this.cons.state,profit:this.profit.state}}}
pCloseDual(rec,cpT,openPrim){const lc=rec.length?rec[rec.length-1].closePanel:null,out=[];if(lc&&C.ok(lc)){const pairs=C.cp(lc),sc={};for(const lp of pairs){const tr=cpT[lp]||{};for(const[nc,ct]of Object.entries(tr))sc[nc]=(sc[nc]||0)+ct}const sorted=Object.entries(sc).sort((a,b)=>b[1]-a[1]),pf=openPrim?C.fam(openPrim):null;for(const[tp]of sorted){const cd=ALL.filter(p=>C.cp(p).includes(tp));if(!cd.length)continue;const fm=pf?cd.find(p=>C.fam(p)===pf):null;if(fm&&!out.includes(fm))out.push(fm);for(const c of cd)if(!out.includes(c))out.push(c);if(out.length>=2)break}}
if(out.length<2){const pa=openPrim?C.ank(openPrim):null;if(pa!==null&&A2P[pa])for(const p of A2P[pa]){if(!out.includes(p))out.push(p);if(out.length>=2)break}}
while(out.length<2)out.push(out[0]||'---');return out.slice(0,2)}
pJodiDual(pa,lj){if(!lj||lj==='--'||pa===null)return[];const s=this.s,cd=[],jT=s.jodiTrans[lj]||{};for(const[nj,c]of Object.entries(jT)){if(+nj[0]!==pa)continue;cd.push({jodi:nj,w:c})}
const ljf=C.jfam(lj);if(ljf){const jf=s.jodiFamTrans[ljf]||{};for(const[nf,ct]of Object.entries(jf))for(const jodi of(CFG.jodiFamilies[nf]||[])){if(+jodi[0]!==pa)continue;cd.push({jodi,w:ct*.5})}}
cd.sort((a,b)=>b.w-a.w);const seen=new Set(),out=[];for(const c of cd)if(!seen.has(c.jodi)&&C.jfam(c.jodi)){seen.add(c.jodi);out.push(c.jodi);if(out.length>=2)break}
if(out.length<2)for(const[nj]of Object.entries(jT)){if(+nj[0]===pa&&!out.includes(nj)&&C.jfam(nj)){out.push(nj);if(out.length>=2)break}}
return out.slice(0,2)}
integrity(p){const i=[];if(!p||!C.ok(p))i.push('invalid_panel');if(!p||!C.fam(p))i.push('no_family');return{ok:i.length===0,issues:i}}}
function nD(s){s=String(s).trim().replace(/\s+/g,'');const m=s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);if(!m)return null;let[,d,mo,y]=m;if(y.length===2)y=(+y>50?'19':'20')+y;return d.padStart(2,'0')+'/'+mo.padStart(2,'0')+'/'+y}
function pR(t){let s=String(t).trim().replace(/\s+/g,' ').replace(/\s*[Tt][Oo]\s*/g,' to ');const p=s.split(' to ');if(p.length!==2)return null;const a=nD(p[0]),b=nD(p[1]);return a&&b?{start:a,end:b}:null}
function nP(t){const c=String(t).replace(/\s/g,'').trim();return/^\d{3}$/.test(c)?c:null}function nJ(t){const c=String(t).replace(/\s/g,'').trim();return/^\d{2}$/.test(c)?c:null}
function parseAll(fp){const $=cheerio.load(fs.readFileSync(fp,'utf8'));const h1=$('h1').first().text().trim(),mk=h1?h1.replace(/\s*PANEL\s*CHART\s*/i,'').trim().toUpperCase():'UNKNOWN';const ts=$('table').toArray(),recs=[];
for(const tEl of ts){const rows=$(tEl).find('tr').toArray();let hI=-1;for(let i=0;i<Math.min(8,rows.length);i++){const c=$(rows[i]).find('td,th').map((_,x)=>$(x).text().trim()).get();if(c[0]&&c[0].toLowerCase()==='date'){hI=i;break}}if(hI===-1)continue;
for(let i=hI+1;i<rows.length;i++){const c=$(rows[i]).find('td').map((_,x)=>$(x).text().trim()).get();if(c.length<4)continue;const w=pR(c[0]);if(!w)continue;const days=Math.floor((c.length-1)/3);for(let d=0;d<days;d++){const oP=nP(c[1+d*3]),j=nJ(c[2+d*3]),cP=nP(c[3+d*3]);if(!oP&&!cP)continue;recs.push({date:C.add(w.start,d),marketName:mk,openPanel:oP||'---',jodi:j||'--',closePanel:cP||'---'})}}}return recs}
function loadAll(){const f=CFG.settings.htmlInputFolder;if(!fs.existsSync(f)){console.error('[ERROR] '+f+' not found');return{}}const files=fs.readdirSync(f).filter(x=>x.endsWith('.html')||x.endsWith('.htm')),all=[];for(const fi of files)all.push(...parseAll(path.join(f,fi)));const seen=new Set(),bm={};for(const r of all){const k=r.marketName+'|'+r.date;if(seen.has(k))continue;seen.add(k);if(!bm[r.marketName])bm[r.marketName]=[];bm[r.marketName].push(r)}for(const m of Object.keys(bm))bm[m].sort((a,b)=>C.ms(a.date)-C.ms(b.date));return bm}
function crossM(bm){const r={};for(let i=0;i<MKTS.length;i++)for(let j=i+1;j<MKTS.length;j++){const m1=MKTS[i],m2=MKTS[j];if(!bm[m1]||!bm[m2])continue;const eMap={};for(const x of bm[m1])eMap[x.date]=x;let mt=0,t=0;for(const x of bm[m2]){const e=eMap[x.date];if(!e)continue;t++;if(C.ank(e.openPanel)===C.ank(x.openPanel))mt++}if(t>100)r[m1+'→'+m2]={ankRate:mt/t,samples:t}}return r}
function cbFor(market,date,bm,cm){const boost={},mi=MKTS.indexOf(market);for(let j=0;j<mi;j++){const pm=MKTS[j];if(!bm[pm])continue;const other=bm[pm].find(x=>x.date===date);if(!other)continue;const pA=C.ank(other.openPanel),corr=cm[pm+'→'+market];if(corr&&corr.ankRate>0.12)for(const p of(A2P[pA]||[]))boost[p]=(boost[p]||0)+corr.ankRate*20}return boost}
function runFull(market,history,bm,cm){
  if(!history||history.length<60)return{market,chart:[],prediction:null,note:'insufficient'};
  const br=new Brain();for(let i=0;i<60;i++)br.add(history[i]);
  const W=getW(market),chart=[],rebuild=new Set();for(let i=60;i<history.length;i++)if(i%20===0||i>=history.length-20)rebuild.add(i);
  const halfIdx=Math.floor((60+history.length)/2);
  const early={exO:0,exC:0,famH:0,oaH:0,caH:0,jH:0,total:0},late={exO:0,exC:0,famH:0,oaH:0,caH:0,jH:0,total:0};
  for(let i=60;i<history.length;i++){
    const tg=history[i];let ls=[];if(rebuild.has(i)){const le=new LE();le.build(history.slice(0,i));ls=le.predict(history.slice(0,i))}
    const cb=cbFor(market,tg.date,bm,cm);
    const pred=br.predictDual(tg.date,ls,W,cb);if(!pred){br.add(tg);continue}
    const aP=C.sp(tg.openPanel),aA=C.ank(aP),aF=C.fam(aP),aC=C.sp(tg.closePanel),aCA=aC?C.ank(aC):null,aJ=tg.jodi;
    const exO=pred.openPanels.map(x=>C.sp(x)).includes(aP);
    const exC=aC?pred.closePanels.map(x=>C.sp(x)).includes(aC):false;
    const famH=pred.openPanels.some(x=>C.fam(x)===aF);
    const oaH=pred.openAnks.includes(aA);
    const caH=aCA!==null?pred.closeAnks.includes(aCA):false;
    const jH=aJ&&aJ!=='--'?pred.jodis.includes(aJ):false;
    const bucket=i<halfIdx?early:late;bucket.total++;if(exO)bucket.exO++;if(exC)bucket.exC++;if(famH)bucket.famH++;if(oaH)bucket.oaH++;if(caH)bucket.caH++;if(jH)bucket.jH++;
    chart.push({date:tg.date,actual:tg.openPanel+' / '+tg.jodi+' / '+tg.closePanel,openPanels:pred.openPanels,closePanels:pred.closePanels,openAnks:pred.openAnks,closeAnks:pred.closeAnks,jodis:pred.jodis,openCPs:pred.openCPs,closeCPs:pred.closeCPs,exO,exC,famH,oaH,caH,jH});
    br.updateLearning(tg.openPanel);br.rec(exO||exC);br.add(tg);
  }
  const lastDate=br.st.date,nextDate=C.add(lastDate,1);
  const finalLE=new LE();finalLE.build(history);
  const finalLS=finalLE.predict(history);
  const finalCB=cbFor(market,lastDate,bm,cm);
  const finalPred=br.predictDual(nextDate,finalLS,W,finalCB);
  return{market,lastDate,nextDate,chart,prediction:finalPred,early,late,learn:br.learn,cons:br.cons.state,profit:br.profit.state,learnedMult:br.multipliers(),fifty:finalPred?finalPred.intern.fifty:0,integrity:finalPred?finalPred.intern.integrity:{ok:false,issues:[]}};
}
(async()=>{const t0=Date.now();
console.log('=====================================================');
console.log('LORD SHIVA v25.1 — DEEP LEARNING EDITION');
console.log('=====================================================');
console.log('[1/3] Loading HTML (all tables, read-only)...');
const bm=loadAll();console.log('  Markets: '+Object.keys(bm).length);
console.log('[2/3] Cross-market map...');
const cm=crossM(bm);
console.log('[3/3] Walk-forward training + prediction...');
const results=[];
for(const m of MKTS){if(!bm[m]){results.push({market:m,chart:[],prediction:null,note:'no data'});continue}
const t1=Date.now();const r=runFull(m,bm[m],bm,cm);results.push(r);
const eO=r.early.total?(r.early.exO/r.early.total*100).toFixed(2):'0';
const lO=r.late.total?(r.late.exO/r.late.total*100).toFixed(2):'0';
console.log('  '+m.padEnd(18)+' '+String(r.chart.length).padStart(4)+'d early='+eO+'% late='+lO+'% ('+((Date.now()-t1)/1000).toFixed(1)+'s)');}

const md=[];
md.push('# Lord Shiva v25.1 — Deep Learning Edition');md.push('');
md.push('**Generated:** '+new Date().toISOString());md.push('');
md.push('**Method:** Full walk-forward training → trained brain predicts future. Per-signal empirical multipliers (0.3×–2.5×) applied. Strict `< t` walk-forward.');md.push('');
md.push('---');md.push('');

// A. Summary
md.push('## A. Summary');md.push('');
md.push('| Market | Days | OpenHit | CloseHit | FamHit | OAnkHit | CAnkHit | JodiHit |');md.push('|---|---|---|---|---|---|---|---|');
const overall={t:0,exO:0,exC:0,famH:0,oaH:0,caH:0,jH:0};
for(const r of results){if(!r.chart||!r.chart.length)continue;const t=r.chart.length;const c={exO:r.chart.filter(x=>x.exO).length,exC:r.chart.filter(x=>x.exC).length,famH:r.chart.filter(x=>x.famH).length,oaH:r.chart.filter(x=>x.oaH).length,caH:r.chart.filter(x=>x.caH).length,jH:r.chart.filter(x=>x.jH).length};
md.push('| '+r.market+' | '+t+' | '+c.exO+' ('+(c.exO/t*100).toFixed(2)+'%) | '+c.exC+' ('+(c.exC/t*100).toFixed(2)+'%) | '+c.famH+' ('+(c.famH/t*100).toFixed(2)+'%) | '+c.oaH+' ('+(c.oaH/t*100).toFixed(2)+'%) | '+c.caH+' ('+(c.caH/t*100).toFixed(2)+'%) | '+c.jH+' ('+(c.jH/t*100).toFixed(2)+'%) |');
overall.t+=t;overall.exO+=c.exO;overall.exC+=c.exC;overall.famH+=c.famH;overall.oaH+=c.oaH;overall.caH+=c.caH;overall.jH+=c.jH;}
md.push('| **TOTAL** | '+overall.t+' | '+overall.exO+' ('+(overall.exO/overall.t*100).toFixed(2)+'%) | '+overall.exC+' ('+(overall.exC/overall.t*100).toFixed(2)+'%) | '+overall.famH+' ('+(overall.famH/overall.t*100).toFixed(2)+'%) | '+overall.oaH+' ('+(overall.oaH/overall.t*100).toFixed(2)+'%) | '+overall.caH+' ('+(overall.caH/overall.t*100).toFixed(2)+'%) | '+overall.jH+' ('+(overall.jH/overall.t*100).toFixed(2)+'%) |');
md.push('');
md.push('**Random baselines:** Open 0.91% (1/110, 2 candidates) · Close 0.91% · Family 2.86% · Open Ank 20% (2/10) · Close Ank 20% · Jodi 2% (2/100)');md.push('');
md.push('---');md.push('');

// B. Today Predictions (clean)
md.push('## B. Today\'s Predictions (After Full Training)');md.push('');
for(const r of results){if(!r.prediction)continue;const p=r.prediction;
md.push('### '+r.market);md.push('');
md.push('**Last:** '+r.lastDate+' → **Predict For:** '+r.nextDate+' | Trained on '+r.chart.length+' days');md.push('');
md.push('| Field | Candidate 1 | Candidate 2 |');md.push('|---|---|---|');
md.push('| Open Panel | **'+p.openPanels[0]+'** | '+p.openPanels[1]+' |');
md.push('| Close Panel | **'+p.closePanels[0]+'** | '+p.closePanels[1]+' |');
md.push('| Open Single Digit | **'+p.openAnks[0]+'** | '+p.openAnks[1]+' |');
md.push('| Close Single Digit | **'+p.closeAnks[0]+'** | '+p.closeAnks[1]+' |');
md.push('| Jodi | **'+p.jodis[0]+'** | '+p.jodis[1]+' |');
md.push('| Open Panel CP | '+p.openCPs[0]+' | '+p.openCPs[1]+' |');
md.push('| Close Panel CP | '+p.closeCPs[0]+' | '+p.closeCPs[1]+' |');
md.push('');}
md.push('---');md.push('');

// C. Learning Proof
md.push('## C. Learning Proof — Early vs Late');md.push('');
md.push('If Brain learning works, Late segment should have higher hit rates than Early segment.');md.push('');
md.push('| Market | Early OpenHit | Late OpenHit | Delta | Early AnkHit | Late AnkHit | Delta |');md.push('|---|---|---|---|---|---|---|');
for(const r of results){if(!r.chart||!r.chart.length)continue;
const eO=r.early.total?r.early.exO/r.early.total*100:0;const lO=r.late.total?r.late.exO/r.late.total*100:0;
const eA=r.early.total?r.early.oaH/r.early.total*100:0;const lA=r.late.total?r.late.oaH/r.late.total*100:0;
md.push('| '+r.market+' | '+eO.toFixed(2)+'% | '+lO.toFixed(2)+'% | '+(lO-eO>0?'+':'')+(lO-eO).toFixed(2)+'% | '+eA.toFixed(2)+'% | '+lA.toFixed(2)+'% | '+(lA-eA>0?'+':'')+(lA-eA).toFixed(2)+'% |');}
md.push('');
md.push('---');md.push('');

// D. Learned Multipliers
md.push('## D. Learned Signal Multipliers');md.push('');
md.push('Multiplier = Bayesian-smoothed lift over random. Higher = more trusted after training.');md.push('');
md.push('| Market | Top 5 Boosted | Top 3 Suppressed |');md.push('|---|---|---|');
for(const r of results){if(!r.learnedMult)continue;
const sorted=Object.entries(r.learnedMult).sort((a,b)=>b[1]-a[1]);
const top=sorted.slice(0,5).map(([s,m])=>s+'='+m.toFixed(2)+'×').join(', ');
const bot=sorted.slice(-3).reverse().map(([s,m])=>s+'='+m.toFixed(2)+'×').join(', ');
md.push('| '+r.market+' | '+top+' | '+bot+' |');}
md.push('');
md.push('---');md.push('');

// E. Consequence & Profit Summary
md.push('## E. Consequence & Profit Summary (per market)');md.push('');
md.push('| Market | Wins | Losses | Streak | Risk | Trades | Net | ROI |');md.push('|---|---|---|---|---|---|---|---|');
for(const r of results){if(!r.chart||!r.chart.length)continue;
md.push('| '+r.market+' | '+r.cons.wins+' | '+r.cons.losses+' | '+r.cons.streak+' | '+r.cons.risk+' | '+r.profit.trades+' | '+r.profit.net+' | '+r.profit.roi+'% |');}
md.push('');
md.push('---');md.push('');

// F. Walk-Forward Chart (last 30, clean)
md.push('## F. Walk-Forward Chart (Last 30 Days Per Market)');md.push('');
md.push('**Legend:** O=OpenHit · C=CloseHit · F=FamilyHit · OA=OpenAnkHit · CA=CloseAnkHit · J=JodiHit');md.push('');
for(const r of results){if(!r.chart||!r.chart.length)continue;
md.push('### '+r.market);md.push('');
md.push('| Date | Actual | Open Panel (2) | Close Panel (2) | Open Digit (2) | Close Digit (2) | Jodi (2) | Open CP (2) | Close CP (2) | O | C | F | OA | CA | J |');
md.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
const last30=r.chart.slice(-30);
for(const row of last30){const f=b=>b?'✓':'✗';
md.push('| '+row.date+' | '+row.actual+' | '+row.openPanels.join(', ')+' | '+row.closePanels.join(', ')+' | '+row.openAnks.join(', ')+' | '+row.closeAnks.join(', ')+' | '+row.jodis.join(', ')+' | '+row.openCPs.join(', ')+' | '+row.closeCPs.join(', ')+' | '+f(row.exO)+' | '+f(row.exC)+' | '+f(row.famH)+' | '+f(row.oaH)+' | '+f(row.caH)+' | '+f(row.jH)+' |');}
md.push('');}
fs.writeFileSync(path.join(OUT,'v25.1-report.md'),md.join('\n'));
fs.writeFileSync(path.join(OUT,'v25.1-summary.json'),JSON.stringify(results.map(r=>({market:r.market,lastDate:r.lastDate,nextDate:r.nextDate,prediction:r.prediction,early:r.early,late:r.late,learnedMult:r.learnedMult,cons:r.cons,profit:r.profit,learn:r.learn,fifty:r.fifty,integrity:r.integrity,chartLength:r.chart?r.chart.length:0})),null,2));

console.log('\n=====================================================');
console.log('OVERALL ('+overall.t+' steps):');
console.log('  Open Panel   : '+overall.exO+' ('+(overall.exO/overall.t*100).toFixed(2)+'%) [random 0.91%]');
console.log('  Close Panel  : '+overall.exC+' ('+(overall.exC/overall.t*100).toFixed(2)+'%) [random 0.91%]');
console.log('  Family       : '+overall.famH+' ('+(overall.famH/overall.t*100).toFixed(2)+'%) [random 2.86%]');
console.log('  Open Digit   : '+overall.oaH+' ('+(overall.oaH/overall.t*100).toFixed(2)+'%) [random 20%]');
console.log('  Close Digit  : '+overall.caH+' ('+(overall.caH/overall.t*100).toFixed(2)+'%) [random 20%]');
console.log('  Jodi         : '+overall.jH+' ('+(overall.jH/overall.t*100).toFixed(2)+'%) [random 2%]');
console.log('');
console.log('TODAY PREDICTIONS:');
for(const r of results){if(!r.prediction)continue;const p=r.prediction;console.log(r.market.padEnd(18)+' Open:'+p.openPanels.join('/')+' Close:'+p.closePanels.join('/')+' ODig:'+p.openAnks.join('/')+' CDig:'+p.closeAnks.join('/')+' Jodi:'+p.jodis.join('/'));}
console.log('');
console.log('Saved: output-v25.1/v25.1-report.md');
console.log('Saved: output-v25.1/v25.1-summary.json');
console.log('Time: '+((Date.now()-t0)/1000).toFixed(1)+'s');
})().catch(e=>{console.error('ERROR:',e.message);console.error(e.stack);process.exit(1)});
