const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');

const CONFIG = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8').replace(/^\uFEFF/, '')
);

function normalizeDate(s) {
  s = String(s).trim().replace(/\s+/g, '');
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (!m) return null;
  let [, d, mo, y] = m;
  if (y.length === 2) y = (parseInt(y, 10) > 50 ? '19' : '20') + y;
  return `${d.padStart(2, '0')}/${mo.padStart(2, '0')}/${y}`;
}
function parseWeekRange(t) {
  let s = String(t).trim().replace(/\s+/g, ' ').replace(/\s*[Tt][Oo]\s*/g, ' to ');
  const p = s.split(' to ');
  if (p.length !== 2) return null;
  const a = normalizeDate(p[0]), b = normalizeDate(p[1]);
  return a && b ? { start: a, end: b } : null;
}
function normPanel(t) { const c = String(t).replace(/\s/g, '').trim(); return /^\d{3}$/.test(c) ? c : null; }
function normJodi(t) { const c = String(t).replace(/\s/g, '').trim(); return /^\d{2}$/.test(c) ? c : null; }
function dateToMs(d) {
  const [dd, mm, yy] = d.split('/').map(x => parseInt(x, 10));
  return new Date(yy, mm - 1, dd).getTime();
}
function addDays(ds, n) {
  const [d, m, y] = ds.split('/').map(x => parseInt(x, 10));
  const dt = new Date(y, m - 1, d + n);
  return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
}
function getMarket($) {
  const h1 = $('h1').first().text().trim();
  if (h1) return h1.replace(/\s*PANEL\s*CHART\s*/i, '').trim().toUpperCase();
  const title = $('title').first().text().trim();
  const m = title.match(/^([^|]+?)\s+(?:Panel|Matka)/i);
  return m ? m[1].trim().toUpperCase() : 'UNKNOWN';
}
async function yieldEvery(iter, every) {
  if (iter % every === 0) await new Promise(r => setImmediate(r));
}
async function parseFile(fp) {
  const html = fs.readFileSync(fp, 'utf8');
  const $ = cheerio.load(html);
  const market = getMarket($);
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
  let iter = 0;
  for (let i = hIdx + 1; i < rows.length; i++) {
    iter++;
    await yieldEvery(iter, CONFIG.settings.batchSize);
    const c = $(rows[i]).find('td').map((_, x) => $(x).text().trim()).get();
    if (c.length < 4) continue;
    const w = parseWeekRange(c[0]);
    if (!w) continue;
    const dayCount = Math.floor((c.length - 1) / 3);
    if (dayCount < 1) continue;
    for (let d = 0; d < dayCount; d++) {
      const oIdx = 1 + d * 3, jIdx = 2 + d * 3, cIdx = 3 + d * 3;
      const oP = oIdx < c.length ? normPanel(c[oIdx]) : null;
      const j = jIdx < c.length ? normJodi(c[jIdx]) : null;
      const cP = cIdx < c.length ? normPanel(c[cIdx]) : null;
      if (!oP && !cP) continue;
      records.push({ date: addDays(w.start, d), marketName: market, openPanel: oP || '---', jodi: j || '--', closePanel: cP || '---' });
    }
  }
  return { market, records };
}
async function loadAllMarkets() {
  const folder = CONFIG.settings.htmlInputFolder;
  if (!fs.existsSync(folder)) return { byMarket: {}, total: 0 };
  const files = fs.readdirSync(folder).filter(f => f.endsWith('.html') || f.endsWith('.htm'));
  const all = [];
  for (const f of files) {
    const { records } = await parseFile(path.join(folder, f));
    all.push(...records);
    const latest = records.length ? records[records.length - 1].date : 'none';
    console.log(`  [loader] ${f.padEnd(22)} -> ${String(records.length).padStart(5)} records | latest=${latest}`);
  }
  const seen = new Set(); const byMarket = {}; let dupes = 0;
  for (const r of all) {
    const k = `${r.marketName}|${r.date}`;
    if (seen.has(k)) { dupes++; continue; }
    seen.add(k);
    if (!byMarket[r.marketName]) byMarket[r.marketName] = [];
    byMarket[r.marketName].push(r);
  }
  for (const m of Object.keys(byMarket)) byMarket[m].sort((a, b) => dateToMs(a.date) - dateToMs(b.date));
  console.log('\n  [latest dates per market]');
  for (const [m, h] of Object.entries(byMarket)) console.log(`    ${m.padEnd(20)}: ${h[h.length - 1].date}`);
  try {
    const outDir = CONFIG.settings.outputFolder;
    if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
    const sampleSize = CONFIG.settings.sampleExportSize || 100;
    const sample = all.slice(-sampleSize);
    fs.writeFileSync(path.join(outDir, 'sample_data.json'), JSON.stringify({
      exportedAt: new Date().toISOString(), totalRecords: all.length,
      totalUnique: all.length - dupes, sampleSize: sample.length, records: sample
    }, null, 2));
    console.log(`  [export] sample_data.json -> ${sample.length} records`);
  } catch (e) { console.log('  [export] failed:', e.message); }
  return { byMarket, total: all.length - dupes, dupes, files: files.length };
}

module.exports = { loadAllMarkets, parseFile, normalizeDate, parseWeekRange, normPanel, normJodi, dateToMs, addDays };
// END OF FILE: dataLoader.js
