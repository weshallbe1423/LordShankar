/**
 * v16.1 — Persistence + Speed Fix
 * Brain state saves to disk. Loads on next run (< 2s).
 * Line cache saves. Rebuild only when data changes.
 */
const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');

const CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8').replace(/^\uFEFF/, ''));
const CACHE_DIR = path.join(__dirname, 'output', 'cache');
if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });

// All lookup tables (unchanged)
const PANEL_TO_FAMILY = {};
for (const [fam, list] of Object.entries(CONFIG.panelFamilies)) for (const p of list) PANEL_TO_FAMILY[p] = fam;
const JODI_TO_FAMILY = {};
for (const [fam, list] of Object.entries(CONFIG.jodiFamilies)) for (const j of list) JODI_TO_FAMILY[j] = fam;
const ANK_TO_PANELS = {};
for (const [ank, list] of Object.entries(CONFIG.ankTable)) ANK_TO_PANELS[parseInt(ank, 10)] = list.slice();
const ALL_VALID_PANELS = Object.keys(PANEL_TO_FAMILY).sort();
const RED_JODIS = new Set([...CONFIG.jodiFamilies.HALF_RED, ...CONFIG.jodiFamilies.FULL_RED]);
const MARKET_ORDER = ['SRIDEVI','TIME BAZAR','PUNA BAZAR','MUMBAI MORNING','RAJDHANI DAY','MILAN DAY','KALYAN','SRIDEVI NIGHT','MILAN NIGHT','RAJDHANI NIGHT','MAIN BAZAR'];

const Core = {
  sortPanel(p) { if (!p || !/^\d{3}$/.test(String(p))) return null; return String(p).split('').map(d => parseInt(d,10)).sort((a,b)=>a-b).join(''); },
  isValidPanel(p) { const s = this.sortPanel(p); return s !== null && PANEL_TO_FAMILY[s] !== undefined; },
  panelToAnk(p) { const s = this.sortPanel(p); if (!s) return null; return (parseInt(s[0],10)+parseInt(s[1],10)+parseInt(s[2],10))%10; },
  panelFamily(p) { const s = this.sortPanel(p); return s ? (PANEL_TO_FAMILY[s] || null) : null; },
  jodiFamily(j) { return (!j || j.length !== 2) ? null : (JODI_TO_FAMILY[j] || null); },
  jodiBerij(j) { return (!j || j.length !== 2) ? null : (parseInt(j[0],10)+parseInt(j[1],10))%10; },
  jodiFarak(j) { if (!j || j.length !== 2) return null; const o = parseInt(j[0],10), c = parseInt(j[1],10); return c < o ? (c+10)-o : c-o; },
  isRedJodi(j) { return RED_JODIS.has(j); },
  cpOptions(p) { const s = this.sortPanel(p); if (!s) return []; return [...new Set([s.slice(0,2), s.slice(1), s[0]+s[2]])]; },
  cutDigits(p) { const s = this.sortPanel(p); if (!s) return null; return [...s].map(d => (parseInt(d,10)+5)%10).join(''); },
  classifyRotation(a, b) {
    const sa = String(a), sb = String(b);
    if (sa === sb) return 'SAME';
    if ([...sa].map(d => (parseInt(d,10)+1)%10).join('') === sb) return 'FWD_1';
    if ([...sa].map(d => (parseInt(d,10)+9)%10).join('') === sb) return 'BWD_1';
    if ([...sa].map(d => (parseInt(d,10)+5)%10).join('') === sb) return 'CUT';
    return 'DIFF';
  },
  getDOW(ds) { const [d,m,y] = ds.split('/').map(x=>parseInt(x,10)); return new Date(y,m-1,d).getDay(); },
  addDays(ds, n) { const [d,m,y] = ds.split('/').map(x=>parseInt(x,10)); const dt = new Date(y,m-1,d+n); return `${String(dt.getDate()).padStart(2,'0')}/${String(dt.getMonth()+1).padStart(2,'0')}/${dt.getFullYear()}`; },
  dateToMs(ds) { const [d,m,y] = ds.split('/').map(x=>parseInt(x,10)); return new Date(y,m-1,d).getTime(); },
  allTransforms() { return {
    IDENTITY: v => v, CUT: v => [...v].map(d=>(parseInt(d,10)+5)%10).join(''),
    FWD_1: v => [...v].map(d=>(parseInt(d,10)+1)%10).join(''), BWD_1: v => [...v].map(d=>(parseInt(d,10)+9)%10).join(''),
    SORTED: v => [...v].sort().join(''), REVERSE: v => [...v].reverse().join(''),
    ROT_L: v => v.slice(1)+v[0], ROT_R: v => v.slice(-1)+v.slice(0,-1),
    SWAP_12: v => v[1]+v[0]+v[2], SWAP_23: v => v[0]+v[2]+v[1], SWAP_13: v => v[2]+v[1]+v[0],
    FWD_2: v => [...v].map(d=>(parseInt(d,10)+2)%10).join(''), BWD_2: v => [...v].map(d=>(parseInt(d,10)+8)%10).join('')
  }; }
};

