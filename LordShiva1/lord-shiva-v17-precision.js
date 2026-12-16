/**
 * lord-shiva-v17-precision.js
 * ISOLATED EDITION — does NOT modify any original project file.
 * Reads config.json (read-only) and historical-html/ (read-only).
 * Writes ONLY to output-v17-precision/.
 *
 * Fixed defects vs v16.1:
 *  1. Gap-aware prediction  (only gap=1 lines fire for tomorrow)
 *  2. Pair-specific confidence
 *  3. Balanced signal weights
 *  4. Dodge  ->  alternates only (primary preserved)
 *  5. cpTrans-based close panel prediction
 *  6. predAnk-strict jodi prediction
 *  7. Trading-days-only backtest
 */
const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');

const ROOT = __dirname;
const OUT = path.join(ROOT, 'output-v17-precision');
if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true });

const CONFIG = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8').replace(/^\uFEFF/, '')
);

const PANEL_TO_FAMILY = {};
for (const [fam, list] of Object.entries(CONFIG.panelFamilies))
  for (const p of list) PANEL_TO_FAMILY[p] = fam;

const JODI_TO_FAMILY = {};
for (const [fam, list] of Object.entries(CONFIG.jodiFamilies))
  for (const j of list) JODI_TO_FAMILY[j] = fam;

const ANK_TO_PANELS = {};
for (const [ank, list] of Object.entries(CONFIG.ankTable))
  ANK_TO_PANELS[parseInt(ank, 10)] = list.slice();

const ALL_VALID_PANELS = Object.keys(PANEL_TO_FAMILY).sort();
const RED_JODIS = new Set([...CONFIG.jodiFamilies.HALF_RED, ...CONFIG.jodiFamilies.FULL_RED]);

const TARGET_MARKETS = ['SRIDEVI','TIME BAZAR','MUMBAI MORNING','RAJDHANI DAY','MILAN DAY','KALYAN','SRIDEVI NIGHT','MILAN NIGHT','RAJDHANI NIGHT','MAIN BAZAR'];
const BACKTEST_DAYS = 30;

const WEIGHTS = {
  panelTrans: 100, ankTrans: 50, famTrans: 30, chain2: 150, chain3: 200,
  dow: 60, rotation: 40, cut: 40, cp: 30, jodi: 40, recent: 30,
  afterSangam: 100, line: 40, lineAnk: 15, lineFam: 12, strongAnk: 80
};

