/**
 * lord-shiva-v24-final.js — Single file, all 62 fixes + REAL CLOSE LOGIC, no cache.
 * Reads: config.json + historical-html/ (READ-ONLY). Writes: output-v24/ only.
 *
 * USAGE:
 *   node lord-shiva-v24-final.js                         # all markets
 *   node lord-shiva-v24-final.js KALYAN                  # single market
 *   node lord-shiva-v24-final.js "TIME BAZAR"            # space form
 *   node lord-shiva-v24-final.js TIME_BAZAR              # underscore form
 *   node lord-shiva-v24-final.js TIME-BAZAR              # hyphen form
 *   node lord-shiva-v24-final.js MUMBAI-MORNING,KALYAN   # multiple
 *   MARKET=KALYAN node lord-shiva-v24-final.js           # env var
 *   MARKETS=KALYAN,SRIDEVI node lord-shiva-v24-final.js  # env var (multi)
 *   node lord-shiva-v24-final.js --list                  # list markets
 *   node lord-shiva-v24-final.js --help                  # help
 */
const fs=require('fs'),path=require('path'),cheerio=require('cheerio');
const ROOT=__dirname,OUT=path.join(ROOT,'output-v24');
if(!fs.existsSync(OUT))fs.mkdirSync(OUT,{recursive:true});
const CONFIG=JSON.parse(fs.readFileSync(path.join(ROOT,'config.json'),'utf8').replace(/^\uFEFF/,''));
const P2F={};for(const[f,l]of Object.entries(CONFIG.panelFamilies))for(const p of l)P2F[p]=f;
const J2F={};for(const[f,l]of Object.entries(CONFIG.jodiFamilies))for(const j of l)J2F[j]=f;
const A2P={};for(const[a,l]of Object.entries(CONFIG.ankTable))A2P[parseInt(a,10)]=l.slice();
const ALL=Object.keys(P2F).sort();
const MKTS=['SRIDEVI','TIME BAZAR','MUMBAI MORNING','RAJDHANI DAY','MILAN DAY','KALYAN','SRIDEVI NIGHT','MILAN NIGHT','RAJDHANI NIGHT','MAIN BAZAR'];

// ---- market filter (CLI / env) ----
const ALL_MKTS=[...MKTS];
const _argv=process.argv.slice(2);
const _positional=_argv.filter(a=>!a.startsWith('-'));
const _cliMarkets=_positional.length?_positional.join(','):(process.env.MARKETS||process.env.MARKET||null);
const _norm=s=>s.toUpperCase().replace(/[\s_\-]+/g,'');
if(_argv.includes('--list')||_argv.includes('-l')){
  console.log('Available markets ('+ALL_MKTS.length+'):');
  ALL_MKTS.forEach((m,i)=>console.log('  '+String(i+1).padStart(2)+'. '+m));
  process.exit(0);
}
if(_argv.includes('--help')||_argv.includes('-h')){
  console.log('Usage: node lord-shiva-v24-final.js [MARKET ...] [--list] [--help]');
  console.log('  No argument      = all markets');
  console.log('  KALYAN           = single market');
  console.log('  KALYAN MILAN_DAY = multiple markets');
  console.log('  Env: MARKET=... or MARKETS=...,...');
  console.log('Separators (space / _ / -) and case are interchangeable.');
  console.log('Available markets:');
  ALL_MKTS.forEach(m=>console.log('  - '+m));
  process.exit(0);
}
if(_cliMarkets){
  const wanted=_cliMarkets.split(',').map(s=>s.trim()).filter(Boolean);
  if(!wanted.length){console.error('[ERROR] Empty market filter');process.exit(1);}
  const matched=[];
  for(const w of wanted){
    const m=ALL_MKTS.find(x=>_norm(x)===_norm(w));
    if(!m){console.error('[ERROR] Unknown market "'+w+'"');console.error('Available: '+ALL_MKTS.join(' | '));process.exit(1);}
    if(!matched.includes(m))matched.push(m);
  }
  MKTS.length=0;MKTS.push(...matched);
}

