const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');

const CONFIG = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.json'), 'utf8').replace(/^\uFEFF/, ''));
const P2F = {}; for (const [fam, list] of Object.entries(CONFIG.panelFamilies)) for (const p of list) P2F[p] = fam;
const J2F = {}; for (const [fam, list] of Object.entries(CONFIG.jodiFamilies)) for (const j of list) J2F[j] = fam;
const A2P = {}; for (const [ank, list] of Object.entries(CONFIG.ankTable)) A2P[parseInt(ank,10)] = list.slice();
const MKTS = ['SRIDEVI','TIME BAZAR','PUNA BAZAR','MUMBAI MORNING','RAJDHANI DAY','MILAN DAY','KALYAN','SRIDEVI NIGHT','MILAN NIGHT','RAJDHANI NIGHT','MAIN BAZAR'];
const DOWS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

const sp = function(p) { if (!p || !/^\d{3}$/.test(String(p))) return null; return String(p).split('').map(function(d){return parseInt(d,10);}).sort(function(a,b){return a-b;}).join(''); };
const ok = function(p) { return sp(p) !== null && P2F[sp(p)] !== undefined; };
const ank = function(p) { var s = sp(p); return s ? (parseInt(s[0],10)+parseInt(s[1],10)+parseInt(s[2],10))%10 : null; };
const fam = function(p) { var s = sp(p); return s ? (P2F[s]||null) : null; };
const jfam = function(j) { return (!j||j.length!==2)?null:(J2F[j]||null); };
const cut = function(p) { var s=sp(p); if(!s)return null; return s.split('').map(function(d){return (parseInt(d,10)+5)%10;}).join(''); };
const fwd = function(p) { if(!p)return null; return p.split('').map(function(d){return (parseInt(d,10)+1)%10;}).join(''); };
const bwd = function(p) { if(!p)return null; return p.split('').map(function(d){return (parseInt(d,10)+9)%10;}).join(''); };
const addD = function(ds,n) { var parts = ds.split('/').map(function(x){return parseInt(x,10);}); var dt=new Date(parts[2],parts[1]-1,parts[0]+n); return String(dt.getDate()).padStart(2,'0')+'/'+String(dt.getMonth()+1).padStart(2,'0')+'/'+dt.getFullYear(); };
const ms = function(ds) { var parts = ds.split('/').map(function(x){return parseInt(x,10);}); return new Date(parts[2],parts[1]-1,parts[0]).getTime(); };
const dow = function(ds) { var parts = ds.split('/').map(function(x){return parseInt(x,10);}); return new Date(parts[2],parts[1]-1,parts[0]).getDay(); };
const nd = function(s) { s=String(s).trim().replace(/\s+/g,''); var m=s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/); if(!m)return null; var d=m[1],mo=m[2],y=m[3]; if(y.length===2)y=(parseInt(y,10)>50?'19':'20')+y; return d.padStart(2,'0')+'/'+mo.padStart(2,'0')+'/'+y; };
const rng = function(t) { var s=String(t).trim().replace(/\s+/g,' ').replace(/\s*[Tt][Oo]\s*/g,' to '); var p=s.split(' to '); if(p.length!==2)return null; var a=nd(p[0]),b=nd(p[1]); return a&&b?{start:a,end:b}:null; };
const nP = function(t) { var c=String(t).replace(/\s/g,'').trim(); return /^\d{3}$/.test(c)?c:null; };
const nJ = function(t) { var c=String(t).replace(/\s/g,'').trim(); return /^\d{2}$/.test(c)?c:null; };