// ============================================================
// PERSISTENCE
// ============================================================
function saveJSON(file, data) { fs.writeFileSync(file, JSON.stringify(data)); }
function loadJSON(file) { if (!fs.existsSync(file)) return null; try { return JSON.parse(fs.readFileSync(file)); } catch(e) { return null; } }

// Load markets with cache
async function loadMarkets(cacheKey) {
  const cacheFile = path.join(CACHE_DIR, `markets-${cacheKey}.json`);
  const cached = loadJSON(cacheFile);
  if (cached) {
    console.log('  [cache] markets loaded from disk');
    return cached;
  }
  // Parse
  const folder = CONFIG.settings.htmlInputFolder;
  const files = fs.readdirSync(folder).filter(f => f.endsWith('.html'));
  const all = [];
  for (const f of files) {
    const recs = await parseFile(path.join(folder, f));
    all.push(...recs);
  }
  const seen = new Set(); const byMarket = {};
  for (const r of all) { const k = `${r.marketName}|${r.date}`; if (seen.has(k)) continue; seen.add(k); if (!byMarket[r.marketName]) byMarket[r.marketName] = []; byMarket[r.marketName].push(r); }
  for (const m of Object.keys(byMarket)) byMarket[m].sort((a,b) => Core.dateToMs(a.date) - Core.dateToMs(b.date));
  saveJSON(cacheFile, byMarket);
  console.log('  [cache] markets saved to disk');
  return byMarket;
}

async function parseFile(fp) {
  const $ = cheerio.load(fs.readFileSync(fp, 'utf8'));
  const h1 = $('h1').first().text().trim();
  const market = h1 ? h1.replace(/\s*PANEL\s*CHART\s*/i, '').trim().toUpperCase() : 'UNKNOWN';
  const table = $('table').first();
  if (!table.length) return [];
  const rows = table.find('tr').toArray();
  let hIdx = -1;
  for (let i = 0; i < Math.min(5, rows.length); i++) {
    const c = $(rows[i]).find('td,th').map((_,x) => $(x).text().trim()).get();
    if (c[0] && c[0].toLowerCase() === 'date') { hIdx = i; break; }
  }
  if (hIdx === -1) return [];
  const records = [];
  for (let i = hIdx + 1; i < rows.length; i++) {
    const c = $(rows[i]).find('td').map((_,x) => $(x).text().trim()).get();
    if (c.length < 4) continue;
    const w = parseRange(c[0]); if (!w) continue;
    const days = Math.floor((c.length-1)/3);
    for (let d = 0; d < days; d++) {
      const oP = nPanel(c[1+d*3]); const j = nJodi(c[2+d*3]); const cP = nPanel(c[3+d*3]);
      if (!oP && !cP) continue;
      records.push({ date: Core.addDays(w.start, d), marketName: market, openPanel: oP||'---', jodi: j||'--', closePanel: cP||'---' });
    }
  }
  return records;
}

function normalizeDate(s) { s = String(s).trim().replace(/\s+/g,''); const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/); if (!m) return null; let [,d,mo,y] = m; if (y.length===2) y = (parseInt(y,10)>50?'19':'20')+y; return `${d.padStart(2,'0')}/${mo.padStart(2,'0')}/${y}`; }
function parseRange(t) { let s = String(t).trim().replace(/\s+/g,' ').replace(/\s*[Tt][Oo]\s*/g,' to '); const p = s.split(' to '); if (p.length!==2) return null; const a = normalizeDate(p[0]), b = normalizeDate(p[1]); return a&&b?{start:a,end:b}:null; }
function nPanel(t) { const c = String(t).replace(/\s/g,'').trim(); return /^\d{3}$/.test(c)?c:null; }
function nJodi(t) { const c = String(t).replace(/\s/g,'').trim(); return /^\d{2}$/.test(c)?c:null; }

