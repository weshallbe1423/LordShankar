const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {execFileSync,spawnSync}=require('node:child_process');
const {
C,LE,parseAllDetailed,loadAllDetailed,validDate,getPanelType,getPureFamily,
getJodiDetails,getCyclePatti,getCutNumber,ROOT,OUT_DIR,MKTS
}=require('./core');

const REPORT_DIR=path.join(OUT_DIR,'research-v29');
const MEMORY_FILE=path.join(OUT_DIR,'brain-knowledge-v29.json');
const STATE_FILE=path.join(OUT_DIR,'research-state-v29.json');
const LINE_TYPES=[
['CURRENT_LINE','Current Line'],['SANGAM_LINE','Sangam Line'],['HALF_SANGAM_LINE','Half Sangam Line'],
['TOUCH_LINE','Touch Line'],['TOTAL_BERIJ_LINE','Total / Berij Line'],['DIFFERENCE_FARAK_LINE','Difference / Farak Line'],
['CUT_NUMBER_LINE','Cut Number Line'],['LIFETIME_CHART_LINE','Lifetime / Chart Line'],['ONE_DROP_LINE','One-Drop Line'],
['CROSS_DROP_LINE','Cross-Drop Line'],['SLIDING_LINE','Sliding Line'],['JUMPING_LINE','Jumping Line'],
['COUNTER_LINE','Counter Line'],['UP_DOWN_LINE','Up-Down Line'],['BRACKET_TO_BRACKET_LINE','Bracket-to-Bracket Line'],
['ROTATION_LINE','Rotation Line'],['TABLE_TRICK_LINE','Table Trick Line'],['CALENDAR_GAP_LINE','Calendar-Gap Line'],
['FAMILY_SHIFTING_LINE','Family Shifting Line'],['WEEKLY_JUMPING_LINE','Weekly Jumping Line'],
['PANEL_LINE','Panel Line'],['JODI_LINE','Jodi Line'],['SINGLE_LINE','Single Line'],['CP_LINE','CP Line'],
['CUT_DIGIT_LINE','Cut Digit Line'],['OPEN_ANK_LINE','Open Ank Line'],['CLOSE_ANK_LINE','Close Ank Line'],
['SANGAM_DERIVED_LINE','Sangam-Derived Line'],['HALF_SANGAM_DERIVED_LINE','Half-Sangam-Derived Line'],
['LINE_DERIVED_SANGAM','Line-to-Sangam Line'],['LINE_TO_LINE_SHIFTING','Line-to-Line Shifting'],
['CROSS_MARKET_LINE','Cross-Market Line'],['FAMILY_TRANSITION_LINE','Family Transition Line'],
['POSITION_BASED_LINE','Position-Based Line']
];
const LINE_IMPLEMENTATION={
SLIDING_PANEL:'SLIDING_LINE',SLIDING_ANK:'OPEN_ANK_LINE',SLIDING_FAMILY:'FAMILY_TRANSITION_LINE',
SLIDING_JODI:'JODI_LINE',ONE_DROP:'ONE_DROP_LINE',CALENDAR_GAP:'CALENDAR_GAP_LINE',
JUMP_CUT:'CUT_NUMBER_LINE',JUMP_FWD_1:'JUMPING_LINE',JUMP_BWD_1:'JUMPING_LINE',
JUMP_FWD_2:'JUMPING_LINE',JUMP_BWD_2:'JUMPING_LINE',JUMP_ROT_L:'ROTATION_LINE',
JUMP_ROT_R:'ROTATION_LINE',JUMP_SWAP_12:'POSITION_BASED_LINE',
JUMP_SWAP_23:'POSITION_BASED_LINE',JUMP_SWAP_13:'POSITION_BASED_LINE'
};
const UNSUPPORTED_LINE_RULES=new Set(['TABLE_TRICK_LINE','COUNTER_LINE','CROSS_DROP_LINE']);
const V28_FILES=['core.js','brain-core.js','brain-learn.js','run-v28.js'];
const PARTIAL_LINE_RULES=new Set(['SANGAM_LINE','HALF_SANGAM_LINE','SANGAM_DERIVED_LINE','HALF_SANGAM_DERIVED_LINE']);
const METHOD_AUDIT=[
['Probability','NOT_IMPLEMENTED','Estimate event rates from a defined outcome and sample.','Validated historical outcomes and event definition.','Rate with sample size and uncertainty.','Events and samples must be correctly defined.','Historical frequency is not a guaranteed future probability.'],
['Independent Events','NOT_IMPLEMENTED','Test whether prior outcomes add measurable information.','Chronological result series.','Dependence statistics and test results.','Requires a suitable null model and sufficient sample.','A test cannot prove true independence.'],
['Gambler’s Fallacy','DOCUMENTATION_ONLY','Warn against treating overdue outcomes as due.','Frequency and recurrence observations.','Interpretive warning.','No prediction rule.','Past absence alone does not establish increased probability.'],
['Law of Large Numbers','DOCUMENTATION_ONLY','Explain convergence of sample averages under assumptions.','Repeated comparable observations.','Convergence diagnostics.','Comparable trials and finite expectation assumptions.','Does not make any individual next result predictable.'],
['Frequency Distribution','PARTIAL_IMPLEMENTED','Count panels, jodis, anks, families, CP and related categories.','Usable historical rows.','Market-wise counts.','Depends on data quality and canonicalization.','Counts do not establish causal or predictive relationships.'],
['Standard Deviation','NOT_IMPLEMENTED','Quantify dispersion of numeric features.','A clearly defined numeric series.','Mean and dispersion estimates.','Numeric scale and sampling assumptions.','Not computed by the v28 engine.'],
['Dataset / Time-Series Data','PARTIAL_IMPLEMENTED','Read market results in date order.','Historical HTML tables.','Chronological market records.','Parser must preserve missing/invalid evidence.','Current parser supports only recognized table layout.'],
['Data Cleaning','PARTIAL_IMPLEMENTED','Validate dates, result formats, duplicates, and source references.','Raw cell values and source metadata.','Usable, invalid, and incomplete record classes.','Market closures differ from missing data.','Working-day gaps are inferred, not authoritative.'],
['Correlation','NOT_IMPLEMENTED','Measure association between two defined variables.','Aligned features and target.','Correlation and uncertainty.','Association is not causation; serial dependence matters.','No formal correlation test is run.'],
['Outliers / Anomaly / Bias Detection','NOT_IMPLEMENTED','Flag unusual values or suspicious distributions.','Validated feature series.','Anomaly flags with evidence.','Needs pre-defined thresholds and reference distribution.','No automated anomaly detector currently exists.'],
['Trend / Seasonality','NOT_IMPLEMENTED','Test temporal direction or repeating calendar effects.','Dated series and adequate cycles.','Trend/seasonality estimates.','Requires stationarity/seasonality diagnostics.','Weekday frequency signal is not a seasonality test.'],
['Lag Features / Moving Average / Rolling Window','PARTIAL_IMPLEMENTED','Use past observations over short fixed windows.','Recent market history.','Recent frequencies and sequence features.','Window selection affects results.','No configurable rolling-window validation.'],
['Markov Chains / Transition Matrix','PARTIAL_IMPLEMENTED','Count next-state transitions conditioned on prior state.','Adjacent panel, ank, family, jodi, CP records.','Transition frequency tables.','State definition and sufficient samples required.','Counts are not smoothed calibrated transition probabilities.'],
['N-Gram Analysis','PARTIAL_IMPLEMENTED','Condition next panel on recent sequences.','Two/three prior panels and next panel.','CHAIN2 and CHAIN3 counts.','Sparse states can overfit.','No independent significance test.'],
['Modulo Arithmetic','PARTIAL_IMPLEMENTED','Compute ank and jodi berij modulo ten.','Digits.','Remainders 0–9.','Terminology formula must match source rules.','Other modulo features are not inferred.'],
['Autocorrelation','NOT_IMPLEMENTED','Measure serial correlation at defined lags.','Numeric/categorical series with encoding.','Lag correlation statistics.','Encoding and multiple testing matter.','No autocorrelation function is run.'],
['Chi-Square Test','NOT_IMPLEMENTED','Test categorical distribution differences.','Observed counts and defined expected counts.','Statistic, degrees of freedom, p-value.','Expected counts and independence assumptions.','No test is run.'],
['Entropy / Saturation','NOT_IMPLEMENTED','Quantify uncertainty or candidate-space concentration.','A calibrated distribution.','Entropy or concentration score.','Requires a probability distribution, not raw vote totals.','Current candidate scores are not probabilities.'],
['Stationarity','NOT_IMPLEMENTED','Check whether series properties vary over time.','Long numeric feature series.','Stationarity diagnostics.','Method depends on variable type.','No stationarity test is run.'],
['Modular Complement / Offset','PARTIAL_IMPLEMENTED','Apply explicitly coded digit transforms such as cut and +/- offsets.','Panel digits.','Transformed candidates.','Only enumerated transformations are applied.','Arbitrary modular rules are not inferred.'],
['One-Hot Encoding','NOT_IMPLEMENTED','Encode categorical features for a statistical model.','Categorical feature table.','Binary feature vectors.','Category drift and sparse features matter.','Naive Bayes currently uses string feature keys instead.'],
['True Randomness / PRNG / Seed','NOT_IMPLEMENTED','Characterize randomness or reproduce seeded simulation.','Raw random sequence or explicit seed.','Randomness/reproducibility diagnostics.','A historical result chart is not necessarily a PRNG stream.','No seed or RNG simulation is part of v28.'],
['State-Space Reconstruction / Chaos / Attractor','NOT_IMPLEMENTED','Explore nonlinear dynamics under explicit embedding assumptions.','Long continuous numeric series.','Embedding and dynamical diagnostics.','Requires dense observations and robust validation.','Not justified by categorical result history alone.'],
['Fourier / Spectral Analysis','NOT_IMPLEMENTED','Inspect periodic components in a numeric time series.','Evenly sampled numeric series.','Spectrum and candidate periodicities.','Uneven market schedules require explicit treatment.','No transform is run.'],
['Hidden Markov Models','NOT_IMPLEMENTED','Infer latent states generating observed sequences.','Sequence and model specification.','Latent-state estimates.','Model selection and out-of-sample validation required.','No HMM implementation.'],
['RNN / LSTM','NOT_IMPLEMENTED','Learn sequence representations from training data.','Encoded sequences with target labels.','Model predictions.','Needs careful temporal validation and substantial data.','No neural model or dependencies.'],
['Random Forest','NOT_IMPLEMENTED','Fit an ensemble of decision trees to features.','Feature matrix and labels.','Class/regression predictions and importance.','Temporal split, tuning and leakage control required.','No forest implementation.'],
['Training / Testing Split','PARTIAL_IMPLEMENTED','Evaluate historical predictions chronologically.','Ordered history and target dates.','Walk-forward line-signal outcomes.','Must exclude future data and persisted leakage.','Existing full prediction backtest is separate; acceptance threshold absent.'],
['Feature Engineering / Extraction','PARTIAL_IMPLEMENTED','Derive weekday, agreement, streak/risk and result features.','Historical results and current signals.','Categorical feature keys.','Feature definitions must avoid target leakage.','Current feature set is small and not audited statistically.'],
['Supervised Learning / Classification / Regression','PARTIAL_IMPLEMENTED','Learn from labelled historical hits; classify hit/miss.','Signal/feature observations and exact open-panel hit label.','Naive Bayes hit estimate.','Label and train/test isolation must be explicit.','No regression model; probability is weakly calibrated.'],
['NIST Statistical Test Suite / Runs Test','NOT_IMPLEMENTED','Test specified random-sequence properties.','Appropriate binary or numeric sequence.','Test statistics and pass/fail diagnostics.','Input encoding and test assumptions are essential.','No randomness suite or runs test is executed.'],
['Confidence Score','PARTIAL_IMPLEMENTED','Combine rank score, agreement, and heuristic multipliers.','Candidate scores and learned counters.','0–100 score and label.','Requires independent calibration to interpret probabilistically.','Current score is heuristic, not a probability.'],
['Matching / Profit Margin / Actuarial Risk','PARTIAL_IMPLEMENTED','Record match flags and simple payout-based net counters.','Predictions, actuals, configured payouts.','Match counts and simplistic net return.','Payout assumptions, stake and match definitions required.','Not actuarially validated; coverage labels are not probability.'],
['Integrity / Consequences / Auto-Balance / Imagine','PARTIAL_IMPLEMENTED','Check selected candidate invariants; create a low-score alternate.','Candidate set and configured family/ank tables.','Integrity flags and alternate candidate.','Definitions are incomplete and thresholds are heuristic.','No consequence simulation or auto-balancing model.']
];