const Core = {
  sortPanel(p){ if(!p||!/^\d{3}$/.test(String(p)))return null; return String(p).split('').map(d=>parseInt(d,10)).sort((a,b)=>a-b).join(''); },
  isValidPanel(p){ const s=this.sortPanel(p); return s!==null && PANEL_TO_FAMILY[s]!==undefined; },
  panelToAnk(p){ const s=this.sortPanel(p); if(!s)return null; return (parseInt(s[0],10)+parseInt(s[1],10)+parseInt(s[2],10))%10; },
  panelFamily(p){ const s=this.sortPanel(p); return s?(PANEL_TO_FAMILY[s]||null):null; },
  jodiFamily(j){ return (!j||j.length!==2)?null:(JODI_TO_FAMILY[j]||null); },
  jodiBerij(j){ return (!j||j.length!==2)?null:(parseInt(j[0],10)+parseInt(j[1],10))%10; },
  jodiFarak(j){ if(!j||j.length!==2)return null; const o=parseInt(j[0],10),c=parseInt(j[1],10); return c<o?(c+10)-o:c-o; },
  isRedJodi(j){ return RED_JODIS.has(j); },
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

// ============================================================
// LINE ENGINE  (gap preserved; pair-specific recurring)
// ============================================================
class LineEngine {
  constructor(market){ this.market=market; this.lines=[]; this.recurring={}; this.counter=0; }
  newId(){ return 'L_'+this.market.replace(/\s+/g,'_')+'_'+String(++this.counter).padStart(4,'0'); }
  pairKey(line){ return line.type+'|g'+line.gap+'|'+line.source+'|'+line.targetValue; }
  addLine(l){
    this.lines.push(l);
    const pk = this.pairKey(l);
    if(!this.recurring[pk]) this.recurring[pk] = { count: 0 };
    this.recurring[pk].count++;
  }
  build(history){
    const feats = history.map(r=>{ const p=Core.sortPanel(r.openPanel); if(!p)return null; const c=r.closePanel&&Core.isValidPanel(r.closePanel)?Core.sortPanel(r.closePanel):null; return {p,c,ank:Core.panelToAnk(p),fam:Core.panelFamily(p),cp:Core.cpOptions(p),cut:Core.cutDigits(p),jodi:r.jodi,date:r.date}; }).filter(f=>f);
    const transforms = Core.allTransforms();
    for(const gap of [1,2,3,5,7,14,21]) for(let i=0;i+gap<feats.length;i++){
      const a=feats[i],b=feats[i+gap];
      if(a.p===b.p) this.addLine({lineId:this.newId(),type:'SLIDING_PANEL',gap,source:a.p,targetValue:b.p,sourceDate:a.date,targetDate:b.date,field:'openPanel'});
      if(a.ank===b.ank) this.addLine({lineId:this.newId(),type:'SLIDING_ANK',gap,source:a.ank,targetValue:b.ank,sourceDate:a.date,targetDate:b.date,field:'openAnk'});
      if(a.fam&&a.fam===b.fam) this.addLine({lineId:this.newId(),type:'SLIDING_FAMILY',gap,source:a.fam,targetValue:b.fam,sourceDate:a.date,targetDate:b.date,field:'family'});
      if(a.jodi&&a.jodi===b.jodi&&a.jodi!=='--') this.addLine({lineId:this.newId(),type:'SLIDING_JODI',gap,source:a.jodi,targetValue:b.jodi,sourceDate:a.date,targetDate:b.date,field:'jodi'});
      for(const [tn,tf] of Object.entries(transforms)){ if(tn==='IDENTITY'||tn==='SORTED'||tn==='REVERSE')continue; const tr=tf(a.p); if(tr===b.p) this.addLine({lineId:this.newId(),type:'JUMPING_'+tn,gap,source:a.p,targetValue:b.p,transform:tn,sourceDate:a.date,targetDate:b.date,field:'openPanel'}); }
    }
    for(let i=0;i<feats.length-1;i++){ const a=feats[i],b=feats[i+1]; if([...a.p].filter((d,k)=>d!==b.p[k]).length===1) this.addLine({lineId:this.newId(),type:'ONE_DROP',gap:1,source:a.p,targetValue:b.p,sourceDate:a.date,targetDate:b.date,field:'openPanel'}); }
    for(const gd of [3,5,7,14,21]) for(let i=0;i<feats.length;i++){ const tgt=Core.addDays(feats[i].date,gd); for(let j=i+1;j<feats.length;j++){ if(feats[j].date===tgt){ if(feats[i].p===feats[j].p) this.addLine({lineId:this.newId(),type:'CALENDAR_GAP',gap:gd,source:feats[i].p,targetValue:feats[j].p,sourceDate:feats[i].date,targetDate:feats[j].date,field:'openPanel'}); break; } if(Core.dateToMs(feats[j].date)>Core.dateToMs(tgt)) break; } }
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
      if(triggered){
        const pk = this.pairKey(line);
        const rec = this.recurring[pk] || { count: 1 };
        out.push(Object.assign({}, line, {confidence: Math.min(rec.count/10, 1.0)}));
      }
    }
    return out;
  }
}