const DW=CONFIG.defaultWeights,MCW=CONFIG.marketWeights,JTC=CONFIG.jumpTestConfig;
const BW={PANEL:(DW.position||1)*100,ANK:(DW.ank||.6)*80,FAMILY:(DW.family||.3)*80,CHAIN2:(DW.markov||.9)*150,CHAIN3:(DW.ngram||.8)*200,DOW:(DW.dowPosition||1.4)*50,ROT:(DW.rotation||.7)*50,CUT:(DW.cutBias||1.5)*30,CP:(DW.markov||.9)*40,JODI:(DW.panelToJodi||1.1)*40,RECENT:(DW.rollingDecay||1)*30,AFTER_SANGAM:(DW.sangam||.5)*100,AFTER_HALF:(DW.halfSangam||.4)*40,FORWARD_LOG:(DW.markov||.9)*40,FREQ_PANEL:20,FREQ_ANK:10,FREQ_JODI:10,FREQ_FAM:10,POS_CHANGE:15,BERIJ:(DW.bayesian||1.5)*5,FARAK:(DW.bayesian||1.5)*5,BACKWARD:25,MULTI_DAY:(DW.multiDay||1.3)*20,IMAGINE:(DW.imagine||1.2)*20,LINE_PANEL:(DW.lines||2.5)*15,LINE_ANK:(DW.lines||2.5)*6,LINE_FAM:(DW.lines||2.5)*5,FIFTY_PCT:(DW.fiftyPct||.3)*30};
function getW(m){const W={...BW};const mw=MCW[m];if(mw){if(mw.position)W.PANEL*=mw.position;if(mw.markov){W.CHAIN2*=mw.markov;W.CP*=mw.markov;W.FORWARD_LOG*=mw.markov;W.BERIJ*=mw.markov;W.FARAK*=mw.markov}if(mw.ngram)W.CHAIN3*=mw.ngram;if(mw.lines){W.LINE_PANEL*=mw.lines/2.5;W.LINE_ANK*=mw.lines/2.5;W.LINE_FAM*=mw.lines/2.5}if(mw.sangam)W.AFTER_SANGAM*=mw.sangam;if(mw.multiDay)W.MULTI_DAY*=mw.multiDay}return W}
const C={sp(p){if(!p||!/^\d{3}$/.test(String(p)))return null;return String(p).split('').map(d=>+d).sort((a,b)=>a-b).join('')},ok(p){const s=this.sp(p);return s!==null&&P2F[s]!==undefined},ank(p){const s=this.sp(p);if(!s)return null;return(+s[0]+ +s[1]+ +s[2])%10},fam(p){const s=this.sp(p);return s?(P2F[s]||null):null},jfam(j){return(!j||j.length!==2)?null:(J2F[j]||null)},berij(j){return(!j||j.length!==2)?null:(+j[0]+ +j[1])%10},farak(j){if(!j||j.length!==2)return null;const o=+j[0],c=+j[1];return c<o?(c+10)-o:c-o},cp(p){const s=this.sp(p);if(!s)return[];return[...new Set([s.slice(0,2),s.slice(1),s[0]+s[2]])]},cut(p){const s=this.sp(p);if(!s)return null;return[...s].map(d=>(+d+5)%10).join('')},rot(a,b){const sa=String(a),sb=String(b);if(sa===sb)return'SAME';if([...sa].map(d=>(+d+1)%10).join('')===sb)return'FWD_1';if([...sa].map(d=>(+d+9)%10).join('')===sb)return'BWD_1';if([...sa].map(d=>(+d+5)%10).join('')===sb)return'CUT';return'DIFF'},dow(ds){const[d,m,y]=ds.split('/').map(x=>+x);return new Date(y,m-1,d).getDay()},add(ds,n){const[d,m,y]=ds.split('/').map(x=>+x);const dt=new Date(y,m-1,d+n);return String(dt.getDate()).padStart(2,'0')+'/'+String(dt.getMonth()+1).padStart(2,'0')+'/'+dt.getFullYear()},ms(ds){const[d,m,y]=ds.split('/').map(x=>+x);return new Date(y,m-1,d).getTime()},tr(){return{IDENTITY:v=>v,CUT:v=>[...v].map(d=>(+d+5)%10).join(''),FWD_1:v=>[...v].map(d=>(+d+1)%10).join(''),BWD_1:v=>[...v].map(d=>(+d+9)%10).join(''),ROT_L:v=>v.slice(1)+v[0],ROT_R:v=>v.slice(-1)+v.slice(0,-1),SWAP_12:v=>v[1]+v[0]+v[2],SWAP_23:v=>v[0]+v[2]+v[1],SWAP_13:v=>v[2]+v[1]+v[0],FWD_2:v=>[...v].map(d=>(+d+2)%10).join(''),BWD_2:v=>[...v].map(d=>(+d+8)%10).join('')}}};
class Cons{constructor(){this.w=0;this.l=0;this.st=0;this.r=[]}rec(h){this.r.push(h?1:0);if(this.r.length>100)this.r.shift();if(h){this.w++;this.st=this.st<0?1:this.st+1}else{this.l++;this.st=this.st>0?-1:this.st-1}}get state(){const t=this.w+this.l,r=this.r.length?this.r.reduce((a,b)=>a+b,0)/this.r.length:0;return{wins:this.w,losses:this.l,rate:t?(this.w/t*100).toFixed(2)+'%':'0%',recent:(r*100).toFixed(2)+'%',streak:this.st,risk:this.st<=-3?'HIGH':(this.st>=2?'LOW':'MED')}}mult(){if(this.st<=-3)return .75;if(this.st>=2)return 1.05;return 1}}
class Profit{constructor(){this.t=0;this.w=0;this.n=0}bet(h){this.t++;if(h){this.w++;this.n+=9}else this.n-=1}get state(){return{trades:this.t,wins:this.w,net:this.n,winRate:this.t?(this.w/this.t*100).toFixed(2)+'%':'0%',expectedValue:this.t?(this.n/this.t).toFixed(2):'0',roi:this.t?(this.n/this.t*100).toFixed(2)+'%':'0%'}}}
class LE{constructor(){this.lines=[];this.pc={}}pk(l){return l.type+'|g'+l.gap+'|'+l.source+'|'+l.targetValue}al(l){this.lines.push(l);const k=this.pk(l);this.pc[k]=(this.pc[k]||0)+1}build(h){const f=h.map(r=>{const p=C.sp(r.openPanel);if(!p)return null;const c=r.closePanel&&C.ok(r.closePanel)?C.sp(r.closePanel):null;return{p,c,ank:C.ank(p),fam:C.fam(p),jodi:r.jodi,date:r.date}}).filter(x=>x);const T=C.tr();
for(const gap of[1,2,3,5,7,14,21])for(let i=0;i+gap<f.length;i++){const a=f[i],b=f[i+gap];if(a.p===b.p)this.al({type:'SLIDING_PANEL',gap,source:a.p,targetValue:b.p,field:'openPanel'});if(a.ank===b.ank)this.al({type:'SLIDING_ANK',gap,source:a.ank,targetValue:b.ank,field:'openAnk'});if(a.fam&&a.fam===b.fam)this.al({type:'SLIDING_FAMILY',gap,source:a.fam,targetValue:b.fam,field:'family'});if(a.jodi&&a.jodi===b.jodi&&a.jodi!=='--')this.al({type:'SLIDING_JODI',gap,source:a.jodi,targetValue:b.jodi,field:'jodi'});for(const[tn,tf]of Object.entries(T)){if(tn==='IDENTITY')continue;const tr=tf(a.p);if(tr===b.p)this.al({type:'JUMP_'+tn,gap,source:a.p,targetValue:b.p,transform:tn,field:'openPanel'})}}
for(let i=0;i+1<f.length;i++){const a=f[i],b=f[i+1];if([...a.p].filter((d,k)=>d!==b.p[k]).length===1)this.al({type:'ONE_DROP',gap:1,source:a.p,targetValue:b.p,field:'openPanel'})}
for(const gd of[3,5,7,14,21])for(let i=0;i<f.length;i++){const tgt=C.add(f[i].date,gd);for(let j=i+1;j<f.length;j++){if(f[j].date===tgt){if(f[i].p===f[j].p)this.al({type:'CALENDAR_GAP',gap:gd,source:f[i].p,targetValue:f[j].p,field:'openPanel'});break}if(C.ms(f[j].date)>C.ms(tgt))break}}}
predict(h){if(h.length<2)return[];const last=h[h.length-1],lp=C.sp(last.openPanel);if(!lp)return[];const la=C.ank(lp),lf=C.fam(lp),T=C.tr(),out=[];
for(const l of this.lines){let trig=false;if(l.type==='SLIDING_PANEL'&&l.source===lp)trig=true;else if(l.type==='SLIDING_ANK'&&l.source===la)trig=true;else if(l.type==='SLIDING_FAMILY'&&l.source===lf)trig=true;else if(l.type==='SLIDING_JODI'&&l.source===last.jodi)trig=true;else if(l.type==='CALENDAR_GAP'&&l.source===lp)trig=true;else if(l.type==='ONE_DROP'&&l.source===lp)trig=true;else if(l.type.startsWith('JUMP_')&&l.transform){const tf=T[l.transform];if(tf&&l.targetValue===tf(lp))trig=true}
if(trig){const cnt=this.pc[this.pk(l)]||1;out.push({...l,confidence:Math.min(cnt/10,1)})}}return out}}

