/**
 * lord-shiva-v20-diagnostic.js
 * Fully isolated. Reads config.json + historical-html (READ-ONLY).
 * Writes ONLY to output-v20/.
 *
 * Purpose: full-history walk-forward diagnostic.
 *  - Brain-only full-history accuracy (fast)
 *  - Last-30-day detailed (with LineEngine, v19 fixes)
 *  - Mismatch case extraction
 *  - Feature-status audit
 */
const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');

const ROOT = __dirname;
const OUT = path.join(ROOT, 'output-v20');
if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

const CONFIG = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8').replace(/^\uFEFF/, ''));

const PANEL_TO_FAMILY = {};
for (const [fam, list] of Object.entries(CONFIG.panelFamilies)) for (const p of list) PANEL_TO_FAMILY[p] = fam;
const JODI_TO_FAMILY = {};
for (const [fam, list] of Object.entries(CONFIG.jodiFamilies)) for (const j of list) JODI_TO_FAMILY[j] = fam;
const ANK_TO_PANELS = {};
for (const [ank, list] of Object.entries(CONFIG.ankTable)) ANK_TO_PANELS[parseInt(ank, 10)] = list.slice();
const ALL_VALID_PANELS = Object.keys(PANEL_TO_FAMILY).sort();

const TARGET_MARKETS = ['SRIDEVI','TIME BAZAR','MUMBAI MORNING','RAJDHANI DAY','MILAN DAY','KALYAN','SRIDEVI NIGHT','MILAN NIGHT','RAJDHANI NIGHT','MAIN BAZAR'];
const MIN_HISTORY = 60;
const LAST_N_DETAIL = 30;

const WEIGHTS = {
  panelTrans: 100, ankTrans: 50, famTrans: 30, chain2: 150, chain3: 200,
  dow: 60, rotation: 40, cut: 40, cp: 30, jodi: 40, recent: 30,
  afterSangam: 100, afterHalfSangam: 40,
  line: 40, lineAnk: 15, lineFam: 12, strongAnk: 80,
  freqPanel: 20, freqAnk: 15, posChange: 15, forwardLog: 25
};

const Core = {
  sortPanel(p){ if(!p||!/^\d{3}$/.test(String(p)))return null; return String(p).split('').map(d=>parseInt(d,10)).sort((a,b)=>a-b).join(''); },
  isValidPanel(p){ const s=this.sortPanel(p); return s!==null && PANEL_TO_FAMILY[s]!==undefined; },
  panelToAnk(p){ const s=this.sortPanel(p); if(!s)return null; return (parseInt(s[0],10)+parseInt(s[1],10)+parseInt(s[2],10))%10; },
  panelFamily(p){ const s=this.sortPanel(p); return s?(PANEL_TO_FAMILY[s]||null):null; },
  jodiFamily(j){ return (!j||j.length!==2)?null:(JODI_TO_FAMILY[j]||null); },
  jodiBerij(j){ return (!j||j.length!==2)?null:(parseInt(j[0],10)+parseInt(j[1],10))%10; },
  cpOptions(p){ const s=this.sortPanel(p); if(!s)return []; return [...new Set([s.slice(0,2),s.slice(1),s[0]+s[2]])]; },
  cutDigits(p){ const s=this.sortPanel(p); if(!s)return null; return [...s].map(d=>(parseInt(d,10)+5)%10).join(''); },
  classifyRotation(a,b){ const sa=String(a),sb=String(b); if(sa===sb)return 'SAME'; if([...sa].map(d=>(parseInt(d,10)+1)%10).join('')===sb)return 'FWD_1'; if([...sa].map(d=>(parseInt(d,10)+9)%10).join('')===sb)return 'BWD_1'; if([...sa].map(d=>(parseInt(d,10)+5)%10).join('')===sb)return 'CUT'; return 'DIFF'; },
  getDOW(ds){ const [d,m,y]=ds.split('/').map(x=>parseInt(x,10)); return new Date(y,m-1,d).getDay(); },
  addDays(ds,n){ const [d,m,y]=ds.split('/').map(x=>parseInt(x,10)); const dt=new Date(y,m-1,d+n); return String(dt.getDate()).padStart(2,'0')+'/'+String(dt.getMonth()+1).padStart(2,'0')+'/'+dt.getFullYear(); },
  dateToMs(ds){ const [d,m,y]=ds.split('/').map(x=>parseInt(x,10)); return new Date(y,m-1,d).getTime(); },
  allTransforms(){ return {
    IDENTITY:v=>v, CUT:v=>[...v].map(d=>(parseInt(d,10)+5)%10).join(''), FWD_1:v=>[...v].map(d=>(parseInt(d,10)+1)%10).join(''),
    BWD_1:v=>[...v].map(d=>(parseInt(d,10)+9)%10).join(''), SORTED:v=>[...v].sort().join(''), REVERSE:v=>[...v].reverse().join(''),
    ROT_L:v=>v.slice(1)+v[0], ROT_R:v=>v.slice(-1)+v.slice(0,-1), SWAP_12:v=>v[1]+v[0]+v[2], SWAP_23:v=>v[0]+v[2]+v[1],
    SWAP_13:v=>v[2]+v[1]+v[0], FWD_2:v=>[...v].map(d=>(parseInt(d,10)+2)%10).join(''), BWD_2:v=>[...v].map(d=>(parseInt(d,10)+8)%10).join('')
  }; }
};

