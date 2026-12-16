/**
 * index.js v15.0 — Backtest + Prediction Runner
 * Uses predictionEngine.js v15 with all 42 rules.
 */
const fs = require('fs');
const path = require('path');
const { loadAllMarkets, dateToMs, addDays } = require('./dataLoader');
const { Core, LineEngine, PatternBrain, extractFeatures, MARKET_ORDER } = require('./predictionEngine');

function ensureDir(d) { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); }

// ============================================================
// BACKTEST — learn weights from data (70% train, 30% test)
// ============================================================
function backtestWeights(byMarket, lineEngines) {
  console.log('\n[BACKTEST] Learning signal accuracy from data...');
  const sigStats = {
    PANEL_TRANS: { hits: 0, total: 0 },
    ANK_TRANS: { hits: 0, total: 0 },
    FAMILY_TRANS: { hits: 0, total: 0 },
    CHAIN_2: { hits: 0, total: 0 },
    CHAIN_3: { hits: 0, total: 0 },
    DOW: { hits: 0, total: 0 },
    ROTATION: { hits: 0, total: 0 },
    CUT: { hits: 0, total: 0 },
    CP: { hits: 0, total: 0 },
    JODI: { hits: 0, total: 0 },
    RECENT_28: { hits: 0, total: 0 },
    AFTER_SANGAM: { hits: 0, total: 0 },
    LINE: { hits: 0, total: 0 },
    STRONG_ANK: { hits: 0, total: 0 }
  };

  const defaultWeights = {
    panelTrans: 100, ankTrans: 50, famTrans: 30, chain2: 150, chain3: 200,
    dow: 60, rotation: 40, cut: 40, cp: 30, jodi: 40, recent: 30,
    afterSangam: 100, line: 150, strongAnk: 80
  };

  for (const [market, history] of Object.entries(byMarket)) {
    if (history.length < 100) continue;
    const splitIdx = Math.floor(history.length * 0.7);
    const brain = new PatternBrain(market);
    for (let i = 0; i < splitIdx; i++) brain.add(history[i]);
    const le = lineEngines[market];

    // Sample every 5th record for speed
    for (let i = splitIdx; i < history.length; i += 3) {
      const actual = Core.sortPanel(history[i].openPanel);
      if (!actual) continue;

      const lastP = brain.m.lastPanel, lastA = brain.m.lastAnk, lastF = brain.m.lastFamily;
      const lastJ = brain.m.lastJodi, lastCP = brain.m.lastCP;

      const testSignal = (name, candidates) => {
        if (!candidates || candidates.length === 0) return;
        sigStats[name].total++;
        const top = candidates.sort((a, b) => b.score - a.score)[0];
        if (top && top.panel === actual) sigStats[name].hits++;
      };

      // 1. Panel trans
      const pT = brain.m.panelTrans[lastP] || {};
      const pTot = Object.values(pT).reduce((a, b) => a + b, 0);
      if (pTot > 0) testSignal('PANEL_TRANS', Object.entries(pT).map(([p, c]) => ({ panel: p, score: c / pTot })));

      // 2. Ank trans
      const aT = brain.m.ankTrans[String(lastA)] || {};
      const aTot = Object.values(aT).reduce((a, b) => a + b, 0);
      if (aTot > 0) {
        const cands = [];
        for (const [nA, c] of Object.entries(aT)) {
          for (const p of (ANK_TO_PANELS[parseInt(nA, 10)] || [])) cands.push({ panel: p, score: c / aTot });
        }
        testSignal('ANK_TRANS', cands);
      }

      // 3. Family trans
      const fT = brain.m.famTrans[lastF] || {};
      const fTot = Object.values(fT).reduce((a, b) => a + b, 0);
      if (fTot > 0) {
        const cands = [];
        for (const [nf, c] of Object.entries(fT)) {
          for (const p of (CONFIG_PANEL_FAMILIES[nf] || [])) cands.push({ panel: p, score: c / fTot });
        }
        testSignal('FAMILY_TRANS', cands);
      }

      // 4. Chain-2
      if (brain.m.recent.length >= 2) {
        const l2 = brain.m.recent.slice(-2).map(r => r.openPanel);
        if (l2.every(x => x)) {
          const c2 = brain.m.chain2[l2.join('|')] || {};
          const tot = Object.values(c2).reduce((a, b) => a + b, 0);
          if (tot > 0) testSignal('CHAIN_2', Object.entries(c2).map(([p, c]) => ({ panel: p, score: c / tot })));
        }
      }

      // 5. Chain-3
      if (brain.m.recent.length >= 3) {
        const l3 = brain.m.recent.slice(-3).map(r => r.openPanel);
        if (l3.every(x => x)) {
          const c3 = brain.m.chain3[l3.join('|')] || {};
          const tot = Object.values(c3).reduce((a, b) => a + b, 0);
          if (tot > 0) testSignal('CHAIN_3', Object.entries(c3).map(([p, c]) => ({ panel: p, score: c / tot })));
        }
      }

      // 6. DOW
      const dow = Core.getDOW(history[i].date);
      if (dow >= 0 && brain.m.dowPanels[dow].length > 0) {
        const freq = {};
        for (const p of brain.m.dowPanels[dow]) freq[p] = (freq[p] || 0) + 1;
        const tot = Object.values(freq).reduce((a, b) => a + b, 0);
        testSignal('DOW', Object.entries(freq).map(([p, c]) => ({ panel: p, score: c / tot })));
      }

      // 7. Rotation
      if (lastP) {
        const transforms = {
          SAME: lastP,
          FWD_1: [...lastP].map(d => (parseInt(d, 10) + 1) % 10).join(''),
          BWD_1: [...lastP].map(d => (parseInt(d, 10) + 9) % 10).join(''),
          CUT: [...lastP].map(d => (parseInt(d, 10) + 5) % 10).join('')
        };
        const cands = [];
        for (const [type, c] of Object.entries(transforms)) {
          const nxt = brain.m.rotTrans[type] || {};
          const tot = Object.values(nxt).reduce((a, b) => a + b, 0);
          if (tot > 0) for (const [n, cc] of Object.entries(nxt)) cands.push({ panel: n, score: cc / tot });
        }
        testSignal('ROTATION', cands);
      }

      // 8. Cut
      if (lastP) {
        const cut = Core.cutDigits(lastP);
        const cn = brain.m.cutTrans[cut] || {};
        const tot = Object.values(cn).reduce((a, b) => a + b, 0);
        const cands = tot > 0 ? Object.entries(cn).map(([p, c]) => ({ panel: p, score: c / tot })) : [];
        if (Core.isValidPanel(cut)) cands.push({ panel: cut, score: 0.5 });
        testSignal('CUT', cands);
      }

      // 9. CP
      if (lastCP) {
        const cands = [];
        for (const lc of lastCP) {
          const cT = brain.m.cpTrans[lc] || {};
          const tot = Object.values(cT).reduce((a, b) => a + b, 0);
          if (tot > 0) for (const [nc, c] of Object.entries(cT)) {
            for (const panel of Object.keys(PANEL_TO_FAMILY_LOCAL)) {
              if (Core.cpOptions(panel).includes(nc)) cands.push({ panel, score: c / tot });
            }
          }
        }
        testSignal('CP', cands);
      }

      // 10. Jodi trans
      if (lastJ && lastJ !== '--') {
        const jT = brain.m.jodiTrans[lastJ] || {};
        const tot = Object.values(jT).reduce((a, b) => a + b, 0);
        if (tot > 0) {
          const cands = [];
          for (const [nj, c] of Object.entries(jT)) {
            for (const p of (ANK_TO_PANELS[parseInt(nj[0], 10)] || [])) cands.push({ panel: p, score: c / tot });
          }
          testSignal('JODI', cands);
        }
      }

      // 11. Recent 28
      const r28 = brain.m.recent.slice(-28);
      const rFreq = {};
      for (const r of r28) if (r.openPanel) rFreq[r.openPanel] = (rFreq[r.openPanel] || 0) + 1;
      const rTot = Object.values(rFreq).reduce((a, b) => a + b, 0);
      if (rTot > 0) testSignal('RECENT_28', Object.entries(rFreq).map(([p, c]) => ({ panel: p, score: c / rTot })));

      // 12. After Sangam
      if (brain.m.lastWasSangam) {
        const sT = brain.m.afterSangam.panels || {};
        const tot = Object.values(sT).reduce((a, b) => a + b, 0);
        if (tot > 0) testSignal('AFTER_SANGAM', Object.entries(sT).map(([p, c]) => ({ panel: p, score: c / tot })));
      }

      // 13. Line
      const lineSigs = le.predict(history.slice(0, i + 1));
      const lCands = [];
      for (const ls of lineSigs) {
        if (ls.field === 'openPanel' && ls.targetValue) lCands.push({ panel: ls.targetValue, score: ls.confidence });
        if (ls.field === 'openAnk' && ls.targetValue !== undefined) {
          for (const p of (ANK_TO_PANELS[ls.targetValue] || [])) lCands.push({ panel: p, score: ls.confidence * 0.4 });
        }
      }
      testSignal('LINE', lCands);

      // 14. Strong Ank
      if (lastA !== null) {
        const strongAnkCands = [];
        for (let a = 0; a < 10; a++) {
          if (brain.isStrongAnk(a)) {
            for (const p of (ANK_TO_PANELS[a] || [])) strongAnkCands.push({ panel: p, score: 1 });
          }
        }
        testSignal('STRONG_ANK', strongAnkCands);
      }

      brain.add(history[i]);
    }
  }

  // Compute weights from accuracy
  console.log('\n  Signal Accuracy & Auto-Weights:');
  console.log('  ' + 'Signal'.padEnd(15) + ' | Hits  | Total  | Rate   | Weight');
  console.log('  ' + '-'.repeat(70));
  const weights = {};
  for (const [name, data] of Object.entries(sigStats)) {
    const rate = data.total > 0 ? data.hits / data.total : 0;
    // Weight = 30 + rate * 800 (baseline 30, max 830)
    const weight = data.total > 0 ? Math.round(30 + rate * 800) : defaultWeights[camelCase(name)] || 30;
    weights[name] = weight;
    console.log(`  ${name.padEnd(15)} | ${String(data.hits).padStart(5)} | ${String(data.total).padStart(6)} | ${(rate * 100).toFixed(2).padStart(5)}% | ${weight}`);
  }

  return { weights, accuracy: sigStats };
}

