/**
 * 1-MONTH PREDICTIONS — All markets, walk-forward, no leakage
 * Pure predictions output (no actual comparison)
 * Market DOW filtering enabled
 */
const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');

const CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8').replace(/^\uFEFF/, ''));
const P2F = {}; for (const [fam, list] of Object.entries(CONFIG.panelFamilies)) for (const p of list) P2F[p] = fam;
const J2F = {}; for (const [fam, list] of Object.entries(CONFIG.jodiFamilies)) for (const j of list) J2F[j] = fam;
const A2P = {}; for (const [ank, list] of Object.entries(CONFIG.ankTable)) A2P[parseInt(ank,10)] = list.slice();
const MKTS = ['SRIDEVI','TIME BAZAR','PUNA BAZAR','MUMBAI MORNING','RAJDHANI DAY','MILAN DAY','KALYAN','SRIDEVI NIGHT','MILAN NIGHT','RAJDHANI NIGHT','MAIN BAZAR'];
const DOWS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

const sp = (p) => { if (!p || !/^\d{3}$/.test(String(p))) return null; return String(p).split('').map(d=>parseInt(d,10)).sort((a,b)=>a-b).join(''); };
const ok = (p) => sp(p) !== null && P2F[sp(p)] !== undefined;
const ank = (p) => { const s = sp(p); return s ? (parseInt(s[0],10)+parseInt(s[1],10)+parseInt(s[2],10))%10 : null; };
const fam = (p) => { const s = sp(p); return s ? (P2F[s]||null) : null; };
const jfam = (j) => (!j||j.length!==2)?null:(J2F[j]||null);
const berij = (j) => (!j||j.length!==2)?null:(parseInt(j[0],10)+parseInt(j[1],10))%10;
const farak = (j) => { if(!j||j.length!==2)return null; const o=parseInt(j[0],10),c=parseInt(j[1],10); return c<o?(c+10)-o:c-o; };
const cps = (p) => { const s=sp(p); if(!s)return []; return [...new Set([s.slice(0,2),s.slice(1),s[0]+s[2]])]; };
const cut = (p) => { const s=sp(p); if(!s)return null; return [...s].map(d=>(parseInt(d,10)+5)%10).join(''); };
const fwd = (p) => { if(!p)return null; return [...p].map(d=>(parseInt(d,10)+1)%10).join(''); };
const bwd = (p) => { if(!p)return null; return [...p].map(d=>(parseInt(d,10)+9)%10).join(''); };
const addD = (ds,n) => { const [d,m,y]=ds.split('/').map(x=>parseInt(x,10)); const dt=new Date(y,m-1,d+n); return `${String(dt.getDate()).padStart(2,'0')}/${String(dt.getMonth()+1).padStart(2,'0')}/${dt.getFullYear()}`; };
const ms = (ds) => { const [d,m,y]=ds.split('/').map(x=>parseInt(x,10)); return new Date(y,m-1,d).getTime(); };
const dow = (ds) => { const [d,m,y]=ds.split('/').map(x=>parseInt(x,10)); return new Date(y,m-1,d).getDay(); };
const nd = (s) => { s=String(s).trim().replace(/\s+/g,''); const m=s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/); if(!m)return null; let [,d,mo,y]=m; if(y.length===2)y=(parseInt(y,10)>50?'19':'20')+y; return `${d.padStart(2,'0')}/${mo.padStart(2,'0')}/${y}`; };
const rng = (t) => { let s=String(t).trim().replace(/\s+/g,' ').replace(/\s*[Tt][Oo]\s*/g,' to '); const p=s.split(' to '); if(p.length!==2)return null; const a=nd(p[0]),b=nd(p[1]); return a&&b?{start:a,end:b}:null; };
const nP = (t) => { const c=String(t).replace(/\s/g,'').trim(); return /^\d{3}$/.test(c)?c:null; };
const nJ = (t) => { const c=String(t).replace(/\s/g,'').trim(); return /^\d{2}$/.test(c)?c:null; };

