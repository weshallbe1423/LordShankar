const fs=require('fs');
const path='lord-shiva-v25.2-complete.js';
let c=fs.readFileSync(path,'utf8');
const old="if(li.field==='openPanel'&&li.targetValue&&!pv.LINE_PANEL)pv.LINE_PANEL=li.targetValue;else if(li.field==='openAnk'&&li.targetValue!==undefined&&!pv.LINE_ANK)for(const p of(A2P[li.targetValue]||[])){pv.LINE_ANK=p;break};else if(li.field==='family'&&li.targetValue&&!pv.LINE_FAM)for(const p of(CFG.panelFamilies[li.targetValue]||[])){pv.LINE_FAM=p;break}";
const neu="if(li.field==='openPanel'&&li.targetValue&&!pv.LINE_PANEL){pv.LINE_PANEL=li.targetValue}else if(li.field==='openAnk'&&li.targetValue!==undefined&&!pv.LINE_ANK){for(const p of(A2P[li.targetValue]||[])){pv.LINE_ANK=p;break}}else if(li.field==='family'&&li.targetValue&&!pv.LINE_FAM){for(const p of(CFG.panelFamilies[li.targetValue]||[])){pv.LINE_FAM=p;break}}";
if(!c.includes(old)){console.error('Pattern not found — aborting');process.exit(1);}
c=c.replace(old,neu);
fs.writeFileSync(path,c);
console.log('PATCHED OK');
