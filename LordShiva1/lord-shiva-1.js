/**
 * LORD SHIVA 1 ENGINE v7.2 - SPEED FIX + COMPLETE
 */
const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');

const CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8').replace(/^\uFEFF/, ''));
function ensureDir(d) { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); }

const Core = {
  panelToAnk(p) {
    if (!p || p === '---') return null;
    const s = String(p).replace(/\s/g, '').padStart(3, '0');
    if (!/^\d{3}$/.test(s)) return null;
    return [...s].reduce((a, d) => a + Number(d), 0) % 10;
  },
  jodiFarak(j) { return j && j.length === 2 ? Math.abs(Number(j[1]) - Number(j[0])) : null; },
  jodiBerij(j) { return j && j.length === 2 ? (Number(j[0]) + Number(j[1])) % 10 : null; },
  panelFamily(p) {
    if (!p) return null;
    const s = String(p).padStart(3, '0');
    for (const [fam, m] of Object.entries(CONFIG.panelFamilies)) if (m.includes(s)) return fam;
    return null;
  },
  jodiFamily(j) {
    if (!j || j.length !== 2) return null;
    for (const [fam, m] of Object.entries(CONFIG.jodiFamilies)) if (m.includes(j)) return fam;
    return null;
  },
  isRedJodi(j) {
    const f = this.jodiFamily(j);
    return f === 'HALF_RED' || f === 'FULL_RED';
  }
};

const Parser = {
  normalizeDate(s) {
    s = String(s).trim().replace(/\s+/g, '');
    const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
    if (!m) return null;
    let [, d, mo, y] = m;
    if (y.length === 2) y = (Number(y) > 50 ? '19' : '20') + y;
    return `${d.padStart(2,'0')}/${mo.padStart(2,'0')}/${y}`;
  },
  parseRange(t) {
    let s = String(t).trim().replace(/\s+/g, ' ').replace(/\s*[Tt][Oo]\s*/g, ' to ');
    const p = s.split(' to ');
    if (p.length !== 2) return null;
    const a = this.normalizeDate(p[0]), b = this.normalizeDate(p[1]);
    return a && b ? { start: a, end: b } : null;
  },
  normPanel(t) { const c = String(t).replace(/\s/g, '').trim(); return /^\d{3}$/.test(c) ? c : null; },
  normJodi(t) { const c = String(t).replace(/\s/g, '').trim(); return /^\d{2}$/.test(c) ? c : null; },
  dateToMs(d) { const [dd, mm, yy] = d.split('/').map(Number); return new Date(yy, mm - 1, dd).getTime(); },
  addDays(ds, n) {
    const [d, m, y] = ds.split('/').map(Number);
    const dt = new Date(y, m-1, d+n);
    return `${String(dt.getDate()).padStart(2,'0')}/${String(dt.getMonth()+1).padStart(2,'0')}/${dt.getFullYear()}`;
  },
  getMarket($) {
    const h1 = $('h1').first().text().trim();
    if (h1) return h1.replace(/\s*PANEL\s*CHART\s*/i, '').trim().toUpperCase();
    return 'UNKNOWN';
  },
  parseFile(fp) {
    const $ = cheerio.load(fs.readFileSync(fp, 'utf8'));
    const market = this.getMarket($);
    const table = $('table').first();
    if (!table.length) return { market, records: [] };
    const rows = table.find('tr').toArray();
    let hIdx = -1;
    for (let i = 0; i < Math.min(5, rows.length); i++) {
      const c = $(rows[i]).find('td,th').map((_, x) => $(x).text().trim()).get();
      if (c[0] && c[0].toLowerCase() === 'date') { hIdx = i; break; }
    }
    if (hIdx === -1) return { market, records: [] };
    const records = [];
    for (let i = hIdx + 1; i < rows.length; i++) {
      const c = $(rows[i]).find('td').map((_, x) => $(x).text().trim()).get();
      if (c.length < 16) continue;
      const w = this.parseRange(c[0]);
      if (!w) continue;
      const days = c.length === 16 ? 5 : c.length === 19 ? 6 : c.length === 22 ? 7 : Math.floor((c.length-1)/3);
      for (let d = 0; d < days; d++) {
        const oP = this.normPanel(c[1+d*3]), j = this.normJodi(c[2+d*3]), cP = this.normPanel(c[3+d*3]);
        if (!oP && !cP) continue;
        records.push({ date: this.addDays(w.start, d), marketName: market, openPanel: oP || '---', jodi: j || '--', closePanel: cP || '---' });
      }
    }
    return { market, records };
  },
  parseFolder(folder) {
    const files = fs.readdirSync(folder).filter(f => f.endsWith('.html') || f.endsWith('.htm'));
    const all = [];
    for (const f of files) { const { records } = this.parseFile(path.join(folder, f)); all.push(...records); }
    return all;
  }
};

const Integrity = {
  validate(records) {
    const seen = new Set(); const byMarket = {}; let dupes = 0;
    for (const r of records) {
      const k = `${r.marketName}|${r.date}`;
      if (seen.has(k)) { dupes++; continue; }
      seen.add(k);
      if (!byMarket[r.marketName]) byMarket[r.marketName] = [];
      byMarket[r.marketName].push(r);
    }
    for (const m of Object.keys(byMarket)) byMarket[m].sort((a, b) => Parser.dateToMs(a.date) - Parser.dateToMs(b.date));
    return { byMarket, dupes };
  }
};