function parseFile(fp) {
  const $ = cheerio.load(fs.readFileSync(fp, 'utf8'));
  const h1 = $('h1').first().text().trim();
  const mk = h1 ? h1.replace(/\s*PANEL\s*CHART\s*/i,'').trim().toUpperCase() : 'UNKNOWN';
  const tbl = $('table').first(); if(!tbl.length) return { mk, recs: [] };
  const rows = tbl.find('tr').toArray(); let hi = -1;
  for (let i=0;i<Math.min(5,rows.length);i++){ const c=$(rows[i]).find('td,th').map((_,x)=>$(x).text().trim()).get(); if(c[0]&&c[0].toLowerCase()==='date'){hi=i;break;} }
  if(hi===-1) return { mk, recs: [] };
  const recs=[];
  for(let i=hi+1;i<rows.length;i++){
    const c=$(rows[i]).find('td').map((_,x)=>$(x).text().trim()).get();
    if(c.length<4) continue;
    const w=rng(c[0]); if(!w) continue;
    const days=Math.floor((c.length-1)/3);
    for(let d=0;d<days;d++){
      const oP=nP(c[1+d*3]); const j=nJ(c[2+d*3]); const cP=nP(c[3+d*3]);
      if(!oP&&!cP) continue;
      recs.push({ date:addD(w.start,d), market:mk, open:oP||'---', jodi:j||'--', close:cP||'---' });
    }
  }
  return { mk, recs };
}

function loadAll() {
  const folder = CONFIG.settings.htmlInputFolder;
  const files = fs.readdirSync(folder).filter(f=>f.endsWith('.html'));
  const all=[]; for(const f of files){ const {recs}=parseFile(path.join(folder,f)); all.push(...recs); }
  const seen=new Set(); const byM={};
  for(const r of all){ const k=`${r.market}|${r.date}`; if(seen.has(k))continue; seen.add(k); if(!byM[r.market])byM[r.market]=[]; byM[r.market].push(r); }
  for(const m of Object.keys(byM)) byM[m].sort((a,b)=>ms(a.date)-ms(b.date));
  return byM;
}

class LineEngine {
  constructor(market){ this.market=market; this.lines=[]; this.counter=0; }
  newId(){ return `L_${this.market.replace(/\s+/g,'_')}_${String(++this.counter).padStart(4,'0')}`; }
  build(history){
    const feats=history.map(r=>{ const p=sp(r.open); if(!p)return null; return {p,ank:ank(p),fam:fam(p),jodi:r.jodi,date:r.date}; }).filter(f=>f);
    const transforms={ CUT:v=>cut(v), FWD_1:v=>fwd(v), BWD_1:v=>bwd(v), SORTED:v=>[...v].sort().join('') };
    for(const gap of [3,5,7,14,21]){
      for(let i=0;i+gap<feats.length;i++){
        const a=feats[i], b=feats[i+gap];
        if(a.p===b.p) this.lines.push({ lineId:this.newId(), type:'SLIDING_PANEL', gap, source:a.p, targetValue:b.p, sourceDate:a.date, targetDate:b.date, field:'openPanel' });
        if(a.ank===b.ank) this.lines.push({ lineId:this.newId(), type:'SLIDING_ANK', gap, source:a.ank, targetValue:b.ank, sourceDate:a.date, targetDate:b.date, field:'openAnk' });
        if(a.fam&&a.fam===b.fam) this.lines.push({ lineId:this.newId(), type:'SLIDING_FAMILY', gap, source:a.fam, targetValue:b.fam, sourceDate:a.date, targetDate:b.date, field:'family' });
        for(const [tn,tf] of Object.entries(transforms)){
          if(tf(a.p)===b.p) this.lines.push({ lineId:this.newId(), type:'JUMP_'+tn, gap, source:a.p, targetValue:b.p, transform:tn, sourceDate:a.date, targetDate:b.date, field:'openPanel' });
        }
      }
    }
  }
  predict(history){
    if(history.length<2)return[];
    const last=history[history.length-1];
    const lp=sp(last.open); if(!lp)return[];
    const la=ank(lp), lf=fam(lp);
    const transforms={ CUT:v=>cut(v), FWD_1:v=>fwd(v), BWD_1:v=>bwd(v), SORTED:v=>[...v].sort().join('') };
    const out=[];
    for(const line of this.lines){
      let hit=false;
      if(line.type==='SLIDING_PANEL'&&line.source===lp) hit=true;
      else if(line.type==='SLIDING_ANK'&&line.source===la) hit=true;
      else if(line.type==='SLIDING_FAMILY'&&line.source===lf) hit=true;
      else if(line.type.startsWith('JUMP_')){ const tf=transforms[line.transform]; if(tf&&line.targetValue===tf(lp)) hit=true; }
      if(hit) out.push(line);
    }
    return out;
  }
}