// ============================================================
// BRAIN  (gap=1 only, dodge -> alternates, cpTrans-based CP, strict jodi)
// ============================================================
class Brain {
  constructor(market){ this.market=market; this.s=this.blank(); this.state=this.blankState(); this.samples=0; }
  blank(){ return { panelTrans:{},ankTrans:{},famTrans:{},jodiTrans:{},cpTrans:{},cutTrans:{},rotTrans:{},jodiFamTrans:{},berijTrans:{},farakTrans:{},chain2:{},chain3:{},dowP:[[],[],[],[],[],[],[]],sangamCount:0,halfSangamCount:0,afterSangam:{panels:{},anks:{}},posChanges:[{},{},{}],popularPanel:{},recent:[] }; }
  blankState(){ return { panel:null,ank:null,jodi:null,fam:null,cp:null,date:null,sangam:false,closeAnk:null }; }
  upd(m,k,v){ if(k===null||k===undefined||v===null||v===undefined)return; if(!m[k])m[k]={}; m[k][v]=(m[k][v]||0)+1; }
  add(rec){
    const s=this.s;
    const p=Core.sortPanel(rec.openPanel); if(!p)return;
    const c=rec.closePanel&&Core.isValidPanel(rec.closePanel)?Core.sortPanel(rec.closePanel):null;
    const ank=Core.panelToAnk(p), fam=Core.panelFamily(p), cp=Core.cpOptions(p), cut=Core.cutDigits(p);
    const jodi=rec.jodi, dow=Core.getDOW(rec.date);
    const isSangam=c&&p===c;
    if(isSangam) s.sangamCount++;
    if(this.state.panel){
      this.upd(s.panelTrans,this.state.panel,p); this.upd(s.ankTrans,String(this.state.ank),String(ank));
      if(this.state.fam&&fam) this.upd(s.famTrans,this.state.fam,fam);
      if(this.state.jodi&&jodi&&jodi!=='--') this.upd(s.jodiTrans,this.state.jodi,jodi);
      if(cut) this.upd(s.cutTrans,cut,p);
      if(this.state.cp) for(const lc of this.state.cp) for(const nc of cp) this.upd(s.cpTrans,lc,nc);
      this.upd(s.rotTrans,Core.classifyRotation(this.state.panel,p),p);
      if(this.state.jodi&&jodi&&jodi!=='--'){ const ljf=Core.jodiFamily(this.state.jodi),njf=Core.jodiFamily(jodi); if(ljf&&njf)this.upd(s.jodiFamTrans,ljf,njf); const lb=Core.jodiBerij(this.state.jodi),nb=Core.jodiBerij(jodi); if(lb!==null&&nb!==null)this.upd(s.berijTrans,String(lb),String(nb)); const lf2=Core.jodiFarak(this.state.jodi),nf=Core.jodiFarak(jodi); if(lf2!==null&&nf!==null)this.upd(s.farakTrans,String(lf2),String(nf)); }
      if(this.state.sangam){ this.upd(s.afterSangam.panels,p,1); this.upd(s.afterSangam.anks,String(ank),1); }
    }
    if(dow>=0) s.dowP[dow].push(p);
    if(s.recent.length>=2){ const l=s.recent.slice(-2).map(r=>r.openPanel); this.upd(s.chain2,l.join('|'),p); }
    if(s.recent.length>=3){ const l=s.recent.slice(-3).map(r=>r.openPanel); this.upd(s.chain3,l.join('|'),p); }
    s.popularPanel[p]=(s.popularPanel[p]||0)+1;
    s.recent.push({ date:rec.date, openPanel:p, jodi, closePanel:c });
    if(s.recent.length>500) s.recent.shift();
    this.state={ panel:p,ank,jodi,fam,cp,date:rec.date,sangam:isSangam,closeAnk:c?Core.panelToAnk(c):null };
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

    if(sp){ const transforms={SAME:sp,FWD_1:[...sp].map(d=>(parseInt(d,10)+1)%10).join(''),BWD_1:[...sp].map(d=>(parseInt(d,10)+9)%10).join(''),CUT:[...sp].map(d=>(parseInt(d,10)+5)%10).join('')}; for(const [type,cand] of Object.entries(transforms)){ const nxt=s.rotTrans[type]||{}; const tot=Object.values(nxt).reduce((a,b)=>a+b,0); if(tot>0) for(const [n,c] of Object.entries(nxt)) push(n,(c/tot)*W.rotation,'ROT'); } }

    if(sp){ const cut=Core.cutDigits(sp); const cn=s.cutTrans[cut]||{}; const tot=Object.values(cn).reduce((a,b)=>a+b,0); if(tot>0) for(const [p,c] of Object.entries(cn)) push(p,(c/tot)*W.cut,'CUT'); if(Core.isValidPanel(cut)) push(cut,W.cut*0.5,'CUT_DIR'); }

    if(scp) for(const lc of scp){ const cT=s.cpTrans[lc]||{}; const tot=Object.values(cT).reduce((a,b)=>a+b,0); if(tot>0) for(const [nc,c] of Object.entries(cT)) for(const p of ALL_VALID_PANELS) if(Core.cpOptions(p).includes(nc)) push(p,(c/tot)*W.cp,'CP'); }

    if(sj&&sj!=='--'){ const jT=s.jodiTrans[sj]||{}; const tot=Object.values(jT).reduce((a,b)=>a+b,0); if(tot>0) for(const [nj,c] of Object.entries(jT)) for(const p of (ANK_TO_PANELS[parseInt(nj[0],10)]||[])) push(p,(c/tot)*W.jodi,'JODI'); }

    const r28=s.recent.slice(-28); const rF={}; for(const r of r28) if(r.openPanel) rF[r.openPanel]=(rF[r.openPanel]||0)+1; const rTot=Object.values(rF).reduce((a,b)=>a+b,0); if(rTot>0) for(const [p,c] of Object.entries(rF)) push(p,(c/rTot)*W.recent,'RECENT');

    if(this.state.sangam){ const aST=s.afterSangam.panels||{}; const tot=Object.values(aST).reduce((a,b)=>a+b,0); if(tot>0) for(const [p,c] of Object.entries(aST)) push(p,(c/tot)*W.afterSangam,'AFTER_SANGAM'); }

    // CRITICAL FIX: only gap === 1 lines fire for tomorrow prediction
    if(lineSignals) for(const ls of lineSignals){
      if(ls.gap !== 1) continue;
      if(ls.field==='openPanel'&&ls.targetValue) push(ls.targetValue,W.line*ls.confidence,'LINE');
      if(ls.field==='openAnk'&&ls.targetValue!==undefined) for(const p of (ANK_TO_PANELS[ls.targetValue]||[])) push(p,W.lineAnk*ls.confidence,'LINE_ANK');
      if(ls.field==='family'&&ls.targetValue) for(const p of (CONFIG.panelFamilies[ls.targetValue]||[])) push(p,W.lineFam*ls.confidence,'LINE_FAM');
    }

    const byPanel=new Map();
    for(const ss of sig){ if(!byPanel.has(ss.panel)) byPanel.set(ss.panel,{panel:ss.panel,score:0,srcs:new Set()}); const e=byPanel.get(ss.panel); e.score+=ss.score; e.srcs.add(ss.src); }
    const arr=[...byPanel.values()].sort((a,b)=>b.score-a.score);

    // FIX: dodge goes to ALTERNATES, primary preserved
    const primaryPanel = arr[0] ? arr[0].panel : null;
    const primarySources = arr[0] ? [...arr[0].srcs] : [];
    const alternates = arr.slice(1,4).map(a=>a.panel);

    if(primaryPanel){
      const dodgePool = [];
      const fam = Core.panelFamily(primaryPanel);
      if(fam) for(const sib of (CONFIG.panelFamilies[fam]||[])) if(sib!==primaryPanel) dodgePool.push(sib);
      const cut = Core.cutDigits(primaryPanel);
      if(cut && cut!==primaryPanel && Core.isValidPanel(cut)) dodgePool.push(cut);
      for(const dp of dodgePool){ if(!alternates.includes(dp) && dp!==primaryPanel) alternates.push(dp); if(alternates.length>=4) break; }
    }

    const predAnk = primaryPanel ? Core.panelToAnk(primaryPanel) : null;
    const jodis = this.predictJodi(predAnk, sj);
    const close = this.predictClose(predAnk, s.recent.slice(-1)[0]?.closePanel, s.cpTrans);

    return {
      panel: primaryPanel || '---',
      alternates: alternates.slice(0,4),
      openAnk: predAnk,
      jodi: (jodis[0]) || '--',
      jodiAlts: jodis.slice(1,4),
      closePanel: close.panel,
      closeAnk: close.ank,
      sources: primarySources,
      strongAnk: predAnk !== null && this.isStrongAnk(predAnk)
    };
  }
  predictJodi(predAnk, lastJodi){
    if(!lastJodi || lastJodi==='--' || predAnk===null) return [];
    const s=this.s; const cands=[];
    const jT=s.jodiTrans[lastJodi]||{};
    for(const [nj,c] of Object.entries(jT)){
      if(parseInt(nj[0],10) !== predAnk) continue;    // STRICT predAnk match
      cands.push({jodi:nj, weight:c});
    }
    const ljf=Core.jodiFamily(lastJodi);
    if(ljf){
      const jf=s.jodiFamTrans[ljf]||{};
      for(const [nf,cnt] of Object.entries(jf)){
        for(const jodi of (CONFIG.jodiFamilies[nf]||[])){
          if(parseInt(jodi[0],10) !== predAnk) continue;   // STRICT
          cands.push({jodi, weight: cnt*0.5});
        }
      }
    }
    cands.sort((a,b)=>b.weight-a.weight);
    const seen=new Set(); const out=[];
    for(const c of cands) if(!seen.has(c.jodi)&&Core.jodiFamily(c.jodi)){ seen.add(c.jodi); out.push(c.jodi); }
    return out.slice(0,3);
  }
  predictClose(predAnk, lastCPPanel, cpTrans){
    // Aggregate transitions from ALL 3 of last CP panel's pairs
    if(lastCPPanel && Core.isValidPanel(lastCPPanel)){
      const lastPairs = Core.cpOptions(lastCPPanel);
      const pairScores = {};
      for(const lp of lastPairs){
        const trans = cpTrans[lp] || {};
        for(const [nc, cnt] of Object.entries(trans)) pairScores[nc] = (pairScores[nc]||0)+cnt;
      }
      const sorted = Object.entries(pairScores).sort((a,b)=>b[1]-a[1]);
      for(const [topPair, _] of sorted.slice(0,3)){
        const candidates = ALL_VALID_PANELS.filter(p => Core.cpOptions(p).includes(topPair));
        if(candidates.length===0) continue;
        if(predAnk !== null){
          const match = candidates.find(p => Core.panelToAnk(p) === predAnk);
          if(match) return { panel: match, ank: predAnk };
        }
        return { panel: candidates[0], ank: Core.panelToAnk(candidates[0]) };
      }
    }
    // Fallback: derive from predAnk
    if(predAnk !== null && ANK_TO_PANELS[predAnk] && ANK_TO_PANELS[predAnk].length>0){
      return { panel: ANK_TO_PANELS[predAnk][0], ank: predAnk };
    }
    return { panel: '---', ank: null };
  }
}