class Brain{constructor(){this.s=this.blank();this.st=this.bs();this.cons=new Cons();this.profit=new Profit()}
blank(){return{panelTrans:{},ankTrans:{},famTrans:{},jodiTrans:{},cpTrans:{},cutTrans:{},rotTrans:{},jodiFamTrans:{},berijTrans:{},farakTrans:{},closePanelTrans:{},closeAnkTrans:{},closeFromOpenAnk:{},closeCpTrans:{},chain2:{},chain3:{},dowP:[[],[],[],[],[],[],[]],freq:{panel:{},ank:{},jodi:{},fam:{}},sangamCount:0,halfSangamCount:0,afterSangam:{panels:{}},afterHalfSangam:{panels:{}},posChanges:[{},{},{}],forwardLog:{},backwardLog:{},popularPanel:{},recent:[]}}
bs(){return{panel:null,ank:null,jodi:null,fam:null,cp:null,date:null,sangam:false,half:false,closeAnk:null,closePanel:null}}
u(m,k,v){if(k==null||v==null)return;if(!m[k])m[k]={};m[k][v]=(m[k][v]||0)+1}
add(r){const s=this.s,p=C.sp(r.openPanel);if(!p)return;const c=r.closePanel&&C.ok(r.closePanel)?C.sp(r.closePanel):null;const ank=C.ank(p),fam=C.fam(p),cp=C.cp(p),cut=C.cut(p),jodi=r.jodi,dow=C.dow(r.date);const sg=c&&p===c,hf=c&&fam===C.fam(c)&&p!==c;if(sg)s.sangamCount++;if(hf)s.halfSangamCount++;
if(this.st.panel){this.u(s.panelTrans,this.st.panel,p);this.u(s.ankTrans,String(this.st.ank),String(ank));if(this.st.fam&&fam)this.u(s.famTrans,this.st.fam,fam);if(this.st.jodi&&jodi&&jodi!=='--')this.u(s.jodiTrans,this.st.jodi,jodi);if(cut)this.u(s.cutTrans,cut,p);if(this.st.cp)for(const lc of this.st.cp)for(const nc of cp)this.u(s.cpTrans,lc,nc);this.u(s.rotTrans,C.rot(this.st.panel,p),p);
if(this.st.jodi&&jodi&&jodi!=='--'){const ljf=C.jfam(this.st.jodi),njf=C.jfam(jodi);if(ljf&&njf)this.u(s.jodiFamTrans,ljf,njf);const lb=C.berij(this.st.jodi),nb=C.berij(jodi);if(lb!=null&&nb!=null)this.u(s.berijTrans,String(lb),String(nb));const lf=C.farak(this.st.jodi),nf=C.farak(jodi);if(lf!=null&&nf!=null)this.u(s.farakTrans,String(lf),String(nf))}
if(this.st.sangam)this.u(s.afterSangam.panels,p,1);if(this.st.half)this.u(s.afterHalfSangam.panels,p,1);
if(!s.forwardLog[this.st.panel])s.forwardLog[this.st.panel]=[];s.forwardLog[this.st.panel].push(p);if(!s.backwardLog[p])s.backwardLog[p]=[];s.backwardLog[p].push(this.st.panel);
const diffs=[];for(let i=0;i<3;i++)if(this.st.panel[i]!==p[i])diffs.push(i);for(const pos of diffs)s.posChanges[pos][p[pos]]=(s.posChanges[pos][p[pos]]||0)+1}
// ---- close-target learning ----
if(c){const cA=C.ank(c);this.u(s.closePanelTrans,p,c);this.u(s.closeAnkTrans,String(ank),String(cA));this.u(s.closeFromOpenAnk,String(ank),c);if(this.st.closePanel)for(const lc of C.cp(this.st.closePanel))for(const nc of C.cp(c))this.u(s.closeCpTrans,lc,nc)}
if(dow>=0)s.dowP[dow].push(p);
if(s.recent.length>=2){const l=s.recent.slice(-2).map(x=>x.openPanel);this.u(s.chain2,l.join('|'),p)}
if(s.recent.length>=3){const l=s.recent.slice(-3).map(x=>x.openPanel);this.u(s.chain3,l.join('|'),p)}
s.freq.panel[p]=(s.freq.panel[p]||0)+1;if(ank!=null)s.freq.ank[ank]=(s.freq.ank[ank]||0)+1;if(jodi&&jodi!=='--')s.freq.jodi[jodi]=(s.freq.jodi[jodi]||0)+1;if(fam)s.freq.fam[fam]=(s.freq.fam[fam]||0)+1;
s.popularPanel[p]=(s.popularPanel[p]||0)+1;if(Object.keys(s.popularPanel).length>50){const c30=s.recent.slice(-30);const np={};for(const r of c30)if(r.openPanel)np[r.openPanel]=(np[r.openPanel]||0)+1;s.popularPanel=np}
s.recent.push({date:r.date,openPanel:p,jodi,closePanel:c});if(s.recent.length>500)s.recent.shift();
this.st={panel:p,ank,jodi,fam,cp,date:r.date,sangam:sg,half:hf,closeAnk:c?C.ank(c):null,closePanel:c}}
rec(h){this.cons.rec(h);this.profit.bet(h)}
strongAnk(a){if(a===null)return false;const s=this.s;let cnt=0;if(s.ankTrans[String(this.st.ank)]&&s.ankTrans[String(this.st.ank)][String(a)]>=2)cnt++;const pT=s.panelTrans[this.st.panel]||{};for(const[pp,c]of Object.entries(pT))if(C.ank(pp)===a&&c>=2)cnt++;const fT=s.famTrans[this.st.fam]||{};for(const[nf,c]of Object.entries(fT))if(c>=2)for(const pp of(CONFIG.panelFamilies[nf]||[]))if(C.ank(pp)===a)cnt++;return cnt>=3}
fiftyRate(){const rec=this.s.recent.slice(-30);if(rec.length<10)return 0;let cnt=0,str=0;for(const r of rec){if(r.closePanel){cnt++;if(r.openPanel&&r.closePanel)str++}}return cnt>0?str/cnt:0}
jumpTest(){const rec=this.s.recent.slice(-JTC.lookback);if(rec.length<JTC.lookback)return{cutBoost:1,posBoost:1};let cs=0,ps=0;for(let i=1;i<rec.length;i++){const pv=C.sp(rec[i-1].openPanel),cu=C.sp(rec[i].openPanel);if(!pv||!cu)continue;if(C.cut(pv)===cu)cs++;let d=0;for(let k=0;k<3;k++)if(pv[k]!==cu[k])d++;if(d<=1)ps++}const cf=cs/(rec.length-1),pf=ps/(rec.length-1);return{cutBoost:cf>JTC.cutShiftThreshold?JTC.inverseMultiplier:1,posBoost:pf>JTC.positionalOffsetThreshold?JTC.inverseMultiplier:1}}

predict(td,ls,W,adaptive,crossBoost){if(!this.st.panel)return null;const s=this.s,sig=[];const push=(p,sc,src)=>{const sv=C.sp(p);if(!sv||!C.ok(sv))return;sig.push({panel:sv,score:sc,src})};
const sp=this.st.panel,sa=this.st.ank,sf=this.st.fam,sj=this.st.jodi,scp=this.st.cp,jt=this.jumpTest();
const pT=s.panelTrans[sp]||{},pTt=Object.values(pT).reduce((a,b)=>a+b,0);if(pTt>0)for(const[n,c]of Object.entries(pT))push(n,(c/pTt)*W.PANEL,'PANEL');
const aT=s.ankTrans[String(sa)]||{},aTt=Object.values(aT).reduce((a,b)=>a+b,0);if(aTt>0)for(const[n,c]of Object.entries(aT)){const ak=+n,st=this.strongAnk(ak)?W.ANK*.5:0;for(const p of(A2P[ak]||[]))push(p,(c/aTt)*W.ANK+st,'ANK')}
const fT=s.famTrans[sf]||{},fTt=Object.values(fT).reduce((a,b)=>a+b,0);if(fTt>0)for(const[n,c]of Object.entries(fT))for(const p of(CONFIG.panelFamilies[n]||[]))push(p,(c/fTt)*W.FAMILY,'FAMILY');
if(s.recent.length>=2){const l=s.recent.slice(-2).map(x=>x.openPanel),c2=s.chain2[l.join('|')]||{},t=Object.values(c2).reduce((a,b)=>a+b,0);if(t>0)for(const[n,c]of Object.entries(c2))push(n,(c/t)*W.CHAIN2,'CHAIN2')}
if(s.recent.length>=3){const l=s.recent.slice(-3).map(x=>x.openPanel),c3=s.chain3[l.join('|')]||{},t=Object.values(c3).reduce((a,b)=>a+b,0);if(t>0)for(const[n,c]of Object.entries(c3))push(n,(c/t)*W.CHAIN3,'CHAIN3')}
const dw=C.dow(td);if(dw>=0&&s.dowP[dw].length>0){const f={};for(const p of s.dowP[dw])f[p]=(f[p]||0)+1;const t=Object.values(f).reduce((a,b)=>a+b,0),dW=W.DOW*((DW.dowMarkov||1.3)+(DW.dowNgram||1.2))/2;for(const[p,c]of Object.entries(f))push(p,(c/t)*dW,'DOW')}
if(sp){const tr={FWD_1:[...sp].map(d=>(+d+1)%10).join(''),BWD_1:[...sp].map(d=>(+d+9)%10).join(''),CUT:[...sp].map(d=>(+d+5)%10).join('')};for(const tp of Object.keys(tr)){const nx=s.rotTrans[tp]||{},t=Object.values(nx).reduce((a,b)=>a+b,0);if(t>0)for(const[n,c]of Object.entries(nx))push(n,(c/t)*W.ROT,'ROT_'+tp)}}
if(sp){const cut=C.cut(sp),cn=s.cutTrans[cut]||{},t=Object.values(cn).reduce((a,b)=>a+b,0);if(t>0)for(const[p,c]of Object.entries(cn))push(p,(c/t)*W.CUT*jt.cutBoost,'CUT')}
if(scp)for(const lc of scp){const cT=s.cpTrans[lc]||{},t=Object.values(cT).reduce((a,b)=>a+b,0);if(t>0)for(const[nc,c]of Object.entries(cT))for(const p of ALL)if(C.cp(p).includes(nc))push(p,(c/t)*W.CP,'CP')}
if(sj&&sj!=='--'){const jT=s.jodiTrans[sj]||{},t=Object.values(jT).reduce((a,b)=>a+b,0);if(t>0)for(const[nj,c]of Object.entries(jT))for(const p of(A2P[+nj[0]]||[]))push(p,(c/t)*W.JODI,'JODI')}
const r28=s.recent.slice(-28),rF={},dk=DW.rollingDecay||1;r28.forEach((r,i)=>{if(r.openPanel)rF[r.openPanel]=(rF[r.openPanel]||0)+Math.pow(dk,r28.length-i)});const rT=Object.values(rF).reduce((a,b)=>a+b,0);if(rT>0)for(const[p,c]of Object.entries(rF))push(p,(c/rT)*W.RECENT,'RECENT');
if(this.st.sangam){const aST=s.afterSangam.panels||{},t=Object.values(aST).reduce((a,b)=>a+b,0);if(t>0)for(const[p,c]of Object.entries(aST))push(p,(c/t)*W.AFTER_SANGAM,'AFTER_SANGAM')}
if(this.st.half){const aHT=s.afterHalfSangam.panels||{},t=Object.values(aHT).reduce((a,b)=>a+b,0);if(t>0)for(const[p,c]of Object.entries(aHT))push(p,(c/t)*W.AFTER_HALF,'AFTER_HALF')}
const fpT=Object.values(s.freq.panel).reduce((a,b)=>a+b,0);if(fpT>0)for(const[p,c]of Object.entries(s.freq.panel))push(p,(c/fpT)*W.FREQ_PANEL,'FREQ_PANEL');
const faT=Object.values(s.freq.ank).reduce((a,b)=>a+b,0);if(faT>0)for(const[ak,c]of Object.entries(s.freq.ank))for(const p of(A2P[+ak]||[]))push(p,(c/faT)*W.FREQ_ANK,'FREQ_ANK');
const fjT=Object.values(s.freq.jodi).reduce((a,b)=>a+b,0);if(fjT>0)for(const[nj,c]of Object.entries(s.freq.jodi))for(const p of(A2P[+nj[0]]||[]))push(p,(c/fjT)*W.FREQ_JODI,'FREQ_JODI');
const ffT=Object.values(s.freq.fam).reduce((a,b)=>a+b,0);if(ffT>0)for(const[nf,c]of Object.entries(s.freq.fam))for(const p of(CONFIG.panelFamilies[nf]||[]))push(p,(c/ffT)*W.FREQ_FAM,'FREQ_FAM');
if(sp){const pcp=sp.split('').map((d,i)=>{const m=s.posChanges[i]||{},top=Object.entries(m).sort((a,b)=>b[1]-a[1])[0];return top?top[0]:d}).join('');if(C.ok(pcp))push(pcp,W.POS_CHANGE*jt.posBoost,'POS_CHANGE')}
if(s.backwardLog[sp]){const bl=s.backwardLog[sp],bm={};for(const p of bl)bm[p]=(bm[p]||0)+1;const bt=bl.length;for(const[p,c]of Object.entries(bm))push(p,(c/bt)*W.BACKWARD,'BACKWARD')}
if(s.forwardLog[sp]){const fl=s.forwardLog[sp],fm={};for(const p of fl)fm[p]=(fm[p]||0)+1;const ft=fl.length;for(const[p,c]of Object.entries(fm))push(p,(c/ft)*W.FORWARD_LOG,'FORWARD_LOG')}
if(sj&&sj!=='--'){const lb=C.berij(sj);if(lb!=null&&s.berijTrans[String(lb)]){const bT=s.berijTrans[String(lb)],t=Object.values(bT).reduce((a,b)=>a+b,0);if(t>0)for(const[nb,c]of Object.entries(bT))for(const p of(A2P[+nb]||[]))push(p,(c/t)*W.BERIJ,'BERIJ')}}
if(sj&&sj!=='--'){const lf=C.farak(sj);if(lf!=null&&s.farakTrans[String(lf)]){const fT2=s.farakTrans[String(lf)],t=Object.values(fT2).reduce((a,b)=>a+b,0);if(t>0)for(const[nf,c]of Object.entries(fT2))for(const p of ALL){const tj=String(C.ank(p)).padStart(2,'0');if(C.farak(tj)===+nf)push(p,(c/t)*W.FARAK,'FARAK')}}}
if(s.recent.length>=5){const md=s.recent.slice(-5).map(x=>x.openPanel),mdF={};for(const p of md)if(p)mdF[p]=(mdF[p]||0)+1;const t=Object.values(mdF).reduce((a,b)=>a+b,0);if(t>0)for(const[p,c]of Object.entries(mdF))push(p,(c/t)*W.MULTI_DAY,'MULTI_DAY')}
if(s.recent.length>=15){const seen=new Set(s.recent.slice(-15).map(x=>x.openPanel)),popT=Object.values(s.freq.panel).reduce((a,b)=>a+b,0);if(popT>0)for(const[p,c]of Object.entries(s.freq.panel))if(!seen.has(p))push(p,(c/popT)*W.IMAGINE,'IMAGINE')}
if(ls)for(const li of ls){if(li.gap!==1)continue;if(li.field==='openPanel'&&li.targetValue)push(li.targetValue,W.LINE_PANEL*li.confidence,'LINE');if(li.field==='openAnk'&&li.targetValue!==undefined)for(const p of(A2P[li.targetValue]||[]))push(p,W.LINE_ANK*li.confidence,'LINE_ANK');if(li.field==='family'&&li.targetValue)for(const p of(CONFIG.panelFamilies[li.targetValue]||[]))push(p,W.LINE_FAM*li.confidence,'LINE_FAM')}
if(crossBoost)for(const[p,w]of Object.entries(crossBoost))push(p,w,'CROSS_MARKET');
if(adaptive&&adaptive.multipliers)for(const s2 of sig){const mult=adaptive.multipliers[s2.src]||1;s2.score*=mult}
const bp=new Map();for(const ss of sig){if(!bp.has(ss.panel))bp.set(ss.panel,{panel:ss.panel,score:0,srcs:new Set()});const e=bp.get(ss.panel);e.score+=ss.score;e.srcs.add(ss.src)}
let arr=[...bp.values()].sort((a,b)=>{if(Math.abs(b.score-a.score)>5)return b.score-a.score;return b.srcs.size-a.srcs.size});
const filt=arr.filter(x=>x.panel!==sp);if(filt.length>0)arr=filt;
const cm2=this.cons.mult();arr=arr.map(x=>({...x,score:x.score*cm2}));arr.sort((a,b)=>b.score-a.score);
if(arr.length>0){const top=arr[0],topPop=s.popularPanel[top.panel]||0;if(topPop>=3){top.score*=.7;top.srcs.add('DODGE_POP')}arr.sort((a,b)=>b.score-a.score)}
const primary=arr[0]?arr[0].panel:null,srcs=arr[0]?[...arr[0].srcs]:[],alts=arr.slice(1,4).map(a=>a.panel);
if(primary){const fm=C.fam(primary);if(fm)for(const sib of(CONFIG.panelFamilies[fm]||[]))if(sib!==primary&&!alts.includes(sib)&&alts.length<5)alts.push(sib);const cu=C.cut(primary);if(cu&&cu!==primary&&C.ok(cu)&&!alts.includes(cu)&&alts.length<6)alts.push(cu)}
const pa=primary?C.ank(primary):null,jodis=this.pJodi(pa,sj),cl=this.pClose(primary,s.recent,s),integ=this.integrity(primary,pa,jodis,cl),fifty=this.fiftyRate();
if(fifty<.5&&arr.length>4){const extra=arr.slice(4,7).map(a=>a.panel);for(const p of extra)if(!alts.includes(p)&&p!==primary)alts.push(p)}
return{panel:primary||'---',alternates:alts.slice(0,6),openAnk:pa,jodi:jodis[0]||'--',jodiAlts:jodis.slice(1,4),closePanel:cl.panel,closeAnk:cl.ank,closeAlternates:cl.alternates||[],sources:srcs,strongAnk:pa!==null&&this.strongAnk(pa),integrity:integ,fiftyRule:{rate:(fifty*100).toFixed(1)+'%',pass:fifty>=.5},consequence:this.cons.state,profit:this.profit.state,topScores:arr.slice(0,5).map(x=>({panel:x.panel,score:x.score.toFixed(1),srcs:[...x.srcs]}))}}

integrity(p,a,j,c){const i=[];if(!p||!C.ok(p))i.push('invalid_panel');if(a===null)i.push('null_ank');if(!j.length)i.push('no_jodi');if(!c||c.panel==='---')i.push('invalid_close');if(!c||c.ank===null||c.ank===undefined)i.push('null_close_ank');if(j.length&&a!==null&&+j[0][0]!==a)i.push('jodi_ank_mismatch');if(p&&!C.fam(p))i.push('no_family');return{ok:i.length===0,issues:i}}

pJodi(pa,lj){if(!lj||lj==='--'||pa===null)return[];const s=this.s,cd=[],jT=s.jodiTrans[lj]||{};for(const[nj,c]of Object.entries(jT)){if(+nj[0]!==pa)continue;cd.push({jodi:nj,weight:c})}
const ljf=C.jfam(lj);if(ljf){const jf=s.jodiFamTrans[ljf]||{};for(const[nf,ct]of Object.entries(jf))for(const jodi of(CONFIG.jodiFamilies[nf]||[])){if(+jodi[0]!==pa)continue;cd.push({jodi,weight:ct*.5})}}
cd.sort((a,b)=>b.weight-a.weight);const seen=new Set(),out=[];for(const c of cd)if(!seen.has(c.jodi)&&C.jfam(c.jodi)){seen.add(c.jodi);out.push(c.jodi)}
if(!out.length){for(const[nj,c]of Object.entries(jT)){if(+nj[0]===pa&&C.jfam(nj)){out.push(nj);if(out.length>=3)break}}}return out.slice(0,3)}

// ---- REAL CLOSE PREDICTION ----
pClose(top,rec,s){
  const cand={};
  const add=(p,w)=>{const sp=C.sp(p);if(!sp||!C.ok(sp))return;cand[sp]=(cand[sp]||0)+w};
  const tot=m=>{const t=Object.values(m).reduce((a,b)=>a+b,0);return t>0?t:1};
  const pa=top?C.ank(top):null;
  // 1. openPanel → closePanel
  if(top){const m=s.closePanelTrans[top]||{},t=tot(m);for(const[c,w]of Object.entries(m))add(c,w/t*60)}
  // 2. openAnk → closePanel
  if(pa!==null){const m=s.closeFromOpenAnk[String(pa)]||{},t=tot(m);for(const[c,w]of Object.entries(m))add(c,w/t*40)}
  // 3. last close CP pair → next close CP pair
  if(rec.length){const lc=rec[rec.length-1].closePanel;if(lc&&C.ok(lc))for(const lp of C.cp(lc)){const tr=s.closeCpTrans[lp]||{},t=tot(tr);for(const[ncp,w]of Object.entries(tr))for(const p of ALL)if(C.cp(p).includes(ncp))add(p,w/t*25)}}
  // 4. weak fallback — same-ank family as open
  if(pa!==null&&A2P[pa])for(const p of A2P[pa])add(p,5);
  const arr=Object.entries(cand).sort((a,b)=>b[1]-a[1]);
  if(!arr.length)return{panel:'---',ank:null,alternates:[]};
  // close ank prediction: openAnk → closeAnk
  let closeAnk=null;
  if(pa!==null){const m=s.closeAnkTrans[String(pa)]||{},t=tot(m);const best=Object.entries(m).sort((a,b)=>b[1]-a[1])[0];if(best)closeAnk=+best[0]}
  // prefer close-panel candidates whose ank matches predicted close ank
  if(closeAnk!==null)arr.sort((a,b)=>{const ma=C.ank(a[0])===closeAnk?1:0,mb=C.ank(b[0])===closeAnk?1:0;return ma!==mb?mb-ma:b[1]-a[1]});
  const primary=arr[0][0];
  if(closeAnk===null)closeAnk=C.ank(primary);
  return{panel:primary,ank:closeAnk,alternates:arr.slice(1,4).map(x=>x[0])}
}}