class Brain {
  constructor(market){ this.market=market; this.m={ panelTrans:{},ankTrans:{},famTrans:{},jodiTrans:{},chain2:{},chain3:{},dowP:[[],[],[],[],[],[],[]],freq:{panel:{},ank:{}},recent:[],last:null }; }
  upd(m,k,v){ if(k==null||v==null)return; if(!m[k])m[k]={}; m[k][v]=(m[k][v]||0)+1; }
  add(rec){
    const p=sp(rec.open); if(!p||!ok(p)) return;
    const a=ank(p), f=fam(p), j=rec.jodi&&rec.jodi!=='--'?rec.jodi:null;
    if(this.m.last){
      this.upd(this.m.panelTrans, this.m.last.panel, p);
      this.upd(this.m.ankTrans, this.m.last.ank, a);
      if(this.m.last.fam&&f) this.upd(this.m.famTrans, this.m.last.fam, f);
      if(this.m.last.jodi&&j) this.upd(this.m.jodiTrans, this.m.last.jodi, j);
      if(this.m.recent.length>=2){ const l=this.m.recent.slice(-2).map(r=>r.panel); this.upd(this.m.chain2, l.join('|'), p); }
      if(this.m.recent.length>=3){ const l=this.m.recent.slice(-3).map(r=>r.panel); this.upd(this.m.chain3, l.join('|'), p); }
    }
    const d=dow(rec.date); if(d>=0) this.m.dowP[d].push(p);
    this.m.freq.panel[p]=(this.m.freq.panel[p]||0)+1;
    if(a!==null) this.m.freq.ank[a]=(this.m.freq.ank[a]||0)+1;
    this.m.recent.push({ panel:p, date:rec.date, jodi:j });
    if(this.m.recent.length>500) this.m.recent.shift();
    this.m.last={ panel:p, ank:a, fam:f, jodi:j, date:rec.date };
  }
  topKey(o){ if(!o)return null; let bk=null,bv=-1; for(const [k,v] of Object.entries(o)) if(v>bv){bv=v;bk=k;} return bk; }
  predictJodi(predOpenAnk, lastJodi){
    if(!lastJodi||lastJodi==='--') return [];
    const cands=[];
    const jT=this.m.jodiTrans[lastJodi]||{}; const tot=Object.values(jT).reduce((a,b)=>a+b,0);
    if(tot>0) for(const [nj,c] of Object.entries(jT)){ const oa=parseInt(nj[0],10); let w=c; if(predOpenAnk!==null&&oa===predOpenAnk) w+=30; cands.push({jodi:nj,weight:w}); }
    const ljf=jfam(lastJodi);
    if(ljf){ const jf=this.m.famTrans[ljf]||{}; }
    cands.sort((a,b)=>b.weight-a.weight);
    const seen=new Set(); const out=[];
    for(const c of cands) if(!seen.has(c.jodi)&&jfam(c.jodi)){ seen.add(c.jodi); out.push(c); }
    return out.slice(0,5);
  }
  predictClose(predOpenAnk){
    const recent=this.m.recent.slice(-30);
    const cF={};
    for(const r of recent){
      const p = r.panel;
      if(p && ok(p)) cF[p]=(cF[p]||0)+1;
    }
    const sorted=Object.entries(cF).sort((a,b)=>b[1]-a[1]);
    if(sorted.length>0) return {panel: sorted[0][0], ank: ank(sorted[0][0])};
    if(predOpenAnk!==null && A2P[predOpenAnk]) return {panel: A2P[predOpenAnk][0], ank: predOpenAnk};
    return {panel:'---', ank:null};
  }
  predict(targetDate, lineSigs){
    if(!this.m.last)return null;
    const sig=[]; const push=(p,score,src)=>{ const s=sp(p); if(!s||!ok(s))return; sig.push({panel:s,score,src}); };
    const L=this.m.last;
    const pT=this.m.panelTrans[L.panel]||{}; const pTot=Object.values(pT).reduce((a,b)=>a+b,0);
    if(pTot>0) for(const [n,c] of Object.entries(pT)) push(n,(c/pTot)*100,'PANEL');
    const aT=this.m.ankTrans[L.ank]||{}; const aTot=Object.values(aT).reduce((a,b)=>a+b,0);
    if(aTot>0) for(const [n,c] of Object.entries(aT)) for(const p of (A2P[parseInt(n,10)]||[])) push(p,(c/aTot)*50,'ANK');
    const fT=this.m.famTrans[L.fam]||{}; const fTot=Object.values(fT).reduce((a,b)=>a+b,0);
    if(fTot>0) for(const [n,c] of Object.entries(fT)) for(const p of (CONFIG.panelFamilies[n]||[])) push(p,(c/fTot)*30,'FAMILY');
    if(this.m.recent.length>=2){ const l=this.m.recent.slice(-2).map(r=>r.panel); const c2=this.m.chain2[l.join('|')]||{}; const tot=Object.values(c2).reduce((a,b)=>a+b,0); if(tot>0) for(const [n,c] of Object.entries(c2)) push(n,(c/tot)*150,'CHAIN2'); }
    if(this.m.recent.length>=3){ const l=this.m.recent.slice(-3).map(r=>r.panel); const c3=this.m.chain3[l.join('|')]||{}; const tot=Object.values(c3).reduce((a,b)=>a+b,0); if(tot>0) for(const [n,c] of Object.entries(c3)) push(n,(c/tot)*200,'CHAIN3'); }
    const d=dow(targetDate); if(d>=0&&this.m.dowP[d].length>0){ const f={}; for(const p of this.m.dowP[d]) f[p]=(f[p]||0)+1; const tot=Object.values(f).reduce((a,b)=>a+b,0); for(const [p,c] of Object.entries(f)) push(p,(c/tot)*60,'DOW'); }
    if(lineSigs) for(const ls of lineSigs){
      if(ls.field==='openPanel'&&ls.targetValue) push(ls.targetValue,150,'LINE');
      if(ls.field==='openAnk'&&ls.targetValue!==undefined) for(const p of (A2P[ls.targetValue]||[])) push(p,60,'LINE_ANK');
      if(ls.field==='family'&&ls.targetValue) for(const p of (CONFIG.panelFamilies[ls.targetValue]||[])) push(p,40,'LINE_FAM');
    }
    const byP=new Map(); for(const s of sig){ if(!byP.has(s.panel))byP.set(s.panel,{panel:s.panel,score:0,srcs:new Set()}); const e=byP.get(s.panel); e.score+=s.score; e.srcs.add(s.src); }
    const arr=[...byP.values()].sort((a,b)=>b.score-a.score);
    const top=arr[0]?.panel;
    const predAnk = top ? ank(top) : null;
    const jodis = this.predictJodi(predAnk, L.jodi);
    const close = this.predictClose(predAnk);
    return {
      panel: top||'---',
      alternates: arr.slice(1,4).map(a=>a.panel),
      openAnk: predAnk,
      jodi: jodis[0]?.jodi||'--',
      jodiAlts: jodis.slice(1,4).map(j=>j.jodi),
      closePanel: close.panel,
      closeAnk: close.ank,
      sources: arr[0]?[...arr[0].srcs]:[],
      topScores: arr.slice(0,5).map(a=>({panel:a.panel, score:a.score.toFixed(1), sources:[...a.srcs]}))
    };
  }
}