class IncrementalModel {
  constructor() {
    this.posTrans1 = [{}, {}, {}];
    this.posTrans2 = [{}, {}, {}];
    this.ngrams = { 1: {}, 2: {}, 3: {}, 4: {}, 5: {} };
    this.markov2 = {};
    this.rotTrans = {};
    this.famTrans = {};
    this.ankTrans = {};
    this.valueFreq = {};
    this.digitFreq = [{}, {}, {}];
    this.ankFreq = {};
    this.jodiFamTrans = {};
    this.berijFreq = {};
    this.farakFreq = {};
    this._recent = [];
    this.sampleCount = 0;
    this.lastValue = null;
    this._lastJodi = null;
  }
  add(record, field = 'openPanel') {
    const val = record[field];
    if (!val || val === '---') return;
    if (this.lastValue && /^\d{3}$/.test(this.lastValue) && /^\d{3}$/.test(val)) {
      for (let p = 0; p < 3; p++) {
        const from = this.lastValue[p], to = val[p];
        if (!this.posTrans1[p][from]) this.posTrans1[p][from] = {};
        this.posTrans1[p][from][to] = (this.posTrans1[p][from][to] || 0) + 1;
      }
    }
    if (this._recent.length >= 2) {
      const prev2 = this._recent[this._recent.length - 2];
      const prev1 = this._recent[this._recent.length - 1];
      if (/^\d{3}$/.test(prev2) && /^\d{3}$/.test(prev1) && /^\d{3}$/.test(val)) {
        for (let p = 0; p < 3; p++) {
          const k1 = prev2[p], k2 = prev1[p];
          if (!this.posTrans2[p][k1]) this.posTrans2[p][k1] = {};
          if (!this.posTrans2[p][k1][k2]) this.posTrans2[p][k1][k2] = {};
          this.posTrans2[p][k1][k2][val[p]] = (this.posTrans2[p][k1][k2][val[p]] || 0) + 1;
        }
      }
    }
    this._recent.push(val);
    if (this._recent.length > 10) this._recent.shift();
    for (let n = 1; n <= 5; n++) {
      if (this._recent.length >= n + 1) {
        const key = this._recent.slice(-n - 1, -1).join('|');
        const next = this._recent[this._recent.length - 1];
        if (!this.ngrams[n][key]) this.ngrams[n][key] = {};
        this.ngrams[n][key][next] = (this.ngrams[n][key][next] || 0) + 1;
      }
    }
    if (this._recent.length >= 3) {
      const k = this._recent.slice(-3, -1).join('|');
      if (!this.markov2[k]) this.markov2[k] = {};
      this.markov2[k][val] = (this.markov2[k][val] || 0) + 1;
    }
    if (this.lastValue && /^\d{3}$/.test(this.lastValue) && /^\d{3}$/.test(val)) {
      const r = this.classifyRotation(this.lastValue, val);
      this.rotTrans[r] = (this.rotTrans[r] || 0) + 1;
    }
    if (this.lastValue) {
      const pf = Core.panelFamily(this.lastValue), cf = Core.panelFamily(val);
      if (pf && cf) this.famTrans[`${pf}->${cf}`] = (this.famTrans[`${pf}->${cf}`] || 0) + 1;
      const pa = Core.panelToAnk(this.lastValue), ca = Core.panelToAnk(val);
      if (pa !== null && ca !== null) this.ankTrans[`${pa}->${ca}`] = (this.ankTrans[`${pa}->${ca}`] || 0) + 1;
    }
    this.valueFreq[val] = (this.valueFreq[val] || 0) + 1;
    if (/^\d{3}$/.test(val)) for (let p = 0; p < 3; p++) this.digitFreq[p][val[p]] = (this.digitFreq[p][val[p]] || 0) + 1;
    const ank = Core.panelToAnk(val);
    if (ank !== null) this.ankFreq[ank] = (this.ankFreq[ank] || 0) + 1;
    this.lastValue = val;
    this.sampleCount++;
  }
  classifyRotation(a, b) {
    const sa = String(a).padStart(3, '0'), sb = String(b).padStart(3, '0');
    if (sa === sb) return 'SAME';
    if ([...sa].map(d => (Number(d) + 1) % 10).join('') === sb) return 'FORWARD_1';
    if ([...sa].map(d => (Number(d) + 9) % 10).join('') === sb) return 'BACKWARD_1';
    if ([...sa].map(d => (Number(d) + 5) % 10).join('') === sb) return 'CUT_ROTATION';
    const pm = [...sa].filter((d, i) => d === sb[i]).length;
    return pm === 2 ? 'TWO_POS' : pm === 1 ? 'ONE_POS' : 'DIFFERENT';
  }
  predictPositionScores(lastPanel) {
    const out = [{}, {}, {}];
    const prevPanel = this._recent.length >= 2 ? this._recent[this._recent.length - 2] : null;
    for (let p = 0; p < 3; p++) {
      if (prevPanel && /^\d{3}$/.test(prevPanel)) {
        const t = this.posTrans2[p][prevPanel[p]]?.[lastPanel[p]];
        if (t) {
          const total = Object.values(t).reduce((a, b) => a + b, 0);
          for (const [d, c] of Object.entries(t)) out[p][d] = (out[p][d] || 0) + (c / total) * 0.5;
        }
      }
      const t1 = this.posTrans1[p][lastPanel[p]];
      if (t1) {
        const total = Object.values(t1).reduce((a, b) => a + b, 0);
        for (const [d, c] of Object.entries(t1)) out[p][d] = (out[p][d] || 0) + (c / total) * 0.35;
      }
      const df = this.digitFreq[p]; const dfT = Object.values(df).reduce((a, b) => a + b, 0);
      if (dfT > 0) for (let d = 0; d < 10; d++) out[p][d] = (out[p][d] || 0) + ((df[d] || 0) / dfT) * 0.15;
      else for (let d = 0; d < 10; d++) out[p][d] = (out[p][d] || 0) + 0.1;
    }
    return out;
  }
  predictOpen(lastPanel) {
    if (!lastPanel || lastPanel === '---') return [];
    const pool = new Map();
    const add = (panel, score, source) => {
      if (!panel || !/^\d{3}$/.test(panel)) return;
      if (!pool.has(panel)) pool.set(panel, { panel, score: 0, sources: [] });
      const c = pool.get(panel); c.score += score;
      if (!c.sources.includes(source)) c.sources.push(source);
    };
    const posScores = this.predictPositionScores(lastPanel);
    const top0 = Object.entries(posScores[0]).sort((a,b)=>b[1]-a[1]).slice(0, 4);
    const top1 = Object.entries(posScores[1]).sort((a,b)=>b[1]-a[1]).slice(0, 4);
    const top2 = Object.entries(posScores[2]).sort((a,b)=>b[1]-a[1]).slice(0, 4);
    for (const [d0, s0] of top0) for (const [d1, s1] of top1) for (const [d2, s2] of top2)
      add(`${d0}${d1}${d2}`, s0 * s1 * s2 * 60, 'POS_ML');
    for (let n = 5; n >= 1; n--) {
      if (this._recent.length < n) continue;
      const key = this._recent.slice(-n).join('|');
      const t = this.ngrams[n]?.[key];
      if (t) {
        const total = Object.values(t).reduce((a, b) => a + b, 0);
        for (const [v, c] of Object.entries(t)) add(v, (c / total) * 25 * n, `NG${n}`);
        break;
      }
    }
    if (this._recent.length >= 2) {
      const k = this._recent.slice(-2).join('|');
      const t = this.markov2[k];
      if (t) { const total = Object.values(t).reduce((a, b) => a + b, 0);
        for (const [v, c] of Object.entries(t)) add(v, (c / total) * 18, 'MK2'); }
    }
    const lastFam = Core.panelFamily(lastPanel);
    if (lastFam) {
      const famNexts = {}; let totalFam = 0;
      for (const [k, c] of Object.entries(this.famTrans)) if (k.startsWith(`${lastFam}->`)) { famNexts[k.split('->')[1]] = c; totalFam += c; }
      for (const [f, c] of Object.entries(famNexts).sort((a,b)=>b[1]-a[1]).slice(0, 3)) {
        const panels = CONFIG.panelFamilies[f] || [];
        for (const p of panels) add(p, (c / totalFam) * 8, `FAM_${f}`);
      }
    }
    const lastAnk = Core.panelToAnk(lastPanel);
    if (lastAnk !== null) {
      const ankNexts = {}; let totalAnk = 0;
      for (const [k, c] of Object.entries(this.ankTrans)) if (k.startsWith(`${lastAnk}->`)) { ankNexts[Number(k.split('->')[1])] = c; totalAnk += c; }
      for (const [a, c] of Object.entries(ankNexts).sort((a,b)=>b[1]-a[1]).slice(0, 2)) {
        const panels = CONFIG.ankTable[a] || [];
        for (const p of panels) add(p, (c / totalAnk) * 2, `ANK_${a}`);
      }
    }
    const totalRot = Object.values(this.rotTrans).reduce((a, b) => a + b, 0) || 1;
    const sa = String(lastPanel).padStart(3, '0');
    const transforms = {
      SAME: sa,
      FORWARD_1: [...sa].map(d => (Number(d) + 1) % 10).join(''),
      BACKWARD_1: [...sa].map(d => (Number(d) + 9) % 10).join(''),
      CUT_ROTATION: [...sa].map(d => (Number(d) + 5) % 10).join('')
    };
    for (const [type, panel] of Object.entries(transforms)) {
      const w = (this.rotTrans[type] || 0) / totalRot;
      if (w > 0.05) add(panel, w * 20, `ROT_${type}`);
    }
    const arr = [...pool.values()];
    arr.sort((a, b) => b.score - a.score);
    const seen = new Set(); const unique = [];
    for (const c of arr) if (!seen.has(c.panel)) { seen.add(c.panel); unique.push(c); }
    return unique;
  }
  addJodi(jodi) {
    if (!jodi || jodi === '--') return;
    if (this._lastJodi) {
      const f = Core.jodiFamily(this._lastJodi), t = Core.jodiFamily(jodi);
      if (f && t) this.jodiFamTrans[`${f}->${t}`] = (this.jodiFamTrans[`${f}->${t}`] || 0) + 1;
    }
    const b = Core.jodiBerij(jodi); if (b !== null) this.berijFreq[b] = (this.berijFreq[b] || 0) + 1;
    const fr = Core.jodiFarak(jodi); if (fr !== null) this.farakFreq[fr] = (this.farakFreq[fr] || 0) + 1;
    this._lastJodi = jodi;
  }
  predictJodi(lastJodi, predOpenAnk) {
    if (!lastJodi || lastJodi === '--') return [];
    const lastFam = Core.jodiFamily(lastJodi);
    if (!lastFam) return [];
    const famNexts = {}; let totalFam = 0;
    for (const [k, c] of Object.entries(this.jodiFamTrans)) if (k.startsWith(`${lastFam}->`)) { famNexts[k.split('->')[1]] = c; totalFam += c; }
    const candidates = [];
    for (const [f, c] of Object.entries(famNexts).sort((a,b)=>b[1]-a[1]).slice(0, 5)) {
      const jodis = CONFIG.jodiFamilies[f] || [];
      for (const j of jodis) candidates.push({ jodi: j, family: f, weight: c });
    }
    for (const c of candidates) {
      const oA = Number(c.jodi[0]);
      if (predOpenAnk !== null && oA === predOpenAnk) c.weight += 8;
      const b = Core.jodiBerij(c.jodi); c.weight += (this.berijFreq[b] || 0) * 0.1;
      const fr = Core.jodiFarak(c.jodi); c.weight += (this.farakFreq[fr] || 0) * 0.1;
      if (Core.isRedJodi(c.jodi)) c.weight += 0.5;
    }
    candidates.sort((a, b) => b.weight - a.weight);
    const seen = new Set(); const out = [];
    for (const c of candidates) if (!seen.has(c.jodi)) { seen.add(c.jodi); out.push(c); }
    return out.slice(0, 5);
  }
}

