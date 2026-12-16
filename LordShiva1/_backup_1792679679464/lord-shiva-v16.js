/**
 * LORD SHIVA 1 v16.0 — ALL 42 RULES, SINGLE FILE
 * Includes: Data loader, Line Engine (all types), Pattern Brain, Cross-market, Backtest, Predict
 */
const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');

const CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8').replace(/^\uFEFF/, ''));

// ============================================================
// LOOKUPS
// ============================================================
const PANEL_TO_FAMILY = {};
for (const [fam, list] of Object.entries(CONFIG.panelFamilies)) for (const p of list) PANEL_TO_FAMILY[p] = fam;
const JODI_TO_FAMILY = {};
for (const [fam, list] of Object.entries(CONFIG.jodiFamilies)) for (const j of list) JODI_TO_FAMILY[j] = fam;
const ANK_TO_PANELS = {};
for (const [ank, list] of Object.entries(CONFIG.ankTable)) ANK_TO_PANELS[parseInt(ank, 10)] = list.slice();
const ALL_VALID_PANELS = Object.keys(PANEL_TO_FAMILY).sort();
const RED_JODIS = new Set([...CONFIG.jodiFamilies.HALF_RED, ...CONFIG.jodiFamilies.FULL_RED]);

const MARKET_ORDER = [
  'SRIDEVI', 'TIME BAZAR', 'PUNA BAZAR', 'MUMBAI MORNING',
  'RAJDHANI DAY', 'MILAN DAY', 'KALYAN', 'SRIDEVI NIGHT',
  'MILAN NIGHT', 'RAJDHANI NIGHT', 'MAIN BAZAR'
];

// ============================================================
// CORE
// ============================================================
const Core = {
  sortPanel(p) {
    if (!p || !/^\d{3}$/.test(String(p))) return null;
    return String(p).split('').map(d => parseInt(d, 10)).sort((a, b) => a - b).join('');
  },
  isValidPanel(p) { const s = this.sortPanel(p); return s !== null && PANEL_TO_FAMILY[s] !== undefined; },
  panelToAnk(p) { const s = this.sortPanel(p); if (!s) return null; return (parseInt(s[0],10) + parseInt(s[1],10) + parseInt(s[2],10)) % 10; },
  panelFamily(p) { const s = this.sortPanel(p); return s ? (PANEL_TO_FAMILY[s] || null) : null; },
  jodiFamily(j) { return (!j || j.length !== 2) ? null : (JODI_TO_FAMILY[j] || null); },
  jodiBerij(j) { return (!j || j.length !== 2) ? null : (parseInt(j[0],10) + parseInt(j[1],10)) % 10; },
  jodiFarak(j) { if (!j || j.length !== 2) return null; const o = parseInt(j[0],10), c = parseInt(j[1],10); return c < o ? (c + 10) - o : c - o; },
  isRedJodi(j) { return RED_JODIS.has(j); },
  cpOptions(p) { const s = this.sortPanel(p); if (!s) return []; return [...new Set([s.slice(0,2), s.slice(1), s[0]+s[2]])]; },
  cutDigits(p) { const s = this.sortPanel(p); if (!s) return null; return [...s].map(d => (parseInt(d,10) + 5) % 10).join(''); },
  classifyRotation(a, b) {
    const sa = String(a), sb = String(b);
    if (sa === sb) return 'SAME';
    if ([...sa].map(d => (parseInt(d,10)+1)%10).join('') === sb) return 'FWD_1';
    if ([...sa].map(d => (parseInt(d,10)+9)%10).join('') === sb) return 'BWD_1';
    if ([...sa].map(d => (parseInt(d,10)+5)%10).join('') === sb) return 'CUT';
    const pm = [...sa].filter((d,i) => d === sb[i]).length;
    return pm === 2 ? 'TWO_POS' : pm === 1 ? 'ONE_POS' : 'DIFF';
  },
  getDOW(ds) { const [d,m,y] = ds.split('/').map(x => parseInt(x,10)); return new Date(y,m-1,d).getDay(); },
  addDays(ds, n) { const [d,m,y] = ds.split('/').map(x => parseInt(x,10)); const dt = new Date(y,m-1,d+n); return `${String(dt.getDate()).padStart(2,'0')}/${String(dt.getMonth()+1).padStart(2,'0')}/${dt.getFullYear()}`; },
  dateToMs(ds) { const [d,m,y] = ds.split('/').map(x => parseInt(x,10)); return new Date(y,m-1,d).getTime(); },
  allTransforms() {
    return {
      IDENTITY: v => v,
      CUT: v => [...v].map(d => (parseInt(d,10)+5)%10).join(''),
      FWD_1: v => [...v].map(d => (parseInt(d,10)+1)%10).join(''),
      BWD_1: v => [...v].map(d => (parseInt(d,10)+9)%10).join(''),
      SORTED: v => [...v].sort().join(''),
      REVERSE: v => [...v].reverse().join(''),
      ROT_L: v => v.slice(1) + v[0],
      ROT_R: v => v.slice(-1) + v.slice(0,-1),
      SWAP_12: v => v[1] + v[0] + v[2],
      SWAP_23: v => v[0] + v[2] + v[1],
      SWAP_13: v => v[2] + v[1] + v[0],
      FWD_2: v => [...v].map(d => (parseInt(d,10)+2)%10).join(''),
      BWD_2: v => [...v].map(d => (parseInt(d,10)+8)%10).join('')
    };
  }
};

