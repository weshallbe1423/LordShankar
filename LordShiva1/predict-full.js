const fs=require('fs'),path=require('path'),cheerio=require('cheerio');
const C=JSON.parse(fs.readFileSync('config.json','utf8').replace(/^\uFEFF/,''));
const P2F={};for(const[f,l]of Object.entries(C.panelFamilies))for(const p of l)P2F[p]=f;
const A2P={};for(const[a,l]of Object.entries(C.ankTable))A2P[+a]=l.slice();
const MKTS=['SRIDEVI','TIME BAZAR','PUNA BAZAR','MUMBAI MORNING','RAJDHANI DAY','MILAN DAY','KALYAN','SRIDEVI NIGHT','MILAN NIGHT','RAJDHANI NIGHT','MAIN BAZAR'];
const DOWS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const sp=p=>{if(!p||!/^\d{3}$/.test(String(p)))return null;return String(p).split('').map(d=>+d).sort((a,b)=>a-b).join('');};
const ok=p=>sp(p)!==null&&P2F[sp(p)]!==undefined;
const ank=p=>{const s=sp(p);return s?(+s[0]+ +s[1]+ +s[2])%10:null;};
const fam=p=>{const s=sp(p);return s?(P2F[s]||null):null;};
const cut=p=>{const s=sp(p);if(!s)return null;return[...s].map(d=>(+d+5)%10).join('');};
const fwd=p=>!p?null:[...p].map(d=>(+d+1)%10).join('');
const bwd=p=>!p?null:[...p].map(d=>(+d+9)%10).join('');
const ms=d=>{const[a,b,c]=d.split('/').map(x=>+x);return new Date(c,b-1,a).getTime();};
const dow=d=>{const[a,b,c]=d.split('/').map(x=>+x);return new Date(c,b-1,a).getDay();};
const addD=(ds,n)=>{const[d,m,y]=ds.split('/').map(x=>+x);const dt=new Date(y,m-1,d+n);return String(dt.getDate()).padStart(2,'0')+'/'+String(dt.getMonth()+1).padStart(2,'0')+'/'+dt.getFullYear();};
const nd=s=>{s=String(s).trim().replace(/\s+/g,'');const m=s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);if(!m)return null;let[,d,mo,y]=m;if(y.length===2)y=(+y>50?'19':'20')+y;return d.padStart(2,'0')+'/'+mo.padStart(2,'0')+'/'+y;};
const rg=t=>{let s=String(t).trim().replace(/\s+/g,' ').replace(/\s*[Tt][Oo]\s*/g,' to ');const p=s.split(' to ');if(p.length!==2)return null;const a=nd(p[0]),b=nd(p[1]);return a&&b?{s:a,e:b}:null;};

function parseFile(fp){
  const $=cheerio.load(fs.readFileSync(fp,'utf8'));
  const h1=$('h1').first().text().trim();
  const mk=h1?h1.replace(/\s*PANEL\s*CHART\s*/i,'').trim().toUpperCase():'UNK';
  const tbl=$('table').first();if(!tbl.length)return{mk,recs:[]};
  const rows=tbl.find('tr').toArray();let hi=-1;
  for(let i=0;i<Math.min(5,rows.length);i++){const c=$(rows[i]).find('td,th').map((_,x)=>$(x).text().trim()).get();if(c[0]&&c[0].toLowerCase()==='date'){hi=i;break;}}
  if(hi<0)return{mk,recs:[]};
  const recs=[];
  for(let i=hi+1;i<rows.length;i++){
    const c=$(rows[i]).find('td').map((_,x)=>$(x).text().trim()).get();
    if(c.length<4)continue;
    const w=rg(c[0]);if(!w)continue;
    const days=Math.floor((c.length-1)/3);
    for(let d=0;d<days;d++){
      const o=c[1+d*3].replace(/\s/g,'');
      const j=c[2+d*3].replace(/\s/g,'');
      const cl=c[3+d*3].replace(/\s/g,'');
      if(!/^\d{3}$/.test(o))continue;
      recs.push({date:addD(w.s,d),market:mk,open:o,jodi:/^\d{2}$/.test(j)?j:'--',close:/^\d{3}$/.test(cl)?cl:'---'});
    }
  }
  return{mk,recs};
}
function loadAll(){
  const f='./historical-html';
  const files=fs.readdirSync(f).filter(x=>x.endsWith('.html'));
  const all=[];
  for(const x of files){const r=parseFile(path.join(f,x));all.push(...r.recs);}
  const seen=new Set();const byM={};
  for(const r of all){const k=r.market+'|'+r.date;if(seen.has(k))continue;seen.add(k);if(!byM[r.market])byM[r.market]=[];byM[r.market].push(r);}
  for(const m of Object.keys(byM))byM[m].sort((a,b)=>ms(a.date)-ms(b.date));
  return byM;
}

