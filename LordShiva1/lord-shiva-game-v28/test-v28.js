const test=require('node:test');
const assert=require('node:assert/strict');
const {C,LE,A2P}=require('./core');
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