// ============================================================
// DATA LOADER
// ============================================================
function normalizeDate(s) {
  s = String(s).trim().replace(/\s+/g,'');
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (!m) return null;
  let [,d,mo,y] = m;
  if (y.length === 2) y = (parseInt(y,10) > 50 ? '19' : '20') + y;
  return `${d.padStart(2,'0')}/${mo.padStart(2,'0')}/${y}`;
}
function parseRange(t) {
  let s = String(t).trim().replace(/\s+/g,' ').replace(/\s*[Tt][Oo]\s*/g, ' to ');
  const p = s.split(' to '); if (p.length !== 2) return null;
  const a = normalizeDate(p[0]), b = normalizeDate(p[1]); return a && b ? { start: a, end: b } : null;
}
function normPanel(t) { const c = String(t).replace(/\s/g,'').trim(); return /^\d{3}$/.test(c) ? c : null; }
function normJodi(t) { const c = String(t).replace(/\s/g,'').trim(); return /^\d{2}$/.test(c) ? c : null; }
async function yieldEvery(i, every) { if (i % every === 0) await new Promise(r => setImmediate(r)); }

async function parseFile(fp) {
  const $ = cheerio.load(fs.readFileSync(fp, 'utf8'));
  const h1 = $('h1').first().text().trim();
  const market = h1 ? h1.replace(/\s*PANEL\s*CHART\s*/i, '').trim().toUpperCase() : 'UNKNOWN';
  const table = $('table').first();
  if (!table.length) return { market, records: [] };
  const rows = table.find('tr').toArray();
  let hIdx = -1;
  for (let i = 0; i < Math.min(5, rows.length); i++) {
    const c = $(rows[i]).find('td,th').map((_,x) => $(x).text().trim()).get();
    if (c[0] && c[0].toLowerCase() === 'date') { hIdx = i; break; }
  }
  if (hIdx === -1) return { market, records: [] };
  const records = [];
  let iter = 0;
  for (let i = hIdx + 1; i < rows.length; i++) {
    iter++; await yieldEvery(iter, 1000);
    const c = $(rows[i]).find('td').map((_,x) => $(x).text().trim()).get();
    if (c.length < 4) continue;
    const w = parseRange(c[0]); if (!w) continue;
    const days = Math.floor((c.length - 1) / 3);
    for (let d = 0; d < days; d++) {
      const oP = normPanel(c[1+d*3]);
      const j = normJodi(c[2+d*3]);
      const cP = normPanel(c[3+d*3]);
      if (!oP && !cP) continue;
      records.push({ date: Core.addDays(w.start, d), marketName: market, openPanel: oP || '---', jodi: j || '--', closePanel: cP || '---' });
    }
  }
  return { market, records };
}

async function loadAll() {
  const folder = CONFIG.settings.htmlInputFolder;
  const files = fs.readdirSync(folder).filter(f => f.endsWith('.html'));
  const all = [];
  for (const f of files) { const { records } = await parseFile(path.join(folder, f)); all.push(...records); }
  const seen = new Set(); const byMarket = {};
  for (const r of all) {
    const k = `${r.marketName}|${r.date}`;
    if (seen.has(k)) continue;
    seen.add(k);
    if (!byMarket[r.marketName]) byMarket[r.marketName] = [];
    byMarket[r.marketName].push(r);
  }
  for (const m of Object.keys(byMarket)) byMarket[m].sort((a,b) => Core.dateToMs(a.date) - Core.dateToMs(b.date));
  return byMarket;
}

