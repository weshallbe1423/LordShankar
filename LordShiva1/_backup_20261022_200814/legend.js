// matka_prediction_dual_enhanced_v3.js
// Stronger Ank Logic + Clear STRONG candidates (original output style preserved)
// Updated Oct 2026


const fs = require('fs');
const path = require('path');


// ════════════════════════════════════════════════════════════════════════
//  CHARTS (same as your original)
// ════════════════════════════════════════════════════════════════════════


const PANEL_COUNT_CHART = {
  '1': ['128','137','146','236','245','290','380','470','489','560','678','579','119','155','227','335','344','399','588','669','777','100'],
  '2': ['129','138','147','156','237','246','345','390','480','570','679','589','110','228','255','336','499','660','688','778','444','200'],
  '3': ['120','139','148','157','238','247','256','346','490','580','670','689','166','229','337','355','445','599','779','788','111','300'],
  '4': ['130','149','158','167','239','248','257','347','356','590','680','789','112','220','266','338','446','455','699','770','888','400'],
  '5': ['140','159','168','230','249','258','267','348','357','456','690','780','113','122','177','339','366','447','799','889','555','500'],
  '6': ['123','150','169','178','240','259','268','349','358','457','367','790','114','277','330','448','466','556','880','899','222','600'],
  '7': ['124','160','179','250','269','278','340','359','368','458','467','890','115','133','188','223','377','449','557','566','999','700'],
  '8': ['125','134','170','189','260','279','350','369','378','459','567','468','116','224','233','288','440','477','558','990','666','800'],
  '9': ['126','135','180','234','270','289','360','379','450','469','117','478','568','144','199','225','388','559','577','667','333','900'],
  '0': ['127','136','145','190','235','280','370','389','460','479','569','578','118','226','244','299','334','488','668','677','000','550']
};


const PANEL_FAMILY_CHART = {
  '111': ['111','116','166','666'],
  '112': ['112','117','126','167','266','667'],
  '113': ['113','118','136','168','366','668'],
  '114': ['114','119','146','169','466','669'],
  '115': ['110','115','156','160','566','660'],
  '122': ['122','127','177','226','267','677'],
  '123': ['123','128','137','178','236','268','367','678'],
  '124': ['124','129','147','179','246','269','467','679'],
  '125': ['120','125','157','170','256','260','567','670'],
  '133': ['133','138','188','336','368','688'],
  '134': ['134','139','148','189','346','369','468','689'],
  '135': ['130','135','158','180','356','360','568','680'],
  '144': ['144','149','199','446','469','699'],
  '145': ['140','145','159','190','456','460','569','690'],
  '155': ['100','150','155','556','560','600'],
  '222': ['222','227','277','777'],
  '223': ['223','228','237','278','377','778'],
  '224': ['224','229','247','279','477','779'],
  '225': ['220','225','257','270','577','770'],
  '233': ['233','238','288','337','378','788'],
  '234': ['234','239','248','289','347','379','478','789'],
  '235': ['230','235','258','280','357','370','578','780'],
  '244': ['244','249','299','447','479','799'],
  '245': ['240','245','259','290','457','470','579','790'],
  '255': ['200','250','255','557','570','700'],
  '333': ['333','338','388','888'],
  '334': ['334','339','348','389','488','889'],
  '335': ['330','335','358','380','588','880'],
  '344': ['344','349','399','448','489','899'],
  '345': ['340','345','359','390','458','480','589','890'],
  '355': ['300','350','355','558','580','800'],
  '444': ['444','449','499','999'],
  '445': ['440','445','459','490','599','990'],
  '455': ['400','450','455','559','590','900'],
  '555': ['000','500','550','555']
};


const JODI_FAMILY_CHART = {
  '12': ['12','17','21','26','62','67','71','76'],
  '13': ['13','18','31','36','63','68','81','86'],
  '14': ['14','19','41','46','64','69','91','96'],
  '15': ['01','06','10','15','51','56','60','65'],
  '23': ['23','28','32','37','73','78','82','87'],
  '24': ['24','29','42','47','74','79','92','97'],
  '25': ['02','07','20','25','52','57','70','75'],
  '34': ['34','39','43','48','84','89','93','98'],
  '35': ['03','08','30','35','53','58','80','85'],
  '45': ['04','09','40','45','54','59','90','95'],
  'HALF_RED': ['05','16','27','38','49','50','61','72','83','94'],
  'FULL_RED': ['00','11','22','33','44','55','66','77','88','99']
};


const JODI_COUNT_CHART = {
  '0': ['00','19','28','37','46','55','64','73','82','91'],
  '1': ['01','10','29','38','47','56','65','74','83','92'],
  '2': ['02','11','20','39','48','57','66','75','84','93'],
  '3': ['03','12','21','30','49','58','67','76','85','94'],
  '4': ['04','13','22','31','40','59','68','77','86','95'],
  '5': ['05','14','23','32','41','50','69','78','87','96'],
  '6': ['06','15','24','33','42','51','60','79','88','97'],
  '7': ['07','16','25','34','43','52','61','70','89','98'],
  '8': ['08','17','26','35','44','53','62','71','80','99'],
  '9': ['09','18','27','36','45','54','63','72','81','90']
};