function parseFile(fp) {
  var $ = cheerio.load(fs.readFileSync(fp, 'utf8'));
  var h1 = $('h1').first().text().trim();
  var mk = h1 ? h1.replace(/\s*PANEL\s*CHART\s*/i,'').trim().toUpperCase() : 'UNKNOWN';
  var tbl = $('table').first(); if(!tbl.length) return { mk: mk, recs: [] };
  var rows = tbl.find('tr').toArray(); var hi = -1;
  for (var i=0;i<Math.min(5,rows.length);i++){ var c=$(rows[i]).find('td,th').map(function(_,x){return $(x).text().trim();}).get(); if(c[0]&&c[0].toLowerCase()==='date'){hi=i;break;} }
  if(hi===-1) return { mk: mk, recs: [] };
  var recs=[];
  for(var i=hi+1;i<rows.length;i++){
    var c=$(rows[i]).find('td').map(function(_,x){return $(x).text().trim();}).get();
    if(c.length<4) continue;
    var w=rng(c[0]); if(!w) continue;
    var days=Math.floor((c.length-1)/3);
    for(var d=0;d<days;d++){
      var oP=nP(c[1+d*3]); var j=nJ(c[2+d*3]); var cP=nP(c[3+d*3]);
      if(!oP&&!cP) continue;
      recs.push({ date:addD(w.start,d), market:mk, open:oP||'---', jodi:j||'--', close:cP||'---' });
    }
  }
  return { mk: mk, recs: recs };
}

function loadAll() {
  var folder = CONFIG.settings.htmlInputFolder;
  var files = fs.readdirSync(folder).filter(function(f){return f.endsWith('.html');});
  var all=[]; for(var i=0;i<files.length;i++){ var r=parseFile(path.join(folder,files[i])); for(var j=0;j<r.recs.length;j++) all.push(r.recs[j]); }
  var seen={}; var byM={};
  for(var i=0;i<all.length;i++){ var r=all[i]; var k=r.market+'|'+r.date; if(seen[k])continue; seen[k]=true; if(!byM[r.market])byM[r.market]=[]; byM[r.market].push(r); }
  var keys=Object.keys(byM); for(var i=0;i<keys.length;i++){ var m=keys[i]; byM[m].sort(function(a,b){return ms(a.date)-ms(b.date);}); }
  return byM;
}

function Brain() {
  this.m = { panelTrans:{},ankTrans:{},famTrans:{},jodiTrans:{},chain2:{},chain3:{},dowP:[[],[],[],[],[],[],[]],recent:[],last:null };
}
Brain.prototype.upd = function(m,k,v){ if(k==null||v==null)return; if(!m[k])m[k]={}; m[k][v]=(m[k][v]||0)+1; };
Brain.prototype.add = function(rec){
  var p=sp(rec.open); if(!p||!ok(p)) return;
  var a=ank(p), f=fam(p), j=(rec.jodi&&rec.jodi!=='--')?rec.jodi:null;
  if(this.m.last){
    this.upd(this.m.panelTrans, this.m.last.panel, p);
    this.upd(this.m.ankTrans, this.m.last.ank, a);
    if(this.m.last.fam&&f) this.upd(this.m.famTrans, this.m.last.fam, f);
    if(this.m.last.jodi&&j) this.upd(this.m.jodiTrans, this.m.last.jodi, j);
    if(this.m.recent.length>=2){ var l=this.m.recent.slice(-2).map(function(r){return r.panel;}); this.upd(this.m.chain2, l.join('|'), p); }
    if(this.m.recent.length>=3){ var l=this.m.recent.slice(-3).map(function(r){return r.panel;}); this.upd(this.m.chain3, l.join('|'), p); }
  }
  var d=dow(rec.date); if(d>=0) this.m.dowP[d].push(p);
  this.m.recent.push({ panel:p, date:rec.date, jodi:j });
  if(this.m.recent.length>500) this.m.recent.shift();
  this.m.last={ panel:p, ank:a, fam:f, jodi:j, date:rec.date };
};
Brain.prototype.predict = function(targetDate){
  if(!this.m.last)return null;
  var sig=[]; var push=function(p,score,src){ var s=sp(p); if(!s||!ok(s))return; sig.push({panel:s,score:score,src:src}); };
  var L=this.m.last;
  var pT=this.m.panelTrans[L.panel]||{}; var pTot=Object.values(pT).reduce(function(a,b){return a+b;},0);
  if(pTot>0) for(var n in pT) push(n,(pT[n]/pTot)*100,'PANEL');
  var aT=this.m.ankTrans[L.ank]||{}; var aTot=Object.values(aT).reduce(function(a,b){return a+b;},0);
  if(aTot>0) for(var n in aT) for(var i=0;i<(A2P[parseInt(n,10)]||[]).length;i++) push((A2P[parseInt(n,10)]||[])[i],(aT[n]/aTot)*50,'ANK');
  var fT=this.m.famTrans[L.fam]||{}; var fTot=Object.values(fT).reduce(function(a,b){return a+b;},0);
  if(fTot>0) for(var n in fT) for(var i=0;i<(CONFIG.panelFamilies[n]||[]).length;i++) push((CONFIG.panelFamilies[n]||[])[i],(fT[n]/fTot)*30,'FAMILY');
  if(this.m.recent.length>=2){ var l=this.m.recent.slice(-2).map(function(r){return r.panel;}); var c2=this.m.chain2[l.join('|')]||{}; var tot=Object.values(c2).reduce(function(a,b){return a+b;},0); if(tot>0) for(var n in c2) push(n,(c2[n]/tot)*150,'CHAIN2'); }
  if(this.m.recent.length>=3){ var l=this.m.recent.slice(-3).map(function(r){return r.panel;}); var c3=this.m.chain3[l.join('|')]||{}; var tot=Object.values(c3).reduce(function(a,b){return a+b;},0); if(tot>0) for(var n in c3) push(n,(c3[n]/tot)*200,'CHAIN3'); }
  var d=dow(targetDate); if(d>=0&&this.m.dowP[d].length>0){ var f={}; for(var i=0;i<this.m.dowP[d].length;i++){var p=this.m.dowP[d][i]; f[p]=(f[p]||0)+1;} var tot=Object.values(f).reduce(function(a,b){return a+b;},0); for(var p in f) push(p,(f[p]/tot)*60,'DOW'); }
  var byP={}; for(var i=0;i<sig.length;i++){ var s=sig[i]; if(!byP[s.panel])byP[s.panel]={panel:s.panel,score:0,srcs:{}}; byP[s.panel].score+=s.score; byP[s.panel].srcs[s.src]=1; }
  var arr=Object.values(byP).sort(function(a,b){return b.score-a.score;});
  var top=arr[0]?arr[0].panel:null;
  var predAnk = top ? ank(top) : null;
  return {
    panel: top||'---',
    alternates: arr.slice(1,4).map(function(a){return a.panel;}),
    openAnk: predAnk,
    sources: arr[0]?Object.keys(arr[0].srcs):[]
  };
};