// ============================================================
// LINE ENGINE (Q1-Q7, Q30-Q32) — Full trace
// ============================================================
class LineEngine {
  constructor(market) { this.market = market; this.lines = []; this.recurring = {}; this.counter = 0; }
  newId() { return `L_${this.market.replace(/\s+/g,'_')}_${String(++this.counter).padStart(4,'0')}`; }
  addLine(l) {
    this.lines.push(l);
    if (!this.recurring[l.baseKey]) this.recurring[l.baseKey] = { lineIds: [], count: 0 };
    this.recurring[l.baseKey].lineIds.push(l.lineId);
    this.recurring[l.baseKey].count++;
  }
  build(history) {
    const feats = history.map(r => {
      const p = Core.sortPanel(r.openPanel);
      const c = r.closePanel && Core.isValidPanel(r.closePanel) ? Core.sortPanel(r.closePanel) : null;
      if (!p) return null;
      return { p, c, ank: Core.panelToAnk(p), fam: Core.panelFamily(p), cp: Core.cpOptions(p), cut: Core.cutDigits(p), jodi: r.jodi, date: r.date };
    });
    const valid = feats.filter(f => f);
    const transforms = Core.allTransforms();

    for (const gap of [1,2,3,5,7,14,21]) {
      for (let i = 0; i + gap < valid.length; i++) {
        const a = valid[i], b = valid[i+gap];
        // Sliding all fields
        if (a.p === b.p) this.addLine({ lineId: this.newId(), type: 'SLIDING_PANEL', gap, gapType: 'WORKING', baseKey: `SLP|g${gap}`, source: {date: a.date, value: a.p}, trigger: a.p, transformation: 'IDENTITY', nextPattern: a.p, target: 'openPanel', targetValue: b.p, sourceDate: a.date, targetDate: b.date });
        if (a.ank === b.ank) this.addLine({ lineId: this.newId(), type: 'SLIDING_ANK', gap, gapType: 'WORKING', baseKey: `SLA|g${gap}`, source: {date: a.date, value: a.ank}, trigger: a.ank, transformation: 'IDENTITY', nextPattern: a.ank, target: 'openAnk', targetValue: b.ank, sourceDate: a.date, targetDate: b.date });
        if (a.fam && a.fam === b.fam) this.addLine({ lineId: this.newId(), type: 'SLIDING_FAMILY', gap, gapType: 'WORKING', baseKey: `SLF|g${gap}`, source: {date: a.date, value: a.fam}, trigger: a.fam, transformation: 'IDENTITY', nextPattern: a.fam, target: 'family', targetValue: b.fam, sourceDate: a.date, targetDate: b.date });
        if (a.jodi && a.jodi === b.jodi && a.jodi !== '--') this.addLine({ lineId: this.newId(), type: 'SLIDING_JODI', gap, gapType: 'WORKING', baseKey: `SLJ|g${gap}`, source: {date: a.date, value: a.jodi}, trigger: a.jodi, transformation: 'IDENTITY', nextPattern: a.jodi, target: 'jodi', targetValue: b.jodi, sourceDate: a.date, targetDate: b.date });
        for (const cp of a.cp) if (b.cp.includes(cp)) { this.addLine({ lineId: this.newId(), type: 'SLIDING_CP', gap, gapType: 'WORKING', baseKey: `SLC|g${gap}`, source: {date: a.date, value: cp}, trigger: cp, transformation: 'IDENTITY', nextPattern: cp, target: 'cp', targetValue: cp, sourceDate: a.date, targetDate: b.date }); break; }

        // Jumping (all transforms)
        for (const [tn, tf] of Object.entries(transforms)) {
          if (tn === 'IDENTITY' || tn === 'SORTED' || tn === 'REVERSE') continue;
          const tr = tf(a.p);
          if (tr === b.p) this.addLine({ lineId: this.newId(), type: 'JUMPING_PANEL', gap, gapType: 'WORKING', baseKey: `JMP_${tn}|g${gap}`, source: {date: a.date, value: a.p}, trigger: a.p, transformation: tn, nextPattern: tr, target: 'openPanel', targetValue: b.p, sourceDate: a.date, targetDate: b.date });
        }
      }
    }
    // One-drop
    for (let i = 0; i < valid.length - 1; i++) {
      const a = valid[i], b = valid[i+1];
      const diffs = [...a.p].filter((d,k) => d !== b.p[k]).length;
      if (diffs === 1) this.addLine({ lineId: this.newId(), type: 'ONE_DROP', gap: 1, gapType: 'WORKING', baseKey: `OD`, source: {date: a.date, value: a.p}, trigger: a.p, transformation: 'POS_CHANGE', nextPattern: b.p, target: 'openPanel', targetValue: b.p, sourceDate: a.date, targetDate: b.date });
    }
    // Calendar gap
    for (const gapDays of [3,5,7,14,21]) {
      for (let i = 0; i < valid.length; i++) {
        const targetDate = Core.addDays(valid[i].date, gapDays);
        for (let j = i+1; j < valid.length; j++) {
          if (valid[j].date === targetDate) {
            if (valid[i].p === valid[j].p) this.addLine({ lineId: this.newId(), type: 'CALENDAR_GAP', gap: gapDays, gapType: 'CALENDAR', baseKey: `CG|d${gapDays}`, source: {date: valid[i].date, value: valid[i].p}, trigger: valid[i].p, transformation: 'IDENTITY', nextPattern: valid[i].p, target: 'openPanel', targetValue: valid[j].p, sourceDate: valid[i].date, targetDate: valid[j].date });
            break;
          }
          if (Core.dateToMs(valid[j].date) > Core.dateToMs(targetDate)) break;
        }
      }
    }
    // Multi-stage
    for (const [tn, tf] of Object.entries(transforms)) {
      if (!['FWD_1','BWD_1','CUT'].includes(tn)) continue;
      for (let i = 0; i + 2 < valid.length; i++) {
        if (tf(valid[i].p) === valid[i+1].p && tf(valid[i+1].p) === valid[i+2].p) {
          this.addLine({ lineId: this.newId(), type: 'MULTI3', gap: 1, gapType: 'WORKING', baseKey: `M3_${tn}`, source: {date: valid[i].date, value: valid[i].p}, trigger: valid[i].p, transformation: tn, nextPattern: valid[i+2].p, target: 'openPanel', targetValue: tf(valid[i+2].p), sourceDate: valid[i].date, targetDate: valid[i+2].date });
        }
      }
    }
  }
  predict(history) {
    if (history.length < 2) return [];
    const last = history[history.length - 1];
    const lp = Core.sortPanel(last.openPanel);
    if (!lp) return [];
    const la = Core.panelToAnk(lp);
    const lf = Core.panelFamily(lp);
    const lcp = Core.cpOptions(lp);
    const transforms = Core.allTransforms();
    const out = [];
    for (const line of this.lines) {
      let triggered = false;
      if (line.type === 'SLIDING_PANEL' && line.source.value === lp) triggered = true;
      else if (line.type === 'SLIDING_ANK' && line.source.value === la) triggered = true;
      else if (line.type === 'SLIDING_FAMILY' && line.source.value === lf) triggered = true;
      else if (line.type === 'SLIDING_JODI' && line.source.value === last.jodi) triggered = true;
      else if (line.type === 'SLIDING_CP' && lcp.includes(line.source.value)) triggered = true;
      else if (line.type === 'CALENDAR_GAP' && line.source.value === lp) triggered = true;
      else if (line.type === 'JUMPING_PANEL' || line.type === 'MULTI3') {
        const tf = transforms[line.transformation];
        if (tf && line.targetValue === tf(lp)) triggered = true;
      }
      if (triggered) {
        const rec = this.recurring[line.baseKey] || { count: 1 };
        const confidence = Math.min(rec.count / 10, 1.0);
        out.push({ ...line, confidence });
      }
    }
    return out;
  }
}

