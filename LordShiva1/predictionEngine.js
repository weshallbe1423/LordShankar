/**
 * LORD SHIVA 1 ENGINE v15.0 — ALL 42 RULES IMPLEMENTED
 * Based on Q1-Q50 complete terminology.
 */
const fs = require('fs');
const path = require('path');
const { dateToMs, addDays } = require('./dataLoader');

const CONFIG = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8').replace(/^\uFEFF/, '')
);

// ============================================================
// LOOKUP TABLES
// ============================================================
const PANEL_TO_FAMILY = {};
for (const [fam, list] of Object.entries(CONFIG.panelFamilies)) {
  for (const p of list) PANEL_TO_FAMILY[p] = fam;
}
const JODI_TO_FAMILY = {};
for (const [fam, list] of Object.entries(CONFIG.jodiFamilies)) {
  for (const j of list) JODI_TO_FAMILY[j] = fam;
}
const ANK_TO_PANELS = {};
for (const [ank, list] of Object.entries(CONFIG.ankTable)) {
  ANK_TO_PANELS[parseInt(ank, 10)] = list.slice();
}
const ALL_VALID_PANELS = Object.keys(PANEL_TO_FAMILY).sort();
const VALID_JODIS = Object.keys(JODI_TO_FAMILY).filter(k => k.length === 2).sort();

// Market timing (Q41)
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
  isValidPanel(p) {
    const s = this.sortPanel(p);
    return s !== null && PANEL_TO_FAMILY[s] !== undefined;
  },
  panelToAnk(p) {
    const s = this.sortPanel(p);
    if (!s) return null;
    return (parseInt(s[0], 10) + parseInt(s[1], 10) + parseInt(s[2], 10)) % 10;
  },
  panelFamily(p) {
    const s = this.sortPanel(p);
    return s ? (PANEL_TO_FAMILY[s] || null) : null;
  },
  jodiFamily(j) {
    if (!j || j.length !== 2) return null;
    return JODI_TO_FAMILY[j] || null;
  },
  jodiBerij(j) {
    if (!j || j.length !== 2) return null;
    return (parseInt(j[0], 10) + parseInt(j[1], 10)) % 10;
  },
  jodiFarak(j) {
    if (!j || j.length !== 2) return null;
    const o = parseInt(j[0], 10), c = parseInt(j[1], 10);
    return c < o ? (c + 10) - o : c - o;
  },
  isRedJodi(j) {
    const f = JODI_TO_FAMILY[j];
    return f === 'HALF_RED' || f === 'FULL_RED';
  },
  cpOptions(p) {
    const s = this.sortPanel(p);
    if (!s) return [];
    return [...new Set([s.slice(0, 2), s.slice(1), s[0] + s[2]])];
  },
  cutDigits(p) {
    const s = this.sortPanel(p);
    if (!s) return null;
    return [...s].map(d => (parseInt(d, 10) + 5) % 10).join('');
  },
  classifyRotation(a, b) {
    const sa = String(a), sb = String(b);
    if (sa === sb) return 'SAME';
    if ([...sa].map(d => (parseInt(d, 10) + 1) % 10).join('') === sb) return 'FWD_1';
    if ([...sa].map(d => (parseInt(d, 10) + 9) % 10).join('') === sb) return 'BWD_1';
    if ([...sa].map(d => (parseInt(d, 10) + 5) % 10).join('') === sb) return 'CUT';
    const pm = [...sa].filter((d, i) => d === sb[i]).length;
    return pm === 2 ? 'TWO_POS' : pm === 1 ? 'ONE_POS' : 'DIFF';
  },
  positionChanges(a, b) {
    const sa = String(a), sb = String(b);
    const changes = [];
    for (let i = 0; i < 3; i++) if (sa[i] !== sb[i]) changes.push(i);
    return changes;
  },
  getDOW(dateStr) {
    const [d, m, y] = dateStr.split('/').map(x => parseInt(x, 10));
    return new Date(y, m - 1, d).getDay();
  }
};

// ============================================================
// FEATURE EXTRACTOR (Q35 step 4)
// ============================================================
function extractFeatures(record) {
  const p = Core.sortPanel(record.openPanel);
  const c = record.closePanel && Core.isValidPanel(record.closePanel) ? Core.sortPanel(record.closePanel) : null;
  if (!p) return null;
  const ank = Core.panelToAnk(p);
  const fam = Core.panelFamily(p);
  const cp = Core.cpOptions(p);
  const cut = Core.cutDigits(p);
  const jodi = record.jodi;
  const jodiFam = jodi ? Core.jodiFamily(jodi) : null;
  const berij = jodi ? Core.jodiBerij(jodi) : null;
  const farak = jodi ? Core.jodiFarak(jodi) : null;
  const isRed = jodi ? Core.isRedJodi(jodi) : false;
  const type = (() => { const u = new Set(p.split('')).size; return u === 3 ? 'SP' : u === 2 ? 'DP' : 'TP'; })();
  const isSangam = c && p === c;
  const isHalfSangam = c && fam === Core.panelFamily(c) && p !== c;
  const closeAnk = c ? Core.panelToAnk(c) : null;
  const closeFam = c ? Core.panelFamily(c) : null;
  return { p, c, ank, fam, cp, cut, jodi, jodiFam, berij, farak, isRed, type, isSangam, isHalfSangam, closeAnk, closeFam, date: record.date, dow: Core.getDOW(record.date) };
}