class LineEngine {
  constructor(market) { this.market = market; this.lines = []; this.lineCounter = 0; }
  newId() { return `L_${this.market.replace(/\s+/g,'_')}_${String(++this.lineCounter).padStart(4, '0')}`; }
  discoverSliding(history, field) {
    for (const gap of [1, 2, 3, 5, 7, 14, 21]) {
      const occ = [];
      for (let i = 0; i + gap < history.length; i++) {
        const a = history[i][field], b = history[i + gap][field];
        if (a === b && a !== '---' && a !== '--') occ.push({ i, j: i + gap, value: a });
      }
      if (occ.length >= 3) this.lines.push({
        lineId: this.newId(), type: 'SLIDING', field, gap, gapType: 'WORKING_DAY',
        baseKey: `sliding|${field}|gap=${gap}`, occurrences: occ.length,
        total: history.length - gap, hitRate: occ.length / (history.length - gap),
        samples: occ.slice(-10), active: true
      });
    }
  }
  discoverJumping(history, field) {
    const transforms = {
      'FORWARD_1': v => /^\d{3}$/.test(v) ? [...v].map(d => (Number(d)+1)%10).join('') : null,
      'BACKWARD_1': v => /^\d{3}$/.test(v) ? [...v].map(d => (Number(d)+9)%10).join('') : null,
      'CUT_ROTATION': v => /^\d{3}$/.test(v) ? [...v].map(d => (Number(d)+5)%10).join('') : null,
      'SORTED': v => /^\d{3}$/.test(v) ? [...v].sort().join('') : null
    };
    for (const gap of [1, 2, 3, 5, 7, 14, 21]) {
      for (const [tname, tf] of Object.entries(transforms)) {
        const occ = [];
        for (let i = 0; i + gap < history.length; i++) {
          const v = history[i][field];
          if (!v || v === '---' || v === '--') continue;
          const tr = tf(v);
          if (tr && tr === history[i + gap][field]) occ.push({ i, j: i + gap, from: v, to: tr });
        }
        if (occ.length >= 3) this.lines.push({
          lineId: this.newId(), type: 'JUMPING', field, gap, gapType: 'WORKING_DAY',
          transform: tname, baseKey: `jumping|${field}|gap=${gap}|t=${tname}`,
          occurrences: occ.length, total: history.length - gap,
          hitRate: occ.length / (history.length - gap), samples: occ.slice(-10), active: true
        });
      }
    }
  }
  discoverOneDrop(history, field) {
    const occ = [];
    for (let i = 0; i < history.length - 1; i++) {
      const a = String(history[i][field]).padStart(3, '0');
      const b = String(history[i + 1][field]).padStart(3, '0');
      if (!/^\d{3}$/.test(a) || !/^\d{3}$/.test(b)) continue;
      if ([...a].filter((d, idx) => d !== b[idx]).length === 1) occ.push({ from: a, to: b });
    }
    if (occ.length >= 5) this.lines.push({
      lineId: this.newId(), type: 'ONE_DROP', field, gap: 1, gapType: 'WORKING_DAY',
      baseKey: `onedrop|${field}|gap=1`, occurrences: occ.length, total: history.length - 1,
      hitRate: occ.length / (history.length - 1), samples: occ.slice(-10), active: true
    });
  }
  discoverMultiStage(history, field, stages = 3) {
    const transforms = {
      'IDENTITY': v => v,
      'FORWARD_1': v => /^\d{3}$/.test(v) ? [...v].map(d => (Number(d)+1)%10).join('') : null,
      'BACKWARD_1': v => /^\d{3}$/.test(v) ? [...v].map(d => (Number(d)+9)%10).join('') : null,
      'CUT_ROTATION': v => /^\d{3}$/.test(v) ? [...v].map(d => (Number(d)+5)%10).join('') : null
    };
    for (const [tname, tf] of Object.entries(transforms)) {
      const chains = [];
      for (let i = 0; i + stages - 1 < history.length; i++) {
        let ok = true;
        for (let s = 0; s < stages - 1; s++) {
          const a = history[i+s][field], b = history[i+s+1][field];
          if (!a || !b || a === '---' || b === '---' || tf(a) !== b) { ok = false; break; }
        }
        if (ok) chains.push({ sequence: Array.from({length: stages}, (_, k) => history[i+k][field]) });
      }
      if (chains.length >= 3) this.lines.push({
        lineId: this.newId(), type: `MULTI_STAGE_${stages}`, field, stages,
        transform: tname, baseKey: `multistage|${field}|stages=${stages}|t=${tname}`,
        occurrences: chains.length, total: history.length - stages + 1,
        hitRate: chains.length / (history.length - stages + 1), samples: chains.slice(-10), active: true
      });
    }
  }
  discoverCalendarGap(history, field, gapDays) {
    const occ = [];
    for (let i = 0; i < history.length; i++) {
      const target = Parser.addDays(history[i].date, gapDays);
      for (let j = i + 1; j < history.length; j++) {
        if (history[j].date === target) {
          if (history[i][field] === history[j][field] && history[i][field] !== '---')
            occ.push({ value: history[i][field] });
          break;
        }
        if (Parser.dateToMs(history[j].date) > Parser.dateToMs(target)) break;
      }
    }
    if (occ.length >= 3) this.lines.push({
      lineId: this.newId(), type: 'CALENDAR_GAP', field, calendarGapDays: gapDays,
      gapType: 'CALENDAR_DAY', baseKey: `calgap|${field}|d=${gapDays}`,
      occurrences: occ.length, hitRate: occ.length / Math.max(1, history.length - gapDays),
      samples: occ.slice(-10), active: true
    });
  }
  findRecurring() {
    const g = {};
    for (const l of this.lines) { if (!g[l.baseKey]) g[l.baseKey] = []; g[l.baseKey].push(l); }
    return Object.entries(g).filter(([k, arr]) => arr.length >= 2).map(([k, arr]) => ({ baseKey: k, occurrences: arr.length }));
  }
  buildAll(history) {
    this.discoverSliding(history, 'openPanel');
    this.discoverSliding(history, 'closePanel');
    this.discoverJumping(history, 'openPanel');
    this.discoverOneDrop(history, 'openPanel');
    this.discoverMultiStage(history, 'openPanel', 3);
    this.discoverMultiStage(history, 'openPanel', 5);
    this.discoverCalendarGap(history, 'openPanel', 3);
    this.discoverCalendarGap(history, 'openPanel', 7);
    this.recurring = this.findRecurring();
    return this.lines;
  }
  /**
   * FAST: Instead of looping samples each call, we precompute a Map<lastValue, [predictions]>.
   */
  precomputeActiveMap() {
    this.activeMap = new Map();
    for (const line of this.lines) {
      if (line.field !== 'openPanel' || !line.active) continue;
      if (line.type === 'SLIDING') {
        for (const s of line.samples) {
          if (!this.activeMap.has(s.value)) this.activeMap.set(s.value, []);
          this.activeMap.get(s.value).push({
            panel: s.value,
            weight: line.hitRate * Math.log(line.occurrences + 1),
            source: `${line.lineId}_SLIDING`
          });
        }
      } else if (line.type === 'JUMPING') {
        const tfMap = {
          'FORWARD_1': v => /^\d{3}$/.test(v) ? [...v].map(d => (Number(d)+1)%10).join('') : null,
          'BACKWARD_1': v => /^\d{3}$/.test(v) ? [...v].map(d => (Number(d)+9)%10).join('') : null,
          'CUT_ROTATION': v => /^\d{3}$/.test(v) ? [...v].map(d => (Number(d)+5)%10).join('') : null,
          'SORTED': v => /^\d{3}$/.test(v) ? [...v].sort().join('') : null
        };
        const tf = tfMap[line.transform];
        if (!tf) continue;
        for (const s of line.samples) {
          const next = tf(s.from);
          if (!next) continue;
          if (!this.activeMap.has(s.from)) this.activeMap.set(s.from, []);
          this.activeMap.get(s.from).push({
            panel: next,
            weight: line.hitRate * Math.log(line.occurrences + 1),
            source: `${line.lineId}_JUMP`
          });
        }
      } else if (line.type.startsWith('MULTI_STAGE')) {
        const tfMap = {
          'IDENTITY': v => v,
          'FORWARD_1': v => /^\d{3}$/.test(v) ? [...v].map(d => (Number(d)+1)%10).join('') : null,
          'BACKWARD_1': v => /^\d{3}$/.test(v) ? [...v].map(d => (Number(d)+9)%10).join('') : null,
          'CUT_ROTATION': v => /^\d{3}$/.test(v) ? [...v].map(d => (Number(d)+5)%10).join('') : null
        };
        const tf = tfMap[line.transform];
        if (!tf) continue;
        for (const s of line.samples) {
          const lastInSeq = s.sequence[s.sequence.length - 1];
          const next = tf(lastInSeq);
          if (!next) continue;
          if (!this.activeMap.has(lastInSeq)) this.activeMap.set(lastInSeq, []);
          this.activeMap.get(lastInSeq).push({
            panel: next,
            weight: line.hitRate * Math.log(line.occurrences + 1) * 1.5,
            source: `${line.lineId}_MULTI`
          });
        }
      } else if (line.type === 'CALENDAR_GAP') {
        for (const s of line.samples) {
          if (!this.activeMap.has(s.value)) this.activeMap.set(s.value, []);
          this.activeMap.get(s.value).push({
            panel: s.value,
            weight: line.hitRate * Math.log(line.occurrences + 1) * 0.8,
            source: `${line.lineId}_CALGAP`
          });
        }
      }
    }
  }
  getActivePredictionsFast(lastValue) {
    if (!this.activeMap) this.precomputeActiveMap();
    return this.activeMap.get(lastValue) || [];
  }
}

