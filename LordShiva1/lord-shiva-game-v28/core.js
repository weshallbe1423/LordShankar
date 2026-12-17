const fs=require('fs'),path=require('path'),cheerio=require('cheerio');
const ROOT=__dirname,PARENT=path.dirname(ROOT);
const CFG=JSON.parse(fs.readFileSync(path.join(PARENT,'config.json'),'utf8').replace(/^\uFEFF/,''));
const HTML_DIR=path.join(PARENT,'historical-html');
const OUT_DIR=path.join(ROOT,'output-v28');
if(!fs.existsSync(OUT_DIR))fs.mkdirSync(OUT_DIR,{recursive:true});
const BRAIN_FILE=path.join(ROOT,'brain-v28.json');
const P2F={};for(const[f,l]of Object.entries(CFG.panelFamilies))for(const p of l)P2F[p]=f;
const J2F={};for(const[f,l]of Object.entries(CFG.jodiFamilies))for(const j of l)J2F[j]=f;
const A2P={};for(const[a,l]of Object.entries(CFG.ankTable))A2P[parseInt(a,10)]=l.slice();
const ALL=Object.keys(P2F).sort();
const MKTS=['SRIDEVI','TIME BAZAR','MUMBAI MORNING','RAJDHANI DAY','MILAN DAY','KALYAN','SRIDEVI NIGHT','MILAN NIGHT','RAJDHANI NIGHT','MAIN BAZAR'];
const BOOT=100;
const DW=CFG.defaultWeights,JTC=CFG.jumpTestConfig;
const METRICS=['openPanel','closePanel','openAnk','closeAnk','jodi','openCP','closeCP'];
const SIGS=['PANEL','ANK','FAMILY','CHAIN2','CHAIN3','DOW','ROT','CUT','CP','JODI','RECENT','AFTER_SANGAM','AFTER_HALF','FREQ_PANEL','FREQ_ANK','FREQ_JODI','FREQ_FAM','POS_CHANGE','BACKWARD','FORWARD_LOG','BERIJ','FARAK','MULTI_DAY','IMAGINE','LINE_PANEL','LINE_ANK','LINE_FAM'];
const PAYOUT={panel:140,jodi:90,ank:9,family:5,cp:3};
const LINETYPES=['SLIDING_PANEL','SLIDING_ANK','SLIDING_FAMILY','SLIDING_JODI','ONE_DROP','JUMP','CALENDAR_GAP'];
const CUT_NUMBER={0:'5',1:'6',2:'7',3:'8',4:'9',5:'0',6:'1',7:'2',8:'3',9:'4'};
const FULL_RED=CFG.jodiFamilies.FULL_RED.slice();
const HALF_RED=CFG.jodiFamilies.HALF_RED.slice();
const PURE_SP_FAMILY={
'FAMILY 1/6':['678','137','236','128','123','268','178','367'],
'FAMILY 2/7':['345','390','480','589','890','458','359','340'],
'FAMILY 3/8':['120','157','256','670','567','260','170','125'],
'FAMILY 4/9':['789','239','248','347','234','478','379','289'],
'FAMILY 5/0':['456','140','159','690','190','569','460','145']
};
const PURE_DP_FAMILY={
'FAMILY 1/6':['146','119','669','169','466','114'],
'FAMILY 2/7':['138','336','688','368','188','133'],
'FAMILY 3/8':['238','337','788','378','288','233'],
'FAMILY 4/9':['149','446','699','469','199','144'],
'FAMILY 5/0':['168','113','366','136','668','118']
};
const TP_FAMILY={
'FAMILY 1/6':['227','777','277','222'],
'FAMILY 2/7':['499','444','449','999'],
'FAMILY 3/8':['166','111','116','666'],
'FAMILY 4/9':['338','888','388','333'],
'FAMILY 5/0':['500','555','550','000']
};
const C={
sp(p){if(!p||!/^\d{3}$/.test(String(p)))return null;return String(p).split('').map(d=>+d).sort((a,b)=>a-b).join('')},
ok(p){const s=this.sp(p);return s!==null&&P2F[s]!==undefined},
ank(p){const s=this.sp(p);if(!s)return null;return(+s[0]+ +s[1]+ +s[2])%10},
fam(p){const s=this.sp(p);return s?(P2F[s]||null):null},
jfam(j){return(!j||j.length!==2)?null:(J2F[j]||null)},
berij(j){return(!j||j.length!==2)?null:(+j[0]+ +j[1])%10},
cp(p){const s=this.sp(p);if(!s)return[];return[...new Set([s.slice(0,2),s.slice(1),s[0]+s[2]])]},
cut(p){const s=this.sp(p);if(!s)return null;return[...s].map(d=>(+d+5)%10).join('')},
rot(a,b){const sa=String(a),sb=String(b);if(sa===sb)return'SAME';if([...sa].map(d=>(+d+1)%10).join('')===sb)return'FWD_1';if([...sa].map(d=>(+d+9)%10).join('')===sb)return'BWD_1';if([...sa].map(d=>(+d+5)%10).join('')===sb)return'CUT';return'DIFF'},
dow(ds){const[d,m,y]=ds.split('/').map(x=>+x);return new Date(y,m-1,d).getDay()},
add(ds,n){const[d,m,y]=ds.split('/').map(x=>+x);const dt=new Date(y,m-1,d+n);return String(dt.getDate()).padStart(2,'0')+'/'+String(dt.getMonth()+1).padStart(2,'0')+'/'+dt.getFullYear()},
ms(ds){const[d,m,y]=ds.split('/').map(x=>+x);return new Date(y,m-1,d).getTime()},
tr(){return{CUT:v=>[...v].map(d=>(+d+5)%10).join(''),FWD_1:v=>[...v].map(d=>(+d+1)%10).join(''),BWD_1:v=>[...v].map(d=>(+d+9)%10).join(''),ROT_L:v=>v.slice(1)+v[0],ROT_R:v=>v.slice(-1)+v.slice(0,-1),SWAP_12:v=>v[1]+v[0]+v[2],SWAP_23:v=>v[0]+v[2]+v[1],SWAP_13:v=>v[2]+v[1]+v[0],FWD_2:v=>[...v].map(d=>(+d+2)%10).join(''),BWD_2:v=>[...v].map(d=>(+d+8)%10).join('')}}
};
function digitRank(digit){
const d=String(digit).trim();
if(!/^\d$/.test(d))return null;
return d==='0'?10:Number(d);
}
function getCutNumber(digit){
const d=String(digit).trim();
return /^\d$/.test(d)?CUT_NUMBER[d]:null;
}
function getAnk(panel){return C.ank(panel)}
function getJodi(openPanel,closePanel){
const openAnk=getAnk(openPanel),closeAnk=getAnk(closePanel);
return openAnk===null||closeAnk===null?null:String(openAnk)+closeAnk;
}
function getPanelType(panel){
const p=String(panel).trim();
if(!/^\d{3}$/.test(p))return null;
const unique=new Set(p).size;
return unique===3?'SP':(unique===2?'DP':'TP');
}
function getCyclePatti(panel){
const p=String(panel).trim();
if(!/^\d{3}$/.test(p))return[];
return[...new Set([p.slice(0,2),p[0]+p[2],p.slice(1)])];
}
function getPanelFamily(panel){
const p=String(panel).trim();
if(!/^\d{3}$/.test(p))return null;
const family=P2F[p]||P2F[C.sp(p)];
return family?family+' Family':null;
}
function getPureFamily(panel){
const p=C.sp(panel);
if(!p)return null;
for(const[family,panels]of Object.entries(PURE_SP_FAMILY))if(panels.includes(p))return{type:'PURE_SP_FAMILY',family};
for(const[family,panels]of Object.entries(PURE_DP_FAMILY))if(panels.includes(p))return{type:'PURE_DP_FAMILY',family};
for(const[family,panels]of Object.entries(TP_FAMILY))if(panels.includes(p))return{type:'TP_FAMILY',family};
return null;
}
function getJodiDetails(jodi){
const j=String(jodi).trim();
if(!/^\d{2}$/.test(j))return null;
const redType=FULL_RED.includes(j)?'FULL_RED':(HALF_RED.includes(j)?'HALF_RED':null);
const family=C.jfam(j);
return{jodi:j,jodiFamily:family?family+' FAMILY':null,isRedJodi:redType!==null,redType};
}
function parseResult(resultStr){
const match=String(resultStr).trim().match(/^(\d{3})-(\d{2})-(\d{3})$/);
if(!match)return null;
const[,openPanel,jodi,closePanel]=match;
const openAnk=getAnk(openPanel),closeAnk=getAnk(closePanel),jodiInfo=getJodiDetails(jodi);
if(openAnk===null||closeAnk===null||!jodiInfo||!getPanelFamily(openPanel)||!getPanelFamily(closePanel))return null;
const openResult={panel:openPanel,ank:openAnk,panelType:getPanelType(openPanel),cyclePatti:getCyclePatti(openPanel),panelFamily:getPanelFamily(openPanel),pureFamily:getPureFamily(openPanel)};
const closeResult={panel:closePanel,ank:closeAnk,panelType:getPanelType(closePanel),cyclePatti:getCyclePatti(closePanel),panelFamily:getPanelFamily(closePanel),pureFamily:getPureFamily(closePanel)};
return{openResult,jodiInfo:{...jodiInfo,computedJodi:String(openAnk)+closeAnk},closeResult};
}
class LE{
constructor(){this.lines=[];this.pc={};this.bySource={};this.byKey={};this.gaps=new Set()}
pk(l){return l.type+'|g'+l.gap+'|'+l.source+'|'+l.targetValue}
al(l){
this.lines.push(l);
const k=this.pk(l);this.pc[k]=(this.pc[k]||0)+1;
const sourceKey=l.type+'|g'+l.gap+'|'+l.source;
if(!this.bySource[sourceKey])this.bySource[sourceKey]=[];
this.bySource[sourceKey].push(l);
if(!this.byKey[k])this.byKey[k]=[];
this.byKey[k].push(C.ms(l.tgtDate));
this.gaps.add(l.gap);
}
build(h){
this.lines=[];this.pc={};this.bySource={};this.byKey={};this.gaps=new Set();
const f=h.map(r=>{const p=C.sp(r.openPanel);if(!p)return null;const c=r.closePanel&&C.ok(r.closePanel)?C.sp(r.closePanel):null;return{p,c,ank:C.ank(p),fam:C.fam(p),jodi:r.jodi,date:r.date}}).filter(x=>x);
const T=C.tr();
for(const gap of[1,2,3,5,7,14,21])for(let i=0;i+gap<f.length;i++){
const a=f[i],b=f[i+gap];
if(a.p===b.p)this.al({type:'SLIDING_PANEL',gap,source:a.p,targetValue:b.p,field:'openPanel',srcDate:a.date,tgtDate:b.date});
if(a.ank===b.ank)this.al({type:'SLIDING_ANK',gap,source:a.ank,targetValue:b.ank,field:'openAnk',srcDate:a.date,tgtDate:b.date});
if(a.fam&&a.fam===b.fam)this.al({type:'SLIDING_FAMILY',gap,source:a.fam,targetValue:b.fam,field:'family',srcDate:a.date,tgtDate:b.date});
if(a.jodi&&a.jodi===b.jodi&&a.jodi!=='--')this.al({type:'SLIDING_JODI',gap,source:a.jodi,targetValue:b.jodi,field:'jodi',srcDate:a.date,tgtDate:b.date});
for(const[tn,tf]of Object.entries(T)){const tr=tf(a.p);if(tr===b.p)this.al({type:'JUMP_'+tn,gap,source:a.p,targetValue:b.p,transform:tn,field:'openPanel',srcDate:a.date,tgtDate:b.date})}
}
for(let i=0;i+1<f.length;i++){const a=f[i],b=f[i+1];if([...a.p].filter((d,k)=>d!==b.p[k]).length===1)this.al({type:'ONE_DROP',gap:1,source:a.p,targetValue:b.p,field:'openPanel',srcDate:a.date,tgtDate:b.date})}
const firstByDate=new Map();
for(const row of f)if(!firstByDate.has(row.date))firstByDate.set(row.date,row);
for(const gd of[3,5,7,14,21])for(const row of f){
const target=firstByDate.get(C.add(row.date,gd));
if(target&&row.p===target.p)this.al({type:'CALENDAR_GAP',gap:gd,source:row.p,targetValue:target.p,field:'openPanel',srcDate:row.date,tgtDate:target.date});
}
for(const dates of Object.values(this.byKey))dates.sort((a,b)=>a-b);
return this;
}
predict(h,gapFilter=1){
if(h.length<2)return[];
const last=h[h.length-1],lp=C.sp(last.openPanel);if(!lp)return[];
const cutoff=C.ms(last.date),la=C.ank(lp),lf=C.fam(lp),T=C.tr(),out=[],candidates=new Set();
const gaps=gapFilter===null?this.gaps:[gapFilter];
const add=(type,source)=>{for(const gap of gaps){const lines=this.bySource[type+'|g'+gap+'|'+source]||[];for(const line of lines)candidates.add(line)}};
add('SLIDING_PANEL',lp);add('ONE_DROP',lp);add('CALENDAR_GAP',lp);
add('SLIDING_ANK',la);add('SLIDING_FAMILY',lf);add('SLIDING_JODI',last.jodi);
for(const tn of Object.keys(T))add('JUMP_'+tn,lp);
for(const l of candidates){
const targetMs=C.ms(l.tgtDate);
if(!Number.isFinite(targetMs)||targetMs>cutoff)continue;
let trig=false;
if(l.type==='SLIDING_PANEL'||l.type==='ONE_DROP'||l.type==='CALENDAR_GAP'){if(l.source===lp)trig=true}
else if(l.type==='SLIDING_ANK'&&l.source===la)trig=true;
else if(l.type==='SLIDING_FAMILY'&&l.source===lf)trig=true;
else if(l.type==='SLIDING_JODI'&&l.source===last.jodi)trig=true;
else if(l.type.startsWith('JUMP_')&&l.transform){const tf=T[l.transform];if(tf&&l.source===lp&&l.targetValue===tf(lp))trig=true}
if(!trig)continue;
const dates=this.byKey[this.pk(l)]||[];
let lo=0,hi=dates.length;
while(lo<hi){const mid=(lo+hi)>>1;if(dates[mid]<=cutoff)lo=mid+1;else hi=mid}
if(lo)out.push({...l,confidence:Math.min(lo/10,1)});
}
return out;
}
}
class PatternLib{
constructor(data){this.pat=data||{}}
key(sig,metric,val){return sig+'|'+metric+'|'+val}
rec(sig,metric,val,hit){if(val==null||val==='---'||val==='--'||val==='—')return;const k=this.key(sig,metric,val);if(!this.pat[k])this.pat[k]={h:0,t:0};this.pat[k].t++;if(hit)this.pat[k].h++}
lift(sig,metric,val){if(val==null||val==='---'||val==='--'||val==='—')return 1;const k=this.key(sig,metric,val);const p=this.pat[k];if(!p||p.t<15)return 1;return Math.max(0.3,Math.min(3,(p.h/p.t)*10))}
toJSON(){return this.pat}
}
class Profit{
constructor(data){this.bets=data||{panel:{t:0,w:0,n:0},jodi:{t:0,w:0,n:0},ank:{t:0,w:0,n:0},family:{t:0,w:0,n:0},cp:{t:0,w:0,n:0}}}
bet(type,hit){const b=this.bets[type];if(!b)return;b.t++;if(hit){b.w++;b.n+=PAYOUT[type]-1}else b.n-=1}
state(){const out={};for(const[k,b]of Object.entries(this.bets))out[k]={trades:b.t,wins:b.w,net:+b.n.toFixed(2),roi:b.t?+(b.n/b.t*100).toFixed(1):0};return out}
}
function nD(s){s=String(s).trim().replace(/\s+/g,'');const m=s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);if(!m)return null;let[,d,mo,y]=m;if(y.length===2)y=(+y>50?'19':'20')+y;return d.padStart(2,'0')+'/'+mo.padStart(2,'0')+'/'+y}
function validDate(ds){const m=String(ds).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);if(!m)return false;const d=+m[1],mo=+m[2],y=+m[3],dt=new Date(y,mo-1,d);return dt.getFullYear()===y&&dt.getMonth()===mo-1&&dt.getDate()===d}
function pR(t){let s=String(t).trim().replace(/\s+/g,' ').replace(/\s*[Tt][Oo]\s*/g,' to ');const p=s.split(' to ');if(p.length!==2)return null;const a=nD(p[0]),b=nD(p[1]);return a&&b&&validDate(a)&&validDate(b)&&C.ms(b)>=C.ms(a)?{start:a,end:b}:null}
function nP(t){const c=String(t).replace(/\s/g,'').trim();return/^\d{3}$/.test(c)?c:null}
function nJ(t){const c=String(t).replace(/\s/g,'').trim();return/^\d{2}$/.test(c)?c:null}
function isResultPlaceholder(value){return !String(value||'').trim()||/^[\s*‐‑‒–—-]+$/.test(String(value))}
function parseAllDetailed(fp){
const $=cheerio.load(fs.readFileSync(fp,'utf8'));
const h1=$('h1').first().text().trim(),marketName=h1?h1.replace(/\s*PANEL\s*CHART\s*/i,'').trim().toUpperCase():'UNKNOWN';
const tables=$('table').toArray(),records=[],issues=[];
for(let tableIndex=0;tableIndex<tables.length;tableIndex++){
const rows=$(tables[tableIndex]).find('tr').toArray();
let headerIndex=-1;
for(let i=0;i<Math.min(8,rows.length);i++){
const cells=$(rows[i]).find('td,th').map((_,x)=>$(x).text().trim()).get();
if(cells[0]&&cells[0].toLowerCase()==='date'){headerIndex=i;break}
}
if(headerIndex<0)continue;
for(let rowIndex=headerIndex+1;rowIndex<rows.length;rowIndex++){
const cells=$(rows[rowIndex]).find('td').map((_,x)=>$(x).text().trim()).get();
if(cells.length<4)continue;
const sourceRecordId='table-'+(tableIndex+1)+'-row-'+(rowIndex+1);
const range=pR(cells[0]);
if(!range){issues.push({type:'invalid_date_range',sourceFile:path.basename(fp),sourceRecordId,value:cells[0]});continue}
const dayCount=Math.floor((cells.length-1)/3);
for(let offset=0;offset<dayCount;offset++){
const rawOpen=cells[1+offset*3]||'',rawJodi=cells[2+offset*3]||'',rawClose=cells[3+offset*3]||'';
const openPanel=nP(rawOpen),jodi=nJ(rawJodi),closePanel=nP(rawClose);
if(!rawOpen&&!rawClose)continue;
const date=C.add(range.start,offset),fieldIssues=[];
if(!isResultPlaceholder(rawOpen)&&!openPanel)fieldIssues.push('invalid_open_panel');
if(!isResultPlaceholder(rawJodi)&&!jodi)fieldIssues.push('invalid_jodi');
if(!isResultPlaceholder(rawClose)&&!closePanel)fieldIssues.push('invalid_close_panel');
if(!openPanel)fieldIssues.push('missing_open_panel');
if(!jodi)fieldIssues.push('missing_jodi');
if(!closePanel)fieldIssues.push('missing_close_panel');
if(!openPanel&&!closePanel)fieldIssues.push('missing_panels');
const invalidFields=fieldIssues.some(issue=>issue.startsWith('invalid_'));
records.push({
date,marketName,openPanel:openPanel||'---',jodi:jodi||'--',closePanel:closePanel||'---',
openAnk:openPanel?C.ank(openPanel):null,closeAnk:closePanel?C.ank(closePanel):null,
dayOfWeek:C.dow(date),sourceFile:path.basename(fp),sourceRecordId:sourceRecordId+'-day-'+offset,
originalDateRange:cells[0],
originalPosition:{openPanel:rawOpen,openPanelDigits:rawOpen.replace(/\D/g,''),jodi:rawJodi,closePanel:rawClose,closePanelDigits:rawClose.replace(/\D/g,'')},
normalized:{openPanel:openPanel?C.sp(openPanel):null,closePanel:closePanel?C.sp(closePanel):null},
validationStatus:invalidFields?'INVALID':(fieldIssues.length?'INCOMPLETE':'VALID'),validationIssues:fieldIssues
});
}
}
}
return{marketName,records,issues};
}
function parseAll(fp){
return parseAllDetailed(fp).records
.filter(record=>record.openPanel!=='---'||record.closePanel!=='---')
.map(({date,marketName,openPanel,jodi,closePanel})=>({date,marketName,openPanel,jodi,closePanel}));
}
function loadAllDetailed(){
if(!fs.existsSync(HTML_DIR))throw new Error(HTML_DIR+' not found');
const files=fs.readdirSync(HTML_DIR).filter(x=>/\.html?$/i.test(x)).sort(),records=[],fileErrors=[];
const parseIssues=[];
for(const file of files){try{const parsed=parseAllDetailed(path.join(HTML_DIR,file));records.push(...parsed.records);parseIssues.push(...parsed.issues)}catch(error){fileErrors.push({sourceFile:file,message:error.message})}}
const duplicateKeys=new Set(),seen=new Set(),byMarket={},chronologicalErrors=[];
for(const record of records){
const key=record.marketName+'|'+record.date;
if(seen.has(key)){duplicateKeys.add(key);record.validationIssues.push('duplicate_market_date');record.validationStatus='INVALID';continue}
seen.add(key);
if(!byMarket[record.marketName])byMarket[record.marketName]=[];
byMarket[record.marketName].push(record);
}
for(const market of Object.keys(byMarket)){
const rows=byMarket[market];
for(let i=1;i<rows.length;i++)if(C.ms(rows[i].date)<C.ms(rows[i-1].date))chronologicalErrors.push({market,previous:rows[i-1].date,current:rows[i].date,sourceRecordId:rows[i].sourceRecordId});
rows.sort((a,b)=>C.ms(a.date)-C.ms(b.date));
}
return{files,records,byMarket,duplicateKeys:[...duplicateKeys],chronologicalErrors,fileErrors,parseIssues};
}
function loadAll(){
if(!fs.existsSync(HTML_DIR)){console.error('[ERROR] '+HTML_DIR+' not found');return{}}
const files=fs.readdirSync(HTML_DIR).filter(file=>file.endsWith('.html')||file.endsWith('.htm')),all=[];
for(const file of files)all.push(...parseAll(path.join(HTML_DIR,file)));
const seen=new Set(),byMarket={};
for(const record of all){
const key=record.marketName+'|'+record.date;
if(seen.has(key))continue;
seen.add(key);
if(!byMarket[record.marketName])byMarket[record.marketName]=[];
byMarket[record.marketName].push(record);
}
for(const market of Object.keys(byMarket))byMarket[market].sort((a,b)=>C.ms(a.date)-C.ms(b.date));
return byMarket;
}
module.exports={CFG,P2F,J2F,A2P,ALL,MKTS,BOOT,DW,JTC,METRICS,SIGS,PAYOUT,LINETYPES,C,CUT_NUMBER,FULL_RED,HALF_RED,PURE_SP_FAMILY,PURE_DP_FAMILY,TP_FAMILY,digitRank,getCutNumber,getAnk,getJodi,getPanelType,getCyclePatti,getPanelFamily,getPureFamily,getJodiDetails,parseResult,LE,PatternLib,Profit,nD,pR,nP,nJ,parseAll,parseAllDetailed,loadAll,loadAllDetailed,validDate,isResultPlaceholder,ROOT,PARENT,HTML_DIR,OUT_DIR,BRAIN_FILE};