class Brain{
  constructor(m){
    this.m={pt:{},at:{},ft:{},c2:{},c3:{},dow:[[],[],[],[],[],[],[]],freq:{},recent:[],last:null};
  }
  upd(obj,k,v){if(k===null||k===undefined||v===null||v===undefined)return;if(!obj[k])obj[k]={};obj[k][v]=(obj[k][v]||0)+1;}
  add(rec){
    const p=sp(rec.open);if(!p||!ok(p))return;
    const a=ank(p),f=fam(p),j=rec.jodi!=='--'?rec.jodi:null;
    if(this.m.last){
      this.upd(this.m.pt,this.m.last.p,p);
      this.upd(this.m.at,this.m.last.a,a);
      if(this.m.last.f&&f)this.upd(this.m.ft,this.m.last.f,f);
      if(this.m.recent.length>=2){const l=this.m.recent.slice(-2).map(r=>r.p);this.upd(this.m.c2,l.join('|'),p);}
      if(this.m.recent.length>=3){const l=this.m.recent.slice(-3).map(r=>r.p);this.upd(this.m.c3,l.join('|'),p);}
    }
    const d=dow(rec.date);if(d>=0)this.m.dow[d].push(p);
    this.m.freq[p]=(this.m.freq[p]||0)+1;
    this.m.recent.push({p,date:rec.date,j});
    if(this.m.recent.length>500)this.m.recent.shift();
    this.m.last={p,a,f,j,date:rec.date};
  }
  predict(targetDate,lineSigs){
    if(!this.m.last)return null;
    const sig=[];const push=(p,s,src)=>{const x=sp(p);if(!x||!ok(x))return;sig.push({p:x,s,src});};
    const L=this.m.last;
    const pT=this.m.pt[L.p]||{};const pTt=Object.values(pT).reduce((a,b)=>a+b,0);
    if(pTt>0)for(const[n,c]of Object.entries(pT))push(n,(c/pTt)*100,'PT');
    const aT=this.m.at[L.a]||{};const aTt=Object.values(aT).reduce((a,b)=>a+b,0);
    if(aTt>0)for(const[n,c]of Object.entries(aT))for(const p of(A2P[+n]||[]))push(p,(c/aTt)*50,'AT');
    const fT=this.m.ft[L.f]||{};const fTt=Object.values(fT).reduce((a,b)=>a+b,0);
    if(fTt>0)for(const[n,c]of Object.entries(fT))for(const p of(C.panelFamilies[n]||[]))push(p,(c/fTt)*30,'FT');
    if(this.m.recent.length>=2){const l=this.m.recent.slice(-2).map(r=>r.p);const c2=this.m.c2[l.join('|')]||{};const t=Object.values(c2).reduce((a,b)=>a+b,0);if(t>0)for(const[n,c]of Object.entries(c2))push(n,(c/t)*150,'C2');}
    if(this.m.recent.length>=3){const l=this.m.recent.slice(-3).map(r=>r.p);const c3=this.m.c3[l.join('|')]||{};const t=Object.values(c3).reduce((a,b)=>a+b,0);if(t>0)for(const[n,c]of Object.entries(c3))push(n,(c/t)*200,'C3');}
    const d=dow(targetDate);if(d>=0&&this.m.dow[d].length>0){const f={};for(const p of this.m.dow[d])f[p]=(f[p]||0)+1;const t=Object.values(f).reduce((a,b)=>a+b,0);for(const[p,c]of Object.entries(f))push(p,(c/t)*60,'DOW');}
    if(lineSigs)for(const ls of lineSigs){if(ls.field==='openPanel'&&ls.t)push(ls.t,150,'LINE');if(ls.field==='openAnk'&&ls.t!==undefined)for(const p of(A2P[ls.t]||[]))push(p,60,'LINE_A');if(ls.field==='family'&&ls.t)for(const p of(C.panelFamilies[ls.t]||[]))push(p,40,'LINE_F');}
    const byP=new Map();for(const s of sig){if(!byP.has(s.p))byP.set(s.p,{panel:s.p,score:0,srcs:new Set()});const e=byP.get(s.p);e.score+=s.s;e.srcs.add(s.src);}
    const arr=[...byP.values()].sort((a,b)=>b.score-a.score);
    const top=arr[0]?.panel;
    return{panel:top||'---',alternates:arr.slice(1,4).map(a=>a.panel),openAnk:top?ank(top):null,sources:arr[0]?[...arr[0].srcs]:[],score:arr[0]?.score||0};
  }
}

