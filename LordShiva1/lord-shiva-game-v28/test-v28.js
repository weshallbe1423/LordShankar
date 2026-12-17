const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {
C,LE,A2P,CUT_NUMBER,FULL_RED,HALF_RED,PURE_SP_FAMILY,PURE_DP_FAMILY,TP_FAMILY,isResultPlaceholder,
digitRank,getCutNumber,getAnk,getJodi,getPanelType,getCyclePatti,getPanelFamily,
getPureFamily,getJodiDetails,parseResult,parseAll,parseAllDetailed,pR
}=require('./core');
const {Brain,crossMarketLearn,crossMarketBoost,persistedMarketState}=require('./brain-learn');
const {analyzeMarket,evaluateLineWalkForward,sangamResearch}=require('./research-v29');

function day(offset){
return C.add('01/01/2020',offset);
}

test('line predictions exclude future observations and their confidence',()=>{
const history=['123','678','123','678','123'].map((openPanel,i)=>({date:day(i),openPanel,jodi:'--'}));
const le=new LE().build(history);
const lines=le.predict(history.slice(0,3));
const cutLines=lines.filter(line=>line.type==='JUMP_CUT'&&line.targetValue==='678');
assert.equal(cutLines.length,1);
assert.equal(cutLines[0].tgtDate,day(1));
assert.equal(cutLines[0].confidence,0.1);
});

test('cross-market boost follows the learned source-to-target ank distribution',()=>{
const source=Array.from({length:26},(_,i)=>({date:day(i),openPanel:'001'}));
const targets=Array.from({length:25},(_,i)=>({date:day(i+1),openPanel:i<21?'007':'008'}));
const markets={SRIDEVI:source,'RAJDHANI DAY':targets};
const brain=new Brain();
for(const row of targets)crossMarketLearn(brain,'RAJDHANI DAY',row.date,markets);
const boost=crossMarketBoost(brain,'RAJDHANI DAY',day(26),markets);
assert.ok(boost[A2P[7][0]]>boost[A2P[8][0]]);
assert.equal(boost[A2P[1][0]]||0,0);
});

test('persisted brain lookup supports both legacy and market-scoped files',()=>{
const legacy={runs:4,pat:{legacy:true}};
const scoped={runs:5,markets:{KALYAN:{pat:{market:true}}}};
assert.equal(persistedMarketState(legacy,'KALYAN'),legacy);
assert.deepEqual(persistedMarketState(scoped,'KALYAN'),{pat:{market:true}});
assert.equal(persistedMarketState(scoped,'MISSING'),null);
});

test('terminology helpers classify digits, panels, families, and red jodis',()=>{
assert.equal(digitRank('0'),10);
assert.equal(digitRank('7'),7);
assert.equal(digitRank('12'),null);
assert.equal(getCutNumber('0'),'5');
assert.equal(getCutNumber('6'),'1');
assert.equal(getCutNumber('x'),null);
assert.deepEqual(CUT_NUMBER,{'0':'5','1':'6','2':'7','3':'8','4':'9','5':'0','6':'1','7':'2','8':'3','9':'4'});
assert.deepEqual(FULL_RED,['00','11','22','33','44','55','66','77','88','99']);
assert.deepEqual(HALF_RED,['05','16','27','38','49','50','61','72','83','94']);
assert.equal(getAnk('157'),3);
assert.equal(getAnk('12'),null);
assert.equal(getJodi('157','100'),'31');
assert.equal(getJodi('bad','100'),null);
assert.equal(getPanelType('128'),'SP');
assert.equal(getPanelType('112'),'DP');
assert.equal(getPanelType('111'),'TP');
assert.equal(getPanelType('12'),null);
assert.deepEqual(getCyclePatti('128'),['12','18','28']);
assert.deepEqual(getCyclePatti('112'),['11','12']);
assert.equal(getPanelFamily('876'),'123 Family');
assert.deepEqual(getPureFamily('157'),{type:'PURE_SP_FAMILY',family:'FAMILY 3/8'});
assert.deepEqual(getPureFamily('146'),{type:'PURE_DP_FAMILY',family:'FAMILY 1/6'});
assert.deepEqual(getPureFamily('777'),{type:'TP_FAMILY',family:'FAMILY 1/6'});
assert.equal(getPureFamily('124'),null);
assert.equal(getJodiDetails('16').redType,'HALF_RED');
assert.equal(getJodiDetails('88').redType,'FULL_RED');
assert.equal(getJodiDetails('31').jodiFamily,'13 FAMILY');
assert.equal(getJodiDetails('x'),null);
assert.equal(Object.keys(PURE_SP_FAMILY).length,5);
assert.equal(Object.keys(PURE_DP_FAMILY).length,5);
assert.equal(Object.keys(TP_FAMILY).length,5);
});