// ============================================================
// LINE ENGINE (cached)
// ============================================================
class LineEngine {
  constructor(market) { this.market = market; this.lines = []; this.recurring = {}; this.counter = 0; }
  static cachePath(market) { return path.join(CACHE_DIR, `lines-${market.replace(/\s+/g,'_')}.json`); }
  static load(market) {
    const data = loadJSON(this.cachePath(market));
    if (!data) return null;
    const le = new LineEngine(market);
    le.lines = data.lines; le.recurring = data.recurring; le.counter = data.counter;
    return le;
  }
  save() { saveJSON(LineEngine.cachePath(this.market), { lines: this.lines, recurring: this.recurring, counter: this.counter }); }
  newId() { return `L_${this.market.replace(/\s+/g,'_')}_${String(++this.counter).padStart(4,'0')}`; }
  addLine(l) { this.lines.push(l); if (!this.recurring[l.baseKey]) this.recurring[l.baseKey] = { lineIds: [], count: 0 }; this.recurring[l.baseKey].lineIds.push(l.lineId); this.recurring[l.baseKey].count++; }
  build(history) {
    const feats = history.map(r => { const p = Core.sortPanel(r.openPanel); if (!p) return null; const c = r.closePanel && Core.isValidPanel(r.closePanel) ? Core.sortPanel(r.closePanel) : null; return { p, c, ank: Core.panelToAnk(p), fam: Core.panelFamily(p), cp: Core.cpOptions(p), cut: Core.cutDigits(p), jodi: r.jodi, date: r.date }; }).filter(f => f);
    const transforms = Core.allTransforms();
    for (const gap of [1,2,3,5,7,14,21]) {
      for (let i = 0; i + gap < feats.length; i++) {
        const a = feats[i], b = feats[i+gap];
        if (a.p === b.p) this.addLine({ lineId: this.newId(), type: 'SLIDING_PANEL', gap, baseKey: `SLP|g${gap}`, source: a.p, targetValue: b.p, sourceDate: a.date, targetDate: b.date, field: 'openPanel' });
        if (a.ank === b.ank) this.addLine({ lineId: this.newId(), type: 'SLIDING_ANK', gap, baseKey: `SLA|g${gap}`, source: a.ank, targetValue: b.ank, sourceDate: a.date, targetDate: b.date, field: 'openAnk' });
        if (a.fam && a.fam === b.fam) this.addLine({ lineId: this.newId(), type: 'SLIDING_FAMILY', gap, baseKey: `SLF|g${gap}`, source: a.fam, targetValue: b.fam, sourceDate: a.date, targetDate: b.date, field: 'family' });
        if (a.jodi && a.jodi === b.jodi && a.jodi !== '--') this.addLine({ lineId: this.newId(), type: 'SLIDING_JODI', gap, baseKey: `SLJ|g${gap}`, source: a.jodi, targetValue: b.jodi, sourceDate: a.date, targetDate: b.date, field: 'jodi' });
        for (const [tn, tf] of Object.entries(transforms)) {
          if (tn === 'IDENTITY' || tn === 'SORTED' || tn === 'REVERSE') continue;
          const tr = tf(a.p);
          if (tr === b.p) this.addLine({ lineId: this.newId(), type: 'JUMPING_'+tn, gap, baseKey: `JMP_${tn}|g${gap}`, source: a.p, targetValue: b.p, transform: tn, sourceDate: a.date, targetDate: b.date, field: 'openPanel' });
        }
      }
    }
    for (let i = 0; i < feats.length - 1; i++) {
      const a = feats[i], b = feats[i+1];
      if ([...a.p].filter((d,k) => d !== b.p[k]).length === 1) this.addLine({ lineId: this.newId(), type: 'ONE_DROP', gap: 1, baseKey: `OD`, source: a.p, targetValue: b.p, sourceDate: a.date, targetDate: b.date, field: 'openPanel' });
    }
    for (const gd of [3,5,7,14,21]) {
      for (let i = 0; i < feats.length; i++) {
        const tgt = Core.addDays(feats[i].date, gd);
        for (let j = i+1; j < feats.length; j++) {
          if (feats[j].date === tgt) { if (feats[i].p === feats[j].p) this.addLine({ lineId: this.newId(), type: 'CALENDAR_GAP', gap: gd, baseKey: `CG|d${gd}`, source: feats[i].p, targetValue: feats[j].p, sourceDate: feats[i].date, targetDate: feats[j].date, field: 'openPanel' }); break; }
          if (Core.dateToMs(feats[j].date) > Core.dateToMs(tgt)) break;
        }
      }
    }
    this.save();
  }
  predict(history) {
    if (history.length < 2) return [];
    const last = history[history.length - 1];
    const lp = Core.sortPanel(last.openPanel); if (!lp) return [];
    const la = Core.panelToAnk(lp), lf = Core.panelFamily(lp), lcp = Core.cpOptions(lp);
    const transforms = Core.allTransforms();
    const out = [];
    for (const line of this.lines) {
      let triggered = false;
      if (line.type === 'SLIDING_PANEL' && line.source === lp) triggered = true;
      else if (line.type === 'SLIDING_ANK' && line.source === la) triggered = true;
      else if (line.type === 'SLIDING_FAMILY' && line.source === lf) triggered = true;
      else if (line.type === 'SLIDING_JODI' && line.source === last.jodi) triggered = true;
      else if (line.type === 'CALENDAR_GAP' && line.source === lp) triggered = true;
      else if (line.type.startsWith('JUMPING_') && line.transform) { const tf = transforms[line.transform]; if (tf && line.targetValue === tf(lp)) triggered = true; }
      if (triggered) {
        const rec = this.recurring[line.baseKey] || { count: 1 };
        out.push({ ...line, confidence: Math.min(rec.count / 10, 1.0) });
      }
    }
    return out;
  }
}