function increment(map,key){map[key]=(map[key]||0)+1}
function percentage(n,d){return d?+(n*100/d).toFixed(2):0}
function canonicalPanel(p){return C.sp(p)}
function mondayOf(date){
const[d,m,y]=date.split('/').map(Number),dt=new Date(y,m-1,d);
const offset=(dt.getDay()+6)%7;
dt.setDate(dt.getDate()-offset);
return String(dt.getDate()).padStart(2,'0')+'/'+String(dt.getMonth()+1).padStart(2,'0')+'/'+dt.getFullYear();
}
function panelTotal(panel){return panel.split('').reduce((sum,d)=>sum+Number(d),0)}
function sortedByCount(map){
return Object.entries(map).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([value,count])=>({value,count}));
}
function analyzeMarket(market,rows){
const frequency={panel:{},closePanel:{},rawPanel:{},jodi:{},jodiFamily:{},jodiCutPosition:[{},{}],jodiBerij:{},jodiFarak:{},computedJodiMismatch:0,openAnk:{},closeAnk:{},family:{},closeFamily:{},panelType:{},closePanelType:{},cp:{},closeCP:{},cutDigit:{},cutPanel:{},cutPosition:[{},{},{}],position:[{},{},{}]};
const transitions={panel:{},jodi:{},openAnk:{},closeAnk:{},family:{}},backwardTransitions={panel:{},jodi:{}},relationships={panelToJodi:{},jodiToOpenPanel:{},jodiToClosePanel:{},openSingleToCloseSingle:{}},weeks={};
for(let i=0;i<rows.length;i++){
const row=rows[i],open=canonicalPanel(row.openPanel),close=canonicalPanel(row.closePanel);
if(open){
increment(frequency.panel,open);
increment(frequency.rawPanel,row.openPanel);
const family=C.fam(open),type=getPanelType(row.openPanel);
if(family)increment(frequency.family,family);
if(type)increment(frequency.panelType,type);
for(let position=0;position<3;position++){increment(frequency.position[position],row.openPanel[position]);increment(frequency.cutPosition[position],getCutNumber(row.openPanel[position]))}
for(const cp of getCyclePatti(row.openPanel))increment(frequency.cp,cp);
for(const digit of row.openPanel)increment(frequency.cutDigit,getCutNumber(digit));
increment(frequency.cutPanel,row.openPanel.split('').map(getCutNumber).join(''));
}
if(close){
increment(frequency.closePanel,close);
const closeFamily=C.fam(close),closeType=getPanelType(row.closePanel);
if(closeFamily)increment(frequency.closeFamily,closeFamily);
if(closeType)increment(frequency.closePanelType,closeType);
for(const cp of getCyclePatti(row.closePanel))increment(frequency.closeCP,cp);
}
if(row.jodi&&row.jodi!=='--')increment(frequency.jodi,row.jodi);
if(row.jodi&&row.jodi!=='--'){
const details=getJodiDetails(row.jodi);
if(details&&details.jodiFamily)increment(frequency.jodiFamily,details.jodiFamily);
for(let position=0;position<2;position++)increment(frequency.jodiCutPosition[position],getCutNumber(row.jodi[position]));
}
if(row.openAnk!==null)increment(frequency.openAnk,String(row.openAnk));
if(row.closeAnk!==null)increment(frequency.closeAnk,String(row.closeAnk));
if(row.openAnk!==null&&row.closeAnk!==null){
const computed=String(row.openAnk)+row.closeAnk;
if(row.jodi!==computed)frequency.computedJodiMismatch++;
let farak=row.closeAnk-row.openAnk;
if(row.closeAnk<row.openAnk)farak+=10;
increment(frequency.jodiFarak,String(farak));
}
if(row.jodi&&row.jodi!=='--')increment(frequency.jodiBerij,String((Number(row.jodi[0])+Number(row.jodi[1]))%10));
if(open&&row.jodi&&row.jodi!=='--')increment(relationships.panelToJodi,open+'->'+row.jodi);
if(row.jodi&&row.jodi!=='--'&&open)increment(relationships.jodiToOpenPanel,row.jodi+'->'+open);
if(row.jodi&&row.jodi!=='--'&&close)increment(relationships.jodiToClosePanel,row.jodi+'->'+close);
if(row.openAnk!==null&&row.closeAnk!==null)increment(relationships.openSingleToCloseSingle,String(row.openAnk)+'->'+row.closeAnk);
if(i){
const prev=rows[i-1],prevOpen=canonicalPanel(prev.openPanel),prevClose=canonicalPanel(prev.closePanel);
if(prevOpen&&open){increment(transitions.panel,prevOpen+'->'+open);increment(backwardTransitions.panel,open+'<-'+prevOpen)}
if(prev.jodi!=='--'&&row.jodi!=='--'){increment(transitions.jodi,prev.jodi+'->'+row.jodi);increment(backwardTransitions.jodi,row.jodi+'<-'+prev.jodi)}
if(prev.openAnk!==null&&row.openAnk!==null)increment(transitions.openAnk,String(prev.openAnk)+'->'+row.openAnk);
if(prev.closeAnk!==null&&row.closeAnk!==null)increment(transitions.closeAnk,String(prev.closeAnk)+'->'+row.closeAnk);
const prevFamily=prevOpen&&C.fam(prevOpen),family=open&&C.fam(open);
if(prevFamily&&family)increment(transitions.family,prevFamily+'->'+family);
}
const week=mondayOf(row.date);
if(!weeks[week])weeks[week]=[];
weeks[week].push({date:row.date,day:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][row.dayOfWeek],openPanel:row.openPanel,jodi:row.jodi,closePanel:row.closePanel,sourceRecordId:row.sourceRecordId});
}
const workingDays=[...new Set(rows.map(r=>r.dayOfWeek))].sort((a,b)=>((a+6)%7)-((b+6)%7));
const weekdays=new Set(workingDays),missingInferred=[];
for(let i=1;i<rows.length;i++){
let cursor=C.add(rows[i-1].date,1);
while(C.ms(cursor)<C.ms(rows[i].date)){
if(weekdays.has(C.dow(cursor)))missingInferred.push({date:cursor,weekday:C.dow(cursor),inferredFromMarketObservedWeekdays:true});
cursor=C.add(cursor,1);
}
}
const recurrence={panel:[],jodi:[]};
for(const key of ['panel','jodi']){
const seen=new Map();
for(const row of rows){
const value=key==='panel'?canonicalPanel(row.openPanel):row.jodi;
if(!value||value==='--')continue;
if(!seen.has(value))seen.set(value,[]);
seen.get(value).push(row.date);
}
for(const[value,dates]of seen)if(dates.length>1){
const dayGaps=[];for(let i=1;i<dates.length;i++)dayGaps.push(Math.round((C.ms(dates[i])-C.ms(dates[i-1]))/86400000));
recurrence[key].push({value,count:dates.length,firstSeen:dates[0],lastSeen:dates.at(-1),calendarDayGaps:dayGaps});
}
recurrence[key].sort((a,b)=>b.count-a.count);
}
const dateCounts=rows.map(r=>r.date).sort((a,b)=>C.ms(a)-C.ms(b));
return{
market,totalRecords:rows.length,dateRange:{from:dateCounts[0]||null,to:dateCounts.at(-1)||null},
workingDays:workingDays.map(day=>({index:day,name:['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][day]})),
weeklyHorizontal:Object.entries(weeks).sort((a,b)=>C.ms(a[0])-C.ms(b[0])).map(([weekStartingMonday,records])=>({weekStartingMonday,records})),
inferredMissingDates:missingInferred,
frequency:Object.fromEntries(Object.entries(frequency).map(([k,v])=>[k,Array.isArray(v)?v.map(sortedByCount):(typeof v==='object'?sortedByCount(v):v)])),
transitions:Object.fromEntries(Object.entries(transitions).map(([k,v])=>[k,sortedByCount(v)])),
backwardTransitions:Object.fromEntries(Object.entries(backwardTransitions).map(([k,v])=>[k,sortedByCount(v)])),
relationships:Object.fromEntries(Object.entries(relationships).map(([k,v])=>[k,sortedByCount(v)])),
recurrence
};
}

function buildLineResearch(rows,market){
const engine=new LE().build(rows),groups=new Map();
for(const line of engine.lines){
const key=engine.pk(line);
if(!groups.has(key))groups.set(key,{lineId:crypto.createHash('sha256').update(market+'|'+key).digest('hex').slice(0,16),market,lineName:LINE_IMPLEMENTATION[line.type]||line.type,lineType:line.type,source:line.source,baseKey:key,gap:line.gap,pattern:{source:line.source,target:line.targetValue,field:line.field},transformation:line.transform||null,previousOccurrences:[],weeklyPosition:[]});
groups.get(key).previousOccurrences.push({startingDate:line.srcDate,occurrenceDate:line.tgtDate,sourceRecordId:null});
}
const recordsByDate=new Map(rows.map(row=>[row.date,row]));
for(const group of groups.values()){
const occurrences=group.previousOccurrences;
occurrences.sort((a,b)=>C.ms(a.occurrenceDate)-C.ms(b.occurrenceDate));
for(const occurrence of occurrences){
const row=recordsByDate.get(occurrence.occurrenceDate);
occurrence.sourceRecordId=row?row.sourceRecordId:null;
occurrence.sourceFile=row?row.sourceFile:null;
group.weeklyPosition.push(row?row.dayOfWeek:null);
}
group.firstSeen=occurrences[0]&&occurrences[0].startingDate;
group.lastSeen=occurrences.at(-1)&&occurrences.at(-1).occurrenceDate;
group.recurrenceCount=occurrences.length;
group.activeDurationDays=group.firstSeen&&group.lastSeen?Math.round((C.ms(group.lastSeen)-C.ms(group.firstSeen))/86400000):0;
group.startingCondition='latest record matches line source key';
group.startingDate=group.firstSeen;
group.recurrenceGap={recordSteps:group.gap,calendarDays:occurrences.map(o=>Math.round((C.ms(o.occurrenceDate)-C.ms(o.startingDate))/86400000))};
group.patternChanges='NOT_ANALYZED';
group.breakConditions='NOT_DEFINED';
group.breakEvidence=[];
group.falseSignals=null;
group.independentValidation='NOT_RUN';
group.status='UNVERIFIED';
group.evidenceReferences=occurrences.map(o=>o.sourceRecordId).filter(Boolean);
}
const lineEvidence=[...groups.values()].sort((a,b)=>a.market.localeCompare(b.market)||a.lineType.localeCompare(b.lineType)||a.baseKey.localeCompare(b.baseKey));
const byType={};
for(const entry of lineEvidence)increment(byType,entry.lineName);
const supportedCategories=new Set(Object.values(LINE_IMPLEMENTATION));
const categoryStatus=id=>UNSUPPORTED_LINE_RULES.has(id)?'UNRESOLVED — RULE DEFINITION REQUIRED':(PARTIAL_LINE_RULES.has(id)?'PARTIAL — descriptive transition exists; line lifecycle not implemented':(supportedCategories.has(id)?'PARTIAL — existing line type; complete lifecycle not implemented':'NOT_IMPLEMENTED'));
return{market,lineCount:lineEvidence.length,observedCategories:[...new Set(lineEvidence.map(x=>x.lineName))].sort(),categoryStatus:LINE_TYPES.map(([id,name])=>({id,name,status:categoryStatus(id)})),countsByCategory:byType,lines:lineEvidence};
}

function evaluateLineWalkForward(rows,market){
const engine=new LE().build(rows),byType={};let predictions=0;
for(let i=100;i<rows.length;i++){
const actual=rows[i],open=canonicalPanel(actual.openPanel),family=open&&C.fam(open);
const lines=engine.predict(rows.slice(0,i),null);
for(const line of lines){
const type=LINE_IMPLEMENTATION[line.type]||line.type;
if(!byType[type])byType[type]={predictions:0,exactHits:0,familyHits:0,ankHits:0,jodiHits:0,falseSignals:0};
const stats=byType[type];stats.predictions++;predictions++;
let hit=false;
if(line.field==='openPanel'){if(line.targetValue===open){stats.exactHits++;hit=true}else if(family&&C.fam(line.targetValue)===family){stats.familyHits++;hit=true}}
else if(line.field==='openAnk'&&line.targetValue===actual.openAnk){stats.ankHits++;hit=true}
else if(line.field==='family'&&line.targetValue===family){stats.familyHits++;hit=true}
else if(line.field==='jodi'&&line.targetValue===actual.jodi){stats.jodiHits++;hit=true}
if(!hit)stats.falseSignals++;
}
}
for(const stats of Object.values(byType))stats.exactHitRate=percentage(stats.exactHits,stats.predictions);
return{market,evaluation:'Walk-forward with prediction date cutoff; each line signal counted as a separate observation',minimumHistory:100,predictionCount:predictions,byLineType:byType,status:'EXPLORATORY; no acceptance threshold defined'};
}

function sangamResearch(rows){
const counts={SANGAM:{observations:0,nextPanel:{},nextAnk:{},nextFamily:{},gaps:[]},HALF_SANGAM:{observations:0,nextPanel:{},nextAnk:{},nextFamily:{},gaps:[]}};
for(let i=0;i<rows.length-1;i++){
const row=rows[i],next=rows[i+1],open=canonicalPanel(row.openPanel),close=canonicalPanel(row.closePanel);
if(!open||!close)continue;
const kind=open===close?'SANGAM':(C.fam(open)===C.fam(close)?'HALF_SANGAM':null);
if(!kind)continue;
const out=counts[kind],nextPanel=canonicalPanel(next.openPanel);
out.observations++;
if(nextPanel){increment(out.nextPanel,nextPanel);increment(out.nextFamily,C.fam(nextPanel)||'UNMAPPED')}
if(next.openAnk!==null)increment(out.nextAnk,String(next.openAnk));
out.gaps.push(Math.round((C.ms(next.date)-C.ms(row.date))/86400000));
}
for(const x of Object.values(counts)){
x.nextPanel=sortedByCount(x.nextPanel);x.nextAnk=sortedByCount(x.nextAnk);x.nextFamily=sortedByCount(x.nextFamily);
}
return counts;
}

function writeAtomic(file,content){
fs.mkdirSync(path.dirname(file),{recursive:true});
const temp=file+'.'+process.pid+'.tmp';
fs.writeFileSync(temp,content);
fs.renameSync(temp,file);
}
function saveReport(id,title,data,summary){
const jsonPath=path.join(REPORT_DIR,id+'.json'),mdPath=path.join(REPORT_DIR,id+'.md');
writeAtomic(jsonPath,JSON.stringify(data)+'\n');
writeAtomic(mdPath,'# '+title+'\n\n'+summary+'\n\nDetailed records and evidence are available in the adjacent JSON file: `'+id+'.json`.\n');
return{jsonPath,mdPath};
}
function makeMemory(lineReports,previous){
const oldEntries=new Map((previous.entries||[]).map(entry=>[entry.knowledgeId,entry]));
const entries=[],activeIds=new Set();
for(const report of lineReports)for(const line of report.lines){
const knowledgeId='line-'+line.market.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'-'+line.lineId;
activeIds.add(knowledgeId);
const old=oldEntries.get(knowledgeId),examples=line.previousOccurrences.slice(0,3);
const evidenceHash=crypto.createHash('sha256').update(JSON.stringify(line.previousOccurrences)).digest('hex');
const signature=JSON.stringify({recurrenceCount:line.recurrenceCount,firstSeen:line.firstSeen,lastSeen:line.lastSeen,evidenceHash});
const priorSignature=old&&old.evidenceSignature;
const changed=priorSignature!==signature;
entries.push({
knowledgeId,originalTerminology:line.lineName,description:'Observed historical line evidence; predictive validity has not been established.',
source:{market:line.market,files:[...new Set(line.previousOccurrences.map(x=>x.sourceFile).filter(Boolean))]},
evidence:line.evidenceReferences,relatedRules:[line.lineType],historicalExamples:examples,testPeriod:{from:line.firstSeen,to:line.lastSeen},
validationMethod:'Date-censored line discovery; see walk-forward research report for measured line signals.',
result:{recurrenceCount:line.recurrenceCount,independentValidation:line.independentValidation},
confidenceInterval:null,limitations:['Historical recurrence is not proof of predictive ability.','No confidence interval calculated.'],
version:old?(changed?old.version+1:old.version):1,previousVersion:old?(changed?old.version:old.previousVersion):null,
status:line.status,lastReviewed:new Date().toISOString(),evidenceSignature:signature,
versionHistory:old?(old.versionHistory||[]).concat(changed?[{version:old.version,status:old.status,result:old.result,evidence:old.evidence,lastReviewed:old.lastReviewed}]:[]):[],
changeReason:!old?'First recorded evidence':(changed?'New or changed occurrence evidence':'No evidence change')
});
}
for(const old of oldEntries.values())if(!activeIds.has(old.knowledgeId)){
entries.push({...old,version:old.version+1,previousVersion:old.version,status:'NOT_OBSERVED_IN_CURRENT_RUN',lastReviewed:new Date().toISOString(),versionHistory:(old.versionHistory||[]).concat([{version:old.version,status:old.status,result:old.result,evidence:old.evidence,lastReviewed:old.lastReviewed}]),changeReason:'No longer observed in current source history'});
}
return{schemaVersion:1,updated:new Date().toISOString(),entries};
}

function sourceManifest(){
const files=[...V28_FILES,'test-v28.js','config.json','research-v29.js'];
const repositoryRoot=execFileSync('git',['rev-parse','--show-toplevel'],{cwd:ROOT,encoding:'utf8'}).trim();
const baselineCommit=execFileSync('git',['rev-parse','HEAD'],{cwd:ROOT,encoding:'utf8'}).trim();
return{created:new Date().toISOString(),baselineCommit,files:files.map(name=>{
const file=name==='config.json'?path.join(path.dirname(ROOT),name):path.join(ROOT,name);
const content=fs.readFileSync(file);
let backupContent=content;
const relativePath=path.relative(repositoryRoot,file);
const tracked=spawnSync('git',['cat-file','-e',baselineCommit+':'+relativePath],{cwd:repositoryRoot,stdio:'ignore'}).status===0;
if(tracked)backupContent=execFileSync('git',['show',baselineCommit+':'+relativePath],{cwd:repositoryRoot});
const backupPath=path.join(REPORT_DIR,'source-backup',path.relative(path.dirname(ROOT),file));
writeAtomic(backupPath,backupContent);
return{path:relativePath,sha256:crypto.createHash('sha256').update(content).digest('hex'),backupPath:path.relative(OUT_DIR,backupPath),backupSha256:crypto.createHash('sha256').update(backupContent).digest('hex')};
})};
}
function markdownSummary(data){
if(data.status&&data.totalRecords!==undefined)return`Status: **${data.status}**. Records: ${data.totalRecords}; valid: ${data.validRecords}; invalid: ${data.invalidRecords}; duplicate keys: ${data.duplicateRecordCount}.`;
if(data.markets)return`Markets analyzed: ${data.markets.length}. Full frequency, weekly, transition and recurrence tables are attached below.`;
if(data.market&&data.lines)return`${data.market}: ${data.lineCount} observed line keys; every key remains unverified pending predictive evidence.`;
return'Generated from the current historical HTML input; values are descriptive evidence, not guaranteed predictions.';
}
function runResearch(){
const started=Date.now(),beforeState=fs.existsSync(STATE_FILE)?JSON.parse(fs.readFileSync(STATE_FILE,'utf8')):{markets:{}};
const loaded=loadAllDetailed();
const validRecords=loaded.records.filter(r=>r.validationStatus==='VALID');
const usableRecords=loaded.records.filter(r=>r.validationStatus!=='INVALID'&&C.sp(r.openPanel));
const duplicateRecordCount=loaded.records.filter(r=>r.validationIssues.includes('duplicate_market_date')).length;
const validByMarket={};
for(const row of usableRecords){if(!validByMarket[row.marketName])validByMarket[row.marketName]=[];validByMarket[row.marketName].push(row)}
const markets=Object.entries(validByMarket).map(([market,rows])=>analyzeMarket(market,rows));
const lines=Object.entries(validByMarket).map(([market,rows])=>buildLineResearch(rows,market));
const forward=Object.entries(validByMarket).map(([market,rows])=>evaluateLineWalkForward(rows,market));
const forwardByMarket=Object.fromEntries(forward.map(result=>[result.market,result]));
for(const report of lines)for(const line of report.lines){
const validation=forwardByMarket[report.market]?.byLineType[line.lineName];
line.falseSignals=validation?validation.falseSignals:null;
line.independentValidation=validation?'DATE_CENSORED_WALK_FORWARD':'NO_SIGNAL_OBSERVED';
}
const sangam=Object.fromEntries(Object.entries(validByMarket).map(([market,rows])=>[market,sangamResearch(rows)]));
const missingSources=['daily_report.txt','sridevi_daily_report.txt'].map(name=>({name,exists:fs.existsSync(path.join(path.dirname(ROOT),name))}));
const integrity={
totalMarkets:Object.keys(loaded.byMarket).length,totalRecords:loaded.records.length,validRecords:validRecords.length,usableRecords:usableRecords.length,
invalidRecords:loaded.records.filter(r=>r.validationStatus==='INVALID').length,
incompleteRecords:loaded.records.filter(r=>r.validationStatus==='INCOMPLETE').length,
missingPanelRecords:loaded.records.filter(r=>r.validationIssues.includes('missing_panels')).length,
duplicateRecordCount,duplicateKeyCount:loaded.duplicateKeys.length,
duplicateKeys:loaded.duplicateKeys,parseIssues:loaded.parseIssues,invalidDates:loaded.parseIssues.filter(x=>x.type==='invalid_date_range'),
chronologicalErrors:loaded.chronologicalErrors,sourceFileErrors:loaded.fileErrors,sourceFiles:loaded.files,
inferredMissingRecordCount:markets.reduce((total,market)=>total+market.inferredMissingDates.length,0),
inferredMissingRecords:markets.map(market=>({market:market.market,dates:market.inferredMissingDates})),
status:loaded.fileErrors.length||loaded.chronologicalErrors.length||loaded.parseIssues.length||loaded.records.length!==validRecords.length?'WARNINGS_PRESENT':'PARSE_COMPLETED_WITH_COUNTS',
note:'Missing dates are inferred from weekdays observed in that market; no synthetic records are created.'
};
const supportedCategories=new Set(Object.values(LINE_IMPLEMENTATION));
const lineResearch={markets:lines,categories:LINE_TYPES.map(([id,name])=>({id,name,status:UNSUPPORTED_LINE_RULES.has(id)?'UNRESOLVED — RULE DEFINITION REQUIRED':(PARTIAL_LINE_RULES.has(id)?'PARTIAL — descriptive transition exists; line lifecycle not implemented':(supportedCategories.has(id)?'PARTIAL — existing line type; complete lifecycle not implemented':'NOT_IMPLEMENTED'))}))};
const matching={method:'Historical descriptive comparisons and date-censored line signals; no predicted result is counted as a match unless its field rule matches.',markets:forward,unsupportedComparisons:['single-digit result extraction from jodi','position-aware CP family','cut match taxonomy','partial match taxonomy','50%+50% predicted footprint: no separate prediction output schema exists']};
const qReports={
Q1:{question:'Same Ank Analysis of Top-2 options',status:'UNRESOLVED — top-2 comparison definition and target metric are unspecified; descriptive open/close ank distributions are in market reports.',dataAvailable:markets.map(m=>({market:m.market,openAnk:m.frequency.openAnk,closeAnk:m.frequency.closeAnk}))},
Q2:{question:'Line Weight / Reliability',status:'EXPLORATORY — forward results measured, but no acceptance threshold or line weight rule is defined.',walkForward:forward},
Q3:{question:'After Sangam / Half Sangam',status:'DESCRIPTIVE — counts next-record panel, ank, family and calendar gap without claiming predictive validity.',markets:sangam}
};
const oldMemory=fs.existsSync(MEMORY_FILE)?JSON.parse(fs.readFileSync(MEMORY_FILE,'utf8')):{entries:[]};
const memory=makeMemory(lines,oldMemory);
const newRecords={};
for(const[market,rows]of Object.entries(validByMarket)){
const prior=beforeState.markets&&beforeState.markets[market];
newRecords[market]=prior?rows.filter(r=>C.ms(r.date)>C.ms(prior.lastDate)).length:null;
}
const daily={
generated:new Date().toISOString(),firstRun:!fs.existsSync(STATE_FILE),newRecordsSincePreviousRun:newRecords,
recordsProcessed:loaded.records.length,patternsFound:lines.reduce((n,m)=>n+m.lineCount,0),
linesByMarket:lines.map(m=>({market:m.market,count:m.lineCount})),lineValidation:'UNVERIFIED until independent validation criteria are approved',
brainMemory:{entries:memory.entries.length,changed:memory.entries.filter(e=>e.changeReason!=='No evidence change').length},
errors:{parse:loaded.parseIssues.length,invalid:integrity.invalidRecords,incomplete:integrity.incompleteRecords,duplicates:loaded.duplicateKeys.length,chronological:loaded.chronologicalErrors.length,sourceFiles:loaded.fileErrors.length},
nextResearch:['Define Q1 Top-2 same-ank metric','Define acceptance criteria for verified lines','Specify Farak formula and unresolved line rules','Add source-aware raw records and working-day calendars','Resolve matching semantics for the 50%+50% footprint'],
missingSourceReports:missingSources
};
const test=spawnSync(process.execPath,['--test',path.join(ROOT,'test-v28.js')],{cwd:path.dirname(ROOT),encoding:'utf8',timeout:120000});
const tech={generated:new Date().toISOString(),tests:{command:'node --test test-v28.js',passed:test.status===0,exitCode:test.status,stdout:test.stdout,stderr:test.stderr},runtimeMs:Date.now()-started,memoryUsage:process.memoryUsage(),bugsFound:['Parser previously discarded invalid-date and invalid-field evidence; detailed parser now retains issues.','LE calendar-gap discovery used repeated forward scans; indexed exact-date lookup is linear in record count.'],bugsFixed:['Detailed raw/source record metadata and validity status','Calendar gap discovery indexing'],warnings:[],unresolved:['Working-day calendars are inferred from observed weekdays and may not encode holidays or irregular market schedules.','HTML source record IDs identify table/row/day offset; there is no stable external record identifier.','Independent line acceptance thresholds are not defined.'],methodAudit:METHOD_AUDIT.map(([name,status,purpose,input,output,assumptions,limitations])=>({name,status,purpose,input,output,assumptions,limitations})),sourceManifest:sourceManifest()};
const reports=[
['data-integrity','Data Integrity Report',integrity],
['market-history','Market-wise Historical Report',{markets}],
['line-discovery','Line Discovery Report',lineResearch],
['forward-backward','Forward / Backward Research Report',{forward,backwardResearch:{status:'PARTIAL',method:'Chronological transition and recurrence tables; no separate reverse-causality inference is performed.',source:'Market-wise Historical Report'}}],
['matching-audit','Historical Matching Audit',matching],
['brain-memory','Brain Memory Report',memory],
['q1-q2-q3','Q1 / Q2 / Q3 Report',qReports],
['technical-audit','Technical Audit Report',tech],
['daily-research-summary','Final Daily Research Summary',daily]
];
const written=[];
for(const[id,title,data]of reports)written.push({id,title,...saveReport(id,title,data,markdownSummary(data))});
writeAtomic(MEMORY_FILE,JSON.stringify(memory)+'\n');
writeAtomic(STATE_FILE,JSON.stringify({updated:new Date().toISOString(),markets:Object.fromEntries(Object.entries(loaded.byMarket).map(([market,rows])=>[market,{lastDate:rows.at(-1)?.date||null,records:rows.length}]))})+'\n');
writeAtomic(path.join(REPORT_DIR,'source-manifest-v29.json'),JSON.stringify(tech.sourceManifest)+'\n');
console.log(JSON.stringify({reports:written,integrity:{markets:integrity.totalMarkets,records:integrity.totalRecords,invalid:integrity.invalidRecords,duplicates:integrity.duplicateRecordCount},lineResearch:lineResearch.markets.map(x=>({market:x.market,lines:x.lineCount})),testsPassed:test.status===0,runtimeMs:tech.runtimeMs},null,2));
if(test.status!==0)process.exitCode=1;
}

if(require.main===module)runResearch();
module.exports={analyzeMarket,buildLineResearch,evaluateLineWalkForward,sangamResearch,runResearch,LINE_TYPES,LINE_IMPLEMENTATION};