function buildCrossMarketLines(byMarket) {
  const markets = Object.keys(byMarket);
  const mapByMarket = {};
  for (const m of markets) { mapByMarket[m] = {}; for (const r of byMarket[m]) mapByMarket[m][r.date] = r; }
  const lines = [];
  for (const a of markets) for (const b of markets) {
    if (a === b) continue;
    let oM = 0, cM = 0, fM = 0, jM = 0, total = 0;
    for (const r of byMarket[a]) {
      const rb = mapByMarket[b][r.date];
      if (!rb) continue;
      total++;
      if (r.openPanel === rb.openPanel) oM++;
      if (r.closePanel === rb.closePanel) cM++;
      if (Core.panelFamily(r.openPanel) === Core.panelFamily(rb.openPanel)) fM++;
      if (r.jodi === rb.jodi) jM++;
    }
    if (total > 0 && (oM + fM + jM) > 0) lines.push({
      type: 'CROSS_MARKET_DIRECTIONAL', from: a, to: b, baseKey: `cross|${a}->${b}`,
      total, openMatch: oM, closeMatch: cM, familyMatch: fM, jodiMatch: jM,
      openRate: oM / total, familyRate: fM / total, jodiRate: jM / total
    });
  }
  return lines;
}

const SangamEngine = {
  detectSangam(r) {
    if (!r.openPanel || !r.closePanel) return null;
    const o = Core.panelFamily(r.openPanel), c = Core.panelFamily(r.closePanel);
    return o && c && o === c ? { family: o } : null;
  },
  detectHalfSangam(p, c) {
    if (!p || !c) return null;
    const pc = Core.panelFamily(p.closePanel), co = Core.panelFamily(c.openPanel);
    const po = Core.panelFamily(p.openPanel), cc = Core.panelFamily(c.closePanel);
    if (pc && co && pc === co) return true;
    if (po && cc && po === cc) return true;
    return false;
  },
  detect50(p, c) {
    if (!p || !c) return null;
    const pO = Core.panelToAnk(p.openPanel), pC = Core.panelToAnk(p.closePanel);
    const cO = Core.panelToAnk(c.openPanel), cC = Core.panelToAnk(c.closePanel);
    const matches = [];
    if (pC !== null && pC === cO) matches.push('PC_EQ_CO');
    if (pO !== null && pO === cO) matches.push('PO_EQ_CO');
    if (pC !== null && pC === cC) matches.push('PC_EQ_CC');
    if (pO !== null && pO === cC) matches.push('PO_EQ_CC');
    if (cO !== null && cO === cC) matches.push('OPEN_EQ_CLOSE');
    return matches.length ? { matches } : null;
  },
  analyze(history) {
    let sangam = 0, half = 0, fifty = 0;
    for (let i = 0; i < history.length; i++) {
      if (this.detectSangam(history[i])) sangam++;
      if (i > 0) {
        if (this.detectHalfSangam(history[i-1], history[i])) half++;
        if (this.detect50(history[i-1], history[i])) fifty++;
      }
    }
    return {
      sangamRate: sangam / history.length,
      halfRate: history.length > 1 ? half / (history.length - 1) : 0,
      fiftyRate: history.length > 1 ? fifty / (history.length - 1) : 0
    };
  }
};