const CUT_MAP = {
  '0': '5', '1': '6', '2': '7', '3': '8', '4': '9',
  '5': '0', '6': '1', '7': '2', '8': '3', '9': '4'
};


const PANEL_TO_COUNT = {};
Object.entries(PANEL_COUNT_CHART).forEach(([c, m]) => m.forEach(p => PANEL_TO_COUNT[p] = c));


const PANEL_TO_FAMILY = {};
Object.entries(PANEL_FAMILY_CHART).forEach(([f, m]) => m.forEach(p => PANEL_TO_FAMILY[p] = f));


const JODI_TO_FAMILY = {};
Object.entries(JODI_FAMILY_CHART).forEach(([f, m]) => m.forEach(j => JODI_TO_FAMILY[j] = f));


const JODI_TO_COUNT = {};
Object.entries(JODI_COUNT_CHART).forEach(([c, m]) => m.forEach(j => JODI_TO_COUNT[j] = c));


// ════════════════════════════════════════════════════════════════════════
//  HELPERS
// ════════════════════════════════════════════════════════════════════════


const getPanelDigit = (panel) => {
  const d = panel.padStart(3, '0').split('').map(Number);
  return (d[0] + d[1] + d[2]) % 10;
};
const getPanelCount = (panel) => PANEL_TO_COUNT[panel] || 'UNKNOWN';
const getPanelFamily = (panel) => PANEL_TO_FAMILY[panel] || 'UNKNOWN';
const getJodiFamily = (jodi) => JODI_TO_FAMILY[jodi] || 'UNKNOWN';
const getJodiCount = (jodi) => JODI_TO_COUNT[jodi] || 'UNKNOWN';
const getCut = (panel) => {
  const c = panel.split('').map(d => CUT_MAP[d]);
  const nz = c.filter(d => d !== '0').sort();
  const z = c.filter(d => d === '0');
  return [...nz, ...z].join('');
};
const getJodiFarak = (jodi) => Math.abs(Number(jodi[0]) - Number(jodi[1]));
const getJodiBerij = (jodi) => (Number(jodi[0]) + Number(jodi[1])) % 10;
const getJodiRedType = (jodi) => {
  if (jodi[0] === jodi[1]) return 'FULL_RED';
  if (CUT_MAP[jodi[0]] === jodi[1]) return 'HALF_RED';
  return 'NORMAL';
};
const getPanelType = (panel) => {
  const u = new Set(panel.split(''));
  if (u.size === 1) return 'TP';
  if (u.size === 2) return 'DP';
  return 'SP';
};
const getCPs = (panel) => [panel.slice(0, 2), panel.slice(1), panel[0] + panel[2]];
const getCPString = (panel) => getCPs(panel).sort().join('|');


const getAnk = p => p.split('').reduce((a, b) => a + Number(b), 0) % 10;
const canonicalPatti = p => p.split('').map(Number).sort((a, b) => a - b).join('');
const decay = (n, lam = 0.04) => Array.from({ length: n }, (_, i) => Math.exp(-lam * (n - 1 - i)));


// ════════════════════════════════════════════════════════════════════════
//  NEW STRONG HELPERS
// ════════════════════════════════════════════════════════════════════════


const confing = {
  lastDigitLookback: 8,
  hotDays: 8,
  dateAnchorBonus: 18,
  lastDigitBonus: 22,
  familyBounceBonus: 15
};


const getDateAnchoredDigits = (dateStr = null) => {
  if (!dateStr) {
    const now = new Date();
    dateStr = `${String(now.getDate()).padStart(2,'0')}/${String(now.getMonth()+1).padStart(2,'0')}/${now.getFullYear()}`;
  }
  const [dd, mm, yyyy] = dateStr.split('/').map(Number);
  const dateObj = new Date(yyyy, mm-1, dd);
  const weekday = dateObj.getDay();


  const anchors = new Set();
  anchors.add(dd % 10);
  anchors.add(Math.floor(dd / 10));
  anchors.add((dd + mm) % 10);
  anchors.add((dd + weekday) % 10);
  anchors.add((mm + weekday) % 10);
  anchors.add((dd * 2) % 10);
  anchors.add((dd + mm + weekday) % 10);
  if (weekday === 0 || weekday === 6) anchors.add(5);


  return [...anchors].sort((a,b) => a - b);
};


const findStrongLastDigitCycles = (data, lookback = 8) => {
  if (data.length < 5) return { strongLastDigits: [], candidates: [] };


  const lastDigits = data.slice(-lookback).map(d => d.jodi[1]);
  const count = {};
  lastDigits.forEach(d => count[d] = (count[d] || 0) + 1);


  const strongLastDigits = Object.entries(count)
    .filter(([_, cnt]) => cnt >= 3)
    .map(([d]) => d)
    .sort((a,b) => count[b] - count[a]);


  const candidates = [];
  strongLastDigits.forEach(ld => {
    const pairs = data.slice(-lookback).filter(d => d.jodi[1] === ld).map(d => d.jodi);
    const firstCount = {};
    pairs.forEach(p => { firstCount[p[0]] = (firstCount[p[0]] || 0) + 1; });
    const bestFirst = Object.entries(firstCount).sort((a,b) => b[1]-a[1])[0]?.[0];
    if (bestFirst) candidates.push(bestFirst + ld);
  });


  return { strongLastDigits, candidates: [...new Set(candidates)].slice(0, 5) };
};