class LineEngine {
  constructor(market){ this.market=market; this.lines=[]; this.recurring={}; }
  pairKey(l){ return l.type+'|g'+l.gap+'|'+l.source+'|'+l.targetValue; }
  addLine(l){ this.lines.push(l); const pk=this.pairKey(l); if(!this.recurring[pk]) this.recurring[pk]={count:0}; this.recurring[pk].count++; }
  build(history){
    const feats = history.map(r=>{ const p=Core.sortPanel(r.openPanel); if(!p)return null; const c=r.closePanel&&Core.isValidPanel(r.closePanel)?Core.sortPanel(r.closePanel):null; return {p,c,ank:Core.panelToAnk(p),fam:Core.panelFamily(p),cp:Core.cpOptions(p),cut:Core.cutDigits(p),jodi:r.jodi,date:r.date}; }).filter(f=>f);
    const transforms = Core.allTransforms();
    for(const gap of [1,2,3,5,7,14,21]) for(let i=0;i+gap<feats.length;i++){
      const a=feats[i],b=feats[i+gap];
      if(a.p===b.p) this.addLine({type:'SLIDING_PANEL',gap,source:a.p,targetValue:b.p,field:'openPanel'});
      if(a.ank===b.ank) this.addLine({type:'SLIDING_ANK',gap,source:a.ank,targetValue:b.ank,field:'openAnk'});
      if(a.fam&&a.fam===b.fam) this.addLine({type:'SLIDING_FAMILY',gap,source:a.fam,targetValue:b.fam,field:'family'});
      if(a.jodi&&a.jodi===b.jodi&&a.jodi!=='--') this.addLine({type:'SLIDING_JODI',gap,source:a.jodi,targetValue:b.jodi,field:'jodi'});
      for(const [tn,tf] of Object.entries(transforms)){ if(tn==='IDENTITY'||tn==='SORTED'||tn==='REVERSE')continue; const tr=tf(a.p); if(tr===b.p) this.addLine({type:'JUMPING_'+tn,gap,source:a.p,targetValue:b.p,transform:tn,field:'openPanel'}); }
    }
    for(let i=0;i<feats.length-1;i++){ const a=feats[i],b=feats[i+1]; if([...a.p].filter((d,k)=>d!==b.p[k]).length===1) this.addLine({type:'ONE_DROP',gap:1,source:a.p,targetValue:b.p,field:'openPanel'}); }
    for(const gd of [3,5,7,14,21]) for(let i=0;i<feats.length;i++){ const tgt=Core.addDays(feats[i].date,gd); for(let j=i+1;j<feats.length;j++){ if(feats[j].date===tgt){ if(feats[i].p===feats[j].p) this.addLine({type:'CALENDAR_GAP',gap:gd,source:feats[i].p,targetValue:feats[j].p,field:'openPanel'}); break; } if(Core.dateToMs(feats[j].date)>Core.dateToMs(tgt)) break; } }
  }
  predict(history){
    if(history.length<2) return [];
    const last=history[history.length-1];
    const lp=Core.sortPanel(last.openPanel); if(!lp) return [];
    const la=Core.panelToAnk(lp), lf=Core.panelFamily(lp);
    const transforms=Core.allTransforms(); const out=[];
    for(const line of this.lines){
      let triggered=false;
      if(line.type==='SLIDING_PANEL'&&line.source===lp) triggered=true;
      else if(line.type==='SLIDING_ANK'&&line.source===la) triggered=true;
      else if(line.type==='SLIDING_FAMILY'&&line.source===lf) triggered=true;
      else if(line.type==='SLIDING_JODI'&&line.source===last.jodi) triggered=true;
      else if(line.type==='CALENDAR_GAP'&&line.source===lp) triggered=true;
      else if(line.type.startsWith('JUMPING_')&&line.transform){ const tf=transforms[line.transform]; if(tf&&line.targetValue===tf(lp)) triggered=true; }
      if(triggered){ const rec=this.recurring[this.pairKey(line)]||{count:1}; out.push(Object.assign({}, line, {confidence:Math.min(rec.count/10,1.0)})); }
    }
    return out;
  }
}