const Brain = {
  state: { predictions: [], ruleStats: {}, marketStats: {} },
  recordPrediction(m, d, p, a) {
    this.state.predictions.push({
      market: m, date: d, predPanel: p.panel, predAnk: p.ank, predJodi: p.jodi,
      actPanel: a.openPanel, actAnk: Core.panelToAnk(a.openPanel), actJodi: a.jodi,
      hitAnk: p.ank === Core.panelToAnk(a.openPanel),
      hitPanel: p.panel === a.openPanel, hitJodi: p.jodi === a.jodi
    });
  },
  getWeight(id) { return this.state.ruleStats[id]?.weight || 1.0; },
  recordRule(id, hit) {
    if (!this.state.ruleStats[id]) this.state.ruleStats[id] = { hits: 0, misses: 0, weight: 1.0 };
    const r = this.state.ruleStats[id];
    if (hit) r.hits++; else r.misses++;
    const t = r.hits + r.misses;
    r.weight = t > 0 ? (r.hits + 1) / (t + 2) : 1.0;
  },
  missAnalysis() {
    const misses = this.state.predictions.filter(p => !p.hitAnk);
    const r = { wrongPanelSameFamily: 0, wrongFamily: 0, wrongAnk: 0 };
    for (const m of misses) {
      const pf = Core.panelFamily(m.predPanel), af = Core.panelFamily(m.actPanel);
      if (pf === af) r.wrongPanelSameFamily++; else r.wrongFamily++;
      if (m.predAnk !== m.actAnk) r.wrongAnk++;
    }
    return { totalMisses: misses.length, totalTests: this.state.predictions.length, reasons: r };
  },
  save() {
    ensureDir(CONFIG.settings.outputFolder);
    fs.writeFileSync(path.join(CONFIG.settings.outputFolder, 'brain-memory.json'), JSON.stringify(this.state, null, 2));
  },
  reset() { this.state = { predictions: [], ruleStats: {}, marketStats: {} }; }
};