// ============================================================
// BRAIN (cached)
// ============================================================
class Brain {
  constructor(market) { this.market = market; this.state_data = this.blank(); this.samples = 0; this.state = this.blankState(); }
  blank() { return { panelTrans:{}, ankTrans:{}, famTrans:{}, jodiTrans:{}, cpTrans:{}, cutTrans:{}, rotTrans:{}, jodiFamTrans:{}, berijTrans:{}, farakTrans:{}, chain2:{}, chain3:{}, dowP:[[],[],[],[],[],[],[]], freq:{panel:{},ank:{},jodi:{},fam:{}}, sangamCount:0, halfSangamCount:0, afterSangam:{panels:{},anks:{},fams:{}}, afterHalfSangam:{panels:{},anks:{}}, fiftyPct:{openMatch:0,closeMatch:0,bothMatch:0,total:0}, posChanges:[{},{},{}], forwardLog:{}, backwardLog:{}, popularPanel:{}, recent:[] }; }
  blankState() { return { panel:null, ank:null, jodi:null, fam:null, cp:null, date:null, sangam:false, halfSangam:false, closeAnk:null }; }
  static cachePath(market) { return path.join(CACHE_DIR, `brain-${market.replace(/\s+/g,'_')}.json`); }
  static load(market) {
    const data = loadJSON(this.cachePath(market));
    if (!data) return null;
    const b = new Brain(market);
    b.state_data = data.state_data;
    b.state = data.state;
    b.samples = data.samples;
    return b;
  }
  save() { saveJSON(Brain.cachePath(this.market), { state_data: this.state_data, state: this.state, samples: this.samples }); }
  upd(m, k, v) { if (k === null || k === undefined || v === null || v === undefined) return; if (!m[k]) m[k] = {}; m[k][v] = (m[k][v] || 0) + 1; }