// ============================================================
// LINE ENGINE (Q1-Q7, Q32)
// ============================================================
class LineEngine {
  constructor(market) {
    this.market = market;
    this.lines = [];
    this.recurring = {};
    this.counter = 0;
  }
  newId() { return `L_${this.market.replace(/\s+/g, '_')}_${String(++this.counter).padStart(4, '0')}`; }

  addLine(line) {
    this.lines.push(line);
    const key = line.baseKey;
    if (!this.recurring[key]) this.recurring[key] = [];
    this.recurring[key].push(line.lineId);
  }

  build(history) {
    this.buildSliding(history);
    this.buildJumping(history);
    this.buildOneDrop(history);
    this.buildCalendarGap(history);
    this.buildMultiStage(history);
    return this.lines;
  }

  // Q2: Sliding — same value with gap (working days)
  buildSliding(history) {
    for (const gap of [1, 2, 3, 5, 7, 14, 21]) {
      for (let i = 0; i + gap < history.length; i++) {
        const a = extractFeatures(history[i]), b = extractFeatures(history[i + gap]);
        if (!a || !b) continue;

        // Same panel
        if (a.p === b.p) this.addLine({
          lineId: this.newId(), type: 'SLIDING_PANEL', gap, gapType: 'WORKING',
          baseKey: `SLIDING_PANEL|gap=${gap}`,
          source: { market: this.market, date: a.date, value: a.p },
          trigger: a.p, transformation: 'IDENTITY', nextPattern: a.p,
          target: 'openPanel', targetValue: b.p, position: 'open',
          sourceDate: a.date, targetDate: b.date, field: 'openPanel'
        });
        // Same ank
        if (a.ank === b.ank) this.addLine({
          lineId: this.newId(), type: 'SLIDING_ANK', gap, gapType: 'WORKING',
          baseKey: `SLIDING_ANK|gap=${gap}`,
          source: { market: this.market, date: a.date, value: a.ank },
          trigger: a.ank, transformation: 'IDENTITY', nextPattern: a.ank,
          target: 'openAnk', targetValue: b.ank, position: 'open',
          sourceDate: a.date, targetDate: b.date, field: 'openAnk'
        });
        // Same family
        if (a.fam && a.fam === b.fam) this.addLine({
          lineId: this.newId(), type: 'SLIDING_FAMILY', gap, gapType: 'WORKING',
          baseKey: `SLIDING_FAMILY|gap=${gap}`,
          source: { market: this.market, date: a.date, value: a.fam },
          trigger: a.fam, transformation: 'IDENTITY', nextPattern: a.fam,
          target: 'family', targetValue: b.fam, position: 'open',
          sourceDate: a.date, targetDate: b.date, field: 'family'
        });
        // Same jodi
        if (a.jodi && a.jodi === b.jodi && a.jodi !== '--') this.addLine({
          lineId: this.newId(), type: 'SLIDING_JODI', gap, gapType: 'WORKING',
          baseKey: `SLIDING_JODI|gap=${gap}`,
          source: { market: this.market, date: a.date, value: a.jodi },
          trigger: a.jodi, transformation: 'IDENTITY', nextPattern: a.jodi,
          target: 'jodi', targetValue: b.jodi, position: 'jodi',
          sourceDate: a.date, targetDate: b.date, field: 'jodi'
        });
        // Same CP (any 2 digits)
        for (const cp of a.cp) {
          if (b.cp.includes(cp)) {
            this.addLine({
              lineId: this.newId(), type: 'SLIDING_CP', gap, gapType: 'WORKING',
              baseKey: `SLIDING_CP|gap=${gap}`,
              source: { market: this.market, date: a.date, value: cp },
              trigger: cp, transformation: 'IDENTITY', nextPattern: cp,
              target: 'cp', targetValue: cp, position: 'open',
              sourceDate: a.date, targetDate: b.date, field: 'cp'
            });
            break;
          }
        }
      }
    }
  }