const Predictor = {
  // FAST: takes precomputed model + lineEngine + cached sangam stats
  predictFast(model, lineEngine, marketName, last, sangamStats) {
    const lastOpen = last.openPanel, lastClose = last.closePanel;
    const pool = new Map();
    const add = (panel, score, source) => {
      if (!panel || !/^\d{3}$/.test(panel)) return;
      if (!pool.has(panel)) pool.set(panel, { panel, score: 0, sources: [] });
      const c = pool.get(panel); c.score += score;
      if (!c.sources.includes(source)) c.sources.push(source);
    };

    // 1. Model predictions
    const modelPreds = model.predictOpen(lastOpen);
    for (const mp of modelPreds.slice(0, 40)) add(mp.panel, mp.score, mp.sources[0] || 'MODEL');

    // 2. Line predictions (FAST - Map lookup, not loop)
    const linePreds = lineEngine.getActivePredictionsFast(lastOpen);
    for (const lp of linePreds) add(lp.panel, lp.weight * 15, lp.source);

    // 3. Sangam bonus (cached stats)
    if (sangamStats.sangamRate > 0.03 && lastClose) {
      const cf = Core.panelFamily(lastClose);
      if (cf) for (const p of (CONFIG.panelFamilies[cf] || [])) add(p, 1.5, `SANGAM_${cf}`);
    }
    if (sangamStats.halfRate > 0.05 && lastClose) {
      const cf = Core.panelFamily(lastClose);
      if (cf) for (const p of (CONFIG.panelFamilies[cf] || [])) add(p, 1.0, `HALF_${cf}`);
    }
    if (sangamStats.fiftyRate > 0.3 && lastClose) {
      const ca = Core.panelToAnk(lastClose);
      if (ca !== null) {
        const panels = CONFIG.ankTable[ca] || [];
        for (const p of panels) add(p, 0.5, `FIFTY_${ca}`);
      }
    }

    const bw = Brain.getWeight('GENERAL');
    const candidates = [...pool.values()];
    for (const c of candidates) c.score *= bw;
    candidates.sort((a, b) => b.score - a.score);

    const seen = new Set(); const unique = [];
    for (const c of candidates) if (!seen.has(c.panel)) { seen.add(c.panel); unique.push(c); }

    const predOpenAnk = Core.panelToAnk(unique[0]?.panel);
    const jodis = model.predictJodi(last.jodi, predOpenAnk);

    return {
      market: marketName, date: last.date,
      primaryOpenPanel: unique[0]?.panel || '---',
      alternatesOpen: unique.slice(1, 4).map(c => c.panel),
      openSingle: predOpenAnk ?? '-',
      openFamily: unique[0] ? Core.panelFamily(unique[0].panel) : '-',
      primaryJodi: jodis[0]?.jodi || '--',
      alternatesJodi: jodis.slice(1, 4).map(j => j.jodi),
      confidence: unique[0]?.score || 0,
      sources: unique[0]?.sources || [],
      sangamStats
    };
  }
};