function nD(s){s=String(s).trim().replace(/\s+/g,'');const m=s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);if(!m)return null;let[,d,mo,y]=m;if(y.length===2)y=(+y>50?'19':'20')+y;return d.padStart(2,'0')+'/'+mo.padStart(2,'0')+'/'+y}
function pR(t){let s=String(t).trim().replace(/\s+/g,' ').replace(/\s*[Tt][Oo]\s*/g,' to ');const p=s.split(' to ');if(p.length!==2)return null;const a=nD(p[0]),b=nD(p[1]);return a&&b?{start:a,end:b}:null}
function nP(t){const c=String(t).replace(/\s/g,'').trim();return/^\d{3}$/.test(c)?c:null}function nJ(t){const c=String(t).replace(/\s/g,'').trim();return/^\d{2}$/.test(c)?c:null}
function parseAll(fp){const $=cheerio.load(fs.readFileSync(fp,'utf8'));const h1=$('h1').first().text().trim(),mk=h1?h1.replace(/\s*PANEL\s*CHART\s*/i,'').trim().toUpperCase():'UNKNOWN';const ts=$('table').toArray(),recs=[];
for(const tEl of ts){const rows=$(tEl).find('tr').toArray();let hI=-1;for(let i=0;i<Math.min(8,rows.length);i++){const c=$(rows[i]).find('td,th').map((_,x)=>$(x).text().trim()).get();if(c[0]&&c[0].toLowerCase()==='date'){hI=i;break}}if(hI===-1)continue;
for(let i=hI+1;i<rows.length;i++){const c=$(rows[i]).find('td').map((_,x)=>$(x).text().trim()).get();if(c.length<4)continue;const w=pR(c[0]);if(!w)continue;const days=Math.floor((c.length-1)/3);for(let d=0;d<days;d++){const oP=nP(c[1+d*3]),j=nJ(c[2+d*3]),cP=nP(c[3+d*3]);if(!oP&&!cP)continue;recs.push({date:C.add(w.start,d),marketName:mk,openPanel:oP||'---',jodi:j||'--',closePanel:cP||'---'})}}}return recs}
function loadAll(){const f=CONFIG.settings.htmlInputFolder;if(!fs.existsSync(f)){console.error('[ERROR] '+f+' not found');return{}}const files=fs.readdirSync(f).filter(x=>x.endsWith('.html')||x.endsWith('.htm')),all=[];for(const fi of files)all.push(...parseAll(path.join(f,fi)));const seen=new Set(),bm={};for(const r of all){const k=r.marketName+'|'+r.date;if(seen.has(k))continue;seen.add(k);if(!bm[r.marketName])bm[r.marketName]=[];bm[r.marketName].push(r)}for(const m of Object.keys(bm))bm[m].sort((a,b)=>C.ms(a.date)-C.ms(b.date));return bm}
function crossM(bm){const r={};for(let i=0;i<ALL_MKTS.length;i++)for(let j=i+1;j<ALL_MKTS.length;j++){const m1=ALL_MKTS[i],m2=ALL_MKTS[j];if(!bm[m1]||!bm[m2])continue;const eMap={};for(const x of bm[m1])eMap[x.date]=x;let mt=0,t=0;for(const x of bm[m2]){const e=eMap[x.date];if(!e)continue;t++;if(C.ank(e.openPanel)===C.ank(x.openPanel))mt++}if(t>100)r[m1+'→'+m2]={ankRate:mt/t,samples:t}}return r}
const SIGS=['PANEL','ANK','FAMILY','CHAIN2','CHAIN3','DOW','ROT','CUT','CP','JODI','RECENT','AFTER_SANGAM','AFTER_HALF','FREQ_PANEL','FREQ_ANK','FREQ_JODI','FREQ_FAM','POS_CHANGE','BACKWARD','FORWARD_LOG','BERIJ','FARAK','MULTI_DAY','IMAGINE'];
function runAttribution(history,days){if(history.length<60+days)return null;const br=new Brain();for(let i=0;i<60;i++)br.add(history[i]);const stats={};for(const sig of SIGS)stats[sig]={fires:0,hits:0,ankHits:0};const start=history.length-days;
for(let i=Math.max(60,start);i<history.length;i++){const tg=history[i],aP=C.sp(tg.openPanel);if(!aP){br.add(tg);continue}const aA=C.ank(aP);const sp=br.st.panel,sa=br.st.ank,sf=br.st.fam,sj=br.st.jodi,scp=br.st.cp;const tops={};const t1=m=>{const e=Object.entries(m).sort((a,b)=>b[1]-a[1]);return e.length?e[0][0]:null};
tops.PANEL=t1(br.s.panelTrans[sp]||{});const aT=br.s.ankTrans[String(sa)]||{},at=t1(aT);if(at!==null){const ps=A2P[+at]||[];if(ps.length)tops.ANK=ps[0]}
const fT=br.s.famTrans[sf]||{},ft=t1(fT);if(ft!==null){const ps=CONFIG.panelFamilies[ft]||[];if(ps.length)tops.FAMILY=ps[0]}
if(br.s.recent.length>=2){const l=br.s.recent.slice(-2).map(x=>x.openPanel);tops.CHAIN2=t1(br.s.chain2[l.join('|')]||{})}if(br.s.recent.length>=3){const l=br.s.recent.slice(-3).map(x=>x.openPanel);tops.CHAIN3=t1(br.s.chain3[l.join('|')]||{})}
const dw=C.dow(tg.date);if(dw>=0&&br.s.dowP[dw].length>0){const f={};for(const p of br.s.dowP[dw])f[p]=(f[p]||0)+1;tops.DOW=t1(f)}
if(sp){const tr={FWD_1:[...sp].map(d=>(+d+1)%10).join(''),BWD_1:[...sp].map(d=>(+d+9)%10).join(''),CUT:[...sp].map(d=>(+d+5)%10).join('')},agg={};for(const tp of Object.keys(tr)){const nx=br.s.rotTrans[tp]||{};for(const[n,c]of Object.entries(nx))agg[n]=(agg[n]||0)+c}tops.ROT=t1(agg)}
if(sp){const cut=C.cut(sp);tops.CUT=t1(br.s.cutTrans[cut]||{})}
if(scp){const agg={};for(const lc of scp){const cT=br.s.cpTrans[lc]||{};for(const[nc,c]of Object.entries(cT))agg[nc]=(agg[nc]||0)+c}const e=Object.entries(agg).sort((a,b)=>b[1]-a[1]);for(const[nc]of e){const cd=ALL.filter(p=>C.cp(p).includes(nc));if(cd.length){tops.CP=cd[0];break}}}
if(sj&&sj!=='--'){const e=Object.entries(br.s.jodiTrans[sj]||{}).sort((a,b)=>b[1]-a[1]);if(e.length){const nj=e[0][0],ps=A2P[+nj[0]]||[];if(ps.length)tops.JODI=ps[0]}}
const r28=br.s.recent.slice(-28),rF={};for(const r of r28)if(r.openPanel)rF[r.openPanel]=(rF[r.openPanel]||0)+1;tops.RECENT=t1(rF);
if(br.st.sangam)tops.AFTER_SANGAM=t1(br.s.afterSangam.panels||{});if(br.st.half)tops.AFTER_HALF=t1(br.s.afterHalfSangam.panels||{});
tops.FREQ_PANEL=t1(br.s.freq.panel);const faT=Object.values(br.s.freq.ank).reduce((a,b)=>a+b,0);if(faT>0){let b1=null,bc=0;for(const[ak,c]of Object.entries(br.s.freq.ank))if(c>bc){bc=c;b1=ak}if(b1!==null){const ps=A2P[+b1]||[];if(ps.length)tops.FREQ_ANK=ps[0]}}
const fjT=Object.values(br.s.freq.jodi).reduce((a,b)=>a+b,0);if(fjT>0){let b1=null,bc=0;for(const[nj,c]of Object.entries(br.s.freq.jodi))if(c>bc){bc=c;b1=nj}if(b1!==null){const ps=A2P[+b1[0]]||[];if(ps.length)tops.FREQ_JODI=ps[0]}}
const ffT=Object.values(br.s.freq.fam).reduce((a,b)=>a+b,0);if(ffT>0){let b1=null,bc=0;for(const[nf,c]of Object.entries(br.s.freq.fam))if(c>bc){bc=c;b1=nf}if(b1!==null){const ps=CONFIG.panelFamilies[b1]||[];if(ps.length)tops.FREQ_FAM=ps[0]}}
if(sp){const pcp=sp.split('').map((d,i)=>{const m=br.s.posChanges[i]||{},top=Object.entries(m).sort((a,b)=>b[1]-a[1])[0];return top?top[0]:d}).join('');if(C.ok(pcp))tops.POS_CHANGE=pcp}
if(br.s.backwardLog[sp]){const bl=br.s.backwardLog[sp],bm={};for(const p of bl)bm[p]=(bm[p]||0)+1;tops.BACKWARD=t1(bm)}
if(br.s.forwardLog[sp]){const fl=br.s.forwardLog[sp],fm={};for(const p of fl)fm[p]=(fm[p]||0)+1;tops.FORWARD_LOG=t1(fm)}
if(sj&&sj!=='--'){const lb=C.berij(sj);if(lb!=null&&br.s.berijTrans[String(lb)]){const bT=br.s.berijTrans[String(lb)],t=Object.values(bT).reduce((a,b)=>a+b,0);if(t>0){let b1=null,bc=0;for(const[nb,c]of Object.entries(bT))if(c>bc){bc=c;b1=nb}if(b1!==null){const ps=A2P[+b1]||[];if(ps.length)tops.BERIJ=ps[0]}}}}
if(sj&&sj!=='--'){const lf=C.farak(sj);if(lf!=null&&br.s.farakTrans[String(lf)]){const fT2=br.s.farakTrans[String(lf)],t=Object.values(fT2).reduce((a,b)=>a+b,0);if(t>0){let b1=null,bc=0;for(const[nf,c]of Object.entries(fT2))if(c>bc){bc=c;b1=nf}if(b1!==null){for(const p of ALL){const tj=String(C.ank(p)).padStart(2,'0');if(C.farak(tj)===+b1){tops.FARAK=p;break}}}}}}
if(br.s.recent.length>=5){const md=br.s.recent.slice(-5).map(x=>x.openPanel),mdF={};for(const p of md)if(p)mdF[p]=(mdF[p]||0)+1;tops.MULTI_DAY=t1(mdF)}
if(br.s.recent.length>=15){const seen=new Set(br.s.recent.slice(-15).map(x=>x.openPanel)),popT=Object.values(br.s.freq.panel).reduce((a,b)=>a+b,0);if(popT>0){let b1=null,bc=0;for(const[p,c]of Object.entries(br.s.freq.panel))if(!seen.has(p)&&c>bc){bc=c;b1=p}if(b1)tops.IMAGINE=b1}}
for(const sig of SIGS){const top=tops[sig];if(!top)continue;const st=stats[sig];st.fires++;const sp2=C.sp(top);if(sp2===aP)st.hits++;if(C.ank(sp2)===aA)st.ankHits++}
br.add(tg)}return stats}
function computeAdaptive(stats){if(!stats)return null;const RANDOM_EXACT=1/220,mults={},bayes={};for(const[sig,st]of Object.entries(stats)){if(st.fires<30){mults[sig]=1;continue}const hr=st.hits/st.fires,lift=hr/RANDOM_EXACT,prior=10,evidence=st.fires;const bl=(prior*1.0+evidence*lift)/(prior+evidence);let mult=.5+.5*bl;mult=Math.max(.3,Math.min(2.5,mult));mults[sig]=mult;bayes[sig]=+bl.toFixed(2)}return{multipliers:mults,bayesian:bayes}}
function seedConsequence(market,history,br){const W=getW(market),sb=new Brain(),ss=Math.max(60,history.length-20);for(let i=0;i<ss;i++)sb.add(history[i]);for(let i=ss;i<history.length;i++){const tg=history[i],pred=sb.predict(tg.date,[],W,null,null);if(pred){const aP=C.sp(tg.openPanel),pP=C.sp(pred.panel),hit=pP===aP||pred.alternates.map(a=>C.sp(a)).includes(aP);sb.rec(hit)}sb.add(tg)}br.cons=sb.cons;br.profit=sb.profit}
function fullBacktest(market,history){if(!history||history.length<60)return{market,rows:[],note:'insufficient'};const br=new Brain();for(let i=0;i<60;i++)br.add(history[i]);const W=getW(market),rows=[],rebuild=new Set();for(let i=60;i<history.length;i++)if(i%20===0||i>=history.length-20)rebuild.add(i);
for(let i=60;i<history.length;i++){const tg=history[i];let ls=[];if(rebuild.has(i)){const le=new LE();le.build(history.slice(0,i));ls=le.predict(history.slice(0,i))}const pred=br.predict(tg.date,ls,W,null,null);if(!pred){br.add(tg);continue}
const aP=C.sp(tg.openPanel),aA=C.ank(aP),aF=C.fam(aP),pP=C.sp(pred.panel);const ex=pP===aP,alt=!ex&&pred.alternates.map(a=>C.sp(a)).includes(aP);const akH=pred.openAnk===aA,jH=pred.jodi===tg.jodi,fH=C.fam(pP)===aF;const pCP=C.cp(pP),aCP=C.cp(aP),cpH=pCP.some(p=>aCP.includes(p));
const tcp=C.sp(tg.closePanel),clH=tcp!==null&&C.sp(pred.closePanel)===tcp,clAnkH=tcp!==null&&pred.closeAnk===C.ank(tcp);
let sh='MISS';if(ex)sh='EXACT';else if(alt)sh='ALT';else{if(i>0&&pP===C.sp(history[i-1].openPanel))sh='SHIFT-1';if(sh==='MISS'&&i+1<history.length&&pP===C.sp(history[i+1].openPanel))sh='SHIFT+1';if(sh==='MISS'&&i>1&&pP===C.sp(history[i-2].openPanel))sh='SHIFT-2';if(sh==='MISS'&&i+2<history.length&&pP===C.sp(history[i+2].openPanel))sh='SHIFT+2'}
br.rec(ex||alt);rows.push({predictDate:tg.date,actual:tg.openPanel+' / '+tg.jodi+' / '+tg.closePanel,panel:pred.panel,alternates:pred.alternates,openAnk:pred.openAnk,jodi:pred.jodi,closePanel:pred.closePanel,closeAnk:pred.closeAnk,closeAlternates:pred.closeAlternates,sources:pred.sources,shift:sh,exact:ex,altHit:alt,ankHit:akH,jodiHit:jH,famHit:fH,cpHit:cpH,closeHit:clH,closeAnkHit:clAnkH,integrity:pred.integrity.ok,fiftyPass:pred.fiftyRule.pass});br.add(tg)}
return{market,rows,note:null,consequence:br.cons.state,profit:br.profit.state}}
function todayPrediction(market,history,bm,cm){if(!history||history.length<60)return null;const W=getW(market),br=new Brain();for(const r of history)br.add(r);const lastDate=br.st.date,predictFor=C.add(lastDate,1);const le=new LE();le.build(history);const ls=le.predict(history);
const attr=runAttribution(history,30),adaptive=computeAdaptive(attr);seedConsequence(market,history,br);
const crossBoost={},mi=ALL_MKTS.indexOf(market);for(let j=0;j<mi;j++){const pm=ALL_MKTS[j];if(!bm[pm]||!bm[pm].length)continue;const pl=bm[pm][bm[pm].length-1],pA=C.ank(pl.openPanel),corr=cm[pm+'→'+market];if(corr&&corr.ankRate>0.12)for(const p of(A2P[pA]||[]))crossBoost[p]=(crossBoost[p]||0)+corr.ankRate*20}
const pred=br.predict(predictFor,ls,W,adaptive,crossBoost);if(!pred)return null;const g1=ls.filter(x=>x.gap===1).length;
return{market,lastDate,predictFor,...pred,stats:{samples:history.length,lines:le.lines.length,triggers_gap1:g1,triggers_all:ls.length,sangam:br.s.sangamCount,halfSangam:br.s.halfSangamCount,crossMarket:Object.keys(crossBoost).length,adaptive:adaptive?{signals:Object.keys(adaptive.multipliers).length,bayesian:adaptive.bayesian}:null}}}
(async()=>{const t0=Date.now();
console.log('=====================================================');
console.log('LORD SHIVA v24 FINAL — ALL 62 FIXES + REAL CLOSE LOGIC');
console.log('=====================================================');
if(MKTS.length!==ALL_MKTS.length)console.log('[FILTER] Running '+MKTS.length+'/'+ALL_MKTS.length+' market(s): '+MKTS.join(', '));
console.log('[1/5] Loading HTML (all tables, read-only)...');
const bm=loadAll();console.log('  Markets loaded: '+Object.keys(bm).length+' (from HTML)');
for(const m of MKTS){if(!bm[m]){console.log('  '+m.padEnd(18)+' [SKIP]');continue}console.log('  '+m.padEnd(18)+' '+String(bm[m].length).padStart(5)+' records, last='+bm[m][bm[m].length-1].date)}
console.log('\n[2/5] Cross-market correlations...');
const cm=crossM(bm),topCM=Object.entries(cm).filter(([k])=>MKTS.some(m=>k.includes(m))).sort((a,b)=>b[1].ankRate-a[1].ankRate).slice(0,5);
for(const[k,v]of topCM)console.log('  '+k+': '+(v.ankRate*100).toFixed(1)+'% (n='+v.samples+')');
console.log('\n[3/5] Full history backtest...');
const bts=[];for(const m of MKTS){if(!bm[m])continue;const b=fullBacktest(m,bm[m]);bts.push(b);console.log('  '+m.padEnd(18)+' '+String(b.rows.length).padStart(5)+' steps')}
console.log('\n[4/5] Today predictions (with self-learning + cross-market + close)...');
const preds=[];for(const m of MKTS){if(!bm[m])continue;const p=todayPrediction(m,bm[m],bm,cm);if(p)preds.push(p)}
console.log('\n[5/5] Writing outputs...');
const md=[];
md.push('# Lord Shiva v24 — Final Edition (Real Close Logic)');md.push('');md.push('**Generated:** '+new Date().toISOString());md.push('');
md.push('**All 62 fixes + real close learning:** gap filter · pair confidence · balanced weights · dodge→alts · cpTrans CP · strict jodi · CUT fixed · PANEL/FORWARD_LOG distinct · ROT.SAME removed · ONE_DROP active · all 24 brain buckets active · no cache · all tables · marketWeights · defaultWeights · jumpTestConfig · imagine · multiDay · bayesian · rollingDecay · cross-market boost · 50% rule threshold · popularity dodge · consequence · profit · integrity · auto-balance · self-learning · **closePanelTrans/closeAnkTrans/closeFromOpenAnk/closeCpTrans** · close-ank validity · close alternates.');md.push('');
md.push('## Cross-Market Correlations (Top 5)');md.push('');md.push('| Pair | Ank Match | Samples |');md.push('|---|---|---|');
for(const[k,v]of topCM)md.push('| '+k+' | '+(v.ankRate*100).toFixed(1)+'% | '+v.samples+' |');md.push('');
md.push('## Today Predictions');md.push('');
for(const p of preds){md.push('### '+p.market);md.push('');md.push('**Last:** '+p.lastDate+' → **Predict For:** '+p.predictFor);md.push('');
md.push('| Field | Value |');md.push('|---|---|');
md.push('| Open Panel | **'+p.panel+'** |');md.push('| Open Alternates | '+(p.alternates.join(', ')||'-')+' |');md.push('| Open Ank | '+p.openAnk+(p.strongAnk?' **[STRONG]**':'')+' |');md.push('| Primary Jodi | **'+p.jodi+'** |');md.push('| Alt Jodis | '+(p.jodiAlts.join(', ')||'-')+' |');
md.push('| Close Panel | **'+p.closePanel+'** |');md.push('| Close Alternates | '+((p.closeAlternates||[]).join(', ')||'-')+' |');md.push('| Close Ank | **'+p.closeAnk+'** |');
md.push('| Sources | '+(p.sources.slice(0,10).join(', ')||'-')+' |');
md.push('| Integrity | '+(p.integrity.ok?'✓ PASS':'⚠ '+p.integrity.issues.join(', '))+' |');md.push('| 50% Rule | '+p.fiftyRule.rate+' '+(p.fiftyRule.pass?'✓ PASS':'⚠ BELOW')+' |');
md.push('| Consequence | W:'+p.consequence.wins+' L:'+p.consequence.losses+' Streak:'+p.consequence.streak+' Risk:'+p.consequence.risk+' |');
md.push('| Profit (sim) | Trades:'+p.profit.trades+' Wins:'+p.profit.wins+' Net:'+p.profit.net+' EV:'+p.profit.expectedValue+' ROI:'+p.profit.roi+' |');
md.push('| Lines | total:'+p.stats.lines+' g1:'+p.stats.triggers_gap1+' all:'+p.stats.triggers_all+' |');
md.push('| Cross-Market | '+p.stats.crossMarket+' panels boosted |');
if(p.stats.adaptive){const bw=p.stats.adaptive.bayesian||{},tb=Object.entries(bw).sort((a,b)=>b[1]-a[1]).slice(0,5);md.push('| Self-Learning | '+tb.map(x=>x[0]+'='+x[1]+'x').join(', ')+' |')}
md.push('');md.push('**Top 5 Open Scores:**');md.push('');md.push('| Panel | Score | Sources |');md.push('|---|---|---|');
for(const t of p.topScores)md.push('| '+t.panel+' | '+t.score+' | '+t.srcs.join(', ')+' |');md.push('')}
md.push('## Full History Backtest');md.push('');
md.push('| Market | Steps | EXACT | ALT | SHIFT-1 | SHIFT+1 | SHIFT±2 | MISS | Ank | Jodi | Family | CP | Close | CloseAnk | IntFail | 50%Fail |');md.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
const gt={t:0,E:0,A:0,S1:0,SP1:0,S2:0,M:0,Ak:0,J:0,F:0,Cc:0,Cl:0,ClA:0,IF:0,FF:0};
for(const b of bts){if(!b.rows.length)continue;const c={t:b.rows.length,E:0,A:0,S1:0,SP1:0,S2:0,M:0,Ak:0,J:0,F:0,Cc:0,Cl:0,ClA:0,IF:0,FF:0};
for(const r of b.rows){if(r.shift==='EXACT')c.E++;else if(r.shift==='ALT')c.A++;else if(r.shift==='SHIFT-1')c.S1++;else if(r.shift==='SHIFT+1')c.SP1++;else if(r.shift==='SHIFT-2'||r.shift==='SHIFT+2')c.S2++;else c.M++;if(r.ankHit)c.Ak++;if(r.jodiHit)c.J++;if(r.famHit)c.F++;if(r.cpHit)c.Cc++;if(r.closeHit)c.Cl++;if(r.closeAnkHit)c.ClA++;if(!r.integrity)c.IF++;if(!r.fiftyPass)c.FF++}
md.push('| '+b.market+' | '+c.t+' | '+c.E+' | '+c.A+' | '+c.S1+' | '+c.SP1+' | '+c.S2+' | '+c.M+' | '+c.Ak+' | '+c.J+' | '+c.F+' | '+c.Cc+' | '+c.Cl+' | '+c.ClA+' | '+c.IF+' | '+c.FF+' |');
gt.t+=c.t;gt.E+=c.E;gt.A+=c.A;gt.S1+=c.S1;gt.SP1+=c.SP1;gt.S2+=c.S2;gt.M+=c.M;gt.Ak+=c.Ak;gt.J+=c.J;gt.F+=c.F;gt.Cc+=c.Cc;gt.Cl+=c.Cl;gt.ClA+=c.ClA;gt.IF+=c.IF;gt.FF+=c.FF}
md.push('| **TOTAL** | '+gt.t+' | '+gt.E+' | '+gt.A+' | '+gt.S1+' | '+gt.SP1+' | '+gt.S2+' | '+gt.M+' | '+gt.Ak+' | '+gt.J+' | '+gt.F+' | '+gt.Cc+' | '+gt.Cl+' | '+gt.ClA+' | '+gt.IF+' | '+gt.FF+' |');
md.push('');md.push('**Random:** Exact 0.455% · Ank 10% · Jodi 1% · Family 2.86% · Close ~0.45% · CloseAnk 10%');md.push('');
md.push('**Consequence + Profit:**');md.push('');md.push('| Market | Risk | Streak | Trades | Wins | Net | ROI |');md.push('|---|---|---|---|---|---|---|');
for(const b of bts){if(!b.rows.length)continue;md.push('| '+b.market+' | '+b.consequence.risk+' | '+b.consequence.streak+' | '+b.profit.trades+' | '+b.profit.wins+' | '+b.profit.net+' | '+b.profit.roi+' |')}
const suffix=MKTS.length===ALL_MKTS.length?'':'-'+MKTS.map(m=>m.replace(/[\s_]+/g,'_')).join('_');
fs.writeFileSync(path.join(OUT,'predictions-v24'+suffix+'.md'),md.join('\n'));
fs.writeFileSync(path.join(OUT,'predictions-v24'+suffix+'.json'),JSON.stringify({predictions:preds,backtests:bts,crossMarket:cm},null,2));
console.log('\n=====================================================');
console.log('TODAY PREDICTIONS (Open/Close):');
for(const p of preds)console.log(p.market.padEnd(18)+' Open:'+String(p.panel).padEnd(4)+'/'+String(p.openAnk).padEnd(2)+' Jodi:'+String(p.jodi).padEnd(3)+' Close:'+String(p.closePanel).padEnd(4)+'/'+String(p.closeAnk).padEnd(2)+' 50%:'+p.fiftyRule.rate+' Risk:'+p.consequence.risk);
console.log('\nBACKTEST ('+gt.t+' steps):');
console.log('  EXACT   : '+gt.E+' ('+(gt.E/gt.t*100).toFixed(2)+'%)');
console.log('  ALT     : '+gt.A+' ('+(gt.A/gt.t*100).toFixed(2)+'%)');
console.log('  SHIFT-1 : '+gt.S1+' ('+(gt.S1/gt.t*100).toFixed(2)+'%)');
console.log('  SHIFT+1 : '+gt.SP1+' ('+(gt.SP1/gt.t*100).toFixed(2)+'%)');
console.log('  SHIFT±2 : '+gt.S2);
console.log('  MISS    : '+gt.M+' ('+(gt.M/gt.t*100).toFixed(2)+'%)');
console.log('  Ank     : '+gt.Ak+' ('+(gt.Ak/gt.t*100).toFixed(2)+'%)');
console.log('  Jodi    : '+gt.J+' ('+(gt.J/gt.t*100).toFixed(2)+'%)');
console.log('  Family  : '+gt.F+' ('+(gt.F/gt.t*100).toFixed(2)+'%)');
console.log('  CP      : '+gt.Cc+' ('+(gt.Cc/gt.t*100).toFixed(2)+'%)');
console.log('  Close   : '+gt.Cl+' ('+(gt.Cl/gt.t*100).toFixed(2)+'%)');
console.log('  CloseAnk: '+gt.ClA+' ('+(gt.ClA/gt.t*100).toFixed(2)+'%)');
console.log('=====================================================');
console.log('DONE — '+((Date.now()-t0)/1000).toFixed(1)+'s');
console.log('Saved: output-v24/predictions-v24'+suffix+'.md');
console.log('Saved: output-v24/predictions-v24'+suffix+'.json');
console.log('=====================================================');
})().catch(e=>{console.error('ERROR:',e.message);console.error(e.stack);process.exit(1)});