// ============================================================
// DATA LOADER (read-only)
// ============================================================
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

// ============================================================
// BACKTEST — trading-days-only, no bias
// ============================================================
function esc(s){ return String(s==null?'-':s).replace(/\|/g,'\\|'); }
function fmtSources(srcs){ if(!srcs||srcs.length===0) return '-'; return srcs.slice(0,6).join(', '); }
function fmtArr(arr){ return arr&&arr.length?arr.join(', '):'-'; }
function mdHeader(){ return '| Predict Date | Last Date | Actual Result | Open Panel | Alternates | Open Ank | Primary Jodi | Alt Jodis | Close Panel | Close Ank | Sources | Stats |'; }
function mdSep(){ return '|---|---|---|---|---|---|---|---|---|---|---|---|'; }
function mdRow(r){
  const openAnk = (r.openAnk===null||r.openAnk===undefined)?'-':(r.openAnk + (r.strongAnk?' [STRONG]':''));
  return '| '+esc(r.predictDate)+' | '+esc(r.lastDate)+' | '+esc(r.actual)+' | '+esc(r.panel)+' | '+esc(fmtArr(r.alternates))+' | '+esc(openAnk)+' | '+esc(r.jodi)+' | '+esc(fmtArr(r.jodiAlts))+' | '+esc(r.closePanel)+' | '+esc(r.closeAnk==null?'-':r.closeAnk)+' | '+esc(fmtSources(r.sources))+' | '+esc(r.statsStr)+' |';
}