function backtest(byMarket, lineEngines) {
  console.log('\n--- PASS 1: Learn (first 50%) ---');
  for (const [m, h] of Object.entries(byMarket)) {
    if (h.length < 40) continue;
    const trainEnd = Math.floor(h.length * 0.5);
    const model = new IncrementalModel();
    for (let i = 0; i < trainEnd; i++) { model.add(h[i]); model.addJodi(h[i].jodi); }
    let hits = 0, total = 0;
    for (let i = 20; i < trainEnd - 1; i++) {
      const pred = model.predictOpen(h[i].openPanel);
      if (pred.length) {
        total++;
        const hit = Core.panelToAnk(pred[0].panel) === Core.panelToAnk(h[i+1].openPanel);
        if (hit) hits++;
        Brain.recordRule('GENERAL', hit);
      }
    }
    console.log(`  ${m.padEnd(18)}: ${total} samples, ${total > 0 ? ((hits/total)*100).toFixed(1) : 0}%`);
  }

  console.log('\n--- PASS 2: Test (last 50%) ---');
  const results = [];
  for (const [m, h] of Object.entries(byMarket)) {
    if (h.length < 40) continue;
    const start = Math.floor(h.length * 0.5);
    const model = new IncrementalModel();
    for (let i = 0; i < start; i++) { model.add(h[i]); model.addJodi(h[i].jodi); }
    const le = lineEngines[m];

    // Precompute sangam stats ONCE
    const sangamStats = SangamEngine.analyze(h);

    let hAnk = 0, hPanel = 0, hJodi = 0, total = 0;
    for (let i = start; i < h.length - 1; i++) {
      const last = h[i];
      const pred = Predictor.predictFast(model, le, m, last, sangamStats);
      if (pred && pred.primaryOpenPanel !== '---') {
        total++;
        const actual = h[i + 1];
        const aAnk = Core.panelToAnk(actual.openPanel);
        if (pred.openSingle === aAnk) hAnk++;
        if (pred.primaryOpenPanel === actual.openPanel) hPanel++;
        if (pred.primaryJodi === actual.jodi) hJodi++;
        Brain.recordPrediction(m, actual.date, { panel: pred.primaryOpenPanel, ank: pred.openSingle, jodi: pred.primaryJodi }, actual);
      }
      model.add(h[i]);
      model.addJodi(h[i].jodi);
    }
    model.add(h[h.length - 1]);
    model.addJodi(h[h.length - 1].jodi);

    results.push({
      market: m, total,
      hitOpenAnk: total ? hAnk / total : 0,
      hitOpenPanel: total ? hPanel / total : 0,
      hitJodi: total ? hJodi / total : 0
    });
  }
  return results;
}