class Brain {
  constructor(market){ this.market=market; this.s=this.blank(); this.state=this.blankState(); this.samples=0; }
  blank(){ return { panelTrans:{},ankTrans:{},famTrans:{},jodiTrans:{},cpTrans:{},cutTrans:{},rotTrans:{},jodiFamTrans:{},berijTrans:{},chain2:{},chain3:{},dowP:[[],[],[],[],[],[],[]],freq:{panel:{},ank:{},jodi:{},fam:{}},sangamCount:0,halfSangamCount:0,afterSangam:{panels:{}},afterHalfSangam:{panels:{}},posChanges:[{},{},{}],forwardLog:{},popularPanel:{},recent:[] }; }
  blankState(){ return { panel:null,ank:null,jodi:null,fam:null,cp:null,date:null,sangam:false,halfSangam:false,closeAnk:null }; }
  upd(m,k,v){ if(k===null||k===undefined||v===null||v===undefined)return; if(!m[k])m[k]={}; m[k][v]=(m[k][v]||0)+1; }
  add(rec){
    const s=this.s; const p=Core.sortPanel(rec.openPanel); if(!p)return;
    const c=rec.closePanel&&Core.isValidPanel(rec.closePanel)?Core.sortPanel(rec.closePanel):null;
    const ank=Core.panelToAnk(p), fam=Core.panelFamily(p), cp=Core.cpOptions(p), cut=Core.cutDigits(p);
    const jodi=rec.jodi, dow=Core.getDOW(rec.date);
    const isSangam=c&&p===c, isHalfSangam=c&&fam===Core.panelFamily(c)&&p!==c;
    if(isSangam) s.sangamCount++;
    if(isHalfSangam) s.halfSangamCount++;
    if(this.state.panel){
      this.upd(s.panelTrans,this.state.panel,p); this.upd(s.ankTrans,String(this.state.ank),String(ank));
      if(this.state.fam&&fam) this.upd(s.famTrans,this.state.fam,fam);
      if(this.state.jodi&&jodi&&jodi!=='--') this.upd(s.jodiTrans,this.state.jodi,jodi);
      if(cut) this.upd(s.cutTrans,cut,p);
      if(this.state.cp) for(const lc of this.state.cp) for(const nc of cp) this.upd(s.cpTrans,lc,nc);
      this.upd(s.rotTrans,Core.classifyRotation(this.state.panel,p),p);
      if(this.state.jodi&&jodi&&jodi!=='--'){ const ljf=Core.jodiFamily(this.state.jodi),njf=Core.jodiFamily(jodi); if(ljf&&njf)this.upd(s.jodiFamTrans,ljf,njf); const lb=Core.jodiBerij(this.state.jodi),nb=Core.jodiBerij(jodi); if(lb!==null&&nb!==null)this.upd(s.berijTrans,String(lb),String(nb)); }
      if(this.state.sangam) this.upd(s.afterSangam.panels,p,1);
      if(this.state.halfSangam) this.upd(s.afterHalfSangam.panels,p,1);
      if(!s.forwardLog[this.state.panel]) s.forwardLog[this.state.panel]=[];
      s.forwardLog[this.state.panel].push(p);
      const diffs=[]; for(let i=0;i<3;i++) if(this.state.panel[i]!==p[i]) diffs.push(i);
      for(const pos of diffs) s.posChanges[pos][p[pos]]=(s.posChanges[pos][p[pos]]||0)+1;
    }
    if(dow>=0) s.dowP[dow].push(p);
    if(s.recent.length>=2){ const l=s.recent.slice(-2).map(r=>r.openPanel); this.upd(s.chain2,l.join('|'),p); }
    if(s.recent.length>=3){ const l=s.recent.slice(-3).map(r=>r.openPanel); this.upd(s.chain3,l.join('|'),p); }
    s.freq.panel[p]=(s.freq.panel[p]||0)+1;
    if(ank!==null) s.freq.ank[ank]=(s.freq.ank[ank]||0)+1;
    if(jodi&&jodi!=='--') s.freq.jodi[jodi]=(s.freq.jodi[jodi]||0)+1;
    if(fam) s.freq.fam[fam]=(s.freq.fam[fam]||0)+1;
    s.popularPanel[p]=(s.popularPanel[p]||0)+1;
    if(Object.keys(s.popularPanel).length>50){ const cut30=s.recent.slice(-30); const np={}; for(const r of cut30) np[r.openPanel]=(np[r.openPanel]||0)+1; s.popularPanel=np; }
    s.recent.push({ date:rec.date, openPanel:p, jodi, closePanel:c });
    if(s.recent.length>500) s.recent.shift();
    this.state={ panel:p,ank,jodi,fam,cp,date:rec.date,sangam:isSangam,halfSangam:isHalfSangam,closeAnk:c?Core.panelToAnk(c):null };
    this.samples++;
  }
  isStrongAnk(ank){
    if(ank===null)return false;
    const s=this.s; let count=0;
    if(s.ankTrans[String(this.state.ank)]&&s.ankTrans[String(this.state.ank)][String(ank)]>=2) count++;
    const pT=s.panelTrans[this.state.panel]||{};
    for(const [pp,c] of Object.entries(pT)) if(Core.panelToAnk(pp)===ank&&c>=2) count++;
    const fT=s.famTrans[this.state.fam]||{};
    for(const [nf,c] of Object.entries(fT)) if(c>=2) for(const pp of (CONFIG.panelFamilies[nf]||[])) if(Core.panelToAnk(pp)===ank) count++;
    return count>=3;
  }
  predict(targetDate, lineSignals, W){
    if(!this.state.panel) return null;
    const s=this.s; W=W||WEIGHTS;
    const sig=[]; const push=(panel,score,src)=>{ const sv=Core.sortPanel(panel); if(!sv||!Core.isValidPanel(sv))return; sig.push({panel:sv,score,src}); };
    const sp=this.state.panel, sa=this.state.ank, sf=this.state.fam, sj=this.state.jodi, scp=this.state.cp;
    const pT=s.panelTrans[sp]||{}; const pTot=Object.values(pT).reduce((a,b)=>a+b,0);
    if(pTot>0) for(const [n,c] of Object.entries(pT)) push(n,(c/pTot)*W.panelTrans,'PANEL');
    const aT=s.ankTrans[String(sa)]||{}; const aTot=Object.values(aT).reduce((a,b)=>a+b,0);
    if(aTot>0) for(const [n,c] of Object.entries(aT)){ const ak=parseInt(n,10); const st=this.isStrongAnk(ak)?W.strongAnk:0; for(const panel of (ANK_TO_PANELS[ak]||[])) push(panel,(c/aTot)*W.ankTrans+st,'ANK'); }
    const fT=s.famTrans[sf]||{}; const fTot=Object.values(fT).reduce((a,b)=>a+b,0);
    if(fTot>0) for(const [n,c] of Object.entries(fT)) for(const p of (CONFIG.panelFamilies[n]||[])) push(p,(c/fTot)*W.famTrans,'FAMILY');
    if(s.recent.length>=2){ const l=s.recent.slice(-2).map(r=>r.openPanel); const c2=s.chain2[l.join('|')]||{}; const tot=Object.values(c2).reduce((a,b)=>a+b,0); if(tot>0) for(const [n,c] of Object.entries(c2)) push(n,(c/tot)*W.chain2,'CHAIN2'); }
    if(s.recent.length>=3){ const l=s.recent.slice(-3).map(r=>r.openPanel); const c3=s.chain3[l.join('|')]||{}; const tot=Object.values(c3).reduce((a,b)=>a+b,0); if(tot>0) for(const [n,c] of Object.entries(c3)) push(n,(c/tot)*W.chain3,'CHAIN3'); }
    const dow=Core.getDOW(targetDate);
    if(dow>=0&&s.dowP[dow].length>0){ const freq={}; for(const p of s.dowP[dow]) freq[p]=(freq[p]||0)+1; const tot=Object.values(freq).reduce((a,b)=>a+b,0); for(const [p,c] of Object.entries(freq)) push(p,(c/tot)*W.dow,'DOW'); }
    if(sp){ const tr={SAME:sp,FWD_1:[...sp].map(d=>(parseInt(d,10)+1)%10).join(''),BWD_1:[...sp].map(d=>(parseInt(d,10)+9)%10).join(''),CUT:[...sp].map(d=>(parseInt(d,10)+5)%10).join('')}; for(const [type] of Object.entries(tr)){ const nxt=s.rotTrans[type]||{}; const tot=Object.values(nxt).reduce((a,b)=>a+b,0); if(tot>0) for(const [n,c] of Object.entries(nxt)) push(n,(c/tot)*W.rotation,'ROT'); } }
    if(sp){ const cut=Core.cutDigits(sp); const cn=s.cutTrans[cut]||{}; const tot=Object.values(cn).reduce((a,b)=>a+b,0); if(tot>0) for(const [p,c] of Object.entries(cn)) push(p,(c/tot)*W.cut,'CUT'); if(Core.isValidPanel(cut)) push(cut,W.cut*0.5,'CUT_DIR'); }
    if(scp) for(const lc of scp){ const cT=s.cpTrans[lc]||{}; const tot=Object.values(cT).reduce((a,b)=>a+b,0); if(tot>0) for(const [nc,c] of Object.entries(cT)) for(const p of ALL_VALID_PANELS) if(Core.cpOptions(p).includes(nc)) push(p,(c/tot)*W.cp,'CP'); }
    if(sj&&sj!=='--'){ const jT=s.jodiTrans[sj]||{}; const tot=Object.values(jT).reduce((a,b)=>a+b,0); if(tot>0) for(const [nj,c] of Object.entries(jT)) for(const p of (ANK_TO_PANELS[parseInt(nj[0],10)]||[])) push(p,(c/tot)*W.jodi,'JODI'); }
    const r28=s.recent.slice(-28); const rF={}; for(const r of r28) if(r.openPanel) rF[r.openPanel]=(rF[r.openPanel]||0)+1; const rTot=Object.values(rF).reduce((a,b)=>a+b,0); if(rTot>0) for(const [p,c] of Object.entries(rF)) push(p,(c/rTot)*W.recent,'RECENT');
    if(this.state.sangam){ const aST=s.afterSangam.panels||{}; const tot=Object.values(aST).reduce((a,b)=>a+b,0); if(tot>0) for(const [p,c] of Object.entries(aST)) push(p,(c/tot)*W.afterSangam,'AFTER_SANGAM'); }
    if(this.state.halfSangam){ const aHT=s.afterHalfSangam.panels||{}; const tot=Object.values(aHT).reduce((a,b)=>a+b,0); if(tot>0) for(const [p,c] of Object.entries(aHT)) push(p,(c/tot)*W.afterHalfSangam,'AFTER_HALF_SANGAM'); }
    if(s.forwardLog[sp]){ const fl=s.forwardLog[sp]; const fmap={}; for(const p of fl) fmap[p]=(fmap[p]||0)+1; const ftot=fl.length; for(const [p,c] of Object.entries(fmap)) push(p,(c/ftot)*W.forwardLog,'FORWARD_LOG'); }
    const recentFreq = {}; for(const r of s.recent.slice(-60)) if(r.openPanel) recentFreq[r.openPanel]=(recentFreq[r.openPanel]||0)+1;
    const freqTot = Object.values(recentFreq).reduce((a,b)=>a+b,0);
    if(freqTot>0) for(const [p,c] of Object.entries(recentFreq)) push(p,(c/freqTot)*W.freqPanel,'FREQ_PANEL');
    if(sp){
      const pcPanel = sp.split('').map((d,i)=>{ const m=s.posChanges[i]||{}; const top=Object.entries(m).sort((a,b)=>b[1]-a[1])[0]; return top?top[0]:d; }).join('');
      if(Core.isValidPanel(pcPanel)) push(pcPanel,W.posChange,'POS_CHANGE');
    }
    if(lineSignals) for(const ls of lineSignals){
      if(ls.gap !== 1) continue;
      if(ls.field==='openPanel'&&ls.targetValue) push(ls.targetValue,W.line*ls.confidence,'LINE');
      if(ls.field==='openAnk'&&ls.targetValue!==undefined) for(const p of (ANK_TO_PANELS[ls.targetValue]||[])) push(p,W.lineAnk*ls.confidence,'LINE_ANK');
      if(ls.field==='family'&&ls.targetValue) for(const p of (CONFIG.panelFamilies[ls.targetValue]||[])) push(p,W.lineFam*ls.confidence,'LINE_FAM');
    }
    const byPanel=new Map();
    for(const ss of sig){ if(!byPanel.has(ss.panel)) byPanel.set(ss.panel,{panel:ss.panel,score:0,srcs:new Set()}); const e=byPanel.get(ss.panel); e.score+=ss.score; e.srcs.add(ss.src); }
    const arr=[...byPanel.values()].sort((a,b)=>{ if(Math.abs(b.score-a.score)>5) return b.score-a.score; return b.srcs.size - a.srcs.size; });
    const primary = arr[0] ? arr[0].panel : null;
    const primarySources = arr[0] ? [...arr[0].srcs] : [];
    const alternates = arr.slice(1,4).map(a=>a.panel);
    if(primary){
      const fam=Core.panelFamily(primary);
      if(fam) for(const sib of (CONFIG.panelFamilies[fam]||[])) if(sib!==primary && !alternates.includes(sib) && alternates.length<5) alternates.push(sib);
      const cut=Core.cutDigits(primary);
      if(cut && cut!==primary && Core.isValidPanel(cut) && !alternates.includes(cut) && alternates.length<6) alternates.push(cut);
    }
    const predAnk = primary ? Core.panelToAnk(primary) : null;
    const jodis = this.predictJodi(predAnk, sj);
    const close = this.predictClose(primary, s.recent, s.cpTrans);
    return { panel: primary || '---', alternates: alternates.slice(0,5), openAnk: predAnk, jodi: jodis[0]||'--', jodiAlts: jodis.slice(1,4), closePanel: close.panel, closeAnk: close.ank, sources: primarySources, strongAnk: predAnk!==null&&this.isStrongAnk(predAnk) };
  }
  predictJodi(predAnk, lastJodi){
    if(!lastJodi || lastJodi==='--' || predAnk===null) return [];
    const s=this.s; const cands=[];
    const jT=s.jodiTrans[lastJodi]||{};
    for(const [nj,c] of Object.entries(jT)){ if(parseInt(nj[0],10) !== predAnk) continue; cands.push({jodi:nj, weight:c}); }
    const ljf=Core.jodiFamily(lastJodi);
    if(ljf){ const jf=s.jodiFamTrans[ljf]||{}; for(const [nf,cnt] of Object.entries(jf)) for(const jodi of (CONFIG.jodiFamilies[nf]||[])){ if(parseInt(jodi[0],10) !== predAnk) continue; cands.push({jodi, weight:cnt*0.5}); } }
    const lastB = Core.jodiBerij(lastJodi);
    if(lastB!==null){ const bT=s.berijTrans[String(lastB)]||{}; for(const [nb,cnt] of Object.entries(bT)) for(const jodi of Object.keys(JODI_TO_FAMILY)){ if(parseInt(jodi[0],10) !== predAnk) continue; if(Core.jodiBerij(jodi)===parseInt(nb,10)) cands.push({jodi, weight:cnt*0.3}); } }
    cands.sort((a,b)=>b.weight-a.weight);
    const seen=new Set(); const out=[];
    for(const c of cands) if(!seen.has(c.jodi)&&Core.jodiFamily(c.jodi)){ seen.add(c.jodi); out.push(c.jodi); }
    if(out.length===0){
      const fallback = [];
      for(const [nj,c] of Object.entries(jT)){ let w=c; if(parseInt(nj[0],10)===predAnk) w+=50; fallback.push({jodi:nj,weight:w}); }
      fallback.sort((a,b)=>b.weight-a.weight);
      for(const c of fallback) if(Core.jodiFamily(c.jodi)){ out.push(c.jodi); if(out.length>=3) break; }
    }
    return out.slice(0,3);
  }
  predictClose(predOpenPanel, recent, cpTrans){
    const lastClose = recent.length ? recent[recent.length-1].closePanel : null;
    if(lastClose && Core.isValidPanel(lastClose)){
      const pairs = Core.cpOptions(lastClose); const score = {};
      for(const lp of pairs){ const tr=cpTrans[lp]||{}; for(const [nc,cnt] of Object.entries(tr)) score[nc]=(score[nc]||0)+cnt; }
      const sorted = Object.entries(score).sort((a,b)=>b[1]-a[1]);
      const predFam = predOpenPanel ? Core.panelFamily(predOpenPanel) : null;
      for(const [topPair] of sorted){
        const cands = ALL_VALID_PANELS.filter(p => Core.cpOptions(p).includes(topPair));
        if(!cands.length) continue;
        const famMatch = predFam ? cands.find(p => Core.panelFamily(p) === predFam) : null;
        const chosen = famMatch || cands[0];
        return { panel: chosen, ank: Core.panelToAnk(chosen) };
      }
    }
    const predAnk = predOpenPanel ? Core.panelToAnk(predOpenPanel) : null;
    if(predAnk !== null && ANK_TO_PANELS[predAnk] && ANK_TO_PANELS[predAnk].length>0) return { panel: ANK_TO_PANELS[predAnk][0], ank: predAnk };
    return { panel: '---', ank: null };
  }
}

