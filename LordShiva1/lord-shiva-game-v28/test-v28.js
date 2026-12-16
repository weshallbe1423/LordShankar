const test=require('node:test');
const assert=require('node:assert/strict');
const {
C,LE,A2P,CUT_NUMBER,FULL_RED,HALF_RED,PURE_SP_FAMILY,PURE_DP_FAMILY,TP_FAMILY,
digitRank,getCutNumber,getAnk,getJodi,getPanelType,getCyclePatti,getPanelFamily,
getPureFamily,getJodiDetails,parseResult
}=require('./core');
const {Brain,crossMarketLearn,crossMarketBoost,persistedMarketState}=require('./brain-learn');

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