  // Q3: Jumping — transform then gap match
  buildJumping(history) {
    const transforms = {
      CUT: v => v ? [...v].map(d => (parseInt(d, 10) + 5) % 10).join('') : null,
      FWD_1: v => v ? [...v].map(d => (parseInt(d, 10) + 1) % 10).join('') : null,
      BWD_1: v => v ? [...v].map(d => (parseInt(d, 10) + 9) % 10).join('') : null,
      SORTED: v => v ? [...v].sort().join('') : null,
      ROT_123: v => v ? v.slice(1) + v[0] : null,
      ROT_231: v => v ? v.slice(2) + v.slice(0, 2) : null
    };
    for (const gap of [1, 2, 3, 5, 7, 14, 21]) {
      for (const [tname, tf] of Object.entries(transforms)) {
        for (let i = 0; i + gap < history.length; i++) {
          const a = extractFeatures(history[i]), b = extractFeatures(history[i + gap]);
          if (!a || !b) continue;
          const tr = tf(a.p);
          if (tr && tr === b.p) this.addLine({
            lineId: this.newId(), type: 'JUMPING_PANEL', gap, gapType: 'WORKING',
            baseKey: `JUMPING_${tname}|gap=${gap}`,
            source: { market: this.market, date: a.date, value: a.p },
            trigger: a.p, transformation: tname, nextPattern: tr,
            target: 'openPanel', targetValue: b.p, position: 'open',
            sourceDate: a.date, targetDate: b.date, field: 'openPanel'
          });
        }
      }
    }
  }

  // Q4: One-Drop — 1 digit change
  buildOneDrop(history) {
    for (let i = 0; i < history.length - 1; i++) {
      const a = extractFeatures(history[i]), b = extractFeatures(history[i + 1]);
      if (!a || !b) continue;
      const changes = Core.positionChanges(a.p, b.p);
      if (changes.length === 1) this.addLine({
        lineId: this.newId(), type: 'ONE_DROP', gap: 1, gapType: 'WORKING',
        baseKey: `ONE_DROP|pos=${changes[0]}`,
        source: { market: this.market, date: a.date, value: a.p },
        trigger: a.p, transformation: `POS${changes[0]}_CHANGE`, nextPattern: b.p,
        target: 'openPanel', targetValue: b.p, position: `pos${changes[0]}`,
        sourceDate: a.date, targetDate: b.date, field: 'openPanel'
      });
    }
  }

  // Q31: Calendar-gap
  buildCalendarGap(history) {
    for (const gapDays of [3, 5, 7, 14, 21]) {
      for (let i = 0; i < history.length; i++) {
        const targetDate = addDays(history[i].date, gapDays);
        for (let j = i + 1; j < history.length; j++) {
          if (history[j].date === targetDate) {
            const a = extractFeatures(history[i]), b = extractFeatures(history[j]);
            if (a && b && a.p === b.p) this.addLine({
              lineId: this.newId(), type: 'CALENDAR_GAP', gap: gapDays, gapType: 'CALENDAR',
              baseKey: `CALGAP|days=${gapDays}`,
              source: { market: this.market, date: a.date, value: a.p },
              trigger: a.p, transformation: 'IDENTITY', nextPattern: a.p,
              target: 'openPanel', targetValue: b.p, position: 'open',
              sourceDate: a.date, targetDate: b.date, field: 'openPanel'
            });
            break;
          }
          if (dateToMs(history[j].date) > dateToMs(targetDate)) break;
        }
      }
    }
  }

  // Multi-stage (3+ day chains with transform)
  buildMultiStage(history) {
    const transforms = {
      FWD_1: v => [...v].map(d => (parseInt(d, 10) + 1) % 10).join(''),
      BWD_1: v => [...v].map(d => (parseInt(d, 10) + 9) % 10).join(''),
      CUT: v => [...v].map(d => (parseInt(d, 10) + 5) % 10).join('')
    };
    for (const [tname, tf] of Object.entries(transforms)) {
      for (let i = 0; i + 2 < history.length; i++) {
        const a = Core.sortPanel(history[i].openPanel);
        const b = Core.sortPanel(history[i + 1].openPanel);
        const c = Core.sortPanel(history[i + 2].openPanel);
        if (!a || !b || !c) continue;
        if (tf(a) === b && tf(b) === c) {
          this.addLine({
            lineId: this.newId(), type: 'MULTI_STAGE_3', gap: 1, gapType: 'WORKING',
            baseKey: `MULTI3_${tname}`,
            source: { market: this.market, date: history[i].date, value: a },
            trigger: a, transformation: tname, nextPattern: c,
            target: 'openPanel', targetValue: tf(c), position: 'open',
            sourceDate: history[i].date, targetDate: history[i + 2].date, field: 'openPanel'
          });
        }
      }
    }
  }