// ============================================================
// PATTERN BRAIN — All rules
// ============================================================
class Brain {
  constructor(market) {
    this.market = market;
    this.t = { panelTrans:{}, ankTrans:{}, famTrans:{}, jodiTrans:{}, cpTrans:{}, cutTrans:{}, rotTrans:{}, jodiFamTrans:{}, berijTrans:{}, farakTrans:{}, chain2:{}, chain3:{} };
    this.dowP = [[],[],[],[],[],[],[]];
    this.freq = { panel:{}, ank:{}, jodi:{}, fam:{} };
    this.sangamCount = 0;
    this.halfSangamCount = 0;
    this.afterSangam = { panels:{}, anks:{}, fams:{} };
    this.afterHalfSangam = { panels:{}, anks:{} };
    this.fiftyPct = { openMatch:0, closeMatch:0, bothMatch:0, total:0 };
    this.posChanges = [{}, {}, {}];
    this.forwardLog = {};
    this.backwardLog = {};
    this.popularPanel = {};  // Q45 — recent popularity
    this.recent = [];
    this.state = { panel:null, ank:null, jodi:null, fam:null, cp:null, date:null, dow:null, sangam:false, halfSangam:false, closeAnk:null };
    this.samples = 0;
  }
  upd(m, k, v) { if (k === null || k === undefined || v === null || v === undefined) return; if (!m[k]) m[k] = {}; m[k][v] = (m[k][v] || 0) + 1; }

  add(rec) {
    const p = Core.sortPanel(rec.openPanel);
    if (!p) return;
    const c = rec.closePanel && Core.isValidPanel(rec.closePanel) ? Core.sortPanel(rec.closePanel) : null;
    const ank = Core.panelToAnk(p), fam = Core.panelFamily(p), cp = Core.cpOptions(p), cut = Core.cutDigits(p);
    const jodi = rec.jodi;
    const dow = Core.getDOW(rec.date);
    const isSangam = c && p === c;
    const isHalfSangam = c && fam === Core.panelFamily(c) && p !== c;

    if (isSangam) this.sangamCount++;
    if (isHalfSangam) this.halfSangamCount++;

    // 50% Structure (Q12)
    if (this.state.panel && c) {
      this.fiftyPct.total++;
      if (this.state.ank === ank) this.fiftyPct.openMatch++;
      if (this.state.closeAnk === Core.panelToAnk(c)) this.fiftyPct.closeMatch++;
      if (this.state.ank === ank && this.state.closeAnk === Core.panelToAnk(c)) this.fiftyPct.bothMatch++;
    }

    // Forward log (Q5)
    if (this.state.panel) {
      if (!this.forwardLog[this.state.panel]) this.forwardLog[this.state.panel] = [];
      this.forwardLog[this.state.panel].push(p);
    }
    // Backward log (Q5) - for each panel, what preceded it
    if (!this.backwardLog[p]) this.backwardLog[p] = [];
    if (this.state.panel) this.backwardLog[p].push(this.state.panel);

    // Transitions
    if (this.state.panel) {
      this.upd(this.t.panelTrans, this.state.panel, p);
      this.upd(this.t.ankTrans, String(this.state.ank), String(ank));
      if (this.state.fam && fam) this.upd(this.t.famTrans, this.state.fam, fam);
      if (this.state.jodi && jodi && jodi !== '--') this.upd(this.t.jodiTrans, this.state.jodi, jodi);
      if (cut) this.upd(this.t.cutTrans, cut, p);
      if (this.state.cp) for (const lc of this.state.cp) for (const nc of cp) this.upd(this.t.cpTrans, lc, nc);
      this.upd(this.t.rotTrans, Core.classifyRotation(this.state.panel, p), p);

      if (this.state.jodi && jodi && jodi !== '--') {
        const ljf = Core.jodiFamily(this.state.jodi), njf = Core.jodiFamily(jodi);
        if (ljf && njf) this.upd(this.t.jodiFamTrans, ljf, njf);
        const lb = Core.jodiBerij(this.state.jodi), nb = Core.jodiBerij(jodi);
        if (lb !== null && nb !== null) this.upd(this.t.berijTrans, String(lb), String(nb));
        const lf = Core.jodiFarak(this.state.jodi), nf = Core.jodiFarak(jodi);
        if (lf !== null && nf !== null) this.upd(this.t.farakTrans, String(lf), String(nf));
      }

      if (this.state.sangam) { this.upd(this.afterSangam.panels, p, 1); this.upd(this.afterSangam.anks, String(ank), 1); if (fam) this.upd(this.afterSangam.fams, fam, 1); }
      if (this.state.halfSangam) { this.upd(this.afterHalfSangam.panels, p, 1); this.upd(this.afterHalfSangam.anks, String(ank), 1); }

      // Position changes
      const diffs = [];
      for (let i = 0; i < 3; i++) if (this.state.panel[i] !== p[i]) diffs.push(i);
      for (const pos of diffs) this.posChanges[pos][p[pos]] = (this.posChanges[pos][p[pos]] || 0) + 1;
    }

    if (dow >= 0) this.dowP[dow].push(p);

    if (this.recent.length >= 2) { const l = this.recent.slice(-2).map(r => r.openPanel); this.upd(this.t.chain2, l.join('|'), p); }
    if (this.recent.length >= 3) { const l = this.recent.slice(-3).map(r => r.openPanel); this.upd(this.t.chain3, l.join('|'), p); }

    this.freq.panel[p] = (this.freq.panel[p] || 0) + 1;
    if (ank !== null) this.freq.ank[ank] = (this.freq.ank[ank] || 0) + 1;
    if (jodi && jodi !== '--') this.freq.jodi[jodi] = (this.freq.jodi[jodi] || 0) + 1;
    if (fam) this.freq.fam[fam] = (this.freq.fam[fam] || 0) + 1;

    // Popular panel tracking (Q45)
    this.popularPanel[p] = (this.popularPanel[p] || 0) + 1;
    if (Object.keys(this.popularPanel).length > 50) {
      // Trim: only keep last 30 days popularity
      const cutoff = this.recent.slice(-30);
      const newPop = {};
      for (const r of cutoff) newPop[r.openPanel] = (newPop[r.openPanel] || 0) + 1;
      this.popularPanel = newPop;
    }

    this.recent.push({ date: rec.date, openPanel: p, jodi, closePanel: c });
    if (this.recent.length > 500) this.recent.shift();

    this.state = { panel: p, ank, jodi, fam, cp, date: rec.date, dow, sangam: isSangam, halfSangam: isHalfSangam, closeAnk: c ? Core.panelToAnk(c) : null };
    this.samples++;
  }