function activeDOWs(history){
  const c=[0,0,0,0,0,0,0];
  for(const r of history) c[dow(r.date)]++;
  const total=c.reduce((a,b)=>a+b,0);
  const avg=total/6;
  const out=[];
  for(let d=0;d<7;d++) if(c[d]>avg*0.1) out.push(d);
  return out;
}

function run(){
  console.log('\n' + '█'.repeat(76));
  console.log('1-MONTH PREDICTIONS — All Markets, Walk-Forward (No Leakage)');
  console.log('█'.repeat(76));

  const byM = loadAll();
  console.log(`\nMarkets loaded: ${Object.keys(byM).length}`);

  const allMax = Math.max(...Object.values(byM).map(h=>ms(h[h.length-1].date)));
  const startMs = allMax - 30*86400000;
  console.log(`Window: ${new Date(startMs).toLocaleDateString('en-GB')} → ${new Date(allMax).toLocaleDateString('en-GB')}`);

  const allPredictions = [];
  const marketSummaries = [];

  for(const market of MKTS){
    if(!byM[market]) continue;
    const history = byM[market];
    const actDOWs = activeDOWs(history);
    const actDOWnames = actDOWs.map(d=>DOWS[d]);

    const testStart = history.findIndex(r=>ms(r.date) >= startMs);
    if(testStart < 100){ console.log(`\n${market}: insufficient history`); continue; }

    // Build brain + line engine from PAST data only (up to testStart-1)
    const brain = new Brain(market);
    for(let i=0;i<testStart;i++) brain.add(history[i]);
    const le = new LineEngine(market);
    le.build(history.slice(0, testStart));

    const marketPreds = [];

    for(let T=testStart; T<history.length; T++){
      const rec = history[T];
      const d = dow(rec.date);

      // Skip if market is closed that day
      if(!actDOWs.includes(d)){
        brain.add(rec);
        continue;
      }

      // Predict using only past data
      const lines = le.predict(history.slice(0, T));
      const pred = brain.predict(rec.date, lines);

      if(pred && pred.panel !== '---'){
        marketPreds.push({
          date: rec.date,
          dow: DOWS[d],
          market,
          predictedPanel: pred.panel,
          alternates: pred.alternates,
          predictedAnk: pred.openAnk,
          predictedJodi: pred.jodi,
          jodiAlts: pred.jodiAlts,
          predictedClosePanel: pred.closePanel,
          predictedCloseAnk: pred.closeAnk,
          sources: pred.sources,
          topScores: pred.topScores
        });
      }

      // Update brain with actual record AFTER prediction
      brain.add(rec);
    }

    marketSummaries.push({ market, activeDOWs: actDOWnames, predictionCount: marketPreds.length });
    allPredictions.push(...marketPreds);

    console.log(`\n${market}:`);
    console.log(`  Active DOWs: ${actDOWnames.join(', ')}`);
    console.log(`  Predictions generated: ${marketPreds.length}`);
    if(marketPreds.length > 0){
      const last = marketPreds[marketPreds.length-1];
      console.log(`  Last prediction (${last.date} ${last.dow}):`);
      console.log(`    Panel:      ${last.predictedPanel}`);
      console.log(`    Alternates: ${last.alternates.join(', ')}`);
      console.log(`    Open Ank:   ${last.predictedAnk}`);
      console.log(`    Jodi:       ${last.predictedJodi}`);
      console.log(`    Close Panel:${last.predictedClosePanel}`);
      console.log(`    Close Ank:  ${last.predictedCloseAnk}`);
      console.log(`    Sources:    ${last.sources.slice(0,4).join(', ')}`);
    }
  }

  // Summary
  console.log('\n' + '█'.repeat(76));
  console.log('SUMMARY');
  console.log('█'.repeat(76));
  console.log(`\nTotal predictions: ${allPredictions.length}`);
  console.log('\nPer market:');
  for(const s of marketSummaries){
    console.log(`  ${s.market.padEnd(18)}: ${s.predictionCount} predictions | DOWs: ${s.activeDOWs.join(',')}`);
  }

  // Save
  const outDir = path.join(__dirname, 'output');
  if(!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `predictions-1month-${new Date().toISOString().slice(0,10)}.json`);
  fs.writeFileSync(outFile, JSON.stringify({
    generatedAt: new Date().toISOString(),
    window: { start: new Date(startMs).toLocaleDateString('en-GB'), end: new Date(allMax).toLocaleDateString('en-GB') },
    totalPredictions: allPredictions.length,
    marketSummaries,
    predictions: allPredictions
  }, null, 2));

  console.log(`\nSaved: ${outFile}`);
  console.log(`\nTotal time: ${((Date.now() - startMs) / 1000).toFixed(1)}s`);
  console.log('█'.repeat(76));
}

run();