const detectOpenCloseFamilyBounce = (data, lookback = 12) => {
  const recent = data.slice(-lookback);
  let bounceCount = 0;
  let lastFamily = null;


  for (let i = 1; i < recent.length; i++) {
    const prevClose = recent[i-1].close;
    const currOpen  = recent[i].open;
    const prevFam = getAnk(prevClose);
    const currFam = getAnk(currOpen);


    if (prevFam === currFam) {
      bounceCount++;
      lastFamily = prevFam;
    } else {
      const cut = getCut(prevClose);
      if (getAnk(cut) === currFam) {
        bounceCount++;
        lastFamily = currFam;
      }
    }
  }


  return bounceCount >= 3 ? { active: true, predictedOpenFamily: lastFamily, strength: bounceCount } : { active: false };
};


const getVeryHotAnks = (data, days = 8) => {
  const recent = data.slice(-days);
  const openCount = Array(10).fill(0);
  const closeCount = Array(10).fill(0);
  recent.forEach(d => {
    openCount[getAnk(d.open)]++;
    closeCount[getAnk(d.close)]++;
  });
  return {
    open: openCount.map((c, a) => ({ ank: a, count: c })).filter(x => x.count >= 2).sort((a,b) => b.count - a.count),
    close: closeCount.map((c, a) => ({ ank: a, count: c })).filter(x => x.count >= 2).sort((a,b) => b.count - a.count)
  };
};


// ════════════════════════════════════════════════════════════════════════
//  DISPLAY CURRENT STATE (original style)
// ════════════════════════════════════════════════════════════════════════


const displayCurrentState = (lastOpen, lastJodi, lastClose) => {
  console.log('\n  📊 CURRENT STATE (Full Features):');
  console.log('  ' + '─'.repeat(60));


  console.log(`\n     OPEN PANEL: ${lastOpen}`);
  console.log(`        Panel Digit:  ${getPanelDigit(lastOpen)}`);
  console.log(`        Panel Count:  ${getPanelCount(lastOpen)}`);
  console.log(`        Panel Family: ${getPanelFamily(lastOpen)}`);
  console.log(`        Panel Type:   ${getPanelType(lastOpen)}`);
  console.log(`        Cut:          ${getCut(lastOpen)}`);
  console.log(`        CPs:          ${getCPs(lastOpen).join(', ')}`);


  console.log(`\n     JODI: ${lastJodi}`);
  console.log(`        Jodi Farak:   ${getJodiFarak(lastJodi)}`);
  console.log(`        Jodi Berij:   ${getJodiBerij(lastJodi)}`);
  console.log(`        Jodi Family:  ${getJodiFamily(lastJodi)}`);
  console.log(`        Jodi Count:   ${getJodiCount(lastJodi)}`);
  console.log(`        Jodi Red:     ${getJodiRedType(lastJodi)}`);


  console.log(`\n     CLOSE PANEL: ${lastClose}`);
  console.log(`        Panel Digit:  ${getPanelDigit(lastClose)}`);
  console.log(`        Panel Count:  ${getPanelCount(lastClose)}`);
  console.log(`        Panel Family: ${getPanelFamily(lastClose)}`);
  console.log(`        Panel Type:   ${getPanelType(lastClose)}`);
  console.log(`        Cut:          ${getCut(lastClose)}`);
  console.log(`        CPs:          ${getCPs(lastClose).join(', ')}`);


  console.log('  ' + '─'.repeat(60));
};


// ════════════════════════════════════════════════════════════════════════
//  LOGGER + CACHE
// ════════════════════════════════════════════════════════════════════════


class Logger {
  constructor(level = 'INFO') {
    this.level = level;
    this.levels = { ERROR: 0, WARN: 1, INFO: 2, DEBUG: 3 };
    this.enabled = true;
  }
  log(level, message) {
    if (!this.enabled) return;
    if (this.levels[level] <= this.levels[this.level]) {
      const prefix = level === 'ERROR' ? '❌' : level === 'WARN' ? '⚠️' : level === 'INFO' ? 'ℹ️' : '🔍';
      console.log(`${prefix} [${level}] ${message}`);
    }
  }
  error(m) { this.log('ERROR', m); }
  warn(m) { this.log('WARN', m); }
  info(m) { this.log('INFO', m); }
  debug(m) { this.log('DEBUG', m); }
}
const logger = new Logger('INFO');


class ScoreCache {
  constructor(maxSize = 200) {
    this.cache = new Map();
    this.maxSize = maxSize;
    this.hits = 0;
    this.misses = 0;
    this.accessOrder = [];
  }
  get(key) {
    const v = this.cache.get(key);
    if (v !== undefined) { this.hits++; this.updateAccess(key); return v; }
    this.misses++; return null;
  }
  set(key, value) {
    if (this.cache.size >= this.maxSize) {
      const oldest = this.accessOrder.shift();
      this.cache.delete(oldest);
    }
    this.cache.set(key, value);
    this.updateAccess(key);
  }
  updateAccess(key) {
    this.accessOrder = this.accessOrder.filter(k => k !== key);
    this.accessOrder.push(key);
  }
  getStats() {
    const total = this.hits + this.misses;
    return { hits: this.hits, misses: this.misses, total, ratio: total > 0 ? (this.hits / total * 100) : 0, size: this.cache.size };
  }
}
const cache = new ScoreCache();