  isStrongAnk(ank) {
    if (ank === null) return false;
    let count = 0;
    const la = String(this.state.ank);
    if (this.t.ankTrans[la] && this.t.ankTrans[la][String(ank)] >= 2) count++;
    const pT = this.t.panelTrans[this.state.panel] || {};
    for (const [pp, c] of Object.entries(pT)) if (Core.panelToAnk(pp) === ank && c >= 2) count++;
    const fT = this.t.famTrans[this.state.fam] || {};
    for (const [nf, c] of Object.entries(fT)) if (c >= 2) for (const pp of (CONFIG.panelFamilies[nf]||[])) if (Core.panelToAnk(pp) === ank) count++;
    return count >= 3;
  }

  predict(targetDate, lineSignals, W) {
    if (!this.state.panel) return null;
    W = W || { panelTrans:100, ankTrans:50, famTrans:30, chain2:150, chain3:200, dow:60, rotation:40, cut:40, cp:30, jodi:40, recent:30, afterSangam:100, line:150, strongAnk:80 };
    const sig = [];
    const push = (panel, score, src) => { const s = Core.sortPanel(panel); if (!s || !Core.isValidPanel(s)) return; sig.push({ panel: s, score, src }); };
    const sp = this.state.panel, sa = this.state.ank, sf = this.state.fam, sj = this.state.jodi, scp = this.state.cp;

    // 1. Panel trans
    const pT = this.t.panelTrans[sp] || {}; const pTot = Object.values(pT).reduce((a,b)=>a+b,0);
    if (pTot > 0) for (const [n,c] of Object.entries(pT)) push(n, (c/pTot)*W.panelTrans, 'PANEL');

    // 2. Ank trans
    const aT = this.t.ankTrans[String(sa)] || {}; const aTot = Object.values(aT).reduce((a,b)=>a+b,0);
    if (aTot > 0) for (const [n,c] of Object.entries(aT)) {
      const ank = parseInt(n,10);
      const strong = this.isStrongAnk(ank) ? W.strongAnk : 0;
      for (const panel of (ANK_TO_PANELS[ank]||[])) push(panel, (c/aTot)*W.ankTrans + strong, 'ANK');
    }

    // 3. Family trans
    const fT = this.t.famTrans[sf] || {}; const fTot = Object.values(fT).reduce((a,b)=>a+b,0);
    if (fTot > 0) for (const [n,c] of Object.entries(fT)) for (const p of (CONFIG.panelFamilies[n]||[])) push(p, (c/fTot)*W.famTrans, 'FAMILY');

    // 4. Chain-2
    if (this.recent.length >= 2) {
      const l = this.recent.slice(-2).map(r=>r.openPanel);
      const c2 = this.t.chain2[l.join('|')] || {}; const tot = Object.values(c2).reduce((a,b)=>a+b,0);
      if (tot > 0) for (const [n,c] of Object.entries(c2)) push(n, (c/tot)*W.chain2, 'CHAIN2');
    }
    // 5. Chain-3
    if (this.recent.length >= 3) {
      const l = this.recent.slice(-3).map(r=>r.openPanel);
      const c3 = this.t.chain3[l.join('|')] || {}; const tot = Object.values(c3).reduce((a,b)=>a+b,0);
      if (tot > 0) for (const [n,c] of Object.entries(c3)) push(n, (c/tot)*W.chain3, 'CHAIN3');
    }
    // 6. DOW
    const dow = Core.getDOW(targetDate);
    if (dow >= 0 && this.dowP[dow].length > 0) {
      const freq = {};
      for (const p of this.dowP[dow]) freq[p] = (freq[p]||0)+1;
      const tot = Object.values(freq).reduce((a,b)=>a+b,0);
      for (const [p,c] of Object.entries(freq)) push(p, (c/tot)*W.dow, 'DOW');
    }
    // 7. Rotation
    if (sp) {
      const transforms = { SAME: sp, FWD_1: [...sp].map(d=>(parseInt(d,10)+1)%10).join(''), BWD_1: [...sp].map(d=>(parseInt(d,10)+9)%10).join(''), CUT: [...sp].map(d=>(parseInt(d,10)+5)%10).join('') };
      for (const [type, cand] of Object.entries(transforms)) {
        const nxt = this.t.rotTrans[type] || {}; const tot = Object.values(nxt).reduce((a,b)=>a+b,0);
        if (tot > 0) for (const [n,c] of Object.entries(nxt)) push(n, (c/tot)*W.rotation, 'ROT_'+type);
      }
    }
    // 8. Cut
    if (sp) {
      const cut = Core.cutDigits(sp);
      const cn = this.t.cutTrans[cut] || {}; const tot = Object.values(cn).reduce((a,b)=>a+b,0);
      if (tot > 0) for (const [p,c] of Object.entries(cn)) push(p, (c/tot)*W.cut, 'CUT');
      if (Core.isValidPanel(cut)) push(cut, W.cut*0.5, 'CUT_DIR');
    }
    // 9. CP
    if (scp) for (const lc of scp) {
      const cT = this.t.cpTrans[lc] || {}; const tot = Object.values(cT).reduce((a,b)=>a+b,0);
      if (tot > 0) for (const [nc,c] of Object.entries(cT)) for (const p of ALL_VALID_PANELS) if (Core.cpOptions(p).includes(nc)) push(p, (c/tot)*W.cp, 'CP');
    }
    // 10. Jodi trans (Q29)
    if (sj && sj !== '--') {
      const jT = this.t.jodiTrans[sj] || {}; const tot = Object.values(jT).reduce((a,b)=>a+b,0);
      if (tot > 0) for (const [nj,c] of Object.entries(jT)) for (const p of (ANK_TO_PANELS[parseInt(nj[0],10)]||[])) push(p, (c/tot)*W.jodi, 'JODI');
      // Q48: Red Jodi, Berij, Farak triggers
      if (Core.isRedJodi(sj)) {
        // If last jodi was red, boost next red jodis → their open anks
        for (const rj of RED_JODIS) for (const p of (ANK_TO_PANELS[parseInt(rj[0],10)]||[])) push(p, W.jodi*0.3, 'RED_TRIGGER');
      }
      const lastB = Core.jodiBerij(sj);
      if (lastB !== null && this.t.berijTrans[String(lastB)]) {
        for (const [nb,c] of Object.entries(this.t.berijTrans[String(lastB)])) {
          if (sa !== null) { const cA = (parseInt(nb,10) - sa + 10) % 10; }
          // Boost panels whose jodi berij matches
          for (const p of (ANK_TO_PANELS[parseInt(nb,10)]||[])) push(p, c*W.jodi*0.2, 'BERIJ_TRIGGER');
        }
      }
    }
    // 11. Recent 28
    const r28 = this.recent.slice(-28);
    const rF = {};
    for (const r of r28) if (r.openPanel) rF[r.openPanel] = (rF[r.openPanel]||0)+1;
    const rTot = Object.values(rF).reduce((a,b)=>a+b,0);
    if (rTot > 0) for (const [p,c] of Object.entries(rF)) push(p, (c/rTot)*W.recent, 'RECENT');
    // 12. After Sangam
    if (this.state.sangam) {
      const sT = this.afterSangam.panels || {}; const tot = Object.values(sT).reduce((a,b)=>a+b,0);
      if (tot > 0) for (const [p,c] of Object.entries(sT)) push(p, (c/tot)*W.afterSangam, 'AFTER_SANGAM');
    }
    // 13. Lines
    if (lineSignals) for (const ls of lineSignals) {
      if (ls.target === 'openPanel' && ls.targetValue) push(ls.targetValue, W.line*ls.confidence, 'LINE');
      if (ls.target === 'openAnk' && ls.targetValue !== undefined) for (const p of (ANK_TO_PANELS[ls.targetValue]||[])) push(p, W.line*ls.confidence*0.4, 'LINE_ANK');
      if (ls.target === 'family' && ls.targetValue) for (const p of (CONFIG.panelFamilies[ls.targetValue]||[])) push(p, W.line*ls.confidence*0.3, 'LINE_FAM');
    }
    // 14. Backward (Q5) — for each candidate, check if it appeared as source historically
    const cands = new Set(sig.map(s => s.panel));
    for (const cand of cands) {
      if (this.backwardLog[cand]) {
        const count = this.backwardLog[cand].filter(src => src === sp).length;
        if (count > 0) push(cand, count * 15, 'BACKWARD');
      }
    }

    // Aggregate
    const byPanel = new Map();
    for (const s of sig) { if (!byPanel.has(s.panel)) byPanel.set(s.panel, { panel: s.panel, score: 0, srcs: new Set() }); const e = byPanel.get(s.panel); e.score += s.score; e.srcs.add(s.src); }

    // Q45: Dodge — popular panel suppression + near panels boost
    let arr = [...byPanel.values()].sort((a,b) => b.score - a.score);
    if (arr.length > 0) {
      const top = arr[0];
      const topPop = this.popularPanel[top.panel] || 0;
      // If panel is very popular (top 5%), suppress it slightly (owner dodges)
      if (topPop >= 3) {
        top.score *= 0.7;
        top.srcs.add('DODGE_POPULAR_SUPPRESS');
      }
      // Boost family siblings
      const fam = Core.panelFamily(top.panel);
      if (fam) for (const sib of (CONFIG.panelFamilies[fam]||[])) {
        if (sib === top.panel) continue;
        if (!byPanel.has(sib)) byPanel.set(sib, { panel: sib, score: 0, srcs: new Set() });
        const e = byPanel.get(sib);
        e.score += top.score * 0.15;
        e.srcs.add('DODGE_FAM');
      }
      // Cut sibling
      const cut = Core.cutDigits(top.panel);
      if (cut && cut !== top.panel && Core.isValidPanel(cut)) {
        if (!byPanel.has(cut)) byPanel.set(cut, { panel: cut, score: 0, srcs: new Set() });
        const e = byPanel.get(cut);
        e.score += top.score * 0.18;
        e.srcs.add('DODGE_CUT');
      }
      // ±1 pos
      for (let pos = 0; pos < 3; pos++) for (const delta of [1, 9]) {
        const arr2 = top.panel.split('');
        arr2[pos] = String((parseInt(arr2[pos],10)+delta)%10);
        const nb = arr2.join('');
        if (!Core.isValidPanel(nb)) continue;
        if (!byPanel.has(nb)) byPanel.set(nb, { panel: nb, score: 0, srcs: new Set() });
        const e = byPanel.get(nb);
        e.score += top.score * 0.10;
        e.srcs.add('DODGE_POS');
      }
    }
    arr = [...byPanel.values()].sort((a,b) => b.score - a.score);

    // Q43: Ank-first CP-filter for alternates
    const topPanel = arr[0]?.panel;
    const topAnk = topPanel ? Core.panelToAnk(topPanel) : null;
    // Boost panels with same ank
    if (topAnk !== null) {
      const sameAnkPanels = ANK_TO_PANELS[topAnk] || [];
      for (const p of sameAnkPanels) {
        if (!byPanel.has(p)) byPanel.set(p, { panel: p, score: 0, srcs: new Set() });
        const e = byPanel.get(p);
        e.score += (arr[0]?.score || 0) * 0.08;
        e.srcs.add('ANK_CONSIST');
      }
      arr = [...byPanel.values()].sort((a,b) => b.score - a.score);
    }

    const top = arr[0]?.panel;
    const predAnk = top ? Core.panelToAnk(top) : null;
    const jodis = this.predictJodi(predAnk, sj);
    const close = this.predictClose(predAnk);

    return {
      panel: top || '---',
      alternates: arr.slice(1, 4).map(a => a.panel),
      openAnk: predAnk,
      jodi: jodis[0]?.jodi || '--',
      jodiAlts: jodis.slice(1, 4).map(j => j.jodi),
      closePanel: close.panel,
      closeAnk: close.ank,
      sources: arr[0] ? [...arr[0].srcs] : [],
      strongAnk: predAnk !== null && this.isStrongAnk(predAnk),
      topScores: arr.slice(0, 5).map(a => ({ panel: a.panel, score: a.score.toFixed(1), srcs: [...a.srcs] }))
    };
  }