function normalizeDate(s){ s=String(s).trim().replace(/\s+/g,''); const m=s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/); if(!m)return null; let arr=m.slice(1); let d=arr[0],mo=arr[1],y=arr[2]; if(y.length===2) y=(parseInt(y,10)>50?'19':'20')+y; return d.padStart(2,'0')+'/'+mo.padStart(2,'0')+'/'+y; }
function parseRange(t){ let s=String(t).trim().replace(/\s+/g,' ').replace(/\s*[Tt][Oo]\s*/g,' to '); const p=s.split(' to '); if(p.length!==2)return null; const a=normalizeDate(p[0]),b=normalizeDate(p[1]); return a&&b?{start:a,end:b}:null; }
function nPanel(t){ const c=String(t).replace(/\s/g,'').trim(); return /^\d{3}$/.test(c)?c:null; }
function nJodi(t){ const c=String(t).replace(/\s/g,'').trim(); return /^\d{2}$/.test(c)?c:null; }

async function parseFile(fp){
  const $=cheerio.load(fs.readFileSync(fp,'utf8'));
  const h1=$('h1').first().text().trim();
  const market=h1?h1.replace(/\s*PANEL\s*CHART\s*/i,'').trim().toUpperCase():'UNKNOWN';
  const table=$('table').first(); if(!table.length)return [];
  const rows=table.find('tr').toArray();
  let hIdx=-1;
  for(let i=0;i<Math.min(5,rows.length);i++){ const c=$(rows[i]).find('td,th').map((_,x)=>$(x).text().trim()).get(); if(c[0]&&c[0].toLowerCase()==='date'){ hIdx=i; break; } }
  if(hIdx===-1)return [];
  const records=[];
  for(let i=hIdx+1;i<rows.length;i++){
    const c=$(rows[i]).find('td').map((_,x)=>$(x).text().trim()).get();
    if(c.length<4)continue;
    const w=parseRange(c[0]); if(!w)continue;
    const days=Math.floor((c.length-1)/3);
    for(let d=0;d<days;d++){
      const oP=nPanel(c[1+d*3]), j=nJodi(c[2+d*3]), cP=nPanel(c[3+d*3]);
      if(!oP&&!cP)continue;
      records.push({ date:Core.addDays(w.start,d), marketName:market, openPanel:oP||'---', jodi:j||'--', closePanel:cP||'---' });
    }
  }
  return records;
}