const validateData = (data) => {
  const valid = data.filter(d => /^\d{3}$/.test(d.open) && /^\d{2}$/.test(d.jodi) && /^\d{3}$/.test(d.close));
  if (valid.length < data.length) logger.warn(`Removed ${data.length - valid.length} invalid entries`);
  return valid;
};


const FAMILIES = {
  0: ['127','136','145','190','235','370','280','460','389','479','569','578','118','226','244','299','334','488','668','677'],
  1: ['128','137','146','236','245','290','380','470','489','560','678','579','119','155','227','335','344','399','588','669'],
  2: ['129','138','147','156','237','246','345','390','480','570','679','589','110','228','255','336','499','660','688','778'],
  3: ['120','139','148','157','238','247','256','346','490','580','670','689','166','229','337','355','445','599','779','788'],
  4: ['130','149','158','167','239','248','257','347','356','590','680','789','112','220','266','338','446','455','699','770'],
  5: ['140','159','168','230','249','258','267','348','357','456','690','780','113','122','177','339','366','447','799','889'],
  6: ['123','150','169','178','240','259','268','349','358','457','367','790','114','277','330','448','466','556','880','899'],
  7: ['124','160','179','250','269','278','340','359','368','458','467','890','115','133','188','223','377','449','557','566'],
  8: ['125','134','170','189','260','279','350','369','378','459','567','468','116','224','233','288','440','477','558','990'],
  9: ['126','135','180','234','270','289','360','379','450','469','117','478','568','144','199','225','388','559','577','667']
};


// ════════════════════════════════════════════════════════════════════════
//  STRONGER ANK SCORING
// ════════════════════════════════════════════════════════════════════════


const scoreAnks = (data, role = 'open', extraSignals = {}) => {
  const cacheKey = `anks-v3-${role}-${data.length}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;


  const n = data.length;
  const W = decay(n);
  const W_CROSS = decay(n, 0.05);


  const freqAll = Array(10).fill(0);
  const cnt = Array(10).fill(0);
  data.forEach((d, i) => {
    const a = getAnk(d[role]);
    freqAll[a] += W[i];
    cnt[a]++;
  });
  const maxFAll = Math.max(...freqAll, 1);


  const freqRec = Array(10).fill(0);
  data.slice(-12).forEach(d => freqRec[getAnk(d[role])]++);
  const maxFRec = Math.max(...freqRec, 1);


  const last = Array(10).fill(-1);
  data.forEach((d, i) => { last[getAnk(d[role])] = i; });
  const gapScore = Array(10).fill(0);
  for (let a = 0; a < 10; a++) {
    const avg = n / Math.max(cnt[a], 1);
    gapScore[a] = Math.min(Math.max(0, (n - 1 - last[a]) / avg - 0.5), 2.2) * 28;
  }


  const lastAnk = getAnk(data[n - 1][role]);
  const rec30 = data.slice(-35);
  const trans = {};
  for (let i = 1; i < rec30.length; i++) {
    const from = getAnk(rec30[i - 1][role]);
    const to = getAnk(rec30[i][role]);
    if (!trans[from]) trans[from] = Array(10).fill(0);
    trans[from][to]++;
  }
  const tRow = trans[lastAnk] || Array(10).fill(0);
  const tTot = tRow.reduce((a, b) => a + b, 0) || 1;
  const tScore = tRow.map(v => v / tTot * 100);


  let crossScore = Array(10).fill(0);
  if (role === 'close') {
    const lastOA = getAnk(data[n - 1].open);
    const cross = {};
    data.forEach((d, i) => {
      const oa = getAnk(d.open);
      const ca = getAnk(d.close);
      const w = W_CROSS[i];
      if (!cross[oa]) cross[oa] = Array(10).fill(0);
      cross[oa][ca] += w;
    });
    const row = cross[lastOA] || Array(10).fill(0);
    const tot = row.reduce((a, b) => a + b, 0) || 1;
    crossScore = row.map(v => v / tot * 100);
  }


  const dateAnchors = extraSignals.dateAnchors || [];
  const lastDigitInfo = extraSignals.lastDigitInfo || { strongLastDigits: [] };
  const bounce = extraSignals.bounce || { active: false };
  const hotAnks = extraSignals.hotAnks || { open: [], close: [] };


  const result = Array.from({ length: 10 }, (_, a) => {
    let score =
      (freqRec[a] / maxFRec) * 42 +
      (freqAll[a] / maxFAll) * 14 +
      gapScore[a] * 0.22 +
      tScore[a] * 0.18 +
      crossScore[a] * (role === 'close' ? 0.22 : 0.08);


    if (dateAnchors.includes(a)) score += confing.dateAnchorBonus;
    if (lastDigitInfo.strongLastDigits.includes(String(a))) score += confing.lastDigitBonus;
    if (role === 'open' && bounce.active && bounce.predictedOpenFamily === a) {
      score += confing.familyBounceBonus * (bounce.strength / 3);
    }
    const hotList = role === 'open' ? hotAnks.open : hotAnks.close;
    const hot = hotList.find(h => h.ank === a);
    if (hot) score += Math.min(hot.count * 6, 20);


    return { ank: a, score: Math.round(score * 10) / 10 };
  }).sort((a, b) => b.score - a.score);


  cache.set(cacheKey, result);
  return result;
};


const scoreJodis = (data, openRanks, closeRanks) => {
  const cacheKey = `jodis-v3-${data.length}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;


  const n = data.length;
  const W = decay(n);
  const coR = {};
  data.slice(-30).forEach(d => {
    const oa = getAnk(d.open);
    const ca = getAnk(d.close);
    if (!coR[oa]) coR[oa] = {};
    coR[oa][ca] = (coR[oa][ca] || 0) + 1;
  });
  for (const oa of Object.keys(coR)) {
    const tot = Object.values(coR[oa]).reduce((a, b) => a + b, 0);
    for (const ca of Object.keys(coR[oa])) coR[oa][ca] /= tot;
  }
  const jDecay = {}, jLast = {}, jCnt = {};
  data.forEach((d, i) => {
    jDecay[d.jodi] = (jDecay[d.jodi] || 0) + W[i];
    jLast[d.jodi] = i;
    jCnt[d.jodi] = (jCnt[d.jodi] || 0) + 1;
  });
  const maxJD = Math.max(...Object.values(jDecay), 1);
  const results = [];
  for (let oa = 0; oa < 10; oa++) {
    for (let ca = 0; ca < 10; ca++) {
      const jodi = `${oa}${ca}`;
      const r = coR[oa]?.[ca] || 0;
      const dcy = (jDecay[jodi] || 0) / maxJD * 100;
      const oR = openRanks.findIndex(x => x.ank === oa);
      const cR = closeRanks.findIndex(x => x.ank === ca);
      const rankBonus = (oR >= 0 && oR < 5 ? (5 - oR) * 4 : 0) + (cR >= 0 && cR < 5 ? (5 - cR) * 4 : 0);
      const raw = r * 100 * 0.40 + dcy * 0.25 + rankBonus * 0.35;
      results.push({ jodi, score: raw });
    }
  }
  const result = results.sort((a, b) => b.score - a.score);
  cache.set(cacheKey, result);
  return result;
};