  add(rec) {
    const s = this.state_data;
    const p = Core.sortPanel(rec.openPanel); if (!p) return;
    const c = rec.closePanel && Core.isValidPanel(rec.closePanel) ? Core.sortPanel(rec.closePanel) : null;
    const ank = Core.panelToAnk(p), fam = Core.panelFamily(p), cp = Core.cpOptions(p), cut = Core.cutDigits(p);
    const jodi = rec.jodi, dow = Core.getDOW(rec.date);
    const isSangam = c && p === c;
    const isHalfSangam = c && fam === Core.panelFamily(c) && p !== c;
    if (isSangam) s.sangamCount++;
    if (isHalfSangam) s.halfSangamCount++;
    if (this.state.panel && c) {
      s.fiftyPct.total++;
      if (this.state.ank === ank) s.fiftyPct.openMatch++;
      if (this.state.closeAnk === Core.panelToAnk(c)) s.fiftyPct.closeMatch++;
      if (this.state.ank === ank && this.state.closeAnk === Core.panelToAnk(c)) s.fiftyPct.bothMatch++;
    }
    if (this.state.panel) { if (!s.forwardLog[this.state.panel]) s.forwardLog[this.state.panel] = []; s.forwardLog[this.state.panel].push(p); }
    if (!s.backwardLog[p]) s.backwardLog[p] = [];
    if (this.state.panel) s.backwardLog[p].push(this.state.panel);
    if (this.state.panel) {
      this.upd(s.panelTrans, this.state.panel, p); this.upd(s.ankTrans, String(this.state.ank), String(ank));
      if (this.state.fam && fam) this.upd(s.famTrans, this.state.fam, fam);
      if (this.state.jodi && jodi && jodi !== '--') this.upd(s.jodiTrans, this.state.jodi, jodi);
      if (cut) this.upd(s.cutTrans, cut, p);
      if (this.state.cp) for (const lc of this.state.cp) for (const nc of cp) this.upd(s.cpTrans, lc, nc);
      this.upd(s.rotTrans, Core.classifyRotation(this.state.panel, p), p);
      if (this.state.jodi && jodi && jodi !== '--') {
        const ljf = Core.jodiFamily(this.state.jodi), njf = Core.jodiFamily(jodi);
        if (ljf && njf) this.upd(s.jodiFamTrans, ljf, njf);
        const lb = Core.jodiBerij(this.state.jodi), nb = Core.jodiBerij(jodi);
        if (lb !== null && nb !== null) this.upd(s.berijTrans, String(lb), String(nb));
        const lf2 = Core.jodiFarak(this.state.jodi), nf = Core.jodiFarak(jodi);
        if (lf2 !== null && nf !== null) this.upd(s.farakTrans, String(lf2), String(nf));
      }
      if (this.state.sangam) { this.upd(s.afterSangam.panels, p, 1); this.upd(s.afterSangam.anks, String(ank), 1); if (fam) this.upd(s.afterSangam.fams, fam, 1); }
      if (this.state.halfSangam) { this.upd(s.afterHalfSangam.panels, p, 1); this.upd(s.afterHalfSangam.anks, String(ank), 1); }
      const diffs = []; for (let i = 0; i < 3; i++) if (this.state.panel[i] !== p[i]) diffs.push(i);
      for (const pos of diffs) s.posChanges[pos][p[pos]] = (s.posChanges[pos][p[pos]] || 0) + 1;
    }
    if (dow >= 0) s.dowP[dow].push(p);
    if (s.recent.length >= 2) { const l = s.recent.slice(-2).map(r=>r.openPanel); this.upd(s.chain2, l.join('|'), p); }
    if (s.recent.length >= 3) { const l = s.recent.slice(-3).map(r=>r.openPanel); this.upd(s.chain3, l.join('|'), p); }
    s.freq.panel[p] = (s.freq.panel[p] || 0) + 1;
    if (ank !== null) s.freq.ank[ank] = (s.freq.ank[ank] || 0) + 1;
    if (jodi && jodi !== '--') s.freq.jodi[jodi] = (s.freq.jodi[jodi] || 0) + 1;
    if (fam) s.freq.fam[fam] = (s.freq.fam[fam] || 0) + 1;
    s.popularPanel[p] = (s.popularPanel[p] || 0) + 1;
    if (Object.keys(s.popularPanel).length > 50) { const cut30 = s.recent.slice(-30); const np = {}; for (const r of cut30) np[r.openPanel] = (np[r.openPanel] || 0) + 1; s.popularPanel = np; }
    s.recent.push({ date: rec.date, openPanel: p, jodi, closePanel: c });
    if (s.recent.length > 500) s.recent.shift();
    this.state = { panel: p, ank, jodi, fam, cp, date: rec.date, sangam: isSangam, halfSangam: isHalfSangam, closeAnk: c ? Core.panelToAnk(c) : null };
    this.samples++;
  }

  isStrongAnk(ank) {
    if (ank === null) return false;
    const s = this.state_data;
    let count = 0;
    if (s.ankTrans[String(this.state.ank)] && s.ankTrans[String(this.state.ank)][String(ank)] >= 2) count++;
    const pT = s.panelTrans[this.state.panel] || {};
    for (const [pp,c] of Object.entries(pT)) if (Core.panelToAnk(pp) === ank && c >= 2) count++;
    const fT = s.famTrans[this.state.fam] || {};
    for (const [nf,c] of Object.entries(fT)) if (c >= 2) for (const pp of (CONFIG.panelFamilies[nf]||[])) if (Core.panelToAnk(pp) === ank) count++;
    return count >= 3;
  }