async function loadAllMarkets(){
  const folder=CONFIG.settings.htmlInputFolder;
  if(!fs.existsSync(folder)){ console.error('[ERROR] HTML folder not found: '+folder); return {}; }
  const files=fs.readdirSync(folder).filter(f=>f.endsWith('.html')||f.endsWith('.htm'));
  const all=[];
  for(const f of files){ const recs=await parseFile(path.join(folder,f)); all.push(...recs); }
  const seen=new Set(); const byMarket={};
  for(const r of all){ const k=r.marketName+'|'+r.date; if(seen.has(k))continue; seen.add(k); if(!byMarket[r.marketName]) byMarket[r.marketName]=[]; byMarket[r.marketName].push(r); }
  for(const m of Object.keys(byMarket)) byMarket[m].sort((a,b)=>Core.dateToMs(a.date)-Core.dateToMs(b.date));
  return byMarket;
}

function actualParts(row){ const parts=String(row.actual||'').split(' / '); return {open:parts[0]||'',jodi:parts[1]||'',close:parts[2]||''}; }
function familyOfPanelSafe(p){ const s=Core.sortPanel(p); if(!s||!Core.isValidPanel(s)) return '-'; return Core.panelFamily(s)||'-'; }

function detectHitType(panel, alternates, actualOpenAt, idx){
  const sortP = p => String(p||'').split('').sort().join('');
  const pred = sortP(panel);
  if(!pred || panel==='---') return 'MISS';
  const aToday = sortP(actualOpenAt(idx));
  if(pred === aToday) return 'EXACT';
  for(const alt of (alternates||[])) if(sortP(alt) === aToday) return 'ALT';
  if(pred === sortP(actualOpenAt(idx-1))) return 'SHIFT-1';
  if(pred === sortP(actualOpenAt(idx+1))) return 'SHIFT+1';
  if(pred === sortP(actualOpenAt(idx-2))) return 'SHIFT-2';
  if(pred === sortP(actualOpenAt(idx+2))) return 'SHIFT+2';
  return 'MISS';
}