  // Q7: Predict — signals with traces
  predict(history) {
    if (history.length < 2) return [];
    const signals = [];
    const lastF = extractFeatures(history[history.length - 1]);
    if (!lastF) return signals;

    for (const line of this.lines) {
      let triggered = false;
      if (line.type === 'SLIDING_PANEL' && line.source.value === lastF.p) triggered = true;
      else if (line.type === 'SLIDING_ANK' && line.source.value === lastF.ank) triggered = true;
      else if (line.type === 'SLIDING_FAMILY' && line.source.value === lastF.fam) triggered = true;
      else if (line.type === 'SLIDING_JODI' && line.source.value === lastF.jodi) triggered = true;
      else if (line.type === 'SLIDING_CP' && lastF.cp.includes(line.source.value)) triggered = true;
      else if (line.type.startsWith('JUMPING')) {
        const tf = {
          CUT: v => [...v].map(d => (parseInt(d, 10) + 5) % 10).join(''),
          FWD_1: v => [...v].map(d => (parseInt(d, 10) + 1) % 10).join(''),
          BWD_1: v => [...v].map(d => (parseInt(d, 10) + 9) % 10).join(''),
          SORTED: v => [...v].sort().join(''),
          ROT_123: v => v.slice(1) + v[0],
          ROT_231: v => v.slice(2) + v.slice(0, 2)
        }[line.transformation];
        if (tf) {
          const pred = tf(lastF.p);
          if (pred && line.targetValue === pred) triggered = true;
        }
      }
      else if (line.type === 'CALENDAR_GAP' && line.source.value === lastF.p) triggered = true;
      else if (line.type === 'MULTI_STAGE_3') {
        const tf = {
          FWD_1: v => [...v].map(d => (parseInt(d, 10) + 1) % 10).join(''),
          BWD_1: v => [...v].map(d => (parseInt(d, 10) + 9) % 10).join(''),
          CUT: v => [...v].map(d => (parseInt(d, 10) + 5) % 10).join('')
        }[line.transformation];
        if (tf) {
          const next = tf(lastF.p);
          if (next && line.targetValue === next) triggered = true;
        }
      }

      if (triggered) {
        // Confidence = recurrence count / total occurrences of this base key
        const recurCount = (this.recurring[line.baseKey] || []).length;
        const confidence = Math.min(recurCount / 10, 1.0);
        signals.push({
          type: line.type, lineId: line.lineId, baseKey: line.baseKey,
          targetValue: line.targetValue, field: line.field,
          confidence, gap: line.gap, gapType: line.gapType,
          source: line.source, trigger: line.trigger, transformation: line.transformation,
          trace: `BASE=${line.baseKey}->TRIGGER=${line.trigger}->TRANSFORM=${line.transformation}->TARGET=${line.targetValue}`
        });
      }
    }
    return signals;
  }
}

// ============================================================
// PATTERN BRAIN — all transitions + Forward/Backward
// ============================================================
class PatternBrain {
  constructor(market) {
    this.market = market;
    this.m = {
      // Transitions
      panelTrans: {}, ankTrans: {}, famTrans: {}, jodiTrans: {}, cpTrans: {},
      cutTrans: {}, rotTrans: {}, jodiFamTrans: {}, berijTrans: {}, farakTrans: {},
      // Chains
      chain2: {}, chain3: {},
      // DOW
      dowPanels: [[], [], [], [], [], [], []],
      dowAnks: [[], [], [], [], [], [], []],
      // Frequency
      panelFreq: {}, ankFreq: {}, jodiFreq: {}, famFreq: {},
      // Sangam (Q14-Q16)
      sangamCount: 0, halfSangamCount: 0,
      afterSangam: { panels: {}, anks: {}, fams: {} },
      afterHalfSangam: { panels: {}, anks: {} },
      // 50% Structure (Q12-Q13)
      fiftyPct: { openMatch: 0, closeMatch: 0, bothMatch: 0, total: 0 },
      // Position changes (Q19)
      posChanges: [{}, {}, {}],
      // Forward track log (Q5)
      forwardLog: {}, // from value -> list of nexts
      // State
      recent: [], lastPanel: null, lastAnk: null, lastJodi: null,
      lastFamily: null, lastCP: null, lastDate: null, lastCloseAnk: null,
      lastWasSangam: false, lastWasHalfSangam: false,
      sampleCount: 0
    };
  }

  upd(matrix, key, val) {
    if (key === null || key === undefined || val === null || val === undefined) return;
    if (!matrix[key]) matrix[key] = {};
    matrix[key][val] = (matrix[key][val] || 0) + 1;
  }