const scorePattis = (data, allowedAnks, role, boostSet = []) => {
  const n = data.length;
  const W = decay(n);
  const allowed = new Set(allowedAnks);
  const boost = new Set(boostSet);
  const cands = new Set();
  allowedAnks.forEach(a => (FAMILIES[a] || []).forEach(p => cands.add(p)));
  data.forEach(d => {
    if (allowed.has(getAnk(d[role]))) cands.add(d[role]);
  });
  const freq = {}, dMap = {}, last = {};
  data.forEach((d, i) => {
    const p = d[role];
    if (!allowed.has(getAnk(p))) return;
    freq[p] = (freq[p] || 0) + 1;
    dMap[p] = (dMap[p] || 0) + W[i];
    last[p] = i;
  });
  const maxD = Math.max(...Object.values(dMap), 1);
  return [...cands]
    .filter(p => allowed.has(getAnk(p)))
    .map(p => {
      const d = (dMap[p] || 0) / maxD * 100;
      const f = freq[p] || 0;
      const g = f > 0 ? Math.min(Math.max(0, (n - 1 - last[p]) / (n / f) - 0.5), 2) * 30 : 0;
      const b = boost.has(p) ? 25 : 0;
      return { patti: p, score: d * 0.55 + g * 0.30 + b * 0.15 + 10, ank: getAnk(p) };
    })
    .sort((a, b) => b.score - a.score);
};


// ════════════════════════════════════════════════════════════════════════
//  CP FUNCTIONS (kept from original)
// ════════════════════════════════════════════════════════════════════════


const getSourceCPs = p => {
  const [a, b, c] = p.split('').map(Number).sort((x, y) => x - y);
  return [`${a}${b}`, `${b}${c}`, `${a}${c}`];
};


const cpToPattis = cp => {
  const d1 = Number(cp[0]), d2 = Number(cp[1]);
  const results = [];
  const seen = new Set();
  for (let d3 = 0; d3 <= 9; d3++) {
    const sorted = [d1, d2, d3].sort((a, b) => a - b);
    let panel;
    if (sorted[0] === 0 && sorted[1] === 0 && sorted[2] === 0) panel = '000';
    else {
      const nonZero = sorted.filter(d => d !== 0);
      const zeros = sorted.filter(d => d === 0);
      panel = String(nonZero[0]) + [...nonZero.slice(1), ...zeros].sort((a, b) => a - b).join('');
    }
    if (seen.has(panel)) continue;
    seen.add(panel);
    results.push({ patti: panel, ank: (d1 + d2 + d3) % 10 });
  }
  return results;
};