class LineEngine{
  constructor(){this.lines=[];}
  build(hist){
    const feats=hist.map(r=>{const p=sp(r.open);if(!p)return null;return{p,a:ank(p),f:fam(p),date:r.date};}).filter(x=>x);
    const tf={CUT:cut,FWD_1:fwd,BWD_1:bwd,SORTED:v=>[...v].sort().join('')};
    for(const gap of[3,5,7,14,21]){
      for(let i=0;i+gap<feats.length;i++){
        const a=feats[i],b=feats[i+gap];
        if(a.p===b.p)this.lines.push({type:'SP',gap,src:a.p,t:b.p,field:'openPanel'});
        if(a.a===b.a)this.lines.push({type:'SA',gap,src:a.a,t:b.a,field:'openAnk'});
        if(a.f&&a.f===b.f)this.lines.push({type:'SF',gap,src:a.f,t:b.f,field:'family'});
        for(const[tn,fn]of Object.entries(tf))if(fn(a.p)===b.p)this.lines.push({type:'J_'+tn,gap,src:a.p,t:b.p,transform:tn,field:'openPanel'});
      }
    }
  }
  predict(hist){
    if(hist.length<2)return[];
    const last=hist[hist.length-1];const lp=sp(last.open);if(!lp)return[];
    const la=ank(lp),lf=fam(lp);
    const tf={CUT:cut,FWD_1:fwd,BWD_1:bwd,SORTED:v=>[...v].sort().join('')};
    const out=[];
    for(const l of this.lines){
      let hit=false;
      if(l.type==='SP'&&l.src===lp)hit=true;
      else if(l.type==='SA'&&l.src===la)hit=true;
      else if(l.type==='SF'&&l.src===lf)hit=true;
      else if(l.type.startsWith('J_')){const fn=tf[l.transform];if(fn&&l.t===fn(lp))hit=true;}
      if(hit)out.push(l);
    }
    return out;
  }
}

function run(){
  const byM=loadAll();
  let allMax=0;
  for(const h of Object.values(byM)){const m=ms(h[h.length-1].date);if(m>allMax)allMax=m;}
  const startMs=allMax-30*86400000;
  const lines=[];
  lines.push('='.repeat(110));
  lines.push('1-MONTH PREDICTIONS + ACTUAL - '+new Date().toLocaleString('en-GB'));
  lines.push('Window: '+new Date(startMs).toLocaleDateString('en-GB')+' → '+new Date(allMax).toLocaleDateString('en-GB'));
  lines.push('Engine: FULL v16.1 brain logic (panelTrans+ankTrans+famTrans+chain2+chain3+DOW+Lines)');
  lines.push('='.repeat(110));

  let totalPred=0,totalHits=0,totalAlt=0;

  for(const market of MKTS){
    if(!byM[market])continue;
    const h=byM[market];
    const ti=h.findIndex(r=>ms(r.date)>=startMs);
    if(ti<100)continue;
    const di=[0,0,0,0,0,0,0];for(const r of h)di[dow(r.date)]++;
    const tot=di.reduce((a,b)=>a+b,0);const avg=tot/6;
    const active=di.map((c,i)=>c>avg*0.1?i:-1).filter(i=>i>=0);

    const brain=new Brain(market);
    for(let i=0;i<ti;i++)brain.add(h[i]);
    const le=new LineEngine();le.build(h.slice(0,ti));

    lines.push('');
    lines.push('█'.repeat(110));
    lines.push('MARKET: '+market+' | DOWs: '+active.map(d=>DOWS[d]).join(','));
    lines.push('█'.repeat(110));
    lines.push('Date       | DOW | Pred | Alt         | Score | Sources         | Act Panel | Act Ank | Result');
    lines.push('-'.repeat(110));

    let mktHits=0,mktTotal=0,mktAlt=0;
    for(let T=ti;T<h.length;T++){
      const r=h[T];const d=dow(r.date);
      if(!active.includes(d)){brain.add(r);continue;}
      const lineSigs=le.predict(h.slice(0,T));
      const pred=brain.predict(r.date,lineSigs);
      if(pred&&pred.panel!=='---'){
        const actual=sp(r.open);
        const aAnk=ank(actual);
        const hit=pred.panel===actual;
        const altHit=pred.alternates.includes(actual);
        if(hit)mktHits++;
        if(altHit)mktAlt++;
        mktTotal++;
        const mark=hit?'✅ HIT':(altHit?'🟡 ALT':'❌');
        lines.push(
          r.date.padEnd(10)+' | '+DOWS[d].padEnd(3)+' | '+pred.panel.padEnd(4)+' | '+
          pred.alternates.join(',').padEnd(11)+' | '+String(pred.score.toFixed(0)).padEnd(5)+' | '+
          (pred.sources.join(',').slice(0,15)).padEnd(15)+' | '+actual.padEnd(9)+' | '+
          String(aAnk).padEnd(7)+' | '+mark
        );
      }
      brain.add(r);
    }
    lines.push('-'.repeat(110));
    lines.push('Subtotal: '+mktHits+'/'+mktTotal+' exact ('+(mktTotal>0?(mktHits/mktTotal*100).toFixed(1):0)+'%) | Alt hits: '+mktAlt);
    totalPred+=mktTotal;totalHits+=mktHits;totalAlt+=mktAlt;
  }

  lines.push('');
  lines.push('='.repeat(110));
  lines.push('OVERALL: '+totalHits+'/'+totalPred+' exact = '+(totalPred>0?(totalHits/totalPred*100).toFixed(2):0)+'% | Alt hits: '+totalAlt);
  lines.push('='.repeat(110));

  const txt=lines.join('\n');
  if(!fs.existsSync('./output'))fs.mkdirSync('./output',{recursive:true});
  const outFile='./output/predictions-full-'+new Date().toISOString().slice(0,10)+'.txt';
  fs.writeFileSync(outFile,txt);
  console.log(txt);
  console.log('\n📄 Saved: '+outFile);
}
run();