function camelCase(s) {
  return s.toLowerCase().replace(/_([a-z])/g, (g) => g[1].toUpperCase());
}

// ============================================================
// MAIN
// ============================================================
async function main() {
  console.log('\n' + '='.repeat(72));
  console.log('LORD SHIVA 1 ENGINE v15.0 — ALL 42 RULES IMPLEMENTED');
  console.log('='.repeat(72));

  const t0 = Date.now();

  console.log('\n[1/6] Loading markets...');
  const { byMarket, total, dupes, files } = await loadAllMarkets();
  console.log(`  Files: ${files}, Records: ${total}, Duplicates: ${dupes}`);
  console.log(`  Markets: ${Object.keys(byMarket).length}`);

  console.log('\n[2/6] Building Line Engines (all 7 types)...');
  const lineEngines = {};
  for (const [m, history] of Object.entries(byMarket)) {
    const le = new LineEngine(m);
    le.build(history);
    lineEngines[m] = le;
    const typeCount = {};
    for (const l of le.lines) typeCount[l.type] = (typeCount[l.type] || 0) + 1;
    console.log(`  ${m.padEnd(18)}: ${le.lines.length} lines | recurring bases: ${Object.keys(le.recurring).length}`);
    console.log(`    ${Object.entries(typeCount).map(([t, c]) => `${t}=${c}`).join(', ')}`);
  }

  console.log('\n[3/6] Backtest — learning weights from data...');
  const { weights, accuracy } = backtestWeights(byMarket, lineEngines);

  // Map uppercase signal names to camelCase weight object
  const camelWeights = {
    panelTrans: weights.PANEL_TRANS,
    ankTrans: weights.ANK_TRANS,
    famTrans: weights.FAMILY_TRANS,
    chain2: weights.CHAIN_2,
    chain3: weights.CHAIN_3,
    dow: weights.DOW,
    rotation: weights.ROTATION,
    cut: weights.CUT,
    cp: weights.CP,
    jodi: weights.JODI,
    recent: weights.RECENT_28,
    afterSangam: weights.AFTER_SANGAM,
    line: weights.LINE,
    strongAnk: weights.STRONG_ANK
  };
  console.log('\n  Final camelCase weights:', JSON.stringify(camelWeights));

  console.log('\n[4/6] Training final brains + generating predictions...');
  const predictions = [];
  for (const [m, history] of Object.entries(byMarket)) {
    const brain = new PatternBrain(m);
    for (const r of history) brain.add(r);
    const le = lineEngines[m];
    const lastDate = brain.m.lastDate;
    const nextDate = lastDate ? addDays(lastDate, 1) : null;

    const lineSigs = le.predict(history);
    const pred = brain.predict(nextDate, lineSigs, camelWeights);

    // 50% structure rates for this market
    const fifty = brain.m.fiftyPct;
    const fiftyRate = fifty.total > 0 ? (fifty.openMatch + fifty.closeMatch) / (fifty.total * 2) : 0;

    predictions.push({
      market: m,
      lastDate,
      predictFor: nextDate,
      panel: pred?.panel || '---',
      alternates: pred?.alternates || [],
      openAnk: pred?.openAnk ?? '-',
      jodi: pred?.jodi || '--',
      jodiAlts: pred?.jodiAlts || [],
      closePanel: pred?.closePanel || '---',
      closeAnk: pred?.closeAnk ?? '-',
      sources: pred?.sources || [],
      strongAnk: pred?.strongAnk || false,
      topScores: pred?.topScores || [],
      stats: {
        samples: brain.m.sampleCount,
        sangamCount: brain.m.sangamCount,
        halfSangamCount: brain.m.halfSangamCount,
        fiftyPctRate: fiftyRate,
        lineSignals: lineSigs.length
      }
    });
  }

  console.log('\n[5/6] FINAL PREDICTIONS:');
  console.log('='.repeat(72));
  for (const p of predictions) {
    console.log(`\n${p.market}  (last: ${p.lastDate} → predict: ${p.predictFor || 'next'})`);
    console.log(`  Open Panel    : ${p.panel}`);
    console.log(`  Alternates    : ${p.alternates.join(', ') || '-'}`);
    console.log(`  Open Ank      : ${p.openAnk}${p.strongAnk ? ' [STRONG]' : ''}`);
    console.log(`  Primary Jodi  : ${p.jodi}`);
    console.log(`  Alt Jodis     : ${p.jodiAlts.join(', ') || '-'}`);
    console.log(`  Close Panel   : ${p.closePanel}`);
    console.log(`  Close Ank     : ${p.closeAnk}`);
    console.log(`  Sources       : ${p.sources.slice(0, 6).join(', ') || '-'}`);
    console.log(`  Stats         : ${p.stats.samples} samples | sangam=${p.stats.sangamCount} | half-sangam=${p.stats.halfSangamCount} | 50%rate=${(p.stats.fiftyPctRate * 100).toFixed(1)}% | line-sigs=${p.stats.lineSignals}`);
    if (p.topScores[0]) console.log(`  Top Score     : ${p.topScores[0].score}`);
  }

  console.log('\n[6/6] Saving outputs...');
  const outDir = path.join(__dirname, 'output');
  ensureDir(outDir);
  fs.writeFileSync(
    path.join(outDir, 'predictions-v15.json'),
    JSON.stringify(predictions, null, 2)
  );
  fs.writeFileSync(
    path.join(outDir, 'weights-v15.json'),
    JSON.stringify({ weights: camelWeights, rawWeights: weights, accuracy }, null, 2)
  );
  console.log(`  Saved: output/predictions-v15.json`);
  console.log(`  Saved: output/weights-v15.json`);

  console.log(`\n  Total time: ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  console.log('='.repeat(72) + '\n');
}

// Rebuild local constants (extract from CONFIG)
const CONFIG = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8').replace(/^\uFEFF/, '')
);
const PANEL_TO_FAMILY_LOCAL = {};
for (const [fam, list] of Object.entries(CONFIG.panelFamilies)) {
  for (const p of list) PANEL_TO_FAMILY_LOCAL[p] = fam;
}
const ANK_TO_PANELS = {};
for (const [ank, list] of Object.entries(CONFIG.ankTable)) {
  ANK_TO_PANELS[parseInt(ank, 10)] = list.slice();
}
const CONFIG_PANEL_FAMILIES = CONFIG.panelFamilies;

main().catch(e => { console.error('Error:', e.message); console.error(e.stack); process.exit(1); });
// END OF FILE: index.js