const findCPRepeats = (data, targetAnks, role = 'open') => {
  const n = data.length;
  const W = decay(n, 0.15);
  const cpHistory = {};
  data.forEach((d, i) => {
    const w = W[i];
    getSourceCPs(d[role]).forEach(cp => {
      if (!cpHistory[cp]) cpHistory[cp] = [];
      cpHistory[cp].push({ idx: i, weight: w });
    });
  });
  const cpRepeats = {};
  Object.entries(cpHistory).forEach(([cp, entries]) => {
    if (entries.length < 2) return;
    const totalWeight = entries.reduce((s, e) => s + e.weight, 0);
    const count = entries.length;
    const lastIdx = entries[entries.length - 1].idx;
    const prevIdx = entries[entries.length - 2].idx;
    const lastGap = lastIdx - prevIdx;
    const recency = lastIdx / n;
    const score = (totalWeight / n * 100) * 0.4 + Math.max(0, 1 - lastGap / 20) * 30 + recency * 30;
    cpRepeats[cp] = { cp, weight: totalWeight, frequency: count, lastGap, recency, score: Math.min(100, score) };
  });
  const filtered = {};
  Object.entries(cpRepeats).forEach(([cp, d]) => {
    const pattis = cpToPattis(cp);
    if (pattis.some(p => targetAnks.includes(p.ank))) filtered[cp] = d;
  });
  return Object.values(filtered).sort((a, b) => b.score - a.score);
};


const findRepeatPanels = (data, targetAnks, role = 'open') => {
  const n = data.length;
  const W = decay(n, 0.10);
  const history = {};
  data.forEach((d, i) => {
    const patti = d[role];
    const w = W[i];
    const key = canonicalPatti(patti);
    if (!history[key]) history[key] = { displayPatti: patti, entries: [] };
    history[key].entries.push({ idx: i, weight: w });
  });
  const repeats = [];
  Object.entries(history).forEach(([key, entry]) => {
    if (entry.entries.length < 2) return;
    const totalWeight = entry.entries.reduce((s, e) => s + e.weight, 0);
    const count = entry.entries.length;
    const lastIdx = entry.entries[entry.entries.length - 1].idx;
    const prevIdx = entry.entries[entry.entries.length - 2].idx;
    const lastGap = lastIdx - prevIdx;
    const recency = lastIdx / n;
    const ank = getAnk(entry.displayPatti);
    if (targetAnks.length > 0 && !targetAnks.includes(ank)) return;
    const score = (totalWeight / n * 100) * 0.4 + Math.max(0, 1 - lastGap / 30) * 30 + recency * 30;
    repeats.push({ patti: entry.displayPatti, ank, weight: totalWeight, frequency: count, lastGap, recency, score: Math.min(100, score) });
  });
  return repeats.sort((a, b) => b.score - a.score);
};


const buildCPPanel = (sourcePatti, data, targetAnks = [], role = 'open') => {
  const cps = getSourceCPs(sourcePatti);
  const hist = {};
  data.forEach(d => {
    hist[canonicalPatti(d.open)] = (hist[canonicalPatti(d.open)] || 0) + 1;
    hist[canonicalPatti(d.close)] = (hist[canonicalPatti(d.close)] || 0) + 1;
  });
  const maxH = Math.max(...Object.values(hist), 1);
  const cpPanels = cps.map(cp => {
    const all = cpToPattis(cp);
    const filtered = targetAnks.length > 0 ? all.filter(x => targetAnks.includes(x.ank)) : all;
    return {
      cp,
      pattis: filtered.map(x => ({ ...x, score: (hist[canonicalPatti(x.patti)] || 0) / maxH * 100 })).sort((a, b) => b.score - a.score)
    };
  });
  return { sourcePatti, cps, cpPanels };
};


// ════════════════════════════════════════════════════════════════════════
//  PARSE
// ════════════════════════════════════════════════════════════════════════


const parse = (html) => {
  if (html.lastIndexOf('<tr') > html.lastIndexOf('</tr>')) {
    html = html.replace(/(<\/tbody>|<\/table>)/i, '</tr>$1');
  }
  const data = [];
  for (const row of (html.match(/<tr[^>]*>([\s\S]*?)<\/tr>/g) || [])) {
    const tds = [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => m[1].replace(/<[^>]+>/g, '').trim());
    const start = /\d{2}\/\d{2}\/\d{4}/.test(tds[0]) ? 1 : 0;
    for (let i = start; i + 2 < tds.length; i += 3) {
      const [o, j, c] = [tds[i], tds[i + 1], tds[i + 2]];
      if (/^\d{3}$/.test(o) && /^\d{2}$/.test(j) && /^\d{3}$/.test(c))
        data.push({ open: o, jodi: j, close: c });
    }
  }
  return data;
};


// ════════════════════════════════════════════════════════════════════════
//  MAIN RUN
// ════════════════════════════════════════════════════════════════════════