  add(record) {
    const f = extractFeatures(record);
    if (!f) return;

    // Sangam detection (Q14)
    if (f.isSangam) this.m.sangamCount++;
    if (f.isHalfSangam) this.m.halfSangamCount++;

    // 50% Structure tracking (Q12)
    if (this.m.lastPanel) {
      this.m.fiftyPct.total++;
      // 50% = open ank matches OR close panel matches
      if (this.m.lastAnk === f.ank) this.m.fiftyPct.openMatch++;
      if (f.c && this.m.lastCloseAnk === f.closeAnk) this.m.fiftyPct.closeMatch++;
      if (this.m.lastAnk === f.ank && f.c && this.m.lastCloseAnk === f.closeAnk) this.m.fiftyPct.bothMatch++;
    }

    // Forward tracking (Q5)
    if (this.m.lastPanel) {
      if (!this.m.forwardLog[this.m.lastPanel]) this.m.forwardLog[this.m.lastPanel] = [];
      this.m.forwardLog[this.m.lastPanel].push(f.p);
    }

    // Transitions
    if (this.m.lastPanel) {
      this.upd(this.m.panelTrans, this.m.lastPanel, f.p);
      this.upd(this.m.ankTrans, String(this.m.lastAnk), String(f.ank));
      if (this.m.lastFamily && f.fam) this.upd(this.m.famTrans, this.m.lastFamily, f.fam);
      if (this.m.lastJodi && f.jodi && f.jodi !== '--') this.upd(this.m.jodiTrans, this.m.lastJodi, f.jodi);
      if (f.cut) this.upd(this.m.cutTrans, f.cut, f.p);
      if (this.m.lastCP) for (const lc of this.m.lastCP) for (const nc of f.cp) this.upd(this.m.cpTrans, lc, nc);
      const rot = Core.classifyRotation(this.m.lastPanel, f.p);
      this.upd(this.m.rotTrans, rot, f.p);

      if (this.m.lastJodi && f.jodi && f.jodi !== '--') {
        const ljf = Core.jodiFamily(this.m.lastJodi), njf = Core.jodiFamily(f.jodi);
        if (ljf && njf) this.upd(this.m.jodiFamTrans, ljf, njf);
        const lb = Core.jodiBerij(this.m.lastJodi), nb = Core.jodiBerij(f.jodi);
        if (lb !== null && nb !== null) this.upd(this.m.berijTrans, String(lb), String(nb));
        const lf = Core.jodiFarak(this.m.lastJodi), nf = Core.jodiFarak(f.jodi);
        if (lf !== null && nf !== null) this.upd(this.m.farakTrans, String(lf), String(nf));
      }

      // After Sangam (Q16)
      if (this.m.lastWasSangam) {
        this.upd(this.m.afterSangam.panels, f.p, 1);
        this.upd(this.m.afterSangam.anks, String(f.ank), 1);
        if (f.fam) this.upd(this.m.afterSangam.fams, f.fam, 1);
      }
      if (this.m.lastWasHalfSangam) {
        this.upd(this.m.afterHalfSangam.panels, f.p, 1);
        this.upd(this.m.afterHalfSangam.anks, String(f.ank), 1);
      }

      // Position changes (Q19)
      const changes = Core.positionChanges(this.m.lastPanel, f.p);
      if (changes.length > 0) {
        for (const pos of changes) this.m.posChanges[pos][f.p[pos]] = (this.m.posChanges[pos][f.p[pos]] || 0) + 1;
      }
    }

    // DOW
    if (f.dow >= 0) {
      this.m.dowPanels[f.dow].push(f.p);
      this.m.dowAnks[f.dow].push(f.ank);
    }

    // Chains
    if (this.m.recent.length >= 2) {
      const l2 = this.m.recent.slice(-2).map(r => r.openPanel);
      if (l2.every(x => x)) this.upd(this.m.chain2, l2.join('|'), f.p);
    }
    if (this.m.recent.length >= 3) {
      const l3 = this.m.recent.slice(-3).map(r => r.openPanel);
      if (l3.every(x => x)) this.upd(this.m.chain3, l3.join('|'), f.p);
    }

    // Frequencies
    this.m.panelFreq[f.p] = (this.m.panelFreq[f.p] || 0) + 1;
    if (f.ank !== null) this.m.ankFreq[f.ank] = (this.m.ankFreq[f.ank] || 0) + 1;
    if (f.jodi && f.jodi !== '--') this.m.jodiFreq[f.jodi] = (this.m.jodiFreq[f.jodi] || 0) + 1;
    if (f.fam) this.m.famFreq[f.fam] = (this.m.famFreq[f.fam] || 0) + 1;

    // Update state
    this.m.recent.push({ date: f.date, openPanel: f.p, jodi: f.jodi, closePanel: f.c });
    if (this.m.recent.length > 500) this.m.recent.shift();
    this.m.lastPanel = f.p;
    this.m.lastAnk = f.ank;
    this.m.lastJodi = f.jodi;
    this.m.lastFamily = f.fam;
    this.m.lastCP = f.cp;
    this.m.lastDate = f.date;
    this.m.lastCloseAnk = f.closeAnk;
    this.m.lastWasSangam = f.isSangam;
    this.m.lastWasHalfSangam = f.isHalfSangam;
    this.m.sampleCount++;
  }