// ================== FULL HISTORY ANALYSIS ==================
function analyzeMarketFull(market, history){
  if(!history || history.length < MIN_HISTORY + 5) return { market, rows:[], note:'Insufficient history' };
  const brain = new Brain(market);
  for(let i=0;i<MIN_HISTORY;i++) brain.add(history[i]);
  const rows = [];
  const dateIdx = new Map();
  for(let i=0;i<history.length;i++) dateIdx.set(history[i].date, i);
  for(let i=MIN_HISTORY;i<history.length;i++){
    const target = history[i];
    const isLast30 = (i >= history.length - LAST_N_DETAIL);
    let lineSigs = [];
    if(isLast30){
      const le = new LineEngine(market);
      le.build(history.slice(0, i));
      lineSigs = le.predict(history.slice(0, i));
    }
    const pred = brain.predict(target.date, lineSigs, WEIGHTS);
    const ap = { open: target.openPanel, jodi: target.jodi, close: target.closePanel };
    const actualOpenAt = (j) => { if(j<0||j>=history.length) return ''; return history[j].openPanel; };
    const hitType = detectHitType(pred?pred.panel:'---', pred?pred.alternates:[], actualOpenAt, i);
    const predFam = familyOfPanelSafe(pred?pred.panel:'');
    const actFam = familyOfPanelSafe(ap.open);
    const predCP = Core.isValidPanel(pred?pred.panel:'') ? Core.cpOptions(pred.panel) : [];
    const actCP = Core.isValidPanel(ap.open) ? Core.cpOptions(ap.open) : [];
    const cpOverlap = predCP.filter(p => actCP.includes(p));
    const actAnk = Core.panelToAnk(Core.sortPanel(ap.open));
    rows.push({
      idx: i, predictDate: target.date,
      lastDate: i>0 ? history[i-1].date : '-',
      actual: ap.open+' / '+ap.jodi+' / '+ap.close,
      panel: pred?pred.panel:'---',
      alternates: pred?pred.alternates:[],
      openAnk: pred?pred.openAnk:null, strongAnk: pred?pred.strongAnk:false,
      jodi: pred?pred.jodi:'--', jodiAlts: pred?pred.jodiAlts:[],
      closePanel: pred?pred.closePanel:'---', closeAnk: pred?pred.closeAnk:null,
      sources: pred?pred.sources:[],
      hitType,
      predFam, actFam, familyHit: (predFam!=='-' && predFam===actFam),
      predCP, actCP, cpHit: cpOverlap.length>0, cpOverlap,
      ankHit: (pred && pred.openAnk!==null && pred.openAnk===actAnk),
      jodiHit: (pred && pred.jodi!=='--' && pred.jodi===ap.jodi),
      closeHit: (pred && Core.sortPanel(pred.closePanel) === Core.sortPanel(ap.close)),
      isDetail: isLast30
    });
    brain.add(target);
  }
  return { market, rows, note: null };
}

// ================== REPORTS ==================
function esc(s){ return String(s==null?'-':s).replace(/\|/g,'\\|'); }
function fmtArr(arr){ return arr&&arr.length?arr.join(', '):'-'; }
function fmtSources(srcs){ if(!srcs||srcs.length===0) return '-'; return srcs.slice(0,5).join(','); }
function fmtFamily(r){ return 'P:'+r.predFam+' / A:'+r.actFam+(r.familyHit?' ✓':''); }
function fmtCP(r){ const p=(r.predCP||[]).join(','); const a=(r.actCP||[]).join(','); return 'P:'+(p||'-')+' / A:'+(a||'-')+(r.cpHit?' ✓':'')+(r.cpOverlap&&r.cpOverlap.length?'['+r.cpOverlap.join(',')+']':''); }
function fmtAnk(r){ return (r.openAnk===null||r.openAnk===undefined)?'-':(r.openAnk + (r.strongAnk?' [S]':'')); }

function detailTableHeader(){ return '| Predict Date | Last Date | Actual Result | Open Panel | Alternates | Open Ank | Primary Jodi | Alt Jodis | Close Panel | Close Ank | Family(P/A) | CP(P/A) | Hit Type | Sources |'; }
function detailTableSep(){ return '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|'; }
function detailTableRow(r){
  return '| '+esc(r.predictDate)+' | '+esc(r.lastDate)+' | '+esc(r.actual)+' | '+esc(r.panel)+' | '+esc(fmtArr(r.alternates))+' | '+esc(fmtAnk(r))+' | '+esc(r.jodi)+' | '+esc(fmtArr(r.jodiAlts))+' | '+esc(r.closePanel)+' | '+esc(r.closeAnk==null?'-':r.closeAnk)+' | '+esc(fmtFamily(r))+' | '+esc(fmtCP(r))+' | '+esc(r.hitType)+' | '+esc(fmtSources(r.sources))+' |';
}

function summarize(rows){
  const c={EXACT:0,ALT:0,'SHIFT-1':0,'SHIFT+1':0,'SHIFT-2':0,'SHIFT+2':0,MISS:0};
  let famHits=0, cpHits=0, ankHits=0, jodiHits=0, closeHits=0;
  for(const r of rows){
    c[r.hitType]=(c[r.hitType]||0)+1;
    if(r.familyHit) famHits++;
    if(r.cpHit) cpHits++;
    if(r.ankHit) ankHits++;
    if(r.jodiHit) jodiHits++;
    if(r.closeHit) closeHits++;
  }
  return { total: rows.length, ...c, famHits, cpHits, ankHits, jodiHits, closeHits };
}

function pct(n,t){ return t ? (n/t*100).toFixed(2)+'%' : '0%'; }