const run = (filePath, daysLimit) => {
  logger.info(`Starting analysis for ${path.basename(filePath)}`);
  const startTime = Date.now();


  try {
    const html = fs.readFileSync(filePath, 'utf-8');
    let all = parse(html);
    all = validateData(all);


    const name = path.basename(filePath, path.extname(filePath)).toUpperCase();
    const today = new Date().toLocaleDateString('en-GB');
    const LINE = '═'.repeat(70);


    if (all.length < 20) {
      logger.error('Not enough data');
      return;
    }


    const data = (daysLimit && daysLimit > 0 && daysLimit < all.length) ? all.slice(-daysLimit) : all;
    logger.info(`Using ${data.length} of ${all.length} draws`);


    // Strong signals
    const dateAnchors = getDateAnchoredDigits();
    const lastDigitInfo = findStrongLastDigitCycles(data);
    const bounce = detectOpenCloseFamilyBounce(data);
    const hotAnks = getVeryHotAnks(data, confing.hotDays);
    const extraSignals = { dateAnchors, lastDigitInfo, bounce, hotAnks };


    // Stronger Anks
    const openAnks = scoreAnks(data, 'open', extraSignals);
    const closeAnks = scoreAnks(data, 'close', extraSignals);
    const top5Open = openAnks.slice(0, 5);
    const top5Close = closeAnks.slice(0, 5);


    const lastOpen = data[data.length - 1].open;
    const lastClose = data[data.length - 1].close;
    const lastJodi = data[data.length - 1].jodi;


    // CP
    const cpOpen  = buildCPPanel(lastOpen,  data, top5Open.map(a => a.ank), 'open');
    const cpClose = buildCPPanel(lastClose, data, top5Close.map(a => a.ank), 'close');
    const openCPRepeats  = findCPRepeats(data, top5Open.map(a => a.ank), 'open');
    const closeCPRepeats = findCPRepeats(data, top5Close.map(a => a.ank), 'close');
    const openRepeatPanels  = findRepeatPanels(data, top5Open.map(a => a.ank), 'open');
    const closeRepeatPanels = findRepeatPanels(data, top5Close.map(a => a.ank), 'close');


    const openBoost  = cpOpen.cpPanels.flatMap(c => c.pattis.slice(0, 3).map(x => x.patti));
    const closeBoost = cpClose.cpPanels.flatMap(c => c.pattis.slice(0, 3).map(x => x.patti));


    const openPattis  = scorePattis(data, top5Open.map(a => a.ank), 'open',  openBoost).slice(0, 8);
    const closePattis = scorePattis(data, top5Close.map(a => a.ank), 'close', closeBoost).slice(0, 8);


    const jodis = scoreJodis(data, top5Open, top5Close).slice(0, 10);


    // Tier logic
    const ANK_STRONG_THRESHOLD = 48;
    const openAnkTier = {};
    top5Open.forEach((a, i) => {
      openAnkTier[a.ank] = (i < 2 && a.score > ANK_STRONG_THRESHOLD) ? 'STRONG' : 'NORMAL';
    });
    Object.entries(openAnkTier).forEach(([ank, tier]) => {
      if (tier === 'STRONG') {
        const cut = Number(CUT_MAP[ank]);
        if (!openAnkTier[cut] || openAnkTier[cut] !== 'STRONG') openAnkTier[cut] = 'STRONG';
      }
    });


    const closeAnkTier = {};
    top5Close.forEach((a, i) => {
      closeAnkTier[a.ank] = (i < 2 && a.score > ANK_STRONG_THRESHOLD) ? 'STRONG' : 'NORMAL';
    });
    Object.entries(closeAnkTier).forEach(([ank, tier]) => {
      if (tier === 'STRONG') {
        const cut = Number(CUT_MAP[ank]);
        if (!closeAnkTier[cut] || closeAnkTier[cut] !== 'STRONG') closeAnkTier[cut] = 'STRONG';
      }
    });


    // ── OUTPUT (Original Style + STRONG marking) ──
    console.log('\n' + LINE);
    console.log(`  ${name}  —  ${today}  (using ${data.length} of ${all.length} draws)`);
    console.log(LINE);


    displayCurrentState(lastOpen, lastJodi, lastClose);


    // Show strong signals briefly
    console.log('\n  📌 STRONG SIGNALS ACTIVE:');
    console.log(`     Date Anchors : ${dateAnchors.join(', ')}`);
    if (lastDigitInfo.strongLastDigits.length) {
      console.log(`     Last Digit   : ${lastDigitInfo.strongLastDigits.join(', ')} → ${lastDigitInfo.candidates.join(', ')}`);
    }
    if (bounce.active) {
      console.log(`     Family Bounce: Open Family ${bounce.predictedOpenFamily} (strength ${bounce.strength})`);
    }
    if (hotAnks.open.length || hotAnks.close.length) {
      console.log(`     Hot Anks     : Open [${hotAnks.open.map(h=>h.ank).join(',')}]  Close [${hotAnks.close.map(h=>h.ank).join(',')}]`);
    }


    // TOP ANKS (original style + STRONG)
    console.log('\n  🎯 TOP ANK:');
    console.log('     Open:');
    top5Open.forEach((a, i) => {
      const tag = openAnkTier[a.ank] === 'STRONG' ? ' 🔥 STRONG' : '';
      const extra = [];
      if (dateAnchors.includes(a.ank)) extra.push('Date');
      if (lastDigitInfo.strongLastDigits.includes(String(a.ank))) extra.push('LD');
      if (hotAnks.open.some(h => h.ank === a.ank)) extra.push('HOT');
      console.log(`       ${i + 1}. Ank ${a.ank}  score ${a.score.toFixed(1)}${tag}${extra.length ? ' [' + extra.join('+') + ']' : ''}`);
    });
    console.log('     Close:');
    top5Close.forEach((a, i) => {
      const tag = closeAnkTier[a.ank] === 'STRONG' ? ' 🔥 STRONG' : '';
      const extra = [];
      if (dateAnchors.includes(a.ank)) extra.push('Date');
      if (lastDigitInfo.strongLastDigits.includes(String(a.ank))) extra.push('LD');
      if (hotAnks.close.some(h => h.ank === a.ank)) extra.push('HOT');
      console.log(`       ${i + 1}. Ank ${a.ank}  score ${a.score.toFixed(1)}${tag}${extra.length ? ' [' + extra.join('+') + ']' : ''}`);
    });


    // TOP PANELS (original style + STRONG)
    console.log('\n  📋 TOP PANELS:');
    console.log('     Open:');
    openPattis.slice(0, 6).forEach((p, i) => {
      const tag = openAnkTier[p.ank] === 'STRONG' ? ' 🔥 STRONG' : '';
      console.log(`       ${i + 1}. ${p.patti}  (ank=${p.ank})  score=${p.score.toFixed(1)}${tag}`);
    });
    console.log('     Close:');
    closePattis.slice(0, 6).forEach((p, i) => {
      const tag = closeAnkTier[p.ank] === 'STRONG' ? ' 🔥 STRONG' : '';
      console.log(`       ${i + 1}. ${p.patti}  (ank=${p.ank})  score=${p.score.toFixed(1)}${tag}`);
    });


    // TOP JODIS (original style + STRONG)
    console.log('\n  🎯 TOP 10 JODIS:');
    jodis.slice(0, 10).forEach((j, i) => {
      const oTier = openAnkTier[Number(j.jodi[0])] || 'NORMAL';
      const cTier = closeAnkTier[Number(j.jodi[1])] || 'NORMAL';
      const tag = (oTier === 'STRONG' && cTier === 'STRONG') ? ' 🔥 STRONG' : '';
      console.log(`       ${i + 1}. Jodi ${j.jodi}   score=${j.score.toFixed(1)}${tag}`);
    });


    // CP REPEATS (kept)
    if (openCPRepeats.length > 0 || closeCPRepeats.length > 0) {
      console.log('\n  CP REPEATS (decay-weighted):');
      if (openCPRepeats.length > 0) {
        console.log('    Open CPs:');
        openCPRepeats.slice(0, 3).forEach(cpData => {
          console.log(`      CP ${cpData.cp} (freq=${cpData.frequency}, score=${cpData.score.toFixed(1)})`);
        });
      }
      if (closeCPRepeats.length > 0) {
        console.log('    Close CPs:');
        closeCPRepeats.slice(0, 3).forEach(cpData => {
          console.log(`      CP ${cpData.cp} (freq=${cpData.frequency}, score=${cpData.score.toFixed(1)})`);
        });
      }
    }


    // Quick Strong Sangam
    console.log('\n  💰 STRONG SANGAM CANDIDATES:');
    const oStrongP = openPattis.filter(p => openAnkTier[p.ank] === 'STRONG').slice(0, 3);
    const cStrongP = closePattis.filter(p => closeAnkTier[p.ank] === 'STRONG').slice(0, 3);
    if (oStrongP.length && cStrongP.length) {
      oStrongP.forEach(op => {
        cStrongP.forEach(cp => {
          console.log(`       ${op.patti}-${cp.patti}`);
        });
      });
    } else {
      console.log('       (not enough STRONG panels today)');
    }


    console.log('\n' + LINE);
    console.log(`  ✅ Analysis complete in ${((Date.now() - startTime)/1000).toFixed(1)}s`);
    console.log(LINE + '\n');


  } catch (error) {
    logger.error('Analysis failed: ' + error.message);
    console.error(error);
  }
};


// ════════════════════════════════════════════════════════════════════════
//  CLI
// ════════════════════════════════════════════════════════════════════════


const filePath = process.argv[2];
if (!filePath) {
  console.log('Usage: node script.js ./inputData/MAIN.html');
  process.exit(1);
}


const readline = require('readline');
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });


try {
  const allData = parse(fs.readFileSync(filePath, 'utf-8'));
  const validData = validateData(allData);
  console.log(`\n📂 ${path.basename(filePath)}  —  ${validData.length} total draws`);
  console.log('   1. Last 30   2. Last 60   3. Last 90 (recommended)');
  console.log('   4. Last 180  5. All draws\n');


  rl.question('How many draws to use? ', function(answer) {
    rl.close();
    const presets = { '1': 30, '2': 60, '3': 90, '4': 180, '5': 0 };
    let days = presets[answer.trim()] !== undefined ? presets[answer.trim()] : parseInt(answer);
    if (isNaN(days)) days = 90;
    run(filePath, days);
  });
} catch (error) {
  console.error('Failed to read file:', error.message);
  process.exit(1);
}