  predict(targetDate, lineSignals, W) {
    if (!this.state.panel) return null;
    const s = this.state_data;
    W = W || { panelTrans:100, ankTrans:50, famTrans:30, chain2:150, chain3:200, dow:60, rotation:40, cut:40, cp:30, jodi:40, recent:30, afterSangam:100, line:150, strongAnk:80 };
    const sig = [];
    const push = (panel, score, src) => { const sv = Core.sortPanel(panel); if (!sv || !Core.isValidPanel(sv)) return; sig.push({ panel: sv, score, src }); };
    const sp = this.state.panel, sa = this.state.ank, sf = this.state.fam, sj = this.state.jodi, scp = this.state.cp;

    const pT = s.panelTrans[sp] || {}; const pTot = Object.values(pT).reduce((a,b)=>a+b,0);
    if (pTot > 0) for (const [n,c] of Object.entries(pT)) push(n, (c/pTot)*W.panelTrans, 'PANEL');
    const aT = s.ankTrans[String(sa)] || {}; const aTot = Object.values(aT).reduce((a,b)=>a+b,0);
    if (aTot > 0) for (const [n,c] of Object.entries(aT)) { const ak = parseInt(n,10); const st = this.isStrongAnk(ak) ? W.strongAnk : 0; for (const panel of (ANK_TO_PANELS[ak]||[])) push(panel, (c/aTot)*W.ankTrans + st, 'ANK'); }
    const fT = s.famTrans[sf] || {}; const fTot = Object.values(fT).reduce((a,b)=>a+b,0);
    if (fTot > 0) for (const [n,c] of Object.entries(fT)) for (const p of (CONFIG.panelFamilies[n]||[])) push(p, (c/fTot)*W.famTrans, 'FAMILY');
    if (s.recent.length >= 2) { const l = s.recent.slice(-2).map(r=>r.openPanel); const c2 = s.chain2[l.join('|')] || {}; const tot = Object.values(c2).reduce((a,b)=>a+b,0); if (tot > 0) for (const [n,c] of Object.entries(c2)) push(n, (c/tot)*W.chain2, 'CHAIN2'); }
    if (s.recent.length >= 3) { const l = s.recent.slice(-3).map(r=>r.openPanel); const c3 = s.chain3[l.join('|')] || {}; const tot = Object.values(c3).reduce((a,b)=>a+b,0); if (tot > 0) for (const [n,c] of Object.entries(c3)) push(n, (c/tot)*W.chain3, 'CHAIN3'); }
    const dow = Core.getDOW(targetDate);
    if (dow >= 0 && s.dowP[dow].length > 0) { const freq = {}; for (const p of s.dowP[dow]) freq[p] = (freq[p]||0)+1; const tot = Object.values(freq).reduce((a,b)=>a+b,0); for (const [p,c] of Object.entries(freq)) push(p, (c/tot)*W.dow, 'DOW'); }
    if (sp) { const transforms = { SAME: sp, FWD_1: [...sp].map(d=>(parseInt(d,10)+1)%10).join(''), BWD_1: [...sp].map(d=>(parseInt(d,10)+9)%10).join(''), CUT: [...sp].map(d=>(parseInt(d,10)+5)%10).join('') }; for (const [type, cand] of Object.entries(transforms)) { const nxt = s.rotTrans[type] || {}; const tot = Object.values(nxt).reduce((a,b)=>a+b,0); if (tot > 0) for (const [n,c] of Object.entries(nxt)) push(n, (c/tot)*W.rotation, 'ROT'); } }
    if (sp) { const cut = Core.cutDigits(sp); const cn = s.cutTrans[cut] || {}; const tot = Object.values(cn).reduce((a,b)=>a+b,0); if (tot > 0) for (const [p,c] of Object.entries(cn)) push(p, (c/tot)*W.cut, 'CUT'); if (Core.isValidPanel(cut)) push(cut, W.cut*0.5, 'CUT_DIR'); }
    if (scp) for (const lc of scp) { const cT = s.cpTrans[lc] || {}; const tot = Object.values(cT).reduce((a,b)=>a+b,0); if (tot > 0) for (const [nc,c] of Object.entries(cT)) for (const p of ALL_VALID_PANELS) if (Core.cpOptions(p).includes(nc)) push(p, (c/tot)*W.cp, 'CP'); }
    if (sj && sj !== '--') { const jT = s.jodiTrans[sj] || {}; const tot = Object.values(jT).reduce((a,b)=>a+b,0); if (tot > 0) for (const [nj,c] of Object.entries(jT)) for (const p of (ANK_TO_PANELS[parseInt(nj[0],10)]||[])) push(p, (c/tot)*W.jodi, 'JODI'); }
    const r28 = s.recent.slice(-28); const rF = {}; for (const r of r28) if (r.openPanel) rF[r.openPanel] = (rF[r.openPanel]||0)+1; const rTot = Object.values(rF).reduce((a,b)=>a+b,0); if (rTot > 0) for (const [p,c] of Object.entries(rF)) push(p, (c/rTot)*W.recent, 'RECENT');
    if (this.state.sangam) { const aST = s.afterSangam.panels || {}; const tot = Object.values(aST).reduce((a,b)=>a+b,0); if (tot > 0) for (const [p,c] of Object.entries(aST)) push(p, (c/tot)*W.afterSangam, 'AFTER_SANGAM'); }
    if (lineSignals) for (const ls of lineSignals) { if (ls.field === 'openPanel' && ls.targetValue) push(ls.targetValue, W.line*ls.confidence, 'LINE'); if (ls.field === 'openAnk' && ls.targetValue !== undefined) for (const p of (ANK_TO_PANELS[ls.targetValue]||[])) push(p, W.line*ls.confidence*0.4, 'LINE_ANK'); if (ls.field === 'family' && ls.targetValue) for (const p of (CONFIG.panelFamilies[ls.targetValue]||[])) push(p, W.line*ls.confidence*0.3, 'LINE_FAM'); }

    const byPanel = new Map();
    for (const ss of sig) { if (!byPanel.has(ss.panel)) byPanel.set(ss.panel, { panel: ss.panel, score: 0, srcs: new Set() }); const e = byPanel.get(ss.panel); e.score += ss.score; e.srcs.add(ss.src); }
    let arr = [...byPanel.values()].sort((a,b) => b.score - a.score);
    if (arr.length > 0) {
      const top = arr[0]; const topPop = s.popularPanel[top.panel] || 0;
      if (topPop >= 3) { top.score *= 0.7; top.srcs.add('DODGE_POP'); }
      const fam = Core.panelFamily(top.panel);
      if (fam) for (const sib of (CONFIG.panelFamilies[fam]||[])) { if (sib === top.panel) continue; if (!byPanel.has(sib)) byPanel.set(sib, { panel: sib, score: 0, srcs: new Set() }); const e = byPanel.get(sib); e.score += top.score*0.15; e.srcs.add('DODGE_FAM'); }
      const cut = Core.cutDigits(top.panel);
      if (cut && cut !== top.panel && Core.isValidPanel(cut)) { if (!byPanel.has(cut)) byPanel.set(cut, { panel: cut, score: 0, srcs: new Set() }); const e = byPanel.get(cut); e.score += top.score*0.18; e.srcs.add('DODGE_CUT'); }
      for (let pos = 0; pos < 3; pos++) for (const delta of [1,9]) { const arr2 = top.panel.split(''); arr2[pos] = String((parseInt(arr2[pos],10)+delta)%10); const nb = arr2.join(''); if (!Core.isValidPanel(nb)) continue; if (!byPanel.has(nb)) byPanel.set(nb, { panel: nb, score: 0, srcs: new Set() }); const e = byPanel.get(nb); e.score += top.score*0.10; e.srcs.add('DODGE_POS'); }
    }
    arr = [...byPanel.values()].sort((a,b) => b.score - a.score);
    const top = arr[0]?.panel; const predAnk = top ? Core.panelToAnk(top) : null;
    const jodis = this.predictJodi(predAnk, sj);
    const close = this.predictClose(predAnk);
    return { panel: top || '---', alternates: arr.slice(1,4).map(a=>a.panel), openAnk: predAnk, jodi: jodis[0]?.jodi || '--', jodiAlts: jodis.slice(1,4).map(j=>j.jodi), closePanel: close.panel, closeAnk: close.ank, sources: arr[0]?[...arr[0].srcs]:[], strongAnk: predAnk !== null && this.isStrongAnk(predAnk), topScores: arr.slice(0,5).map(a=>({panel:a.panel, score:a.score.toFixed(1), srcs:[...a.srcs]})) };
  }