function featureAudit(){
  // code-audited from lord-shiva-v16.1.js source review
  const features = [
    { name:'panelTrans', populated:'add()', read:'predict() — PANEL signal', status:'ACTIVE', weight:'W.panelTrans=100' },
    { name:'ankTrans', populated:'add()', read:'predict() — ANK signal', status:'ACTIVE', weight:'W.ankTrans=50' },
    { name:'famTrans', populated:'add()', read:'predict() — FAMILY signal', status:'ACTIVE', weight:'W.famTrans=30' },
    { name:'jodiTrans', populated:'add()', read:'predict() — JODI signal', status:'ACTIVE', weight:'W.jodi=40' },
    { name:'cpTrans', populated:'add()', read:'predict() — CP signal', status:'ACTIVE', weight:'W.cp=30' },
    { name:'cutTrans', populated:'add()', read:'predict() — CUT signal', status:'ACTIVE', weight:'W.cut=40' },
    { name:'rotTrans', populated:'add()', read:'predict() — ROT signal', status:'ACTIVE', weight:'W.rotation=40' },
    { name:'chain2', populated:'add()', read:'predict() — CHAIN2 signal', status:'ACTIVE', weight:'W.chain2=150' },
    { name:'chain3', populated:'add()', read:'predict() — CHAIN3 signal', status:'ACTIVE', weight:'W.chain3=200' },
    { name:'dowP', populated:'add()', read:'predict() — DOW signal', status:'ACTIVE', weight:'W.dow=60' },
    { name:'afterSangam.panels', populated:'add()', read:'predict() — AFTER_SANGAM signal', status:'ACTIVE', weight:'W.afterSangam=100' },
    { name:'jodiFamTrans', populated:'add()', read:'predictJodi()', status:'ACTIVE', weight:'bonus in predictJodi' },
    { name:'berijTrans', populated:'add()', read:'predictJodi() (v19 fix)', status:'ACTIVE (v19)', weight:'bonus in predictJodi' },
    { name:'afterHalfSangam.panels', populated:'add()', read:'predict() — AFTER_HALF_SANGAM (v19 fix)', status:'INACTIVE in v16.1 → ACTIVE in v19', weight:'W.afterHalfSangam=40 (v19)' },
    { name:'freq.panel', populated:'add()', read:'predict() — FREQ_PANEL (v19 fix, recent 60 only)', status:'INACTIVE in v16.1 → ACTIVE in v19', weight:'W.freqPanel=20 (v19)' },
    { name:'freq.ank', populated:'add()', read:'NOT read even in v19', status:'INACTIVE (dead code)', weight:'—' },
    { name:'freq.jodi', populated:'add()', read:'NOT read even in v19', status:'INACTIVE (dead code)', weight:'—' },
    { name:'freq.fam', populated:'add()', read:'NOT read even in v19', status:'INACTIVE (dead code)', weight:'—' },
    { name:'posChanges', populated:'add()', read:'predict() — POS_CHANGE (v19 fix)', status:'INACTIVE in v16.1 → ACTIVE in v19', weight:'W.posChange=15 (v19)' },
    { name:'forwardLog', populated:'add()', read:'predict() — FORWARD_LOG (v19 fix)', status:'INACTIVE in v16.1 → ACTIVE in v19', weight:'W.forwardLog=25 (v19)' },
    { name:'backwardLog', populated:'add() (v16 full)', read:'NOT read in v16.1 (was BACKWARD signal in v16 full)', status:'INACTIVE — dropped in v16.1', weight:'—' },
    { name:'popularPanel', populated:'add()', read:'predict() — DODGE_POP (v16.1) → NOT used as dodge in v19', status:'ACTIVE in v16.1 → replaced in v19', weight:'—' },
    { name:'s.fiftyPct', populated:'add()', read:'display only', status:'ACTIVE as METRIC ONLY (not in scoring)', weight:'—' },
    { name:'s.sangamCount', populated:'add()', read:'display only', status:'METRIC ONLY', weight:'—' },
    { name:'s.halfSangamCount', populated:'add()', read:'display only', status:'METRIC ONLY', weight:'—' }
  ];
  return features;
}