  predictJodi(predAnk, lastJodi) {
    if (!lastJodi || lastJodi === '--') return [];
    const cands = [];
    const jT = this.t.jodiTrans[lastJodi] || {}; const tot = Object.values(jT).reduce((a,b)=>a+b,0);
    if (tot > 0) for (const [nj,c] of Object.entries(jT)) {
      const oa = parseInt(nj[0],10);
      let w = c;
      if (predAnk !== null && oa === predAnk) w += 30;
      cands.push({ jodi: nj, weight: w });
    }
    const ljf = Core.jodiFamily(lastJodi);
    if (ljf) {
      const jf = this.t.jodiFamTrans[ljf] || {}; const jt = Object.values(jf).reduce((a,b)=>a+b,0);
      if (jt > 0) for (const [nf,c] of Object.entries(jf)) for (const jodi of (CONFIG.jodiFamilies[nf]||[])) {
        let w = (c/jt)*15;
        if (predAnk !== null && parseInt(jodi[0],10) === predAnk) w += 25;
        cands.push({ jodi, weight: w });
      }
    }
    cands.sort((a,b) => b.weight - a.weight);
    const seen = new Set(); const out = [];
    for (const c of cands) if (!seen.has(c.jodi) && Core.jodiFamily(c.jodi)) { seen.add(c.jodi); out.push(c); }
    return out.slice(0, 5);
  }