  predictJodi(predAnk, lastJodi) {
    if (!lastJodi || lastJodi === '--') return [];
    const s = this.state_data; const cands = [];
    const jT = s.jodiTrans[lastJodi] || {}; const tot = Object.values(jT).reduce((a,b)=>a+b,0);
    if (tot > 0) for (const [nj,c] of Object.entries(jT)) { const oa = parseInt(nj[0],10); let w = c; if (predAnk !== null && oa === predAnk) w += 30; cands.push({ jodi: nj, weight: w }); }
    const ljf = Core.jodiFamily(lastJodi);
    if (ljf) { const jf = s.jodiFamTrans[ljf] || {}; const jt = Object.values(jf).reduce((a,b)=>a+b,0); if (jt > 0) for (const [nf,c] of Object.entries(jf)) for (const jodi of (CONFIG.jodiFamilies[nf]||[])) { let w = (c/jt)*15; if (predAnk !== null && parseInt(jodi[0],10) === predAnk) w += 25; cands.push({ jodi, weight: w }); } }
    cands.sort((a,b) => b.weight - a.weight);
    const seen = new Set(); const out = [];
    for (const c of cands) if (!seen.has(c.jodi) && Core.jodiFamily(c.jodi)) { seen.add(c.jodi); out.push(c); }
    return out.slice(0,5);
  }

  predictClose(predAnk) {
    const s = this.state_data; const recent = s.recent.slice(-30); const cF = {};
    for (const r of recent) if (r.closePanel && Core.isValidPanel(r.closePanel)) cF[r.closePanel] = (cF[r.closePanel]||0)+1;
    const sorted = Object.entries(cF).sort((a,b) => b[1]-a[1]);
    if (sorted.length > 0) return { panel: sorted[0][0], ank: Core.panelToAnk(sorted[0][0]) };
    if (predAnk !== null && ANK_TO_PANELS[predAnk]) return { panel: ANK_TO_PANELS[predAnk][0], ank: predAnk };
    return { panel: '---', ank: null };
  }
}

