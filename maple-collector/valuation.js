(function(root){
 'use strict';
 const finite=n=>typeof n==='number'&&Number.isFinite(n);
 const nonnegative=n=>finite(n)&&n>=0;
 const grades=['레어','에픽','유니크','레전드리'];
 const chanceCache=new WeakMap();
 const E=root.MapleEnhancement||(typeof require==='function'?require('./enhancement.js'):null);
 const M=root.MapleMarketAdjustments||(typeof require==='function'?require('./market-adjustments.js'):null);
 const P=root.MaplePurchaseCost||(typeof require==='function'?require('./purchase-cost.js'):null);
 function potential(p){let cooldown=0,int=0;for(const line of p?.lines||[]){if(line.stat==='스킬 재사용 대기시간'&&line.unit==='초')cooldown-=line.value;if(['INT','올스탯'].includes(line.stat)&&line.unit==='%')int+=line.value;}return {cooldown,int};}
 function features(row){const d=row.details;return {star:d?.starforce,...potential(d?.potential),additional:potential(d?.additionalPotential),scissors:d?.scissors?.remaining};}
 function starStatesFromReference(reference,replacementCost){
   if(!reference)return {};
   if(reference.itemName!=='에테르넬 메이지햇'||reference.level!==250)throw Error('강화 자료의 장비 조건 불일치');
   return Object.fromEntries(Object.entries(reference.steps).map(([stage,row])=>{const p=row.successPercent/100,d=row.destroyPercent/100;return [stage,{cost:row.cost,transitions:[{p,to:String(Number(stage)+1)},{p:1-p-d,to:stage},{kind:'destroy',p:d,to:d>0?'12':stage,costSource:'replacement',cost:d>0?(nonnegative(replacementCost)?replacementCost:null):0}]}];}));
 }
 // Finite absorbing Markov chain. A transition may include a replacement/restore cost.
 function expectedCost(states,start,target){
   if(start===target)return 0;
   const reachable=new Set(),visit=id=>{if(id===target||reachable.has(id))return;if(!states[id])throw Error('강화 단계 '+id+'의 확률/비용 없음');reachable.add(id);for(const t of states[id].transitions||[])if(t.p>0)visit(t.to);};visit(start);
   const ids=[...reachable],n=ids.length;if(n>100)throw Error('강화 상태가 너무 많습니다.');
   const index=new Map(ids.map((id,i)=>[id,i]));
   const matrix=ids.map((id,i)=>{const s=states[id];if(!nonnegative(s.cost)||!s.transitions?.length)throw Error('강화 비용/확률 미입력');const row=Array(n+1).fill(0);row[i]=1;row[n]=s.cost;let sum=0;for(const t of s.transitions){if(!nonnegative(t.p)||!nonnegative(t.cost===undefined?0:t.cost))throw Error('강화 확률/복구 비용 미입력 또는 오류');sum+=t.p;row[n]+=t.p*(t.cost??0);if(t.p>0&&t.to!==target)row[index.get(t.to)]-=t.p;}if(Math.abs(sum-1)>1e-7)throw Error('강화 확률의 합은 100%여야 합니다.');return row;});
   for(let col=0;col<n;col++){let pivot=col;for(let i=col+1;i<n;i++)if(Math.abs(matrix[i][col])>Math.abs(matrix[pivot][col]))pivot=i;if(Math.abs(matrix[pivot][col])<1e-12)throw Error('목표 도달이 보장되지 않는 강화 경로');[matrix[col],matrix[pivot]]=[matrix[pivot],matrix[col]];const scale=matrix[col][col];for(let j=col;j<=n;j++)matrix[col][j]/=scale;for(let i=0;i<n;i++)if(i!==col){const factor=matrix[i][col];for(let j=col;j<=n;j++)matrix[i][j]-=factor*matrix[col][j];}}
   const result=matrix[index.get(start)][n];if(!nonnegative(result))throw Error('강화 기댓값을 계산할 수 없습니다.');return result;
 }
 function cubeChance(tables,goal){
   if(tables?.length!==3)throw Error('공식 옵션 확률표 없음');
   const cacheKey=JSON.stringify(goal);if(chanceCache.get(tables)?.has(cacheKey))return chanceCache.get(tables).get(cacheKey);
   const parsed=tables.map(table=>table.map(([text,p])=>({text,p:parseFloat(p)/100})));
   if(parsed.some(table=>Math.abs(table.reduce((n,x)=>n+x.p,0)-1)>0.001))throw Error('옵션 확률표 합계 오류');
   let chance=0;
   const group=text=>text.includes('쓸만한')?'skill':text.includes('피격 후 무적시간')?'invincible':/피격 시.*데미지.*무시/.test(text)?'ignoreDamage':/피격 시.*무적/.test(text)?'hitInvincible':null;
   const limits={skill:1,invincible:1,ignoreDamage:2,hitInvincible:2};
   function walk(depth,chosen,prob){if(depth===3){let cooldown=0,int=0;for(const x of chosen){const c=x.text.match(/^스킬 재사용 대기시간 -(\d+)초$/),s=x.text.match(/^(?:INT|올스탯) \+(\d+)%$/);if(c)cooldown+=+c[1];if(s)int+=+s[1];}if(cooldown>=goal.cooldown&&int>=goal.int)chance+=prob;return;}
     const allowed=parsed[depth].filter(x=>!group(x.text)||chosen.filter(y=>group(y.text)===group(x.text)).length<limits[group(x.text)]);
     const sum=allowed.reduce((n,x)=>n+x.p,0);for(const x of allowed)walk(depth+1,[...chosen,x],prob*x.p/sum);
   }walk(0,[],1);if(!chanceCache.has(tables))chanceCache.set(tables,new Map());chanceCache.get(tables).set(cacheKey,chance);return chance;
 }
 function geometric(p,cost,cap=null){if(!(p>0&&p<=1)||!nonnegative(cost))throw Error('재설정 확률/비용 미확인');if(cap!==null&&(!Number.isInteger(cap)||cap<1))throw Error('등급 보장 횟수 오류');const trials=cap===1?1:cap===null?1/p:(1-Math.pow(1-p,cap))/p;return {mean:cost*trials,p90:cost*(p===1?1:Math.min(cap??Infinity,Math.ceil(Math.log(.1)/Math.log1p(-p))))};}
 const potentialQuantileCache=new Map();
 // Exact finite rank-up distribution plus a geometric option-roll distribution.
 // No percentile addition: the CDF is evaluated for their combined cost.
 function potentialPercentile(steps,roll=null,probability=.6){
   if(!(probability>0&&probability<1))throw Error('잠재 비용 분위수 오류');
   for(const step of [...steps,...(roll?[roll]:[])])if(!(step.p>0&&step.p<=1)||!Number.isSafeInteger(step.cost)||step.cost<0)throw Error('잠재 확률/1회 비용 오류');
   for(const step of steps)if(!Number.isInteger(step.cap)||step.cap<1)throw Error('등급 보장 횟수 오류');
   const key=JSON.stringify([steps,roll,probability]);if(potentialQuantileCache.has(key))return potentialQuantileCache.get(key);
   let distribution=new Map([[0,1]]);
   for(const step of steps){const next=new Map();let remaining=1;
     for(let n=1;n<=step.cap;n++){const chance=n===step.cap?remaining:remaining*step.p;remaining*=1-step.p;if(chance===0)continue;for(const [cost,p]of distribution){const total=cost+n*step.cost;if(!Number.isSafeInteger(total))throw Error('잠재 비용 범위 초과');next.set(total,(next.get(total)||0)+p*chance);}}
     distribution=next;
   }
   const outcomes=[...distribution],logFailure=roll?.p===1?-Infinity:Math.log1p(-(roll?.p||0));
   const cdf=budget=>{let sum=0;for(const [cost,p]of outcomes){const left=budget-cost;if(left<0)continue;if(!roll||roll.cost===0){sum+=p;continue;}const n=Math.floor(left/roll.cost);if(n>0)sum+=p*(roll.p===1?1:-Math.expm1(n*logFailure));}return Math.min(1,sum);};
   const trials=!roll||roll.cost===0?0:roll.p===1?1:Math.ceil(Math.log1p(-probability)/logFailure);
   let high=Math.max(...outcomes.map(x=>x[0]))+(roll?.cost||0)*trials,low=0;
   if(!Number.isSafeInteger(high))throw Error('잠재 비용 범위 초과');
   while(cdf(high)+1e-12<probability){high+=(roll?.cost||1);if(!Number.isSafeInteger(high))throw Error('잠재 비용 범위 초과');}
   while(low<high){const mid=low+Math.floor((high-low)/2);if(cdf(mid)+1e-12>=probability)high=mid;else low=mid+1;}
   const result={cost:low,probability,method:'discrete-cdf',cdfAtCost:cdf(low),cdfBelowCost:cdf(low-1),rankStates:distribution.size};
   if(!steps.length&&roll&&roll.cost>0)result.rollTrials=low/roll.cost;
   if(potentialQuantileCache.size>=64)potentialQuantileCache.delete(potentialQuantileCache.keys().next().value);potentialQuantileCache.set(key,result);return result;
 }
 function potentialCost(p,goal,profile){
   const f=potential(p),minimumGrade=goal.grade?grades.indexOf(goal.grade):0;
   if(minimumGrade<0)throw Error('목표 잠재 등급 오류');
   if(f.cooldown>=goal.cooldown&&f.int>=goal.int&&Math.max(0,grades.indexOf(p?.grade))>=minimumGrade)return {mean:0,p90:0,cost:0,p60:{cost:0,probability:.6,method:'already-satisfied'}};
   if(!profile)throw Error('잠재 확률/비용 자료 없음');let cost=0,grade=grades.indexOf(p?.grade);const steps=[];
   // User policy: initial potential granting is always free; rerolls/rank-ups still cost mesos.
   if(grade<0)grade=0;
   const targetGrade=goal.cooldown>0||goal.int>0?3:minimumGrade;
   for(let i=grade;i<targetGrade;i++){const step=profile.rankUps?.[i];if(!step||!nonnegative(step.cost))throw Error('등급 상승 비용/확률 미입력');const stack=profile.stacks?.[i]??0;if(!Number.isInteger(stack)||stack<0||stack>=step.cap)throw Error('등급 상승 누적 횟수를 확인하세요.');const rank={p:Math.min(1,step.p*(profile.miracle?2:1)),cost:Math.ceil(step.cost),cap:step.cap-stack};steps.push(rank);cost+=geometric(rank.p,rank.cost,rank.cap).mean;}
   if(!(goal.cooldown>0||goal.int>0)){const p60=potentialPercentile(steps);return {mean:cost,p90:null,rankUpMean:cost,p60,cost:p60.cost};}
   if(!nonnegative(profile.rollCost))throw Error('잠재 재설정 비용 미확인');
   const chance=cubeChance(profile.tables,goal),rollCost=Math.ceil(profile.rollCost),roll=geometric(chance,rollCost),p60=potentialPercentile(steps,{p:chance,cost:rollCost});
   return {mean:cost+roll.mean,p90:grade===3?roll.p90:null,chance,rankUpMean:cost,p60,cost:p60.cost};
 }
 function directCompletion(row,target,profile){
   const reasons=[],parts={scroll:0},d=row.details,f=features(row);
   if(row.name!==target.name)return {reasons:['목표 아이템과 다름'],mean:null,cost:null};
   if(row.name!=='에테르넬 메이지햇'||!/^Lv\. (?:250|\d+\s*\(250\s*[−-])/.test(d?.requiredLevelText||''))return {reasons:['현재 확률표는 250레벨 에테르넬 메이지햇 전용입니다.'],mean:null,cost:null};
   if(!d||row.detailStatus!=='complete')return {reasons:['상세 수집 미완료'],mean:null,cost:null};
   if(profile.scrollPlan){const plan=profile.scrollPlan,signature=JSON.stringify([d.scrollEnhancement,d.stats,d.starforce]);if(plan.signature!==signature||!nonnegative(plan.cost)||!nonnegative(plan.mean))reasons.push('주문서 제작 계획을 현재 매물로 다시 계산하세요.');else {parts.scroll=plan.cost;parts.scrollPlan=plan;}}
   const work=d.scrollEnhancement;
   if(!work||![work.successful,work.remaining,work.recoverable].every(n=>Number.isInteger(n)&&n>=0)){
     reasons.push('주문서 강화 상태 미확인');
   }else if(!parts.scrollPlan&&(work.remaining||work.recoverable||!work.successful)){
     if(nonnegative(profile.scrollCompletionCost))parts.scroll=profile.scrollCompletionCost;
     else reasons.push('주문서 강화 완료 비용 필요 · 잔여 및 복구 횟수를 확인하세요.');
   }
   if(!Number.isInteger(f.star))reasons.push('스타포스 미확인');
   else if(f.star<target.star-(profile.starTolerance||0)){
     if(profile.basePrice){const replacementCost=P.total(profile.basePrice,'buy');profile={...profile,replacementCost,starStates:Object.fromEntries(Object.entries(profile.starStates||{}).map(([k,s])=>[k,{...s,transitions:(s.transitions||[]).map(t=>t.costSource==='replacement'?{...t,cost:replacementCost}:t)}]))};if(replacementCost===null)reasons.push('노작 가격의 월드 거래 미확인 · 복구 비용 적용 보류');}
     try{if(profile.enhancement){parts.starPlan=E.quote(profile.starReference,f.star,target.star,profile.replacementCost,profile.enhancement,expectedCost);parts.star=parts.starPlan.p60.cost;}else {const states={...starStatesFromReference(profile.starReference,profile.replacementCost),...profile.starStates};parts.starPlan={mean:expectedCost(states,String(f.star),String(target.star)),p60:E.percentile(states,f.star,target.star),policy:{},policyBasis:'manual',warnings:[]};parts.star=parts.starPlan.p60.cost;}}catch(e){reasons.push(e.message);}
   }else parts.star=0;
   for(const [key,goal] of [['potential',target.potential],['additionalPotential',target.additionalPotential]])try{parts[key]=potentialCost(d[key],{...goal,int:Math.max(0,goal.int-(profile.intTolerance||0))},profile[key]);}catch(e){reasons.push((key==='potential'?'잠재: ':'에디셔널: ')+e.message);}
   return {reasons,parts,costBasis:'sum-of-component-p60',knownCost:[parts.star,parts.potential?.cost,parts.additionalPotential?.cost].every(nonnegative)?parts.scroll+parts.star+parts.potential.cost+parts.additionalPotential.cost:null,cost:reasons.length?null:parts.scroll+parts.star+parts.potential.cost+parts.additionalPotential.cost,mean:reasons.length?null:(parts.scrollPlan?.mean??parts.scroll)+(parts.starPlan?.mean??parts.star)+parts.potential.mean+parts.additionalPotential.mean};
 }
 function potentialSatisfied(p,goal){const f=potential(p),grade=goal.grade?grades.indexOf(goal.grade):0;return grade>=0&&f.cooldown>=goal.cooldown&&f.int>=goal.int&&Math.max(0,grades.indexOf(p?.grade))>=grade;}
 function transferReference(record){const b=record.batch;return {row:record.row,batch:{mode:b.mode,collectedAt:b.collectedAt,marketContext:b.marketContext,collectionId:b.collectionId,collectionRole:b.collectionRole,craftRoute:b.craftRoute,page:b.page}};}
 function individualCompletion(row,target,profile,context={}){
   const direct=directCompletion(row,target,profile),enabled=profile.potentialTransfer?.enabled===true;
   const result={...direct,selectedMethod:'direct',directCost:direct.cost,directCompletion:direct,transferCandidates:[],transferBlockers:[],selectedTransferId:null,transferredRow:null};
   if(!enabled)return result;
   const block=reason=>{if(!result.transferBlockers.includes(reason))result.transferBlockers.push(reason);};
   const record=context.record,now=context.now??Date.now();
   // A present-day donor cannot be added to the cost of an already sold item.
   if(record?.batch?.mode!=='buy'){block(record?.batch?.mode==='price'?'과거 판매 기록에는 현재 매물의 잠재 전승을 적용하지 않습니다.':'전승 비교에 필요한 현재 매물의 수집 근거가 없습니다.');return result;}
   const goal={...target.potential,int:Math.max(0,target.potential.int-(profile.intTolerance||0))};
   if(potentialSatisfied(row.details?.potential,goal)){block('현재 잠재능력이 목표를 충족해 기존 옵션을 유지합니다.');return result;}
   const T=root.MaplePotentialTransfer||(typeof require==='function'?require('./potential-transfer.js'):null);
   if(!T){block('잠재 전승 가능 여부 확인 기능을 불러오지 못했습니다.');return result;}
   const scroll=T.quoteScroll(profile.potentialTransfer.scrollQuote,{marketContext:record.batch.marketContext,now});
   for(const reason of scroll.reasons||[])block(reason);
   // Keep the verified donor-search observation even when the same listing was
   // first collected as a target. One physical listing remains one candidate.
   const donorGroups=new Map();
   for(const donor of context.records||[])if(donor.batch?.mode==='buy'&&donor.row?.name===target.name&&potentialSatisfied(donor.row.details?.potential,goal)){
     const key=T.fingerprint(donor.row);if(!donorGroups.has(key))donorGroups.set(key,[]);donorGroups.get(key).push(donor);
   }
   if(!donorGroups.size)block('목표 잠재능력을 보유한 현재 전승 재료 매물이 없습니다.');
   for(const observations of donorGroups.values()){
     const ordered=[...observations].sort((a,b)=>Date.parse(b.batch.collectedAt)-Date.parse(a.batch.collectedAt));
     const allowed=x=>T.extractionEvidence(x.row,x.batch).allowed;
     // A captured extraction prohibition outranks a positive search filter.
     const donor=ordered.find(x=>allowed(x)===false)||ordered.find(x=>allowed(x)===true)||ordered[0];
     const prepared=T.prepare(row,donor.row,{receiverBatch:record.batch,donorBatch:donor.batch,now});
     const id=JSON.stringify([donor.batch.collectionId||donor.batch.collectedAt,donor.batch.craftRoute,donor.batch.page,donor.row.row]);
     const candidate={id,donor:transferReference(donor),eligible:false,selected:false,status:prepared.status,cost:null,mean:null,knownCost:null,parts:null,receiverRankUp:null,donorCost:prepared.donorCost??null,scrollCost:scroll.cost??null,donorPurchaseCost:prepared.donorPurchaseCost??null,scrollPurchaseCost:scroll.purchaseCost??null,transferredRow:prepared.transferredRow||null,reasons:[...(prepared.reasons||[]),...(scroll.reasons||[])],preparation:[...(prepared.preparation||[]),...(scroll.preparation||[])]};
     if(observations.some(x=>context.donorExclusions?.has(x.row)))candidate.reasons.push('전승 재료가 저가 이상치로 분류되어 비용 비교에서 제외됩니다.');
     if(prepared.eligible&&prepared.transferredRow&&scroll.usable&&!candidate.reasons.length){
       // Recompute all remaining work on the projected receiver. Its upper
       // potential is already the donor's; charge ONLY receiver rank-up here.
       const after=directCompletion(prepared.transferredRow,target,profile);
       candidate.reasons.push(...after.reasons);
       if(after.parts?.potential?.cost!==0)candidate.reasons.push('전승 후 잠재능력이 목표를 충족하지 않아 경로 계산을 보류합니다.');
       try{candidate.receiverRankUp=potentialCost(row.details?.potential,{grade:'레전드리',cooldown:0,int:0},profile.potential);}catch(e){candidate.reasons.push('전승 전 수신 장비 등급업: '+e.message);}
       const fees=[candidate.donorCost,candidate.scrollCost];
       if(!fees.every(n=>Number.isSafeInteger(n)&&n>=0))candidate.reasons.push('전승 재료 또는 스크롤의 관세 포함 비용 미확인');
       if(after.parts&&candidate.receiverRankUp&&fees.every(nonnegative))candidate.parts={...after.parts,potential:candidate.receiverRankUp,potentialTransfer:{cost:fees[0]+fees[1],donorCost:fees[0],scrollCost:fees[1]}};
       const amounts=[after.knownCost,candidate.receiverRankUp?.cost,...fees];
       if(amounts.every(nonnegative)){candidate.knownCost=amounts.reduce((a,b)=>a+b,0);if(!Number.isSafeInteger(candidate.knownCost))candidate.reasons.push('전승 제작 비용 범위 초과');}
       if(!candidate.reasons.length&&nonnegative(after.cost)&&nonnegative(candidate.receiverRankUp?.cost)){
         candidate.cost=after.cost+candidate.receiverRankUp.cost+fees[0]+fees[1];
         candidate.mean=after.mean+candidate.receiverRankUp.mean+fees[0]+fees[1];
         candidate.eligible=Number.isSafeInteger(candidate.cost)&&nonnegative(candidate.mean);
         if(!candidate.eligible){candidate.cost=candidate.mean=null;candidate.reasons.push('전승 제작 비용 범위 초과');}
       }
     }
     candidate.reasons=[...new Set(candidate.reasons)];
     candidate.status=candidate.eligible?'conditional':'blocked';
     for(const reason of candidate.reasons)block(reason);
     result.transferCandidates.push(candidate);
   }
   const best=result.transferCandidates.filter(x=>x.eligible).sort((a,b)=>a.cost-b.cost||a.id.localeCompare(b.id))[0];
   if(best)result.transferBlockers=[];
   // Equal-cost plans retain the original potential; an incomplete direct quote
   // does not prevent a fully evidenced transfer plan from being compared.
   if(best&&(direct.cost===null||best.cost<direct.cost)){
     best.selected=true;
     Object.assign(result,{reasons:[],parts:best.parts,cost:best.cost,knownCost:best.knownCost,mean:best.mean,costBasis:'sum-of-component-p60',selectedMethod:'potential-transfer',selectedTransferId:best.id,transferredRow:best.transferredRow});
   }
   return result;
 }
 // INT is the only interchangeable attribute. Neither rank, cooldown nor a
 // stat shortfall tolerance can fill a deficit in the requested total.
 function combinedCheck(row,target,profile){
   const d=row.details,f=features(row),a=target.potential,b=target.additionalPotential;
   const topGap=Math.max(0,a.int-f.int),addGap=Math.max(0,b.int-f.additional.int);
   const sum=f.int+f.additional.int,minimum=a.int+b.int;
   const reason=[];
   const separateShortfall=Math.max(topGap,addGap)>(profile.intTolerance||0);
   if(!separateShortfall)return null;
   if(!d||row.detailStatus!=='complete'||!Number.isInteger(f.star))reason.push('상세 옵션 또는 스타포스 미확인');
   for(const [label,p,g] of [['윗잠',d?.potential,a],['에디',d?.additionalPotential,b]]){
     if(!grades.includes(p?.grade)||!p.lines?.length)reason.push(label+' 등급 또는 옵션 미확인');
     else if(!potentialSatisfied(p,{...g,int:0}))reason.push(label+' 쿨감 또는 등급 미달');
   }
   if(!finite(sum)||sum<minimum)reason.push('INT 합산 목표 미달');
   const s=d?.scrollEnhancement;
   if(!s||![s.successful,s.remaining,s.recoverable].every(n=>Number.isInteger(n)&&n>=0))reason.push('주문서 작 상태 미확인');
   else if(!(s.successful>0&&s.remaining===0&&s.recoverable===0)&&!profile.scrollPlan)reason.push('미완성 작에 적용한 주문서 제작 계획 필요');
   return {topGap,addGap,top:f.int,add:f.additional.int,sum,minimum,reason,
     largeGap:Math.max(topGap,addGap)>tierPolicy.keepGap,selected:false};
 }
 function completion(row,target,profile,context={}){
   const strict=individualCompletion(row,target,profile,context);
   if(profile.allowCombinedInt!==true||row.name!==target.name)return strict;
   const keep=combinedCheck(row,target,profile);
   if(!keep)return strict;
   if(!keep.reason.length){
     // Price the original item again without asking for new potential rolls.
     // All star and scroll checks (including a signature-bound plan) remain.
     const noReroll={...target,potential:{...target.potential,int:0},additionalPotential:{...target.additionalPotential,int:0}};
     const accepted=directCompletion(row,noReroll,profile);
     if(accepted.cost===null)keep.reason.push(...accepted.reasons);
     else if(keep.largeGap){
       keep.referenceCost=accepted.cost;
       keep.reason.push('개별 INT 부족분이 '+tierPolicy.keepGap+'%p를 넘어 합산은 비용만 참고합니다.');
     }
     else if(strict.cost!==null&&accepted.cost>=strict.cost)keep.reason.push('개별 목표 경로가 같거나 더 저렴합니다.');
     else {
       keep.selected=true;
       keep.reason.push(strict.cost==null?'합산 목표 충족 · 개별 재설정 비용 미확인':'합산 목표 충족 · 기존 윗잠과 에디 유지');
       return {...strict,...accepted,combined:keep,individualCost:strict.cost,individualMethod:strict.selectedMethod,
         selectedMethod:accepted.cost>0||accepted.parts.scrollPlan?'combined-partial':'combined-keep',
         selectedTransferId:null,transferredRow:null,transferCandidates:strict.transferCandidates.map(t=>({...t,selected:false}))};
     }
   }
   return {...strict,combined:keep};
 }
 function residual(row){return JSON.stringify([row.details?.stats?.map(s=>[s.name,s.unit,s.base,s.scroll,s.additional]).sort(),row.details?.scrollEnhancement,row.details?.tradeRestrictions]);}
 function distance(a,b){const x=features(a),y=features(b);if(a.name!==b.name||!finite(x.star)||!finite(y.star))return Infinity;return Math.abs(x.star-y.star)/5+Math.abs(x.cooldown-y.cooldown)/2+Math.abs(x.int-y.int)/10+Math.abs(x.additional.cooldown-y.additional.cooldown)+Math.abs(x.additional.int-y.additional.int)/7;}
 const verdicts=Object.freeze(['적극 추천','구매 적합','구매 고려','비추천','판단 보류']);
 const tierPolicy=Object.freeze({
   recentDays:45,minSales:3,minListings:1,strongListings:3,minVetoListings:2,minSaleDates:2,maxSaleSpread:1.5,
   halfLifeDays:7,trendDays:7,trendIntGap:2,minTrendDates:2,maxWeight:.4,trendPrior:4,maxTrendShift:.15,
   fit:.05,ceiling:.10,advantage:.05,suspicious:.20,budgetBand:.10,
   combinedIntGap:2,individualIntGap:6,intGain:2,nearPremium:.05,
   keepGap:2,goalExcess:2,goalListings:2,goalCaution:.30,goalReject:.50
 });
 const medianPrice=list=>list.length?(list[(list.length-1)>>1].normalized+list[list.length>>1].normalized)/2:null;
 const byCost=(a,b)=>a.normalized-b.normalized;
 const canonical=values=>JSON.stringify(values.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));
 // Auction dates are calendar dates in Korea, not UTC timestamps.
 function saleAge(row,now){
   const date=Date.parse(row.date);
   if(!finite(date)||new Date(date).toISOString().slice(0,10)!==row.date)return Infinity;
   return Math.floor((now+9*3600000)/86400000)-date/86400000;
 }
 // Preserve the observed option signature before projecting any work. Changes in
 // date, W, price, remaining scissors or the order of potential lines do not
 // establish an independent item. Ignore tooltip rendering metadata.
 function tierState(record,goal,now){
   const {row,completionCost:c,normalized}=record,d=row.details;
   if(!finite(normalized)||normalized<=0||!d?.stats?.length||!d.scrollEnhancement||
       d.stats.some(s=>!finite(s.total)||s.sumMatches===false||s.unknownComponents?.length))return null;
   const f=features(row),s=d.scrollEnhancement,parts=c.parts;
   if(!Number.isInteger(f.scissors)||!Number.isInteger(d.scissors.maximum)||f.scissors<0||f.scissors>d.scissors.maximum||
       ![s.successful,s.remaining,s.recoverable].every(v=>Number.isInteger(v)&&v>=0))return null;
   const lines=p=>(p?.lines||[]).map(l=>[l.stat,l.value,l.unit,l.stat&&finite(l.value)?null:l.text]);
   const potentialKey=p=>[p?.grade,canonical(lines(p))];
   const extras=p=>canonical(lines(p).filter(([stat,,unit])=>!(stat==='INT'&&unit==='%')&&!(stat==='스킬 재사용 대기시간'&&unit==='초')));
   const stats=canonical(d.stats.map(v=>[v.name,v.unit,v.total,v.base,v.starforce,v.scroll,v.additional]));
   const scroll=[s.successful,s.remaining,s.recoverable];
   const fingerprint=JSON.stringify([f.star,scroll,potentialKey(d.potential),potentialKey(d.additionalPotential),stats]);
   const work=JSON.stringify([scroll,canonical(d.stats.filter(v=>v.scroll).map(v=>[v.name,v.unit,v.scroll])),d.scissors.maximum]);
   const stat=(name,source)=>d.stats.find(v=>v.name===name)?.[source]??0;
   const equivalent=source=>stat('INT',source)+.1*stat('LUK',source)+10*stat('올스탯',source)+3*stat('마력',source);
   const flame=equivalent('additional'),scrollScore=equivalent('scroll');
   const upper=parts.potential.cost>0?goal.potential:f,lower=parts.additionalPotential.cost>0?goal.additionalPotential:f.additional;
   // Reroll paths with a stat/cooldown target use the Legendary probability
   // table. A grade-only upgrade stops at the requested grade.
   const gradeAfter=(part,original,goal)=>part.cost>0?(part.chance?'레전드리':goal.grade):original?.grade;
   const collected=Date.parse(record.batch.collectedAt);
   const age=record.batch.mode!=='price'?0:
     !finite(collected)||collected>now||saleAge(row,collected)<0?Infinity:saleAge(row,now);
   return {fingerprint,work,flame,scrollScore,star:parts.star>0?goal.star:f.star,scissors:f.scissors,
     completedWork:s.successful>0&&s.remaining===0&&s.recoverable===0&&!parts.scrollPlan,
     top:upper.int,add:lower.int,cool:upper.cooldown,extraCool:lower.cooldown,
     upperGrade:gradeAfter(parts.potential,d.potential,goal.potential),
     lowerGrade:gradeAfter(parts.additionalPotential,d.additionalPotential,goal.additionalPotential),
     other:JSON.stringify([extras(d.potential),extras(d.additionalPotential),d.tradeRestrictions]),
     total:record.purchasePrice+c.cost,observed:c.cost===0&&!parts.scrollPlan&&s.successful>0&&!s.remaining&&!s.recoverable,age,
     knownOptions:!parts.scroll&&!parts.potential.cost&&!parts.additionalPotential.cost};
 }
 // This extension only models the mage hat. Keep identical scroll work and
 // cooldowns; unknown future reroll lines cannot establish a performance win.
 function similar(a,b,p){
   return a.work===b.work&&a.star===b.star&&a.cool===b.cool&&a.extraCool===b.extraCool&&
     Math.abs(a.top-b.top)<=p.individualIntGap&&Math.abs(a.add-b.add)<=p.individualIntGap&&
     Math.abs(a.top+a.add-b.top-b.add)<=p.combinedIntGap;
 }
 function completedDistance(q,v){
   if(!q||q.observed||!v?.observed)return Infinity;
   return Math.abs(q.star-v.star)/5+Math.abs(q.cool-v.cool)/2+Math.abs(q.top-v.top)/10+
     Math.abs(q.extraCool-v.extraCool)+Math.abs(q.add-v.add)/7;
 }
 // Ranking is downstream of the verdict. Do not add stars, potential, work
 // and flames into a score where a large flame can offset a missing star.
 function strength(s){
   return s&&[s.star,s.extraCool,s.add,s.cool,s.top,Number(s.completedWork),s.scrollScore,s.scissors,s.flame];
 }
 function compareStrength(a,b){
   for(let i=0;i<a.length;i++)if(a[i]!==b[i])return b[i]-a[i];
   return 0;
 }
 function rankRecommendations(rows,p=tierPolicy){
   const output=[],byTotal=(a,b)=>(a.purchaseAndCraft??Infinity)-(b.purchaseAndCraft??Infinity);
   for(const label of verdicts){
     const group=rows.filter(x=>x.verdict===label).sort(byTotal);
     if(label==='판단 보류'||label==='비추천'){output.push(...group);continue;}
     // Fixed bands anchored at the cheapest W-inclusive completion in each
     // group, not pairwise comparisons (A≈B and B≈C need not imply A≈C).
     for(let i=0;i<group.length;){
       const ceiling=group[i].purchaseAndCraft*(1+p.nearPremium)*(1+4*Number.EPSILON);
       let j=i+1;
       while(j<group.length&&group[j].purchaseAndCraft<=ceiling)j++;
       output.push(...group.slice(i,j).sort((a,b)=>compareStrength(a.strength,b.strength)||byTotal(a,b)));
       i=j;
     }
   }
   return output;
 }
 function referenceOrder(q,states,a,b){
   const x=states.get(a),y=states.get(b);
   if(!q||!x||!y)return Number(!!y)-Number(!!x);
   // Closest projected star level and potential first, even when the
   // purchase itself needs work. Never suppress a peer for its flame.
   for(const key of ['star','extraCool','add','cool','top','completedWork','scrollScore','scissors']){
     const delta=Math.abs(q[key]-x[key])-Math.abs(q[key]-y[key]);
     if(delta)return delta;
   }
   return x.total-y.total||y.flame-x.flame;
 }
 function advantage(a,b,p,compareListing=false){
   if(!a.knownOptions||!b.knownOptions||a.other!==b.other||a.work!==b.work||a.star<b.star||
       (!compareListing&&a.scissors<b.scissors)||a.top<b.top||a.add<b.add||a.cool<b.cool||a.extraCool<b.extraCool)return null;
   return {better:a.star>b.star||a.cool>b.cool||a.extraCool>b.extraCool||
     a.top+a.add-b.top-b.add>=p.intGain};
 }
 function weightedMedian(values){
   const ordered=[...values].sort((a,b)=>a.value-b.value);
   const half=ordered.reduce((sum,x)=>sum+x.weight,0)/2;
   let running=0;
   for(const [i,x] of ordered.entries()){
     running+=x.weight;
     if(Math.abs(running-half)<1e-12&&ordered[i+1])return (x.value+ordered[i+1].value)/2;
     if(running>=half)return x.value;
   }
   return null;
 }
 // Cap an isolated recent sale's influence and redistribute the remaining
 // weight in proportion to recency. Fewer than three sales are reference only.
 function ageWeights(samples,p){
   let remaining=1,active=samples;
   if(samples.length<p.minSales){for(const x of samples)x.weight=1/samples.length;return;}
   while(active.length){
     const total=active.reduce((sum,x)=>sum+x.weight,0);
     for(const x of active)x.weight=remaining*x.weight/total;
     const capped=active.filter(x=>x.weight>p.maxWeight);
     if(!capped.length)break;
     for(const x of capped)x.weight=p.maxWeight;
     remaining-=p.maxWeight*capped.length;
     active=active.filter(x=>!capped.includes(x));
   }
 }
 // Called on independent, observed sales of one item and market only. Amounts
 // already include W and the selected option/scissors normalization. Never
 // multiply the final quote by a trend, or charge W or crafting a second time.
 function saleEstimate(recent,states,marketUsable,sameBand,p){
   const samples=recent.map(x=>{
     const v=states.get(x),d=x.row.details;
     // Similar() already fixes star count, scroll work and cooldowns. Compare
     // like-for-like potential lines across periods regardless of flames.
     const group=JSON.stringify([d.potential?.grade,d.additionalPotential?.grade,v.top,v.add,v.other]);
     return {group,day:x.row.date,age:v.age,value:x.normalized,weight:2**(-v.age/p.halfLifeDays)};
   });
   const plainMedian=medianPrice(recent);
   const freshCount=samples.filter(x=>x.age<p.trendDays).length;
   const counts={freshCount,olderCount:samples.length-freshCount};
   if(!sameBand){
     // Preserve the old price, including the exact midpoint for an even size.
     // Different grades can be comparable in value without sharing a trend.
     return {method:'similar-unweighted-median-v1',plainMedian,weightedMedian:null,value:plainMedian,
       ...counts,matchedCount:0,freshDates:0,olderDates:0,change:null,shift:0,
       prices:samples.map(x=>({date:x.day,age:x.age,weight:1/samples.length,factor:1,value:x.value}))};
   }
   ageWeights(samples,p);
   const weighted=weightedMedian(samples);
   const groups=new Map();
   for(const x of samples){
     if(!groups.has(x.group))groups.set(x.group,{fresh:[],past:[]});
     groups.get(x.group)[x.age<p.trendDays?'fresh':'past'].push(x);
   }
   const matched=new Set(),freshDays=new Set(),pastDays=new Set(),changes=[];
   let matchedCount=0;
   for(const [key,{fresh,past}] of groups){
     if(!fresh.length||!past.length)continue;
     matched.add(key);
     for(const x of fresh)freshDays.add(x.day);
     for(const x of past)pastDays.add(x.day);
     const count=Math.min(fresh.length,past.length);
     matchedCount+=count;
     // Each group is in price order. Use an unweighted median within each
     // period so the same date decay is not applied twice.
     const middle=list=>(list[(list.length-1)>>1].value+list[list.length>>1].value)/2;
     changes.push({value:middle(fresh)/middle(past)-1,weight:count});
   }
   const canAdjust=marketUsable&&matchedCount>=p.minSales&&
     Math.min(freshDays.size,pastDays.size)>=p.minTrendDates;
   const change=canAdjust?weightedMedian(changes):null;
   const shift=canAdjust?Math.max(-p.maxTrendShift,Math.min(p.maxTrendShift,change*matchedCount/(matchedCount+p.trendPrior))):0;
   const prices=samples.map(x=>{
     const factor=x.age>=p.trendDays&&matched.has(x.group)?1+shift:1;
     return {date:x.day,age:x.age,weight:x.weight,factor,value:x.value*factor};
   });
   return {method:'item-recent-weighted-median-v1',plainMedian,weightedMedian:weighted,
     value:weightedMedian(prices),...counts,matchedCount,
     freshDates:freshDays.size,olderDates:pastDays.size,change,shift,prices};
 }
 // A repeated sale of an at-least-as-good item sets a one-sided upper bound.
 // Preserve all the premium for superior options: adjust only the remaining
 // scissors of the W-inclusive purchase, never a hypothetical sale upgrade.
 function noWorseSale(v,q,p){
   return v.completedWork&&q.completedWork&&v.star===q.star&&
     grades.includes(q.upperGrade)&&grades.includes(q.lowerGrade)&&
     grades.indexOf(v.upperGrade)>=grades.indexOf(q.upperGrade)&&
     grades.indexOf(v.lowerGrade)>=grades.indexOf(q.lowerGrade)&&advantage(v,q,p,true);
 }
 const aboveBand=(amount,price,p)=>amount>price*(1+p.ceiling)*(1+4*Number.EPSILON);
 function measuredSale(item,record,v,q,p){
   const adjusted=v.total*(item.factor/record.factor);
   if(!finite(adjusted)||adjusted<=0)return null;
   return {record,adjusted,cheaper:aboveBand(q.total,adjusted,p),weight:2**(-v.age/p.halfLifeDays)};
 }
 function saleBand(candidates,q,p,strict){
   const ordered=candidates.map(x=>x.adjusted).sort((a,b)=>a-b);
   const mid=ordered.length?(ordered[(ordered.length-1)>>1]+ordered[ordered.length>>1])/2:null;
   const peers=candidates.filter(x=>x.adjusted>=mid*p.suspicious);
   ageWeights(peers,p);
   const median=weightedMedian(peers.map(x=>({value:x.adjusted,weight:x.weight})));
   const cheaper=peers.filter(x=>x.cheaper);
   const days=new Set(cheaper.map(x=>x.record.row.date)).size;
   // Find the first price that supplies both enough independent items and
   // enough dates. This threshold also constrains the positive bid ceiling.
   let ceiling=null;
   if(strict&&peers.length>=p.minSales){
     const dates=new Set();
     for(const [i,x] of [...peers].sort((a,b)=>a.adjusted-b.adjusted).entries()){
       dates.add(x.record.row.date);
       if(i+1>=p.minSales&&dates.size>=p.minSaleDates){
         ceiling=Math.max(median,x.adjusted)*(1+p.ceiling);
         break;
       }
     }
   }
   return {peers,median,cheaper:cheaper.length,days,ceiling,
     triggered:days>=p.minSaleDates&&cheaper.length>=p.minSales&&aboveBand(q.total,median,p)};
 }
 // Estimate each item's own price from completed sales only. Never depend on
 // another listing's verdict or reuse the target's neighbor list for a rival.
 function saleEvidence(item,sales,states,p){
   const q=states.get(item),similarSales=[],inferior=[],superior=[];
   const seenSale=new Set(),seenInferior=new Set(),seenSuperior=new Set();
   if(q)for(const x of sales){
     const v=states.get(x);
     if(!v?.observed||v.age<0||v.age>p.recentDays||v.fingerprint===q.fingerprint)continue;
     if(similar(q,v,p)&&!seenSale.has(v.fingerprint)){
       similarSales.push(x);seenSale.add(v.fingerprint);
     }
     if(!seenSuperior.has(v.fingerprint)&&noWorseSale(v,q,p)&&item.factor>0&&x.factor>0){
       const measurement=measuredSale(item,x,v,q,p);
       if(measurement){
         seenSuperior.add(v.fingerprint);
         superior.push(measurement);
       }
     }
     if(!seenInferior.has(v.fingerprint)&&Math.abs(v.total-q.total)<=q.total*p.budgetBand&&advantage(q,v,p)?.better){
       inferior.push(x);seenInferior.add(v.fingerprint);
     }
   }
   similarSales.sort(byCost);
   // Define the trend locally around the projected item, without fixed
   // thresholds for endgame gear. Do not import another grade's price move.
   const peers=similarSales.filter(x=>{
     const v=states.get(x);
     return q.upperGrade&&q.lowerGrade&&v.upperGrade===q.upperGrade&&v.lowerGrade===q.lowerGrade&&
       Math.abs(v.top-q.top)<=p.trendIntGap&&Math.abs(v.add-q.add)<=p.trendIntGap;
   });
   const sameBand=peers.length>=p.minSales,recent=sameBand?peers:similarSales;
   const marketSpread=recent.length?recent.at(-1).normalized/recent[0].normalized:null;
   const marketUsable=recent.length>=p.minSales&&marketSpread<=p.maxSaleSpread;
   const marketTrend=saleEstimate(recent,states,marketUsable,sameBand,p),marketValue=marketTrend.value;
   marketTrend.sameBand=sameBand;
   marketTrend.bandCount=peers.length;
   marketTrend.similarCount=similarSales.length;
   marketTrend.previousMedian=medianPrice(similarSales);
   return {recent,inferior,marketSpread,marketUsable,marketTrend,marketValue,similarSales,superiorSales:saleBand(superior,q,p,true)};
 }
 // Soft warnings never change a verdict or spending limit. This comparison
 // may span potential grades, so it cannot establish a superior sale.
 function priceWarning(item,markets,states,ev,p){
   const q=states.get(item),reasons=[];
   const current=ev.currentUsable&&ev.currentRatio>1+p.ceiling&&ev.currentOverCount<p.minVetoListings;
   if(current)reasons.push('보정 총액이 유사 등록가 중앙값보다 '+p.ceiling*100+'% 넘게 높지만 해당 차이를 보인 매물은 '+ev.currentOverCount+'종입니다.');
   let sales=null;
   if(q.completedWork){
     const peers=markets.get(item).similarSales.filter(x=>states.get(x).completedWork);
     if(peers.length>=p.minSales){
       const band=saleBand(peers.map(x=>measuredSale(item,x,states.get(x),q,p)).filter(Boolean),q,p,false);
       if(band.triggered){
         sales=band;
         reasons.push('완성 비용이 유사 실거래 가중 중앙값과 '+band.days+'일에 걸친 판매가 '+band.cheaper+'종보다 각각 '+p.ceiling*100+'% 넘게 높습니다.');
       }
     }
   }
   return reasons.length?{current,sales,reasons}:null;
 }
 function listingCheck(record,own,p){
   // Undo this listing's normalization, not the conversion to the target's
   // remaining scissors. Its purchasePrice already includes the W surcharge.
   const total=record.purchasePrice;
   const quote=own.marketUsable&&record.priceScale>0?(own.marketValue-record.normalizationOffset)/record.priceScale:null;
   const marketUsable=finite(quote)&&quote>0;
   const marketValue=marketUsable?quote:null,marketRatio=marketUsable?total/quote:null;
   // Preserve inclusive boundaries when reversing fractional scissors rates.
   const epsilon=4*Number.EPSILON;
   const status=!marketUsable?'unknown':marketRatio<p.suspicious*(1-epsilon)?'suspicious':
     marketRatio>(1+p.fit)*(1+epsilon)?'overpriced':'fair';
   return {record,total,marketValue,marketRatio,marketUsable,count:own.recent.length,status};
 }
 function purchaseTier(item,alternatives,markets,states,blockers,p=tierPolicy){
   const [strong,good,consider,bad,hold]=verdicts,q=states.get(item),amount=item.normalized;
   const current=[],winners=new Map(),betterCraft=[],alternativeChecks=[],checked=new Set();
   const seenBuy=new Set();
   const scissorsAlternatives={};
   let spendingLimit=Infinity;
   if(q)for(const x of alternatives){
     const v=states.get(x);
     if(!v)continue;
     const fewer=v.scissors<q.scissors,same=q.fingerprint===v.fingerprint;
     // A different remaining count can identify an alternative even when the
     // options coincide. It still cannot inflate the independent price sample.
     if(same&&!fewer)continue;
     const craft=!v.observed;
     // A finished item can also surface in a broader crafting search.
     // It must belong to this search, not an older route snapshot.
     if(!craft&&x.batch.collectionRole==='craft'&&(!item.batch.collectionId||
         x.batch.collectionId!==item.batch.collectionId||!v.completedWork))continue;
     if(!same&&!craft&&similar(q,v,p)&&!seenBuy.has(v.fingerprint)){
       current.push(x);seenBuy.add(v.fingerprint);
     }
     const edge=advantage(v,q,p,true);
     if(!edge)continue;
     // Start with actual W-inclusive purchase + crafting cost. Normalized
     // amounts already embed scissors and option corrections for the medians.
     if(fewer&&(!(x.factor>0)||!(item.factor>=x.factor)))continue;
     const comparable=fewer?v.total*item.factor/x.factor:v.total;
     if(!finite(comparable))continue;
     if(craft)checked.add(x);
     // The threshold is inclusive. Remove only floating-point noise near an
     // integer threshold, never round a converted price before applying 5%.
     const threshold=edge.better?comparable:comparable/(1-p.advantage);
     const limit=Math.ceil(fewer?threshold-4*Number.EPSILON*threshold:threshold)-1;
     const winsComparison=q.total>limit;
     const check=craft?null:markets.get(x).listing;
     if(check&&winsComparison)alternativeChecks.push({...check,comparable});
     // Rejecting a candidate as a direct alternative must also remove its
     // implicit bid ceiling. Ordinary current-listing medians remain intact.
     const qualifies=craft||check.status==='fair';
     if(qualifies)spendingLimit=Math.min(spendingLimit,limit);
     const wins=qualifies&&winsComparison;
     if(wins){
       if(craft)betterCraft.push(x);
       else if(!winners.has(v.fingerprint)||winners.get(v.fingerprint).comparable>comparable)
         winners.set(v.fingerprint,{record:x,comparable});
     }
     if(fewer&&(wins||(!winsComparison&&comparable<q.total))){
       const kind=wins?(craft?'craft':'listing'):'reference';
       if(!scissorsAlternatives[kind]||comparable<scissorsAlternatives[kind].comparable){
         scissorsAlternatives[kind]={record:x,remaining:v.scissors,reference:q.scissors,craft,better:edge.better,
           total:v.total,comparable,targetTotal:q.total,dominates:wins};
       }
     }
   }
   const qualified=[...winners.values()].sort((a,b)=>a.comparable-b.comparable);
   const dominant=qualified.map(x=>x.record);
   // Only the best actual offer can define a small premium. A second, closer
   // price must not hide a large gap. W and crafting are already in total and
   // the lower remaining-scissors count was adjusted once above.
   const bestComparable=qualified[0]?.comparable??null;
   const closeAlternative=bestComparable!==null&&q.total<=bestComparable*(1+p.nearPremium)*(1+4*Number.EPSILON);
   const {recent,inferior,marketSpread,marketUsable,marketTrend,marketValue,superiorSales}=markets.get(item);
   const currentValue=medianPrice(current),currentMinimum=current[0]?.normalized??null;
   const currentOverCount=current.filter(x=>aboveBand(amount,x.normalized,p)).length;
   const currentUsable=current.length>=p.minListings;
   const currentRatio=currentValue?amount/currentValue:null,marketRatio=marketValue?amount/marketValue:null;
   const evidence={currentValue,marketValue,currentRatio,marketRatio,currentMinimum,marketSpread,marketUsable,currentUsable,marketTrend,
     current,recent,dominant,bestComparable,closeAlternative,betterCraft,inferior,scissorsAlternatives,alternativeChecks,currentOverCount,superiorSales,priceWarning:null};
   let recommendedPriceLimit=null;
   for(const x of [...current,...dominant])checked.add(x);
   const result=(verdict,...why)=>({verdict,justification:why,reasons:verdict===hold?why:[],evidence,checked,recommendedPriceLimit});
   if(blockers.length)return result(hold,...blockers);
   if(!q)return result(hold,'목표 완성 금액 또는 상세 옵션 확인 필요');
   if(marketRatio!==null&&marketRatio<p.suspicious)return result(hold,'시세에 비해 비정상적으로 낮은 가격 확인 필요');
   if(marketUsable&&currentUsable){
     const ceiling=Math.min(marketValue,currentValue)*(1+p.fit);
     // A single alternative can still preclude an affirmative recommendation
     // at this price, even when it is insufficient to reject the listing.
     const safeTotal=Math.min(spendingLimit,superiorSales.ceiling??Infinity);
     const budget=Math.min((ceiling-item.normalizationOffset)/item.priceScale,safeTotal-item.completionCost.cost);
     if(budget>0)recommendedPriceLimit=P.maxListedForTotal(budget,item.row,'buy');
   }
   const explainFewer=x=>'가위 '+x.remaining+'회 '+(x.craft?'제작 대안':'완제품')+'을 '+x.reference+'회 기준으로 환산해도 '+
     (x.better?'옵션이 더 좋고 비용이 같거나 낮습니다.':'동급 이상이며 '+p.advantage*100+'% 이상 저렴합니다.');
   const high=[];
   if(dominant.length>=p.minVetoListings&&!closeAlternative){
     high.push('자체 시세가 적정하고 가격이나 옵션이 더 유리한 완제품 '+dominant.length+'종 확인');
     if(scissorsAlternatives.listing)high.push(explainFewer(scissorsAlternatives.listing));
   }
   if(marketUsable&&marketRatio>1+p.ceiling)high.push('최근 거래 시세보다 '+p.ceiling*100+'% 초과');
   if(currentUsable&&currentRatio>1+p.ceiling&&currentOverCount>=p.minVetoListings)
     high.push('유사 매물 중앙값과 개별 등록가 '+currentOverCount+'종보다 각각 '+p.ceiling*100+'% 초과');
   if(superiorSales.triggered)
     high.push('동등 이상 장비의 가중 중앙값과 '+superiorSales.days+'일에 걸친 실거래 '+superiorSales.cheaper+'종보다 완성 비용이 '+p.ceiling*100+'% 초과');
   if(high.length)return result(bad,...high);
   const missing=[];
   if(!marketUsable)missing.push(recent.length<p.minSales?'최근 '+p.recentDays+'일의 독립적인 유사 거래 '+p.minSales+'종 미만':'판매 기록 편차 큼');
   if(!currentUsable)missing.push('실제 유사 등록 매물 부족');
   const caution=[];
   if(closeAlternative)caution.push('시세가 적정한 대안 '+dominant.length+'종 중 가장 저렴한 매물과 완성 비용 차이가 '+p.nearPremium*100+'% 이내입니다.');
   else if(dominant.length)caution.push('적정 시세의 우위 완제품이 '+dominant.length+'종뿐이라 비추천 근거가 부족합니다.');
   if(currentUsable&&currentRatio>1+p.ceiling&&currentOverCount<p.minVetoListings)
     caution.push('등록가 차이가 '+p.ceiling*100+'%를 넘는 매물이 '+p.minVetoListings+'종 미만입니다.');
   if(missing.length){
     evidence.priceWarning=priceWarning(item,markets,states,evidence,p);
     return result(hold,...missing,...caution);
   }
   if(marketRatio>1+p.fit)caution.push('최근 거래 시세보다 다소 비쌈');
   if(currentRatio>1+p.fit)caution.push('유사 매물 중앙값보다 다소 비쌈');
   if(betterCraft.length)caution.push(scissorsAlternatives.craft?explainFewer(scissorsAlternatives.craft):
     '더 유리한 제작 경로가 있어 강화 비용 편차 확인 필요');
   if(caution.length){
     evidence.priceWarning=priceWarning(item,markets,states,evidence,p);
     return result(consider,...caution);
   }
   const wins=[];
   if(marketRatio<=1-p.advantage)wins.push('최근 거래 시세보다 '+p.advantage*100+'% 이상 저렴');
   if(current.length>=p.strongListings&&amount/currentMinimum<=1-p.advantage)wins.push('유사 매물 '+p.strongListings+'종 이상 중 최저가보다 '+p.advantage*100+'% 이상 저렴');
   if(inferior.length>=p.minSales)wins.push('비슷한 예산의 최근 거래 '+p.minSales+'종 이상보다 옵션이 우수함');
   return wins.length?result(strong,...wins):result(good,'현재 매물과 최근 거래의 보정 중앙값을 각각 '+p.fit*100+'% 넘게 초과하지 않습니다.');
 }
 // A target-price comparison is not an appraisal of the more powerful item.
 // Never let an expensive listing certify itself or use a projected craft,
 // undershoot, unsupported sale estimate, or a single cheap listing as a cap.
 function goalSpec(x,v,goal,p){
   if(!v?.observed||!v.completedWork||!grades.includes(v.upperGrade)||!grades.includes(v.lowerGrade))return false;
   return v.star===goal.star&&v.cool===goal.potential.cooldown&&v.extraCool===goal.additionalPotential.cooldown&&
     potentialSatisfied(x.row.details.potential,goal.potential)&&potentialSatisfied(x.row.details.additionalPotential,goal.additionalPotential)&&
     v.top+v.add<=goal.potential.int+goal.additionalPotential.int+p.goalExcess;
 }
 function goalCandidate(x,v,goal,markets,fresh,p){
   return fresh(x)&&x.batch.collectionRole!=='craft'&&markets.get(x)?.listing?.status==='fair'&&goalSpec(x,v,goal,p);
 }
 // Use the same time weighting and independent-day rule as the appraisal.
 // The asking-price cap requires corroboration from real, unmodified sales.
 function goalSales(item,q,sales,states,market,p){
   const seen=new Set([q.fingerprint]),evidence=[];
   for(const x of sales){
     const v=states.get(x);
     if(!market(item,x)||v.work!==q.work||seen.has(v.fingerprint))continue;
     const sample=measuredSale(item,x,v,q,p);
     if(!sample)continue;
     evidence.push(sample);seen.add(v.fingerprint);
   }
   const band=saleBand(evidence,q,p,true);
   const days=new Set(band.peers.map(x=>x.record.row.date)).size;
   const prices=band.peers.map(x=>x.adjusted);
   const usable=band.ceiling!=null&&Math.max(...prices)<=Math.min(...prices)*p.maxSaleSpread;
   return {count:prices.length,days,median:usable?band.median:null,
     basis:usable?band.ceiling/(1+p.ceiling):null};
 }
 function goalDecision(item,q,tier,goal,peers,sales,states,market,p){
   const [strong,good,consider,bad,hold]=verdicts;
   const marketVerdict=tier.verdict;
   const aboveGoal=!!q&&(q.star>goal.star||q.cool>goal.potential.cooldown||q.extraCool>goal.additionalPotential.cooldown||
     q.top+q.add>goal.potential.int+goal.additionalPotential.int+p.goalExcess);
   const fit={aboveGoal,benchmarks:[],median:null,ratio:null,limit:null,reason:[]};
   if(aboveGoal){
     const options=new Set([q.fingerprint]),ids=new Set([item.row.listingId]);
     const offers=[];
     for(const x of peers){
       const v=states.get(x);
       if(x===item||!market(item,x)||v.work!==q.work||!q.completedWork||!(item.factor>0&&x.factor>0))continue;
       const comparable=v.scissors<q.scissors?v.total*item.factor/x.factor:v.total;
       if(finite(comparable)&&comparable>0)offers.push({x,v,comparable});
     }
     offers.sort((a,b)=>a.comparable-b.comparable);
     for(const {x,v,comparable} of offers){
       const id=x.row.listingId;
       if(options.has(v.fingerprint)||(id&&ids.has(id)))continue;
       options.add(v.fingerprint);if(id)ids.add(id);
       fit.benchmarks.push({page:x.batch.page,row:x.row.row,price:v.total,comparable,scissors:v.scissors,
         star:v.star,top:v.top,add:v.add});
     }
     const n=fit.benchmarks.length;
     fit.sales=goalSales(item,q,sales,states,market,p);
     if(n>=p.goalListings&&fit.sales.basis!==null){
       fit.median=(fit.benchmarks[n>>1].comparable+fit.benchmarks[(n-1)>>1].comparable)/2;
       fit.ratio=q.total/fit.median;
       // Require the excess against the median AND at least two actual offers.
       const basis=fit.basis=Math.max(fit.median,fit.benchmarks[p.goalListings-1].comparable,fit.sales.basis);
       fit.limit=basis*(1+p.goalCaution);
       const excess=band=>q.total>basis*(1+band)*(1+4*Number.EPSILON);
       const band=excess(p.goalReject)?p.goalReject:excess(p.goalCaution)?p.goalCaution:null;
       if(band){
         fit.priceCap=band===p.goalReject?bad:consider;
         fit.reason.push('목표보다 높은 사양이며, 완성 비용이 목표 완제품 등록가와 최근 실거래로 확인한 기준보다 '+band*100+'% 넘게 높습니다.');
       }
     }
   }
   const result={...tier,marketVerdict,goalFit:fit};
   if(fit.limit!==null&&result.recommendedPriceLimit!==null){
     const cap=P.maxListedForTotal(fit.limit-item.completionCost.cost,item.row);
     result.recommendedPriceLimit=cap>0?Math.min(result.recommendedPriceLimit,cap):null;
   }
   if(fit.reason.length){
     // Missing evidence remains a hold. A price or route warning cannot
     // turn a rejection into an endorsement.
     if(marketVerdict!==hold&&marketVerdict!==bad){
       if(fit.priceCap===bad)result.verdict=bad;
       else if([strong,good].includes(marketVerdict))result.verdict=consider;
     }
     result.justification=[...fit.reason,...tier.justification];
   }
   return result;
 }
 function assessMode(pool,target,profile,now){
   // Each craft route has its own newest snapshot; it must never replace the target search.
   const snapshotKey=b=>JSON.stringify([b.marketContext,b.collectionRole==='craft'?b.craftRoute:'target']);
   const latestBuy=new Map();
   for(const batch of pool)if(batch.mode==='buy'&&(batch.rows||[]).some(r=>r.name===target.name)||batch.mode==='buy'&&batch.requestedFilters?.keyword===target.name){const key=snapshotKey(batch);if(!latestBuy.has(key)||Date.parse(batch.collectedAt)>=Date.parse(latestBuy.get(key).collectedAt))latestBuy.set(key,batch);}
   const records=pool.filter(b=>b.mode!=='buy'||(latestBuy.get(snapshotKey(b))===b||b.collectionRole==='craft'&&b.collectionId&&b.collectionId===latestBuy.get(snapshotKey(b))?.collectionId)).flatMap(batch=>(batch.rows||[]).map(row=>({row,batch}))).filter(x=>x.row.name===target.name);
   const seen=new Map(),unique=[];
   for(const x of records.sort((a,b)=>Number(a.batch.collectionRole==='craft')-Number(b.batch.collectionRole==='craft')||Date.parse(b.batch.collectedAt)-Date.parse(a.batch.collectedAt))){
     const key=JSON.stringify([x.batch.mode,x.batch.marketContext,x.row.date,x.row.priceMesos,P.key(x.row),features(x.row),residual(x.row),x.row.details?.potential,x.row.details?.additionalPotential]);
     const source={role:x.batch.collectionRole||'target',route:x.batch.craftRoute,collectedAt:x.batch.collectedAt};
     if(seen.has(key)){seen.get(key).sources.push(source);continue;}
     const entry={...x,sources:[source]};seen.set(key,entry);unique.push(entry);
   }
   for(const x of unique)x.isCraftCandidate=x.sources.some(s=>s.role==='craft');
   const automatic=profile.marketAdjustmentMode==='automatic';
   // Accepted shortfalls are retained options, so price their difference from
   // the reference instead of treating them as options that will be replaced.
   const marketTarget={...target,star:target.star-(profile.starTolerance||0),potential:{...target.potential,int:Math.max(0,target.potential.int-(profile.intTolerance||0))},additionalPotential:{...target.additionalPotential,int:Math.max(0,target.additionalPotential.int-(profile.intTolerance||0))}};
   const combinedMatch=profile.allowCombinedInt===true?x=>{
     const c=combinedCheck(x.row,target,profile);
     return c&&!c.reason.length&&!c.largeGap;
   }:undefined;
   const marketModel=automatic&&M?M.build(unique,marketTarget,{now,combinedMatch}):null;
   const manualOutliers=!automatic&&M?M.lowOutliers(unique,{now}):null;
   const donorExclusions=new Set(unique.filter(x=>marketModel?.forRecord(x)?.excluded||manualOutliers?.has(x.row)).map(x=>x.row));
   const valued=unique.map(x=>{
     const purchaseCost=P.quote(x.row,x.batch.mode),price=purchaseCost.totalMesoEquivalent;
     const completionCost=completion(x.row,target,{...profile,scrollCompletionCost:profile.scrollCompletionCosts?.[x.batch.collectedAt+'|'+x.row.row],scrollPlan:profile.scrollPlans?.[x.batch.collectedAt+'|'+x.row.row]},{record:x,records,now,donorExclusions}),transferred=completionCost.selectedMethod==='potential-transfer';
     let k=transferred?undefined:profile.adjustments?.[x.batch.collectedAt+'|'+x.row.row];
     const observedMarketEvidence=marketModel?.forRecord(x),marketEvidence=transferred&&observedMarketEvidence?{...observedMarketEvidence,options:{ratio:null,reason:'전승 후 잠재능력 기준의 옵션 차이 보정 자료 미확인'},projectedTransfer:true}:observedMarketEvidence;
     const reasons=[...completionCost.reasons],manual=!!k&&finite(k.mesos)&&k.reviewed;
     // Market calibration and manual adjustments describe the observed upper
     // potential, never the projected transferred one. Preserve the independent
     // cost comparison but withhold a market verdict until it is recalibrated.
     if(transferred)reasons.push('전승 후 옵션 차이 보정 검토 필요 · 원래 잠재능력의 시세 보정을 재사용하지 않습니다.');
     const outlier=marketEvidence?.excluded||manualOutliers?.get(x.row)||null;if(outlier)reasons.push('저가 이상치: '+outlier.reason);
     if(completionCost.parts?.star>0&&profile.basePrice){const b=profile.basePrice,age=now-Date.parse(b.collectedAt);if(b.name!==target.name||!root.MapleCompare.marketMatches(b.marketContext,x.batch.marketContext)||!Number.isFinite(age)||age<0||age>86400000)reasons.push('노작 가격의 아이템·월드 범위·수집 시점 재확인 필요');}
     const r=features(x.row).scissors,rate=profile.scissorsRate,reference=profile.referenceScissors;
     let factor=null;
     if(automatic){factor=marketEvidence?.scissors.factor??null;if(!(factor>0))reasons.push(marketEvidence?.scissors.reason||'자동 가위 감가 자료 미확인');
       if(!manual){const option=marketEvidence?.options;if(option?.ratio>0&&factor>0&&price!==null)k={mesos:price*(option.ratio-1)/factor,reviewed:true,source:option.source,ratio:option.ratio,count:option.count};else reasons.push(option?.reason||'자동 옵션 차이 보정 자료 미확인');
         if(completionCost.parts?.scroll>0)reasons.push('주문서 제작 후 옵션 차이 보정 검토 필요');
       }
     }else if(!nonnegative(rate)||rate>=.2||!Number.isInteger(r)||!Number.isInteger(reference))reasons.push('가위 감가율/기준 횟수 미설정');else factor=Math.pow(1-rate,Math.max(0,reference-r));
     // Each manually reviewed residual adjustment belongs to this exact collection row.
     if(!k||!finite(k.mesos)||!k.reviewed)reasons.push('주문서·추가옵션·부가 잠재 차이 보정 검토 필요');
     if(price===null)reasons.push('월드 거래 또는 표시 가격 미확인 · 총부담 계산 보류');
     const priceScale=factor>0?(automatic&&!manual?(k?.ratio??null):1)/factor:null,normalizationOffset=factor>0&&completionCost.cost!==null?completionCost.cost/factor+(manual?k.mesos:0):null;
     const normalized=reasons.length?null:price*priceScale+normalizationOffset;
     if(normalized!==null&&normalized<=0)reasons.push('가격 보정 결과 오류');
     return {...x,purchaseCost,purchasePrice:price,priceBasis:'buyer-total-meso-equivalent',completionCost,reasons,normalized:reasons.length?null:normalized,factor,adjustment:k,priceScale,normalizationOffset,marketEvidence,outlier};
   });
   const fresh=x=>{const age=now-Date.parse(x.batch.collectedAt);return Number.isFinite(age)&&age>=0&&age<=86400000;};
   const market=(a,b)=>root.MapleCompare.marketMatches(a.batch.marketContext,b.batch.marketContext);
   const projectedGoal={...marketTarget,star:target.star};
   const states=new Map(valued.map(x=>[x,tierState(x,projectedGoal,now)]));
   const historical=valued.filter(x=>{
     if(x.batch.mode!=='price'||x.normalized===null)return false;
     const age=saleAge(x.row,now);return age>=0&&age<=90;
   }).sort((a,b)=>b.row.date.localeCompare(a.row.date));
   const markets=new Map();
   const comparisons=valued.filter(x=>x.batch.mode==='buy').map(item=>{
     const candidates=valued.filter(x=>x!==item&&market(item,x)&&(x.isCraftCandidate||distance(item.row,x.row)<=profile.maxDistance||
       completedDistance(states.get(item),states.get(x))<=profile.maxDistance));
     const alternatives=candidates.filter(x=>x.batch.mode==='buy'&&fresh(x)&&x.normalized!==null).sort((a,b)=>a.normalized-b.normalized);
     // Keep the 90-day reference pool and all route costs separate from the
     // actual completed-item benchmarks. Use the latest sale of each option set.
     const candidateSet=new Set(candidates);
     const sales=historical.filter(x=>candidateSet.has(x));
     const own=saleEvidence(item,sales,states,tierPolicy);
     if(states.get(item)?.observed)own.listing=listingCheck(item,own,tierPolicy);
     markets.set(item,own);
     return {item,candidates,alternatives,sales};
   });
   const goalPeers=comparisons.map(x=>x.item).filter(x=>goalCandidate(x,states.get(x),target,markets,fresh,tierPolicy));
   const goalTrades=historical.filter(x=>{
     const v=states.get(x);
     return v&&v.age>=0&&v.age<=tierPolicy.recentDays&&goalSpec(x,v,target,tierPolicy);
   });
   return {target,profile,marketCalibration:marketModel?.summary()||null,records:valued,rows:comparisons.map(({item,candidates,alternatives,sales})=>{
     const blockers=[...item.reasons];
     if(!fresh(item))blockers.push('현재 매물 재수집 필요');
     if(!item.batch.marketContext?.world||!item.batch.marketContext?.scope)blockers.push('월드 범위 미확인');
     const {checked,...marketTier}=purchaseTier(item,alternatives,markets,states,blockers);
     const tier=goalDecision(item,states.get(item),marketTier,target,goalPeers,goalTrades,states,market,tierPolicy);
     sales.sort(byCost);
     const median=medianPrice(sales);
     const alternative=alternatives[0]||null;
     const q=states.get(item);
     const ordered=[...candidates].sort((a,b)=>q?referenceOrder(q,states,a,b):distance(item.row,a.row)-distance(item.row,b.row));
     const purchaseAndCraft=item.completionCost.cost==null||item.purchasePrice===null?null:item.purchasePrice+item.completionCost.cost;
     const routes=candidates.filter(x=>x.batch.mode==='buy'&&fresh(x)&&!x.outlier&&x.purchasePrice!==null&&x.completionCost.cost!==null&&!x.reasons.some(r=>r.startsWith('노작 가격'))).map(x=>({...x,total:x.purchasePrice+x.completionCost.cost})).sort((a,b)=>a.total-b.total);
     const completedAlternative=routes.find(x=>x.completionCost.cost===0)||null,craftAlternative=routes.find(x=>x.completionCost.cost>0)||null;
     const craftComparison=valued.filter(x=>x!==item&&x.isCraftCandidate&&x.batch.mode==='buy').map(x=>{
       const blockers=[...x.completionCost.reasons];if(x.outlier)blockers.push('저가 이상치');if(!market(item,x))blockers.push('월드 범위 불일치 또는 미확인');if(!fresh(x))blockers.push('현재 매물 재수집 필요');if(x.purchasePrice===null)blockers.push('월드 거래 또는 표시 가격 미확인');blockers.push(...x.reasons.filter(r=>r.startsWith('노작 가격')));
       return {record:x,costIncluded:!blockers.length&&x.completionCost.cost!==null,verdictIncluded:checked.has(x),reasons:[...new Set([...blockers,...x.reasons])]};
     });
     return {...item,...tier,strength:strength(q),median,alternative,sales,alternatives,purchaseAndCraft,completedAlternative,craftAlternative,craftComparison,references:ordered};
   })};
 }
 function routeSummary(x){
   const c=x.completionCost,e=x.evidence;
   return {method:c.selectedMethod,cost:c.cost,total:x.purchaseAndCraft,normalized:x.normalized,marketVerdict:x.marketVerdict,
     verdict:x.verdict,justification:x.justification,marketValue:e.marketUsable?e.marketValue:null,sales:e.recent.length,
     currentValue:e.currentValue,listings:e.current.length,star:c.parts?.star,scroll:c.parts?.scroll,
     upper:c.parts?.potential?.cost,additional:c.parts?.additionalPotential?.cost,transfer:c.parts?.potentialTransfer?.cost};
 }
 function preferIndividual(standard,combined){
   if(standard.purchaseAndCraft==null)return false;
   if(combined.purchaseAndCraft==null||standard.purchaseAndCraft<=combined.purchaseAndCraft)return true;
   const [strong,good,consider,bad,hold]=verdicts;
   if([bad,hold].includes(combined.verdict)&&[strong,good,consider].includes(standard.verdict))return true;
   return combined.verdict===bad&&standard.verdict===hold;
 }
 function assess(pool,target,profile,now=Date.now()){
   const result=assessMode(pool,target,profile,now);
   if(profile.allowCombinedInt===true&&result.rows.some(x=>x.completionCost.combined?.selected)){
     // Separate worlds for each policy: never add a second copy of the
     // target's other path to the current-offer or sale pool.
     const strict=assessMode(pool,target,{...profile,allowCombinedInt:false},now);
     const individual=new Map(strict.rows.map(x=>[x.row,x]));
     const selected=new Map();
     result.rows=result.rows.map(x=>{
       if(!x.completionCost.combined?.selected)return x;
       const standard=individual.get(x.row),useIndividual=preferIndividual(standard,x);
       const paths={individual:routeSummary(standard),combined:routeSummary(x),selected:useIndividual?'individual':'combined'};
       if(!useIndividual)return {...x,paths};
       const reason='합산 경로의 가격 또는 시세 근거가 불리해 개별 목표 경로를 유지합니다.';
       const combined={...x.completionCost.combined,selected:false,reason:[reason]};
       const choice={...standard,paths,completionCost:{...standard.completionCost,combined}};
       selected.set(x.row,choice);
       return choice;
     });
     if(selected.size){
       const strictRecords=new Map(strict.records.map(r=>[r.row,r]));
       result.records=result.records.map(r=>selected.has(r.row)?
         {...strictRecords.get(r.row),completionCost:selected.get(r.row).completionCost}:r);
     }
   }
   return result;
 }
 root.MapleValuation={potential,features,expectedCost,starStatesFromReference,cubeChance,geometric,potentialPercentile,potentialCost,completion,distance,assess,rankRecommendations,verdicts,tierPolicy};
 if(typeof module!=='undefined')module.exports=root.MapleValuation;
})(globalThis);