function backtestMarket(market, history){
  if(!history || history.length < 50) return { market, rows:[], note:'Insufficient data' };
  const tradingDates = history.slice(-BACKTEST_DAYS).map(r => r.date);
  const rows = [];
  for(const targetDate of tradingDates){
    const targetMs = Core.dateToMs(targetDate);
    const trainSet = history.filter(r => Core.dateToMs(r.date) < targetMs);
    if(trainSet.length < 50) continue;
    const actualRec = history.find(r => r.date === targetDate);
    if(!actualRec) continue;
    const brain = new Brain(market);
    for(const r of trainSet) brain.add(r);
    const le = new LineEngine(market);
    le.build(trainSet);
    const lineSigs = le.predict(trainSet);
    const pred = brain.predict(targetDate, lineSigs, WEIGHTS);
    const lastTrainDate = trainSet[trainSet.length-1].date;
    const statsStr = 'lines='+le.lines.length+' triggers='+lineSigs.filter(x=>x.gap===1).length+' total='+lineSigs.length+' sangam='+brain.s.sangamCount;
    rows.push({
      predictDate: targetDate, lastDate: lastTrainDate,
      actual: actualRec.openPanel+' / '+actualRec.jodi+' / '+actualRec.closePanel,
      panel: (pred&&pred.panel)?pred.panel:'-',
      alternates: (pred&&pred.alternates)?pred.alternates:[],
      openAnk: pred?pred.openAnk:null,
      strongAnk: pred?pred.strongAnk:false,
      jodi: (pred&&pred.jodi)?pred.jodi:'-',
      jodiAlts: (pred&&pred.jodiAlts)?pred.jodiAlts:[],
      closePanel: (pred&&pred.closePanel)?pred.closePanel:'-',
      closeAnk: pred?pred.closeAnk:null,
      sources: (pred&&pred.sources)?pred.sources:[],
      statsStr
    });
  }
  return { market, rows, note: null };
}