  predictClose(predAnk) {
    const recent = this.recent.slice(-30);
    const cF = {};
    for (const r of recent) if (r.closePanel && Core.isValidPanel(r.closePanel)) cF[r.closePanel] = (cF[r.closePanel]||0)+1;
    const sorted = Object.entries(cF).sort((a,b) => b[1]-a[1]);
    if (sorted.length > 0) return { panel: sorted[0][0], ank: Core.panelToAnk(sorted[0][0]) };
    if (predAnk !== null && ANK_TO_PANELS[predAnk]) return { panel: ANK_TO_PANELS[predAnk][0], ank: predAnk };
    return { panel: '---', ank: null };
  }
}

// ============================================================
// BACKTEST + MAIN
// ============================================================
async function main() {
  console.log('\n' + '='.repeat(72));
  console.log('LORD SHIVA 1 v16.0 — ALL 42 RULES, SINGLE FILE');
  console.log('='.repeat(72));
  const t0 = Date.now();

  console.log('\n[1/5] Loading 11 markets...');
  const byMarket = await loadAll();
  console.log(`  Markets: ${Object.keys(byMarket).length}`);
  for (const [m, h] of Object.entries(byMarket)) console.log(`  ${m.padEnd(18)}: ${h.length} records → ${h[h.length-1].date}`);

  console.log('\n[2/5] Building Line Engines (7 types)...');
  const lineEngines = {};
  for (const [m, h] of Object.entries(byMarket)) {
    const le = new LineEngine(m); le.build(h); lineEngines[m] = le;
    console.log(`  ${m.padEnd(18)}: ${le.lines.length} lines | recurring: ${Object.keys(le.recurring).length}`);
  }

  console.log('\n[3/5] Cross-market analysis (Q46)...');
  // Check if earlier markets predict later ones
  const crossMarket = {};
  for (let i = 0; i < MARKET_ORDER.length; i++) {
    for (let j = i + 1; j < MARKET_ORDER.length; j++) {
      const early = MARKET_ORDER[i], late = MARKET_ORDER[j];
      if (!byMarket[early] || !byMarket[late]) continue;
      const eMap = {}; for (const r of byMarket[early]) eMap[r.date] = r;
      let ankMatch = 0, total = 0;
      for (const r of byMarket[late]) {
        const e = eMap[r.date]; if (!e) continue;
        total++;
        if (Core.panelToAnk(e.openPanel) === Core.panelToAnk(r.openPanel)) ankMatch++;
      }
      if (total > 100) crossMarket[`${early}→${late}`] = { ankRate: ankMatch/total, samples: total };
    }
  }
  const topCross = Object.entries(crossMarket).sort((a,b) => b[1].ankRate - a[1].ankRate).slice(0, 5);
  console.log('  Top cross-market ank correlations:');
  for (const [k,v] of topCross) console.log(`    ${k}: ${(v.ankRate*100).toFixed(1)}% (n=${v.samples})`);

  console.log('\n[4/5] Training + backtesting weights...');
  const weights = { panelTrans:100, ankTrans:50, famTrans:30, chain2:150, chain3:200, dow:60, rotation:40, cut:40, cp:30, jodi:40, recent:30, afterSangam:100, line:150, strongAnk:80 };

  // Simple backtest on last 20% per market
  const stats = { ank: 0, panel: 0, total: 0 };
  for (const [m, h] of Object.entries(byMarket)) {
    if (h.length < 100) continue;
    const split = Math.floor(h.length * 0.8);
    const brain = new Brain(m);
    for (let i = 0; i < split; i++) brain.add(h[i]);
    const le = lineEngines[m];
    for (let i = split; i < h.length; i++) {
      const actual = Core.sortPanel(h[i].openPanel);
      if (!actual) continue;
      const lineSigs = le.predict(h.slice(0, i));
      const pred = brain.predict(h[i].date, lineSigs, weights);
      if (!pred) continue;
      stats.total++;
      if (pred.panel === actual) stats.panel++;
      if (pred.openAnk === Core.panelToAnk(actual)) stats.ank++;
      brain.add(h[i]);
    }
  }
  console.log(`  Backtest (last 20%): ${stats.total} samples`);
  console.log(`    Panel exact: ${stats.panel}/${stats.total} = ${(stats.panel/stats.total*100).toFixed(2)}%`);
  console.log(`    Ank exact:   ${stats.ank}/${stats.total} = ${(stats.ank/stats.total*100).toFixed(2)}%`);

  console.log('\n[5/5] Final predictions...');
  const predictions = [];
  for (const m of MARKET_ORDER) {
    if (!byMarket[m]) continue;
    const h = byMarket[m];
    const brain = new Brain(m);
    for (const r of h) brain.add(r);
    const le = lineEngines[m];
    const lastDate = brain.state.date;
    const nextDate = lastDate ? Core.addDays(lastDate, 1) : null;
    const lineSigs = le.predict(h);
    const pred = brain.predict(nextDate, lineSigs, weights);
    const fifty = brain.fiftyPct;
    const fiftyRate = fifty.total > 0 ? (fifty.openMatch + fifty.closeMatch) / (fifty.total * 2) : 0;

    predictions.push({
      market: m, lastDate, predictFor: nextDate,
      ...pred,
      stats: { samples: brain.samples, sangam: brain.sangamCount, halfSangam: brain.halfSangamCount, fiftyRate, lines: le.lines.length, lineSigs: lineSigs.length }
    });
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
    console.log(`  Stats        : ${p.stats.samples} samples | sangam=${p.stats.sangam} | half=${p.stats.halfSangam} | 50%=${(p.stats.fiftyRate*100).toFixed(1)}% | lines=${p.stats.lines} | triggers=${p.stats.lineSigs}`);
  }

  const outDir = path.join(__dirname, 'output');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'predictions-v16.json'), JSON.stringify(predictions, null, 2));
  fs.writeFileSync(path.join(outDir, 'cross-market-v16.json'), JSON.stringify(crossMarket, null, 2));
  fs.writeFileSync(path.join(outDir, 'backtest-v16.json'), JSON.stringify({ stats, weights }, null, 2));
  console.log(`\n  Saved: output/predictions-v16.json, output/cross-market-v16.json, output/backtest-v16.json`);
  console.log(`\n  Total time: ${((Date.now()-t0)/1000).toFixed(1)}s`);
}

main().catch(e => { console.error('Error:', e.message); console.error(e.stack); process.exit(1); });