async function main() {
  const args = process.argv.slice(2);
  const mode = (args.find(a => a.startsWith('--mode=')) || '--mode=predict').split('=')[1];
  console.log('\nLORD SHIVA 1 ENGINE v7.2');
  console.log('Mode:', mode);
  console.log('='.repeat(60));
  if (mode === 'backtest') Brain.reset();
  const t0 = Date.now();

  console.log('\n[1/6] Parsing HTML files...');
  const records = Parser.parseFolder(CONFIG.settings.htmlInputFolder);
  console.log(`Total: ${records.length} records (${((Date.now()-t0)/1000).toFixed(1)}s)`);

  console.log('\n[2/6] Data Integrity...');
  const { byMarket, dupes } = Integrity.validate(records);
  console.log(`Markets: ${Object.keys(byMarket).length} | Duplicates: ${dupes}`);

  console.log('\n[3/6] Building Line Engine per market...');
  const t1 = Date.now();
  const lineEngines = {};
  for (const [m, h] of Object.entries(byMarket)) {
    const le = new LineEngine(m);
    le.buildAll(h);
    le.precomputeActiveMap();
    lineEngines[m] = le;
    console.log(`  ${m.padEnd(18)}: ${le.lines.length} lines (recurring: ${le.recurring.length}, activeMap: ${le.activeMap.size})`);
  }
  console.log(`Line engine: ${((Date.now()-t1)/1000).toFixed(1)}s`);

  console.log('\n[4/6] Cross-Market Directional Lines...');
  const t2 = Date.now();
  const crossLines = buildCrossMarketLines(byMarket);
  console.log(`  ${crossLines.length} directional pairs (${((Date.now()-t2)/1000).toFixed(1)}s)`);

  if (mode === 'backtest') {
    console.log('\n[5/6] Fast Incremental Backtest...');
    const t3 = Date.now();
    const results = backtest(byMarket, lineEngines);
    console.log(`Backtest: ${((Date.now()-t3)/1000).toFixed(1)}s`);

    console.log('\n=== FINAL ACCURACY ===');
    console.log('Market'.padEnd(18) + ' | Tests | OpenAnk | OpenPanel | Jodi');
    console.log('-'.repeat(60));
    for (const r of results) {
      console.log(`${r.market.padEnd(18)} | ${String(r.total).padStart(5)} | ${(r.hitOpenAnk*100).toFixed(1).padStart(6)}% | ${(r.hitOpenPanel*100).toFixed(1).padStart(8)}% | ${(r.hitJodi*100).toFixed(1).padStart(5)}%`);
    }

    const miss = Brain.missAnalysis();
    console.log(`\nTotal tests: ${miss.totalTests} | Misses: ${miss.totalMisses}`);
    console.log('Reasons:', miss.reasons);
    console.log('Rule weights:', Brain.state.ruleStats);

    ensureDir(CONFIG.settings.outputFolder);
    fs.writeFileSync(path.join(CONFIG.settings.outputFolder, 'backtest-report.json'), JSON.stringify(results, null, 2));
    fs.writeFileSync(path.join(CONFIG.settings.outputFolder, 'lines.json'), JSON.stringify(Object.fromEntries(Object.entries(lineEngines).map(([m, le]) => [m, le.lines])), null, 2));
    fs.writeFileSync(path.join(CONFIG.settings.outputFolder, 'cross-market-lines.json'), JSON.stringify(crossLines, null, 2));
    Brain.save();
    console.log(`\n[6/6] DONE (total: ${((Date.now()-t0)/1000).toFixed(1)}s)`);
  } else {
    console.log('\n[5/6] Generating Predictions...');
    const predictions = [];
    for (const [m, h] of Object.entries(byMarket)) {
      const model = new IncrementalModel();
      for (const r of h) { model.add(r); model.addJodi(r.jodi); }
      const sangamStats = SangamEngine.analyze(h);
      const p = Predictor.predictFast(model, lineEngines[m], m, h[h.length - 1], sangamStats);
      if (p) predictions.push(p);
    }
    console.log('\n' + '='.repeat(60));
    console.log('FINAL PREDICTION SET (v7.2)');
    console.log('='.repeat(60));
    for (const p of predictions) {
      console.log(`\n${p.market}  (last: ${p.date})`);
      console.log(`  Open Panel    : ${p.primaryOpenPanel}`);
      console.log(`  Alternates    : ${p.alternatesOpen.join(', ') || '-'}`);
      console.log(`  Open Single   : ${p.openSingle}`);
      console.log(`  Primary Jodi  : ${p.primaryJodi}`);
      console.log(`  Alt Jodis     : ${p.alternatesJodi.join(', ') || '-'}`);
      console.log(`  Family        : ${p.openFamily}`);
      console.log(`  Top Sources   : ${[...new Set(p.sources)].slice(0, 3).join(', ')}`);
      console.log(`  Score         : ${p.confidence.toFixed(2)}`);
    }
    ensureDir(CONFIG.settings.outputFolder);
    fs.writeFileSync(path.join(CONFIG.settings.outputFolder, 'predictions.json'), JSON.stringify(predictions, null, 2));
    Brain.save();
    console.log(`\n[6/6] DONE (${((Date.now()-t0)/1000).toFixed(1)}s)`);
  }
}

main().catch(e => { console.error('Error:', e.message); console.error(e.stack); process.exit(1); });