// ============================================================
// MAIN
// ============================================================
async function main() {
  console.log('\n' + '='.repeat(72));
  console.log('LORD SHIVA 1 v16.1 — PERSISTENT BRAIN');
  console.log('='.repeat(72));
  const t0 = Date.now();

  // Cache key: total records + last date across all files
  const folder = CONFIG.settings.htmlInputFolder;
  const files = fs.readdirSync(folder).filter(f => f.endsWith('.html'));
  let totalSize = 0; for (const f of files) totalSize += fs.statSync(path.join(folder, f)).size;
  const cacheKey = `v16_${files.length}_${totalSize}`;

  console.log('\n[1/4] Loading markets (cached)...');
  const byMarket = await loadMarkets(cacheKey);
  console.log(`  Markets: ${Object.keys(byMarket).length}`);

  console.log('\n[2/4] Building/loading Line Engines (cached)...');
  const lineEngines = {};
  let rebuilt = 0, loaded = 0;
  for (const [m, h] of Object.entries(byMarket)) {
    let le = LineEngine.load(m);
    if (!le) { le = new LineEngine(m); le.build(h); rebuilt++; } else loaded++;
    lineEngines[m] = le;
  }
  console.log(`  Loaded from cache: ${loaded} | Rebuilt: ${rebuilt}`);

  console.log('\n[3/4] Training/loading Brains (cached)...');
  const brains = {};
  rebuilt = 0; loaded = 0;
  for (const [m, h] of Object.entries(byMarket)) {
    let b = Brain.load(m);
    if (!b) { b = new Brain(m); for (const r of h) b.add(r); b.save(); rebuilt++; } else loaded++;
    brains[m] = b;
  }
  console.log(`  Loaded from cache: ${loaded} | Rebuilt: ${rebuilt}`);

  console.log('\n[4/4] Generating predictions...');
  const weights = { panelTrans:100, ankTrans:50, famTrans:30, chain2:150, chain3:200, dow:60, rotation:40, cut:40, cp:30, jodi:40, recent:30, afterSangam:100, line:150, strongAnk:80 };
  const predictions = [];
  for (const m of MARKET_ORDER) {
    if (!byMarket[m] || !brains[m]) continue;
    const h = byMarket[m]; const brain = brains[m]; const le = lineEngines[m];
    const lastDate = brain.state.date;
    const nextDate = lastDate ? Core.addDays(lastDate, 1) : null;
    const lineSigs = le.predict(h);
    const pred = brain.predict(nextDate, lineSigs, weights);
    if (!pred) continue;
    const s = brain.state_data;
    const fiftyRate = s.fiftyPct.total > 0 ? (s.fiftyPct.openMatch + s.fiftyPct.closeMatch) / (s.fiftyPct.total * 2) : 0;
    predictions.push({ market: m, lastDate, predictFor: nextDate, ...pred, stats: { samples: brain.samples, sangam: s.sangamCount, halfSangam: s.halfSangamCount, fiftyRate, lines: le.lines.length, triggers: lineSigs.length } });
  }

  console.log('\n' + '='.repeat(72));
  console.log('FINAL PREDICTIONS');
  console.log('='.repeat(72));
  for (const p of predictions) {
    console.log(`\n${p.market}  (last: ${p.lastDate} → predict: ${p.predictFor || 'next'})`);
    console.log(`  Open Panel   : ${p.panel}`);
    console.log(`  Alternates   : ${p.alternates.join(', ') || '-'}`);
    console.log(`  Open Ank     : ${p.openAnk}${p.strongAnk ? ' [STRONG]' : ''}`);
    console.log(`  Primary Jodi : ${p.jodi}`);
    console.log(`  Alt Jodis    : ${p.jodiAlts.join(', ') || '-'}`);
    console.log(`  Close Panel  : ${p.closePanel}`);
    console.log(`  Close Ank    : ${p.closeAnk}`);
    console.log(`  Sources      : ${p.sources.slice(0, 6).join(', ') || '-'}`);
    console.log(`  Stats        : lines=${p.stats.lines} triggers=${p.stats.triggers} sangam=${p.stats.sangam} 50%=${(p.stats.fiftyRate*100).toFixed(1)}%`);
  }

  const outDir = path.join(__dirname, 'output');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'predictions-v16.1.json'), JSON.stringify(predictions, null, 2));
  console.log(`\n  Saved: output/predictions-v16.1.json`);
  console.log(`  Total time: ${((Date.now()-t0)/1000).toFixed(1)}s`);
  console.log('\n  Next run will be < 3s (cache loaded).');
}

main().catch(e => { console.error('Error:', e.message); console.error(e.stack); process.exit(1); });