  // Q24: Strong Ank detection
  isStrongAnk(ank) {
    if (ank === null) return false;
    let signalCount = 0;
    // Check if ank appears in multiple independent patterns
    const lastP = this.m.lastPanel, lastA = this.m.lastAnk;
    if (lastP) {
      // From ank transition
      const aT = this.m.ankTrans[String(lastA)] || {};
      if (aT[String(ank)] && aT[String(ank)] >= 2) signalCount++;
      // From panel transition
      const pT = this.m.panelTrans[lastP] || {};
      for (const [p, c] of Object.entries(pT)) if (Core.panelToAnk(p) === ank && c >= 2) signalCount++;
      // From family transition
      const fT = this.m.famTrans[this.m.lastFamily] || {};
      for (const [nf, c] of Object.entries(fT)) {
        if (c >= 2) {
          for (const p of (CONFIG.panelFamilies[nf] || [])) if (Core.panelToAnk(p) === ank) signalCount++;
        }
      }
    }
    return signalCount >= 3;
  }

  // Q27-Q29: Jodi prediction
  predictJodi(predOpenAnk, lastJodi) {
    if (!lastJodi || lastJodi === '--') return [];
    const cands = [];
    const jT = this.m.jodiTrans[lastJodi] || {};
    const tot = Object.values(jT).reduce((a, b) => a + b, 0);
    if (tot > 0) for (const [nj, c] of Object.entries(jT)) {
      const oa = parseInt(nj[0], 10);
      let w = c;
      if (predOpenAnk !== null && oa === predOpenAnk) w += 30;
      cands.push({ jodi: nj, weight: w });
    }
    // Jodi family
    const ljf = Core.jodiFamily(lastJodi);
    if (ljf) {
      const jf = this.m.jodiFamTrans[ljf] || {};
      const jt = Object.values(jf).reduce((a, b) => a + b, 0);
      if (jt > 0) for (const [nf, c] of Object.entries(jf)) {
        for (const jodi of (CONFIG.jodiFamilies[nf] || [])) {
          let w = (c / jt) * 15;
          if (predOpenAnk !== null && parseInt(jodi[0], 10) === predOpenAnk) w += 25;
          cands.push({ jodi, weight: w });
        }
      }
    }
    // Berij/Farak consistency
    const lb = Core.jodiBerij(lastJodi), lf = Core.jodiFarak(lastJodi);
    if (lb !== null && predOpenAnk !== null) {
      const bT = this.m.berijTrans[String(lb)] || {};
      for (const [nb, c] of Object.entries(bT)) {
        const cA = (parseInt(nb, 10) - predOpenAnk + 10) % 10;
        cands.push({ jodi: `${predOpenAnk}${cA}`, weight: c * 5 });
      }
    }
    cands.sort((a, b) => b.weight - a.weight);
    const seen = new Set(); const out = [];
    for (const c of cands) {
      if (!seen.has(c.jodi) && Core.jodiFamily(c.jodi)) { seen.add(c.jodi); out.push(c); }
    }
    return out.slice(0, 5);
  }