test('result parser returns the supplied terminology shape and rejects malformed rows',()=>{
const result=parseResult('157-31-100');
assert.deepEqual(result.openResult,{
panel:'157',ank:3,panelType:'SP',cyclePatti:['15','17','57'],
panelFamily:'125 Family',pureFamily:{type:'PURE_SP_FAMILY',family:'FAMILY 3/8'}
});
assert.equal(result.jodiInfo.computedJodi,'31');
assert.equal(result.jodiInfo.jodiFamily,'13 FAMILY');
assert.equal(result.closeResult.ank,1);
assert.equal(result.closeResult.panelType,'DP');
assert.equal(parseResult('157-3-100'),null);
assert.equal(parseResult('013-31-100'),null);
});

test('detailed HTML parsing retains source/raw fields and reports invalid date ranges',()=>{
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'v28-parser-'));
const file=path.join(directory,'sample.html');
try{
fs.writeFileSync(file,'<h1>TEST PANEL CHART</h1><table><tr><th>Date</th></tr><tr><td>01/02/2024 to 02/02/2024</td><td>157</td><td>31</td><td>100</td><td>bad</td><td>--</td><td>100</td></tr><tr><td>03/02/2024 to 03/02/2024</td><td>* * *</td><td>**</td><td>* * *</td></tr><tr><td>31/02/2024 to 02/03/2024</td><td>157</td><td>31</td><td>100</td></tr></table>');
const parsed=parseAllDetailed(file);
assert.equal(parsed.records.length,3);
const compatible=parseAll(file);
assert.equal(compatible.length,2);
assert.deepEqual(Object.keys(compatible[0]),['date','marketName','openPanel','jodi','closePanel']);
assert.equal(parsed.records[0].originalPosition.openPanel,'157');
assert.equal(parsed.records[0].sourceFile,'sample.html');
assert.equal(parsed.records[0].dayOfWeek,4);
assert.equal(parsed.records[1].validationStatus,'INVALID');
assert.equal(parsed.records[2].validationStatus,'INCOMPLETE');
assert.equal(isResultPlaceholder('* * *'),true);
assert.ok(parsed.issues.some(issue=>issue.type==='invalid_date_range'));
assert.equal(pR('31/02/2024 to 02/03/2024'),null);
}finally{
fs.rmSync(directory,{recursive:true,force:true});
}
});

test('historical reports keep weekly structure and label findings as descriptive',()=>{
const rows=[
{date:'01/01/2024',dayOfWeek:1,openPanel:'123',jodi:'31',closePanel:'100',openAnk:6,closeAnk:1,sourceRecordId:'r1',validationStatus:'VALID'},
{date:'02/01/2024',dayOfWeek:2,openPanel:'123',jodi:'31',closePanel:'123',openAnk:6,closeAnk:6,sourceRecordId:'r2',validationStatus:'VALID'},
{date:'03/01/2024',dayOfWeek:3,openPanel:'678',jodi:'86',closePanel:'100',openAnk:1,closeAnk:1,sourceRecordId:'r3',validationStatus:'VALID'}
];
const market=analyzeMarket('TEST',rows);
assert.equal(market.weeklyHorizontal[0].weekStartingMonday,'01/01/2024');
assert.equal(market.weeklyHorizontal[0].records.length,3);
assert.equal(market.frequency.panel.find(x=>x.value==='123').count,2);
const sangam=sangamResearch(rows);
assert.equal(sangam.SANGAM.observations,1);
const evaluation=evaluateLineWalkForward(rows,'TEST');
assert.equal(evaluation.status,'EXPLORATORY; no acceptance threshold defined');
});