// ============================================================
// MAIN
// ============================================================
async function main(){
  const t0 = Date.now();
  console.log('=====================================================');
  console.log('LORD SHIVA v17 PRECISION (ISOLATED)');
  console.log('Last '+BACKTEST_DAYS+' TRADING days x 10 markets');
  console.log('=====================================================');
  console.log('[1/3] Loading HTML data (read-only)...');
  const byMarket = await loadAllMarkets();
  console.log('  Markets loaded: '+Object.keys(byMarket).length);

  console.log('[2/3] Running backtest (gap=1 only, no-bias)...');
  const results = [];
  for(let i=0;i<TARGET_MARKETS.length;i++){
    const m=TARGET_MARKETS[i];
    if(!byMarket[m]){ console.log('  ['+(i+1)+'/10] '+m+' [SKIP] no data'); results.push({market:m, rows:[], note:'No HTML data'}); continue; }
    const r = backtestMarket(m, byMarket[m]);
    results.push(r);
    console.log('  ['+(i+1)+'/10] '+m.padEnd(18)+' -> '+r.rows.length+' trading days');
  }

  console.log('[3/3] Writing outputs...');
  const mdLines = [];
  mdLines.push('# Lord Shiva v17 Precision — Backtest (Last '+BACKTEST_DAYS+' Trading Days)');
  mdLines.push('');
  mdLines.push('**Fixes vs v16.1:** gap=1 only, pair-specific confidence, balanced W.line, dodge->alternates, cpTrans-based close, predAnk-strict jodi, trading-days-only.');
  mdLines.push('');
  for(const r of results){
    mdLines.push('## '+r.market);
    mdLines.push('');
    if(r.note){ mdLines.push('_'+r.note+'_'); mdLines.push(''); continue; }
    mdLines.push(mdHeader());
    mdLines.push(mdSep());
    for(const row of r.rows) mdLines.push(mdRow(row));
    mdLines.push('');
  }
  fs.writeFileSync(path.join(OUT, 'backtest-v17.md'), mdLines.join('\n'));
  fs.writeFileSync(path.join(OUT, 'backtest-v17.json'), JSON.stringify(results, null, 2));

  // Accuracy summary
  let openExact=0, openAltHit=0, ankHit=0, jodiHit=0, closeHit=0, total=0;
  for(const r of results){
    for(const row of r.rows){
      if(row.actual === 'N/A') continue;
      total++;
      const actualParts = row.actual.split(' / ');
      const actualOpen = Core.sortPanel(actualParts[0]);
      const actualAnk = Core.panelToAnk(actualOpen);
      const actualJodi = actualParts[1];
      const actualClose = Core.sortPanel(actualParts[2]);

      if(row.panel === actualOpen) openExact++;
      if(row.alternates.map(a=>Core.sortPanel(a)).includes(actualOpen)) openAltHit++;
      if(row.openAnk === actualAnk) ankHit++;
      if(row.jodi === actualJodi) jodiHit++;
      if(Core.sortPanel(row.closePanel) === actualClose) closeHit++;
    }
  }
  console.log('');
  console.log('=====================================================');
  console.log('BACKTEST ACCURACY ('+total+' trading-day rows)');
  console.log('  Open Panel exact   : '+openExact+' / '+total+' = '+(total?(openExact/total*100).toFixed(2):'0')+'%');
  console.log('  Open Panel in Alt  : '+openAltHit+' / '+total+' = '+(total?(openAltHit/total*100).toFixed(2):'0')+'%');
  console.log('  Open Ank exact     : '+ankHit+' / '+total+' = '+(total?(ankHit/total*100).toFixed(2):'0')+'%');
  console.log('  Jodi exact         : '+jodiHit+' / '+total+' = '+(total?(jodiHit/total*100).toFixed(2):'0')+'%');
  console.log('  Close Panel exact  : '+closeHit+' / '+total+' = '+(total?(closeHit/total*100).toFixed(2):'0')+'%');
  console.log('=====================================================');
  console.log('Saved: output-v17-precision/backtest-v17.md');
  console.log('Saved: output-v17-precision/backtest-v17.json');
  console.log('Total time: '+((Date.now()-t0)/1000).toFixed(1)+'s');
}

main().catch(e => { console.error('ERROR:', e.message); console.error(e.stack); process.exit(1); });