  // Q35: Predict with all signals
  predict(targetDate, lineSignals, weights) {
    if (!this.m.lastPanel) return null;
    const W = weights || {
      panelTrans: 100, ankTrans: 50, famTrans: 30, chain2: 150, chain3: 200,
      dow: 60, rotation: 40, cut: 40, cp: 30, jodi: 40, recent: 30,
      afterSangam: 100, line: 150, strongAnk: 80
    };
    const signals = [];
    const push = (panel, score, source) => {
      const s = Core.sortPanel(panel);
      if (!s || !Core.isValidPanel(s)) return;
      signals.push({ panel: s, score, source });
    };

    const lastP = this.m.lastPanel, lastA = this.m.lastAnk, lastF = this.m.lastFamily;
    const lastJ = this.m.lastJodi, lastCP = this.m.lastCP;

    // 1. Panel transition
    const pT = this.m.panelTrans[lastP] || {};
    const pTot = Object.values(pT).reduce((a, b) => a + b, 0);
    if (pTot > 0) for (const [n, c] of Object.entries(pT)) push(n, (c / pTot) * W.panelTrans, 'PANEL_TRANS');

    // 2. Ank transition
    const aT = this.m.ankTrans[String(lastA)] || {};
    const aTot = Object.values(aT).reduce((a, b) => a + b, 0);
    if (aTot > 0) for (const [nA, c] of Object.entries(aT)) {
      const ank = parseInt(nA, 10);
      const strong = this.isStrongAnk(ank) ? W.strongAnk : 0;
      for (const panel of (ANK_TO_PANELS[ank] || [])) push(panel, (c / aTot) * W.ankTrans + strong, 'ANK_TRANS');
    }

    // 3. Family transition
    const fT = this.m.famTrans[lastF] || {};
    const fTot = Object.values(fT).reduce((a, b) => a + b, 0);
    if (fTot > 0) for (const [nF, c] of Object.entries(fT)) {
      for (const panel of (CONFIG.panelFamilies[nF] || [])) push(panel, (c / fTot) * W.famTrans, 'FAMILY_TRANS');
    }

    // 4. Chain-2
    if (this.m.recent.length >= 2) {
      const l2 = this.m.recent.slice(-2).map(r => r.openPanel);
      if (l2.every(x => x)) {
        const c2 = this.m.chain2[l2.join('|')] || {};
        const tot = Object.values(c2).reduce((a, b) => a + b, 0);
        if (tot > 0) for (const [n, c] of Object.entries(c2)) push(n, (c / tot) * W.chain2, 'CHAIN_2');
      }
    }

    // 5. Chain-3
    if (this.m.recent.length >= 3) {
      const l3 = this.m.recent.slice(-3).map(r => r.openPanel);
      if (l3.every(x => x)) {
        const c3 = this.m.chain3[l3.join('|')] || {};
        const tot = Object.values(c3).reduce((a, b) => a + b, 0);
        if (tot > 0) for (const [n, c] of Object.entries(c3)) push(n, (c / tot) * W.chain3, 'CHAIN_3');
      }
    }

    // 6. DOW (Q17)
    const dow = Core.getDOW(targetDate);
    if (dow >= 0 && this.m.dowPanels[dow].length > 0) {
      const freq = {};
      for (const p of this.m.dowPanels[dow]) freq[p] = (freq[p] || 0) + 1;
      const tot = Object.values(freq).reduce((a, b) => a + b, 0);
      for (const [p, c] of Object.entries(freq)) push(p, (c / tot) * W.dow, 'DOW');
    }

    // 7. Rotation (Q20)
    const transforms = {
      SAME: lastP,
      FWD_1: [...lastP].map(d => (parseInt(d, 10) + 1) % 10).join(''),
      BWD_1: [...lastP].map(d => (parseInt(d, 10) + 9) % 10).join(''),
      CUT: [...lastP].map(d => (parseInt(d, 10) + 5) % 10).join('')
    };
    for (const [type, cand] of Object.entries(transforms)) {
      const nxt = this.m.rotTrans[type] || {};
      const tot = Object.values(nxt).reduce((a, b) => a + b, 0);
      if (tot > 0) for (const [n, c] of Object.entries(nxt)) push(n, (c / tot) * W.rotation, 'ROT_' + type);
    }

    // 8. Cut
    const cut = Core.cutDigits(lastP);
    if (cut) {
      const cn = this.m.cutTrans[cut] || {};
      const tot = Object.values(cn).reduce((a, b) => a + b, 0);
      if (tot > 0) for (const [p, c] of Object.entries(cn)) push(p, (c / tot) * W.cut, 'CUT_TRANS');
      if (Core.isValidPanel(cut)) push(cut, W.cut * 0.5, 'CUT_DIRECT');
    }

    // 9. CP (Q8-Q9)
    if (lastCP) for (const lc of lastCP) {
      const cT = this.m.cpTrans[lc] || {};
      const tot = Object.values(cT).reduce((a, b) => a + b, 0);
      if (tot > 0) for (const [nc, c] of Object.entries(cT)) {
        for (const panel of ALL_VALID_PANELS) {
          if (Core.cpOptions(panel).includes(nc)) push(panel, (c / tot) * W.cp, 'CP_CONSTRAINT');
        }
      }
    }

    // 10. Jodi trans (Q27)
    if (lastJ && lastJ !== '--') {
      const jT = this.m.jodiTrans[lastJ] || {};
      const tot = Object.values(jT).reduce((a, b) => a + b, 0);
      if (tot > 0) for (const [nj, c] of Object.entries(jT)) {
        const oa = parseInt(nj[0], 10);
        for (const panel of (ANK_TO_PANELS[oa] || [])) push(panel, (c / tot) * W.jodi, 'JODI_TRANS');
      }
    }

    // 11. Recent 28
    const r28 = this.m.recent.slice(-28);
    const rFreq = {};
    for (const r of r28) if (r.openPanel) rFreq[r.openPanel] = (rFreq[r.openPanel] || 0) + 1;
    const rTot = Object.values(rFreq).reduce((a, b) => a + b, 0);
    if (rTot > 0) for (const [p, c] of Object.entries(rFreq)) push(p, (c / rTot) * W.recent, 'RECENT_28');

    // 12. After Sangam (Q16)
    if (this.m.lastWasSangam) {
      const sT = this.m.afterSangam.panels || {};
      const tot = Object.values(sT).reduce((a, b) => a + b, 0);
      if (tot > 0) for (const [p, c] of Object.entries(sT)) push(p, (c / tot) * W.afterSangam, 'AFTER_SANGAM');
    }

    // 13. Line signals (Q7)
    if (lineSignals && lineSignals.length > 0) {
      for (const ls of lineSignals) {
        if (ls.field === 'openPanel' && ls.targetValue) {
          push(ls.targetValue, W.line * ls.confidence, 'LINE_' + ls.type);
        }
        if (ls.field === 'openAnk' && ls.targetValue !== undefined) {
          for (const p of (ANK_TO_PANELS[ls.targetValue] || [])) push(p, W.line * ls.confidence * 0.4, 'LINE_ANK');
        }
        if (ls.field === 'family' && ls.targetValue) {
          for (const p of (CONFIG.panelFamilies[ls.targetValue] || [])) push(p, W.line * ls.confidence * 0.3, 'LINE_FAM');
        }
      }
    }

    // Aggregate
    const byPanel = new Map();
    for (const s of signals) {
      if (!byPanel.has(s.panel)) byPanel.set(s.panel, { panel: s.panel, totalScore: 0, sources: new Set() });
      const e = byPanel.get(s.panel);
      e.totalScore += s.score;
      e.sources.add(s.source);
    }

    let arr = [...byPanel.values()].sort((a, b) => b.totalScore - a.totalScore);

    // Q42-Q45: Owner dodge — near panels
    if (arr.length > 0) {
      const top = arr[0];
      const topFam = Core.panelFamily(top.panel);
      if (topFam) for (const sib of (CONFIG.panelFamilies[topFam] || [])) {
        if (sib === top.panel) continue;
        if (!byPanel.has(sib)) byPanel.set(sib, { panel: sib, totalScore: 0, sources: new Set() });
        const e = byPanel.get(sib);
        e.totalScore += top.totalScore * 0.12;
        e.sources.add('DODGE_FAMILY');
      }
      const topCut = Core.cutDigits(top.panel);
      if (topCut && topCut !== top.panel && Core.isValidPanel(topCut)) {
        if (!byPanel.has(topCut)) byPanel.set(topCut, { panel: topCut, totalScore: 0, sources: new Set() });
        const e = byPanel.get(topCut);
        e.totalScore += top.totalScore * 0.15;
        e.sources.add('DODGE_CUT');
      }
      // ±1 positional
      for (let pos = 0; pos < 3; pos++) {
        for (const delta of [1, 9]) {
          const arrP = top.panel.split('');
          arrP[pos] = String((parseInt(arrP[pos], 10) + delta) % 10);
          const nb = arrP.join('');
          if (!Core.isValidPanel(nb)) continue;
          if (!byPanel.has(nb)) byPanel.set(nb, { panel: nb, totalScore: 0, sources: new Set() });
          const e = byPanel.get(nb);
          e.totalScore += top.totalScore * 0.10;
          e.sources.add('DODGE_POS');
        }
      }
    }

    arr = [...byPanel.values()].sort((a, b) => b.totalScore - a.totalScore);
    const top = arr[0]?.panel;
    const predOpenAnk = top ? Core.panelToAnk(top) : null;
    const jodis = this.predictJodi(predOpenAnk, this.m.lastJodi);

    // Close panel prediction
    const closePred = this.predictClose(predOpenAnk);

    return {
      panel: top || '---',
      alternates: arr.slice(1, 4).map(a => a.panel),
      openAnk: predOpenAnk,
      jodi: jodis[0]?.jodi || '--',
      jodiAlts: jodis.slice(1, 4).map(j => j.jodi),
      closePanel: closePred.panel,
      closeAnk: closePred.ank,
      sources: arr[0] ? [...arr[0].sources] : [],
      topScores: arr.slice(0, 5).map(a => ({ panel: a.panel, score: a.totalScore.toFixed(1), sources: [...a.sources] })),
      strongAnk: predOpenAnk !== null && this.isStrongAnk(predOpenAnk)
    };
  }

  predictClose(predOpenAnk) {
    // Use recent close panels
    const recent = this.m.recent.slice(-30);
    const closeFreq = {};
    for (const r of recent) {
      if (r.closePanel && Core.isValidPanel(r.closePanel)) {
        closeFreq[r.closePanel] = (closeFreq[r.closePanel] || 0) + 1;
      }
    }
    const sorted = Object.entries(closeFreq).sort((a, b) => b[1] - a[1]);
    if (sorted.length > 0) return { panel: sorted[0][0], ank: Core.panelToAnk(sorted[0][0]) };
    // Sangam attempt: predict same panel as open
    if (predOpenAnk !== null && ANK_TO_PANELS[predOpenAnk]) {
      return { panel: ANK_TO_PANELS[predOpenAnk][0], ank: predOpenAnk };
    }
    return { panel: '---', ank: null };
  }
}

module.exports = { Core, LineEngine, PatternBrain, extractFeatures, MARKET_ORDER };
// END OF FILE: predictionEngine.js
