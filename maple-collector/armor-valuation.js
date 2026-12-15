// Appraise other armor separately. Neither the hat's cube table nor its
// INT/cooldown target is applicable to the other equipment slots.
(function(root){
 'use strict';
 const load=(key,path)=>root[key]||(typeof require==='function'?require(path):null);
 const Pot=load('MapleArmorCost','./armor-cost.js');
 const Scroll=load('MapleScroll','./scroll.js');
 const Price=load('MaplePurchaseCost','./purchase-cost.js');
 const Stars=load('MapleEnhancement','./enhancement.js');
 const Transfer=load('MaplePotentialTransfer','./potential-transfer.js');
 const V=load('MapleValuation','./valuation.js');
 const same=load('MapleCompare','./compare.js').marketMatches;
 const day=86400000;
 const time=x=>Date.parse(x?.collectedAt);
 const fresh=(b,now)=>Number.isFinite(time(b))&&now>=time(b)&&now-time(b)<=day;
 const money=x=>Number.isSafeInteger(x)&&x>=0;
 const keys=['potential','additionalPotential'];
 const eps=1e-7;
 function spec(t){
   const s=Pot.item(t.name,t.main);
   if(!s||t.main&&t.main!==s.main)throw Error('아이템 이름과 주스탯을 확인하세요.');
   if(t.potential?.gloveOptions)throw Error('장갑 제작비 확률표 확인 필요');
   if(!Number.isInteger(t.star)||t.star<0||t.star>23)throw Error('목표 스타포스는 0~23성입니다.');
   const goals=keys.map(key=>{
     const g=t[key],v=g?.equivalent??g?.int;
     if(!Number.isFinite(v)||v<0||g.cooldown)throw Error('모자 이외 부위에는 주스탯 환산 목표를 사용하세요.');
     const minLines=g.minLines??0;
     if(!Number.isInteger(minLines)||minLines<0||minLines>3)throw Error('유효 옵션 줄 수를 확인하세요.');
     if(g.grade&&g.grade!=='전체'&&!grades.includes(g.grade))throw Error('목표 잠재 등급을 확인하세요.');
     return {grade:g.grade==='전체'?null:g.grade||null,equivalent:v,minLines};
   });
   return {...s,name:t.name,star:t.star,goals};
 }
 const grades=['없음','레어','에픽','유니크','레전드리'];
 const allowedGrade=(p,g)=>grades.includes(p?.grade)&&(!g.grade||grades.includes(g.grade)&&grades.indexOf(p.grade)>=grades.indexOf(g.grade));
 function stats(row,s){
   const d=row.details;
   if(row.detailStatus!=='complete'||!d||!Number.isInteger(d.starforce)||!Array.isArray(d.stats)||!d.stats.length||
      d.stats.some(x=>x.sumMatches===false||x.unknownComponents?.length))throw Error('상세 옵션 미확인');
   if(!/^Lv\. (?:250|\d+\s*\(250\s*[−-])/.test(d.requiredLevelText||''))throw Error('250제 장비 레벨 확인 필요');
   if(keys.some(k=>!grades.includes(d[k]?.grade)))throw Error('현재 잠재 등급 확인 필요');
   const values=keys.map(key=>Pot.measure(row.name,key,d[key],s.main));
   const [top,add]=values.map(v=>v.equivalent),effectiveLines=values.map(v=>v.effectiveLines);
   if(![top,add].every(Number.isFinite))throw Error('잠재 옵션 환산 불가');
   const sub={STR:'DEX',DEX:'STR',INT:'LUK',LUK:'DEX'}[s.main];
   const line=(name,k)=>d.stats.find(v=>v.name===name)?.[k]||0;
   const flame=line(s.main,'additional')+.1*line(sub,'additional')+3*line(s.power,'additional')+10*line('올스탯','additional');
   const w=Scroll.analyze(row,{main:s.main,power:s.power}),c=w.candidates?.length===1?w.candidates[0]:null;
   const work=w.wrongStat||c?.stat&&c.stat!==s.main?'wrong':c?.kind==='trace'||c?.kind==='chaos-first-trace'?c.kind+'-'+c.rate:
     w.averagePower===6?'chaos-6':'unknown';
   const lines=p=>[p?.grade,(p?.lines||[]).map(v=>[v.stat,v.value,v.unit,v.stat?null:v.text]).sort()];
   const id=JSON.stringify([row.name,d.starforce,keys.map(k=>lines(d[k])),
     d.stats.map(v=>[v.name,v.unit,v.total,v.starforce,v.scroll,v.additional]).sort(),d.scrollEnhancement]);
   return {id,star:d.starforce,top,add,effectiveLines,flame,work,full:w.full===true,main:s.main,power:s.power,
     maximum:d.scissors?.maximum,remaining:d.scissors?.remaining,grades:keys.map(k=>d[k]?.grade)};
 }
 function material(x,profile,now){
   const b=profile.basePrice;
   if(!b||b.name!==x.row.name||!same(b.marketContext,x.batch.marketContext)||!fresh(b,now))return null;
   const amount=Price.total(b,'buy');
   return amount>0?amount:null;
 }
 function sumCosts(parts){
   const costs=[parts.star,parts.scroll,parts.potential?.cost,parts.additionalPotential?.cost,parts.potentialTransfer?.cost??0];
   return costs.every(money)?costs.reduce((a,b)=>a+b,0):null;
 }
 function quote(x,s,profile,now,donors=[]){
   const {row,batch,observed:o}=x;
   const parts={},reasons=[];
   const key=batch.collectedAt+'|'+row.row;
   const levels=s.goals.map(g=>g.equivalent);
   const gap=Math.max(0,levels[0]-o.top,levels[1]-o.add);
   const grades=keys.every((k,i)=>allowedGrade(row.details[k],s.goals[i])&&o.effectiveLines[i]>=s.goals[i].minLines);
   const combined=!!profile.allowCombinedInt&&gap>eps&&gap<=2+eps&&grades&&o.top+o.add+eps>=levels[0]+levels[1];
   const outcome={...o,grades:[...o.grades],effectiveLines:[...o.effectiveLines]};
   try{
     if(o.star<s.star){
       const base=material(x,profile,now);
       if(profile.starReference?.level!==250)throw Error('250제 스타포스 비용표 미확인');
       parts.starPlan=Stars.quote(profile.starReference,o.star,s.star,base,profile.enhancement,V.expectedCost);
       parts.star=parts.starPlan.p60.cost;outcome.star=s.star;
     }else parts.star=0;
   }catch(e){reasons.push(e.message)}
   try{
     const manual=profile.scrollPlans?.[key];
     if(manual&&(manual.itemName!==row.name||manual.main!==s.main||manual.signature!==JSON.stringify([row.details.scrollEnhancement,row.details.stats,o.star])))
       throw Error('작 상태가 달라져 제작 계획 재확인 필요');
     const plan=manual||(!o.full||o.work==='wrong'?Scroll.completionPlan(row,profile.scrollSettings||{},{main:s.main}):null);
     if(plan){
       if(!money(plan.cost))throw Error('작 비용 미확인');
       parts.scroll=plan.cost;parts.scrollPlan=plan;
       outcome.full=true;
       outcome.work=plan.workKind&&plan.rate?plan.workKind+'-'+plan.rate:'unknown';
     }else if(o.full&&o.work!=='wrong')parts.scroll=0;
     else throw Error('주스탯에 맞는 주문서 제작 계획 필요');
   }catch(e){reasons.push(e.message)}
   for(const [i,k] of keys.entries()){
     const g=s.goals[i],p=row.details[k],have=i?o.add:o.top;
     try{
       const satisfied=allowedGrade(p,g)&&have+eps>=g.equivalent&&o.effectiveLines[i]>=g.minLines;
       if(combined||satisfied){parts[k]={cost:0,mean:0,kept:true};continue;}
       parts[k]=Pot.potentialCost(row.name,k,p,g,{...profile[k],main:s.main});
       if(!money(parts[k].cost))throw Error('확률 또는 비용 미확인');
       outcome[i?'add':'top']=g.equivalent;
       outcome.grades[i]=parts[k].minimumResultGrade||g.grade;
       outcome.effectiveLines[i]=g.minLines;
     }catch(e){reasons.push((i?'에디':'윗잠')+' · '+e.message)}
   }
   const directCost=sumCosts(parts);
   let selectedMethod=combined?(parts.star||parts.scroll?'combined-partial':'combined-keep'):directCost===0?'keep':'direct';
   let transfer=null;
   if(batch.mode==='buy'&&profile.potentialTransfer?.enabled&&donors.length&&parts.potential?.cost>0&&fresh(batch,now)){
     const scroll=Transfer.quoteScroll(profile.potentialTransfer.scrollQuote,{marketContext:batch.marketContext,now});
     if(scroll.usable)for(const donor of donors){
       if(donor===x||donor.observed.id===o.id||donor.purchasePrice+scroll.cost>=parts.potential.cost)continue;
       const e=Transfer.eligibility(row,donor.row,{receiverBatch:batch,donorBatch:donor.donorBatch,now});
       if(!e.eligible)continue;
       try{
         const rank=e.requiresLegendaryRankUp?Pot.potentialCost(row.name,'potential',row.details.potential,
           {grade:'레전드리',equivalent:0},{...profile.potential,main:s.main}):{cost:0};
         const cost=rank.cost+donor.purchasePrice+scroll.cost;
         if(!money(cost)||cost>=parts.potential.cost)continue;
         transfer={donorRow:donor.row.row,donorPage:donor.batch.page,donorUid:donor.row.uid,donorCost:donor.purchasePrice,
           scrollCost:scroll.cost,cost:scroll.cost+donor.purchasePrice,rankUpCost:rank.cost,preparation:e.preparation};
         parts.potentialTransfer=transfer;
         parts.potential=rank;outcome.top=donor.observed.top;outcome.effectiveLines[0]=donor.observed.effectiveLines[0];outcome.grades[0]='레전드리';
         selectedMethod='potential-transfer';break;
       }catch{break}
     }
   }
   const cost=reasons.length?null:sumCosts(parts);
   return {parts,cost,selectedMethod:cost===null?'unknown':selectedMethod,reasons,directCost,transfer,combined,gap,outcome,
     actions:[parts.star>0&&'스타포스',parts.scrollPlan&&'주문서',transfer?'전승':parts.potential?.cost>0&&'윗잠',parts.additionalPotential?.cost>0&&'에디'].filter(Boolean)};
 }
 // The earlier scissors test profile is a fallback assumption, not a learned price.
 const discounts={10:[22,16,12,9,7,5,4,3,2,1,0],5:[26,16,10,4,2,0]};
 function retention(s){
   const v=Number.isInteger(s?.remaining)&&discounts[s?.maximum]?.[s.remaining];
   return Number.isFinite(v)?(100-v)/100:null;
 }
 const median=list=>{
   const a=[...list].sort((x,y)=>x-y);
   return a.length?(a[(a.length-1)>>1]+a[a.length>>1])/2:null;
 };
 function recentPrice(rows){
   if(rows.length<3)return null;
   const sorted=[...rows].sort((a,b)=>a.price-b.price);
   const weights=sorted.map(r=>2**(-r.age/7));
   let remaining=1,active=weights.map((_,i)=>i);
   while(active.length){
     const sum=active.reduce((n,i)=>n+weights[i],0);
     for(const i of active)weights[i]*=remaining/sum;
     const fixed=active.filter(i=>weights[i]>.4);
     if(!fixed.length)break;
     for(const i of fixed)weights[i]=.4;
     remaining-=.4*fixed.length;
     active=active.filter(i=>!fixed.includes(i));
   }
   let cumulative=0;
   for(let i=0;i<sorted.length;i++){
     cumulative+=weights[i];
     if(Math.abs(cumulative-.5)<1e-10)return Math.round((sorted[i].price+sorted[i+1].price)/2);
     if(cumulative>.5)return Math.round(sorted[i].price);
   }
   return null;
 }
 function scopeKey(batch){return JSON.stringify([batch.marketContext?.world,batch.marketContext?.scope]);}
 function observations(pool,s,now){
   // One current search per world/scope. Pages from another search cannot
   // silently supply a missing craft route when collection was interrupted.
   const batches=pool.filter(b=>['buy','price'].includes(b.mode)&&
     (b.requestedFilters?.keyword===s.name||b.rows?.some(row=>row.name===s.name)));
   const newest=new Map();
   for(const b of batches.filter(b=>b.mode==='buy'&&b.collectionRole!=='craft')){
     const k=scopeKey(b);
     if(!newest.has(k)||time(b)>=time(newest.get(k)))newest.set(k,b);
   }
   const uniq=new Map(),records=[];
   for(const batch of [...batches].sort((a,b)=>Number(a.collectionRole==='craft')-Number(b.collectionRole==='craft')||time(b)-time(a))){
     const k=scopeKey(batch),group=newest.get(k);
     if(batch.mode==='buy'&&!group&&batch.collectionRole==='craft')continue;
     if(batch.mode==='buy'&&group&&batch!==group){
       if(!group.collectionId||group.collectionId!==batch.collectionId)continue;
     }
     for(const row of batch.rows||[]){
       if(row.name!==s.name)continue;
       const reasons=[],purchaseCost=Price.quote(row,batch.mode),purchasePrice=purchaseCost.totalMesoEquivalent;
       if(!(purchasePrice>0))reasons.push('월드 거래 또는 가격 미확인');
       if(!same(batch.marketContext,batch.marketContext))reasons.push('월드 범위 미확인');
       let observed,age=0;
       try{observed=stats(row,s)}catch(e){reasons.push(e.message)}
       if(batch.mode==='buy'){
         if(!fresh(batch,now))reasons.push('등록가 24시간 경과 또는 수집 시각 미확인');
       }else{
         const stamp=Date.parse(row.date);
         age=Math.floor((now+32400000)/day)-stamp/day;
         if(!Number.isInteger(age)||age<0||age>45||!Number.isFinite(time(batch))||time(batch)>now||
            Math.floor((time(batch)+32400000)/day)<stamp/day)reasons.push('평가 시점 이전 45일 거래만 사용');
       }
       const id=JSON.stringify([k,batch.mode,row.date,observed?.id,observed?.remaining,row.priceMesos,purchaseCost.crossWorld]);
       const verified=Transfer.extractionEvidence(row,batch).allowed;
       if(observed&&uniq.has(id)){
         const prior=uniq.get(id);
         if(batch.collectionRole==='craft')prior.isCraftCandidate=true;
         if(!reasons.length&&(verified===false||verified===true&&prior.extraction!==false)){prior.donorBatch=batch;prior.extraction=verified}
         continue;
       }
       const x={row,batch,observed,age,scope:k,purchaseCost,purchasePrice,reasons,
         factor:retention(observed),isCraftCandidate:batch.collectionRole==='craft',donorBatch:batch,extraction:verified};
       records.push(x);uniq.set(id,x);
     }
   }
   return records;
 }
 const sum=o=>o.top+o.add;
 const near=(a,b)=>a.star===b.star&&a.maximum===b.maximum&&a.work===b.work&&
    Math.abs(a.top-b.top)<=6+eps&&Math.abs(a.add-b.add)<=6+eps&&Math.abs(sum(a)-sum(b))<=2+eps;
 const matches=(s,o)=>o.star>=s.star&&o.full&&o.top+eps>=s.goals[0].equivalent&&o.add+eps>=s.goals[1].equivalent&&
   o.grades.every((g,i)=>allowedGrade({grade:g},s.goals[i])&&o.effectiveLines[i]>=s.goals[i].minLines);
 function similar(x,outcome,records,baseline){
   const pool=[];
   for(const other of records){
     const v=other.observed;
     if(other.scope!==x.scope||other===x||v.id===x.observed.id||!near(outcome,v))continue;
     if(baseline&&(v.grades.join('/')!==outcome.grades.join('/')||Math.abs(v.flame-outcome.flame)>20))continue;
     const price=other.purchasePrice*x.factor/other.factor;
     if(!Number.isFinite(price)||price<=0)continue;
     const diffs=[Math.abs(outcome.add-v.add),Math.abs(outcome.top-v.top),
       Math.abs(sum(outcome)-sum(v)),Number(v.grades.join('/')!==outcome.grades.join('/')),other.age,
       Math.abs(v.remaining-outcome.remaining),Math.abs(outcome.flame-v.flame)];
     pool.push({row:other.row,batch:other.batch,age:other.age,observed:v,price:Math.ceil(price),actual:other.purchasePrice,diffs});
   }
   const compact=new Map();
   for(const peer of pool){
     const old=compact.get(peer.observed.id);
     if(!old||peer.age<old.age||peer.age===old.age&&peer.price<old.price)compact.set(peer.observed.id,peer);
   }
   const distinct=[...compact.values()];
   const floor=(median(distinct.map(p=>p.price))||0)*.2;
   return distinct.filter(p=>p.price>=floor).sort((a,b)=>{
     for(let i=0;i<a.diffs.length;i++){const d=a.diffs[i]-b.diffs[i];if(Math.abs(d)>eps)return d;}
     return 0;
   });
 }
 function evidence(x,o,buy,sales,baseline){
   const current=similar(x,o,buy,baseline),trades=similar(x,o,sales,baseline);
   const recent=trades.slice(0,12);
   const prices=recent.map(r=>r.price);
   const days=new Set(recent.map(v=>v.row.date)).size;
   const spread=prices.length?Math.max(...prices)/Math.min(...prices):null;
   const marketValue=spread<=1.5&&days>=2?recentPrice(recent):null;
   return {current,recent,days,spread,currentValue:median(current.map(r=>r.price)),marketValue};
 }
 function evaluate(x,s,profile,now,db,primary){
   const c=quote(x,s,profile,now,db.donors);
   const total=!x.reasons.length&&money(x.purchasePrice)&&money(c.cost)?x.purchasePrice+c.cost:null;
   const t=c.outcome;
   const reasons=[...x.reasons,...c.reasons];
   if(!x.factor)reasons.push('가위 횟수 미확인');
   if(!t.full||!t.work||t.work==='unknown'||t.work==='wrong')reasons.push('목표에 맞는 완작 상태 미확인');
   if(!money(total)&&!reasons.length)reasons.push('완성 비용 미확인');
   const baseline=profile.armorPolicy==='baseline';
   const ev=!reasons.length?(primary||evidence(x,t,db.buys,db.sales,baseline)):
     {recent:[],current:[],marketValue:null,currentValue:null};
   const result={...x,completionCost:c,purchaseAndCraft:total,evidence:ev,
     strength:[t.star,t.add,t.top,Number(t.full),t.remaining,t.flame]};
   const verdict=(v,...why)=>({...result,verdict:v,justification:why});
   if(reasons.length)return verdict('판단 보류',...new Set(reasons));
   const {marketValue:market,currentValue:ask}=ev;
   if(market&&total*5<market||ask&&total*5<ask)return verdict('판단 보류','비정상적으로 낮은 가격 확인 필요');
   const high=[];
   if(market&&total*10>market*11)high.push('동급 실거래 시세보다 10% 초과');
   if(ask&&total*10>ask*11&&ev.current.filter(a=>total*10>a.price*11).length>=2)
     high.push('독립 등록가 2종과 중앙값보다 10% 초과');
   const rated=ev.current.filter(a=>{
     const v=a.observed,own=db.prices.get(a.row);
     return matches(s,v)&&v.add+eps>=t.add&&sum(v)+eps>=sum(t)&&own&&a.actual<=own*1.05&&a.actual>=own*.2&&
       a.actual<=total&&a.price<=total&&(a.price*100<=total*95||sum(v)>=sum(t)+2-eps);
   });
   ev.alternatives=rated.sort((a,b)=>a.price-b.price);
   if(rated.length>=2&&total>rated[0].price*1.05)high.push('시세가 적정한 동급 이상 완제품이 2종 이상 더 유리');
   if(high.length)return verdict('비추천',...high);
   if(!market||!ask){
     const missing=[];
     if(!market)missing.push(ev.recent.length<3?'유사 실거래 3종 미만':ev.days<2?'서로 다른 거래일 부족':'실거래 가격 편차가 큼');
     if(!ask)missing.push('비교할 현재 완제품이 없음');
     return verdict('판단 보류',...missing);
   }
   const cautious=[];
   if(rated.length)cautious.push('조건이 유리한 다른 완제품도 있음');
   if(c.transfer)cautious.push('전승 가능 여부는 게임에서 최종 확인 필요');
   if(total*20>Math.min(ask,market)*21)cautious.push('시세 또는 경쟁 매물보다 5% 초과');
   if(cautious.length)return verdict('구매 고려',...cautious);
   if(total*100<=market*95)return verdict('적극 추천','실거래 시세보다 5% 이상 저렴하고 현재 경쟁가 범위 안');
   return verdict('구매 적합','완성 총액이 동급 거래 및 경쟁가의 105% 이내');
 }
 // A premium is relative to the requested target, never a penalty on the
 // item's intrinsic market value. Only observed finished gear sets a ceiling.
 function applyGoal(x,s,db){
   x.marketVerdict=x.verdict;
   const t=x.completionCost.outcome;
   if(!t||!x.factor||!money(x.purchaseAndCraft)||x.reasons.length||!t.full||['wrong','unknown'].includes(t.work))return;
   const upper=s.goals[0].equivalent,lower=s.goals[1].equivalent;
   const exceeds=o=>o.star>s.star||o.top>upper+3+eps||o.add>lower+3+eps||sum(o)>upper+lower+5+eps;
   if(!exceeds(t))return;
   function prices(rows){
     const unique=new Map();
     for(const r of rows){
       const o=r.observed;
       if(x.scope!==r.scope||o.id===x.observed.id||t.work!==o.work||t.maximum!==o.maximum||
          !matches(s,o)||exceeds(o))continue;
       const prev=unique.get(o.id);
       if(!prev||prev.age>r.age||prev.age===r.age&&prev.actual>r.purchasePrice)
         unique.set(o.id,{age:r.age,date:r.row.date,actual:r.purchasePrice,price:Math.ceil(r.purchasePrice*x.factor/r.factor)});
     }
     const sorted=[...unique.values()].sort((a,b)=>a.price-b.price);
     const mid=median(sorted.map(v=>v.price));
     return sorted.filter(r=>r.price>=mid*.2);
   }
   const current=prices(db.buys),sales=prices(db.sales);
   const days=new Set(sales.map(r=>r.date)).size;
   const fit=x.goalFit={listings:current.length,sales:sales.length,days,basis:null};
   if(current.length<2||sales.length<3||days<2||sales.at(-1).price>sales[0].price*1.5)return;
   fit.current=median(current.map(r=>r.price));fit.market=recentPrice(sales);
   fit.basis=Math.max(fit.market,fit.current,current[1].price,sales[2].price,sales.find(r=>r.date!==sales[0].date).price);
   const hard=x.purchaseAndCraft*100>fit.basis*150,soft=x.purchaseAndCraft*100>fit.basis*130;
   if(!soft||x.verdict==='비추천')return;
   if(x.verdict==='판단 보류'&&(!hard||x.completionCost.transfer||x.purchasePrice*100<=fit.basis*150||x.justification.some(v=>v.includes('비정상'))))return;
   x.justification=[hard?'목표 근처 완제품 비교가보다 50% 초과':'목표 근처 완제품 비교가보다 30% 초과',...x.justification];
   x.verdict=hard?'비추천':'구매 고려';
 }
 function assess(pool,target,profile={},now=Date.now()){
   const s=spec(target),records=observations(pool,s,now);
   const db={sales:[],buys:[],donors:[],prices:new Map()},primary=new Map(),rows=[];
   const baseline=profile.armorPolicy==='baseline';
   for(const x of records){
     if(!x.observed||x.reasons.length||!x.factor)continue;
     const o=x.observed;
     if(x.batch.mode==='buy'&&x.extraction===true&&o.remaining>0&&o.grades[0]==='레전드리'&&o.top+eps>=s.goals[0].equivalent&&o.effectiveLines[0]>=s.goals[0].minLines)
       db.donors.push(x);
     if(!o.full||['wrong','unknown'].includes(o.work))continue;
     if(x.batch.mode==='price')db.sales.push(x);
     else db.buys.push(x);
   }
   db.donors.sort((a,b)=>a.purchasePrice-b.purchasePrice);
   for(const x of db.buys){
     const ev=evidence(x,x.observed,db.buys,db.sales,baseline);
     primary.set(x,ev);
     if(ev.marketValue)db.prices.set(x.row,ev.marketValue);
   }
   for(const x of records){
     if(x.batch.mode!=='buy')continue;
     if(!x.observed){
       rows.push({...x,verdict:'판단 보류',justification:x.reasons,completionCost:{cost:null,parts:{},reasons:x.reasons},
         purchaseAndCraft:null,evidence:{recent:[],current:[],marketValue:null,currentValue:null}});
       continue;
     }
     const eligible=matches(s,x.observed)&&!profile.scrollPlans?.[x.batch.collectedAt+'|'+x.row.row];
     let out=evaluate(x,s,profile,now,db,eligible?primary.get(x):null);
     applyGoal(out,s,db);
     if(out.completionCost.combined){
       const standard=evaluate(x,s,{...profile,allowCombinedInt:false},now,db,null);
       applyGoal(standard,s,db);
       const useStrict=money(standard.purchaseAndCraft)&&(!money(out.purchaseAndCraft)||standard.purchaseAndCraft<=out.purchaseAndCraft||
         ['판단 보류','비추천'].includes(out.verdict)&&!['판단 보류','비추천'].includes(standard.verdict));
       const route=r=>({total:r.purchaseAndCraft,verdict:r.verdict,method:r.completionCost.selectedMethod,actions:r.completionCost.actions});
       const paths={combined:route(out),individual:route(standard),selected:useStrict?'individual':'combined'};
       out={...(useStrict?standard:out),paths};
     }
     rows.push(out);
   }
   // Projected candidates are useful cost alternatives. Their estimated P60
   // must not become a real listing or historical transaction in the median.
   const complete=rows.filter(x=>money(x.purchaseAndCraft)&&x.completionCost.outcome?.full&&!x.reasons.length&&x.factor);
   for(const x of complete){
     const t=x.completionCost.outcome;
     if(['unknown','wrong'].includes(t.work))continue;
     const alternatives=complete.filter(y=>y!==x&&x.observed.id!==y.observed.id&&x.scope===y.scope&&
       matches(s,y.completionCost.outcome)&&near(t,y.completionCost.outcome)&&y.completionCost.outcome.add>=t.add-eps&&
       sum(y.completionCost.outcome)>=sum(t)-eps&&y.purchaseAndCraft<.95*x.purchaseAndCraft&&
       y.purchaseAndCraft*x.factor/y.factor<.95*x.purchaseAndCraft&&y.verdict!=='비추천');
     const craft=alternatives.filter(y=>y.completionCost.cost>0&&!y.completionCost.transfer)
       .sort((a,b)=>a.purchaseAndCraft-b.purchaseAndCraft)[0];
     if(craft){
       x.craftAlternative={row:craft.row,total:craft.purchaseAndCraft,method:craft.completionCost.selectedMethod};
       if(['적극 추천','구매 적합'].includes(x.verdict)){
         x.verdict='구매 고려';x.justification=['동급 이상 제작 경로가 5% 넘게 저렴함',...x.justification];
       }
     }
   }
   return {target,profile,records,rows};
 }
 root.MapleArmorValuation={assess,spec,stats,retention,recentPrice};
 if(typeof module!=='undefined')module.exports=root.MapleArmorValuation;
})(globalThis);