function activeDOWs(history){
  var c=[0,0,0,0,0,0,0];
  for(var i=0;i<history.length;i++) c[dow(history[i].date)]++;
  var total=c.reduce(function(a,b){return a+b;},0);
  var avg=total/6;
  var out=[];
  for(var d=0;d<7;d++) if(c[d]>avg*0.1) out.push(d);
  return out;
}

function run(){
  console.log('Loading data...');
  var byM = loadAll();
  var allMax = Math.max.apply(null, Object.values(byM).map(function(h){return ms(h[h.length-1].date);}));
  var startMs = allMax - 30*86400000;
  var allPredictions = [];

  for(var mi=0; mi<MKTS.length; mi++){
    var market = MKTS[mi];
    if(!byM[market]) continue;
    var history = byM[market];
    var actDOWs = activeDOWs(history);
    var testStart = -1;
    for(var i=0;i<history.length;i++){ if(ms(history[i].date)>=startMs){testStart=i;break;} }
    if(testStart < 100) continue;

    var brain = new Brain();
    for(var i=0;i<testStart;i++) brain.add(history[i]);

    for(var T=testStart; T<history.length; T++){
      var rec = history[T];
      var d = dow(rec.date);
      if(actDOWs.indexOf(d) === -1){ brain.add(rec); continue; }

      var pred = brain.predict(rec.date);
      if(pred && pred.panel !== '---'){
        var actualPanel = sp(rec.open);
        var actualJodi = (rec.jodi && rec.jodi !== '--') ? rec.jodi : '--';
        var actualClose = (rec.close && ok(rec.close)) ? sp(rec.close) : '---';
        allPredictions.push({
          date: rec.date,
          dow: DOWS[d],
          market: market,
          predictedPanel: pred.panel,
          alternates: pred.alternates,
          predictedAnk: pred.openAnk,
          actualPanel: actualPanel || '---',
          actualAnk: ank(actualPanel),
          actualJodi: actualJodi,
          actualClosePanel: actualClose,
          hitPanel: pred.panel === actualPanel,
          hitAlternate: pred.alternates.indexOf(actualPanel) !== -1
        });
      }
      brain.add(rec);
    }
  }

  // Group by date
  var byDate = {};
  for(var i=0;i<allPredictions.length;i++){
    var p = allPredictions[i];
    if(!byDate[p.date]) byDate[p.date] = [];
    byDate[p.date].push(p);
  }
  var dates = Object.keys(byDate).sort(function(a,b){return ms(b)-ms(a);});

  // Build text
  var lines = [];
  lines.push('='.repeat(100));
  lines.push('1-MONTH PREDICTIONS + ACTUAL RESULTS');
  lines.push('Generated: ' + new Date().toLocaleString('en-GB'));
  lines.push('Window: ' + new Date(startMs).toLocaleDateString('en-GB') + ' -> ' + new Date(allMax).toLocaleDateString('en-GB'));
  lines.push('Total predictions: ' + allPredictions.length);
  lines.push('='.repeat(100));

  for(var di=0;di<dates.length;di++){
    var date = dates[di];
    var preds = byDate[date];
    lines.push('');
    lines.push('DATE: ' + date + ' (' + preds[0].dow + ')');
    lines.push('-'.repeat(100));
    var dateHits = 0;
    for(var pi=0;pi<preds.length;pi++){
      var p = preds[pi];
      var mark = p.hitPanel ? 'EXACT' : (p.hitAlternate ? 'ALT' : 'MISS');
      if(p.hitPanel) dateHits++;
      lines.push(p.market.padEnd(15) + ' | Pred: ' + p.predictedPanel + ' | Alt: ' + p.alternates.join(',') + ' | P.Ank: ' + p.predictedAnk + ' | ACT: ' + p.actualPanel + ' | A.Ank: ' + p.actualAnk + ' | A.Jodi: ' + p.actualJodi + ' | ' + mark);
    }
    lines.push('Day summary: ' + dateHits + '/' + preds.length + ' exact hits');
  }

  // Market summary
  lines.push('');
  lines.push('='.repeat(100));
  lines.push('SUMMARY BY MARKET');
  lines.push('='.repeat(100));
  var byMarket = {};
  for(var i=0;i<allPredictions.length;i++){
    var p = allPredictions[i];
    if(!byMarket[p.market]) byMarket[p.market] = { total: 0, panel: 0, alt: 0 };
    byMarket[p.market].total++;
    if(p.hitPanel) byMarket[p.market].panel++;
    if(p.hitAlternate) byMarket[p.market].alt++;
  }
  for(var m in byMarket){
    var s = byMarket[m];
    var pct = (s.panel/s.total*100).toFixed(2);
    var altPct = (s.alt/s.total*100).toFixed(2);
    lines.push(m.padEnd(18) + ': ' + s.total + ' preds | Exact: ' + s.panel + ' (' + pct + '%) | Alt: ' + s.alt + ' (' + altPct + '%)');
  }
  lines.push('='.repeat(100));

  var text = lines.join('\n');

  var outDir = path.join(__dirname, 'output');
  if(!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
  var fileName = 'predictions-actual-' + new Date().toISOString().slice(0,10) + '.txt';
  var filePath = path.join(outDir, fileName);
  fs.writeFileSync(filePath, text);

  fs.writeFileSync(path.join(outDir, 'predictions-actual.json'), JSON.stringify({
    generatedAt: new Date().toISOString(),
    window: { start: new Date(startMs).toLocaleDateString('en-GB'), end: new Date(allMax).toLocaleDateString('en-GB') },
    totalPredictions: allPredictions.length,
    predictions: allPredictions
  }, null, 2));

  console.log('');
  console.log(text);
  console.log('');
  console.log('FILE SAVED: ' + filePath);
  console.log('JSON SAVED: ' + path.join(outDir, 'predictions-actual.json'));
  console.log('Total predictions: ' + allPredictions.length);
}

run();