// ================== MAIN ==================
async function main(){
  const t0 = Date.now();
  console.log('=========================================================');
  console.log('LORD SHIVA v20 — FULL HISTORY DIAGNOSTIC');
  console.log('=========================================================');
  console.log('[1/4] Loading HTML (read-only)...');
  const byMarket = await loadAllMarkets();
  console.log('  Markets loaded: '+Object.keys(byMarket).length);

  console.log('[2/4] Full-history walk-forward analysis per market...');
  const results = [];
  for(let i=0;i<TARGET_MARKETS.length;i++){
    const m = TARGET_MARKETS[i];
    if(!byMarket[m]){ console.log('  ['+(i+1)+'/10] '+m.padEnd(18)+' [SKIP] no data'); results.push({market:m, rows:[], note:'No HTML data'}); continue; }
    const r = analyzeMarketFull(m, byMarket[m]);
    results.push(r);
    const total = r.rows.length;
    const full = summarize(r.rows);
    console.log('  ['+(i+1)+'/10] '+m.padEnd(18)+' -> '+total+' walk-forward steps');
    console.log('         EXACT='+full.EXACT+' ALT='+full.ALT+' MISS='+full.MISS);
  }

  console.log('[3/4] Building reports...');
  const md = [];
  md.push('# Lord Shiva v20 — Full History Diagnostic Report');
  md.push('');
  md.push('**Generated:** '+new Date().toISOString());
  md.push('');
  md.push('**Scope:** Every market, full HTML history, walk-forward (no bias). LineEngine used only for last '+LAST_N_DETAIL+' days per market.');
  md.push('');

  const gt = { total:0, EXACT:0, ALT:0, 'SHIFT-1':0, 'SHIFT+1':0, 'SHIFT-2':0, 'SHIFT+2':0, MISS:0, famHits:0, cpHits:0, ankHits:0, jodiHits:0, closeHits:0 };

  // Overall accuracy per market
  md.push('## Full-History Accuracy Per Market');
  md.push('');
  md.push('| Market | Days | EXACT | ALT | SHIFT-1 | SHIFT+1 | SHIFT-2 | SHIFT+2 | MISS | Family | CP | Ank | Jodi | Close |');
  md.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for(const r of results){
    if(!r.rows || r.rows.length===0){ md.push('| '+r.market+' | 0 | - | - | - | - | - | - | - | - | - | - | - | - |'); continue; }
    const s = summarize(r.rows);
    md.push('| '+r.market+' | '+s.total+' | '+s.EXACT+' | '+s.ALT+' | '+s['SHIFT-1']+' | '+s['SHIFT+1']+' | '+s['SHIFT-2']+' | '+s['SHIFT+2']+' | '+s.MISS+' | '+s.famHits+' | '+s.cpHits+' | '+s.ankHits+' | '+s.jodiHits+' | '+s.closeHits+' |');
    gt.total += s.total; gt.EXACT+=s.EXACT; gt.ALT+=s.ALT;
    gt['SHIFT-1']+=s['SHIFT-1']; gt['SHIFT+1']+=s['SHIFT+1']; gt['SHIFT-2']+=s['SHIFT-2']; gt['SHIFT+2']+=s['SHIFT+2'];
    gt.MISS+=s.MISS;
    gt.famHits+=s.famHits; gt.cpHits+=s.cpHits; gt.ankHits+=s.ankHits; gt.jodiHits+=s.jodiHits; gt.closeHits+=s.closeHits;
  }
  md.push('| **TOTAL** | '+gt.total+' | '+gt.EXACT+' | '+gt.ALT+' | '+gt['SHIFT-1']+' | '+gt['SHIFT+1']+' | '+gt['SHIFT-2']+' | '+gt['SHIFT+2']+' | '+gt.MISS+' | '+gt.famHits+' | '+gt.cpHits+' | '+gt.ankHits+' | '+gt.jodiHits+' | '+gt.closeHits+' |');
  md.push('');
  md.push('**Rates (TOTAL):**');
  md.push('- Open Panel EXACT: '+pct(gt.EXACT,gt.total)+' · ALT: '+pct(gt.ALT,gt.total)+' · SHIFT-1: '+pct(gt['SHIFT-1'],gt.total)+' · SHIFT+1: '+pct(gt['SHIFT+1'],gt.total));
  md.push('- SHIFT-2: '+pct(gt['SHIFT-2'],gt.total)+' · SHIFT+2: '+pct(gt['SHIFT+2'],gt.total)+' · MISS: '+pct(gt.MISS,gt.total));
  md.push('- Family: '+pct(gt.famHits,gt.total)+' · CP: '+pct(gt.cpHits,gt.total)+' · Ank: '+pct(gt.ankHits,gt.total)+' · Jodi: '+pct(gt.jodiHits,gt.total)+' · Close: '+pct(gt.closeHits,gt.total));
  md.push('');

  // Per market: last-N-detail tables
  for(const r of results){
    md.push('## '+r.market);
    md.push('');
    if(!r.rows || r.rows.length===0){ md.push('_'+((r.note||'No data'))+'_'); md.push(''); continue; }
    md.push('**Last '+LAST_N_DETAIL+' days detail (LineEngine active):**');
    md.push('');
    md.push(detailTableHeader());
    md.push(detailTableSep());
    const detailRows = r.rows.filter(x => x.isDetail);
    for(const row of detailRows) md.push(detailTableRow(row));
    md.push('');
  }

  // Mismatch cases (SHIFT only, top 3 per market)
  md.push('## Mismatch Cases — Day-Shift Examples (first 3 per market)');
  md.push('');
  md.push('| Market | Predict Date | Predicted | Actual (today) | Prev Day Actual | Next Day Actual | Shift |');
  md.push('|---|---|---|---|---|---|---|');
  for(const r of results){
    if(!r.rows || r.rows.length===0) continue;
    const shifts = r.rows.filter(x => x.hitType.startsWith('SHIFT')).slice(0,3);
    for(const s of shifts){
      const prev = r.rows[s.idx-1] ? actualParts(r.rows[s.idx-1]).open : '-';
      const next = r.rows[s.idx+1] ? actualParts(r.rows[s.idx+1]).open : '-';
      md.push('| '+r.market+' | '+s.predictDate+' | '+s.panel+' | '+actualParts(s).open+' | '+prev+' | '+next+' | '+s.hitType+' |');
    }
  }
  md.push('');

  // Feature audit
  md.push('## Feature Status Audit (code-verified)');
  md.push('');
  md.push('| Feature | Populated in | Read in | Status | Weight |');
  md.push('|---|---|---|---|---|');
  for(const f of featureAudit()){
    md.push('| '+f.name+' | '+f.populated+' | '+f.read+' | '+f.status+' | '+f.weight+' |');
  }
  md.push('');

  // Honest scope note
  md.push('## Scope & Limitations');
  md.push('');
  md.push('- **HTML data:** fully parsed via `historical-html/*.html` — read-only.');
  md.push('- **Backtest:** walk-forward, each step trains on ALL dates `< TARGET_DATE` only. Zero bias.');
  md.push('- **LineEngine:** rebuilt per step only for last '+LAST_N_DETAIL+' days per market (full-history is brain-only for performance).');
  md.push('- **Feature audit:** static code review of `lord-shiva-v16.1.js`; statuses verified against source.');
  md.push('- **Mismatch extraction:** only day-shift cases listed; full data in JSON for further analysis.');
  md.push('');

  fs.writeFileSync(path.join(OUT, 'diagnostic-v20.md'), md.join('\n'));

  // Also save per-market JSON with all rows including shift examples
  const jsonOut = results.map(r => ({
    market: r.market,
    note: r.note,
    totalRows: r.rows ? r.rows.length : 0,
    summary: r.rows ? summarize(r.rows) : null,
    rows: r.rows ? r.rows.map(x => ({
      predictDate: x.predictDate, lastDate: x.lastDate, actual: x.actual,
      panel: x.panel, alternates: x.alternates, openAnk: x.openAnk, jodi: x.jodi, jodiAlts: x.jodiAlts,
      closePanel: x.closePanel, closeAnk: x.closeAnk, sources: x.sources,
      hitType: x.hitType, predFam: x.predFam, actFam: x.actFam, familyHit: x.familyHit,
      predCP: x.predCP, actCP: x.actCP, cpHit: x.cpHit, cpOverlap: x.cpOverlap,
      ankHit: x.ankHit, jodiHit: x.jodiHit, closeHit: x.closeHit, isDetail: x.isDetail
    })) : []
  }));
  fs.writeFileSync(path.join(OUT, 'diagnostic-v20.json'), JSON.stringify(jsonOut, null, 2));

  fs.writeFileSync(path.join(OUT, 'feature-audit-v20.json'), JSON.stringify(featureAudit(), null, 2));

  console.log('[4/4] Outputs saved.');
  console.log('');
  console.log('=========================================================');
  console.log('FULL-HISTORY ACCURACY ('+gt.total+' walk-forward steps)');
  console.log('  Open Panel EXACT : '+gt.EXACT+' ('+pct(gt.EXACT,gt.total)+')');
  console.log('  Open Panel ALT   : '+gt.ALT+' ('+pct(gt.ALT,gt.total)+')');
  console.log('  SHIFT -1/+1      : '+gt['SHIFT-1']+' / '+gt['SHIFT+1']);
  console.log('  SHIFT -2/+2      : '+gt['SHIFT-2']+' / '+gt['SHIFT+2']);
  console.log('  MISS             : '+gt.MISS);
  console.log('  Family hit       : '+gt.famHits+' ('+pct(gt.famHits,gt.total)+')');
  console.log('  CP hit           : '+gt.cpHits+' ('+pct(gt.cpHits,gt.total)+')');
  console.log('  Open Ank         : '+gt.ankHits+' ('+pct(gt.ankHits,gt.total)+')');
  console.log('  Jodi             : '+gt.jodiHits+' ('+pct(gt.jodiHits,gt.total)+')');
  console.log('  Close Panel      : '+gt.closeHits+' ('+pct(gt.closeHits,gt.total)+')');
  console.log('=========================================================');
  console.log('Saved: output-v20/diagnostic-v20.md');
  console.log('Saved: output-v20/diagnostic-v20.json');
  console.log('Saved: output-v20/feature-audit-v20.json');
  console.log('Total time: '+((Date.now()-t0)/1000).toFixed(1)+'s');
}

main().catch(e => { console.error('ERROR:', e.message); console.error(e.stack); process.exit(1); });
