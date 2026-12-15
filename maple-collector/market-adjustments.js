(function(root){
 'use strict';
 const P=root.MaplePurchaseCost||(typeof require==='function'?require('./purchase-cost.js'):null);
 const DAY=86400000,finite=Number.isFinite;
 const median=a=>{const b=[...a].sort((x,y)=>x-y),m=Math.floor(b.length/2);return b.length?(b[m]+b[(b.length-1)>>1])/2:null;};
 const mad=a=>{const m=median(a);return median(a.map(x=>Math.abs(x-m)))||0;};
 const sorted=a=>[...a].sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
 const key=x=>JSON.stringify(x);
 const id=x=>key([x.batch.collectionId||x.batch.collectedAt,x.batch.mode,x.batch.craftRoute,x.batch.page,x.row.row]);
 const policy={minimumPerSide:3,outlierPeers:5,outlierRatio:.5,outlierMAD:4,maxLogSpread:Math.log(1.25)};
 function potential(p){let cooldown=0,int=0;const extra=[];for(const l of p?.lines||[]){if(l.stat==='스킬 재사용 대기시간'&&l.unit==='초')cooldown-=l.value;else if(['INT','올스탯'].includes(l.stat)&&l.unit==='%'){int+=l.value;if(l.stat==='올스탯')extra.push(['올스탯',l.value]);}else extra.push([l.stat,l.value,l.unit,l.text]);}return {cooldown,int,extra:sorted(extra)};}
 function describe(record,target,now,combinedMatch){
   const {row,batch}=record,d=row.details,r=d?.scissors?.remaining,m=d?.scissors?.maximum;
   const market=batch.marketContext,purchaseCost=P.quote(row,batch.mode),price=purchaseCost.totalMesoEquivalent;
   if(row.detailStatus!=='complete'||!d||row.name!==target.name||!market?.world||!market.scope||price===null||![5,10].includes(m)||!Number.isInteger(r)||r<0||r>m||!Number.isInteger(d.starforce))return null;
   const date=batch.mode==='price'?Date.parse(row.date):Date.parse(batch.collectedAt),age=now-date;
   if(!finite(age)||age<0||age>(batch.mode==='price'?90*DAY:DAY)||!['buy','price'].includes(batch.mode))return null;
   if(batch.mode==='price'&&(!/^\d{4}-\d{2}-\d{2}$/.test(row.date||'')||new Date(date).toISOString().slice(0,10)!==row.date))return null;
   const p=potential(d.potential),a=potential(d.additionalPotential),s=d.scrollEnhancement;
   if(!s||!['successful','remaining','recoverable'].every(k=>Number.isInteger(s[k])&&s[k]>=0)||!d.stats?.length||!d.potential?.grade||!d.additionalPotential?.grade)return null;
   const stats=[];
   for(const v of d.stats){if(!finite(v.total)||v.sumMatches===false||v.unknownComponents?.length)return null;const components=[v.base,v.scroll,v.additional];if(components.every(finite))stats.push([v.name,v.unit,...components]);else if(components.every(x=>x==null)&&v.starforce==null)stats.push([v.name,v.unit,'표시 합계',v.total]);else return null;}
   const primary=[d.starforce,p.cooldown,p.int,a.cooldown,a.int],goals=[target.star,target.potential.cooldown,target.potential.int,target.additionalPotential.cooldown,target.additionalPotential.int];
   const core=key([row.name,d.requiredLevelText,d.category,d.job,d.potential.grade,d.additionalPotential.grade,primary.map((v,i)=>Math.min(v,goals[i])),s.successful,s.remaining,s.recoverable,sorted(d.tradeRestrictions||[])]);
   // Keep the exact stats for identifying repeats, suspicious prices and
   // fitting scissors curves. Only the option-price adjustment ignores flames.
   // A flame-only stat may be entirely absent on another hat. Totals without a
   // component breakdown must still match exactly.
   const extras=[p.extra,a.extra,primary.map((v,i)=>Math.max(0,v-goals[i]))];
   const bundle=key([sorted(stats),...extras]);
   const baseAndScroll=stats.filter(v=>v[2]||v[3]).map(v=>v.slice(0,4));
   const surplus=extras[2].slice();
   // A retained, exact combined target has no extra percentage to charge.
   // Keep the allocation in the raw signature and curve training sample.
   if(combinedMatch?.(record)&&primary[2]+primary[4]===goals[2]+goals[4])surplus[2]=surplus[4]=0;
   const optionBundle=key([sorted(baseAndScroll),p.extra,a.extra,surplus]);
   const marketKey=key([row.name,market.world,market.scope,m]);
   // Same fixed seven-day window for sales, same collection day for asks. Never fit a
   // listing-to-sale price gap as a scissors or option effect.
   const cohort=key([batch.mode,Math.floor(date/(batch.mode==='price'?7*DAY:DAY))]);
   return {record,id:id(record),market:marketKey,mode:batch.mode,core,bundle,optionBundle,r,maximum:m,price,log:Math.log(price),purchaseCost,cohort};
 }
 function groups(rows,signature){const map=new Map();for(const x of rows){const k=signature(x);if(!map.has(k))map.set(k,[]);map.get(k).push(x);}return map;}
 function trimLowOutliers(rows){
   const excluded=new Map();
   for(const list of groups(rows,x=>key([x.market,x.cohort,x.core,x.bundle,x.r])).values()){
     if(list.length<policy.outlierPeers+1)continue;
     const center=median(list.map(x=>x.log)),spread=mad(list.map(x=>x.log)),threshold=Math.max(Math.log(1/policy.outlierRatio),policy.outlierMAD*1.4826*spread);
     for(const x of list)if(center-x.log>threshold){const ratio=Math.exp(x.log-center);excluded.set(x.id,{reason:'같은 주요 옵션·주문서/추가옵션·가위 횟수의 가격대보다 낮은 저가 이상치',peerCount:list.length-1,peerMedian:Math.round(Math.exp(center)),priceRatio:ratio});}
   }
   return {rows:rows.filter(x=>!excluded.has(x.id)),excluded};
 }
 function lowOutliers(records,{now=Date.now()}={}){
   const seen=new Map(),raw=[],aliases=[];
   for(const [index,record]of records.entries()){
     const target={name:record.row.name,star:0,potential:{cooldown:0,int:0},additionalPotential:{cooldown:0,int:0}},x=describe(record,target,now);if(!x)continue;
     // Put every observed primary option into the bundle for exact matching.
     x.id=String(index);const fingerprint=key([x.market,x.mode,x.mode==='price'?record.row.date:null,x.core,x.bundle,x.r,x.price,record.row.priceMesos,P.key(record.row)]);
     if(seen.has(fingerprint)){aliases.push([record.row,seen.get(fingerprint)]);continue;}
     seen.set(fingerprint,x.id);raw.push(x);aliases.push([record.row,x.id]);
   }
   const {excluded}=trimLowOutliers(raw);return new Map(aliases.filter(([,id])=>excluded.has(id)).map(([row,id])=>[row,excluded.get(id)]));
 }
 // Nonnegative coefficients enforce increasing marginal loss toward zero:
 // 10 uses 8/5 boundaries; 5 uses 4/3 (acceleration starts at 2). Zero has a separate jump.
 // Magnitudes are fitted; no fixed discount percentages are supplied.
 function basis(r,maximum=10){const high=maximum===5?4:8,low=maximum===5?3:5;return [maximum-r,Math.max(0,high-r),Math.max(0,low-r)**2,r===0?1:0];}
 const diff=(a,b)=>a.map((x,i)=>x-b[i]);
 const dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0);
 function rank(rows){const m=rows.map(x=>x.slice());let r=0;for(let c=0;c<4&&r<m.length;c++){let p=r;for(let i=r+1;i<m.length;i++)if(Math.abs(m[i][c])>Math.abs(m[p][c]))p=i;if(Math.abs(m[p][c])<1e-8)continue;[m[p],m[r]]=[m[r],m[p]];const scale=m[r][c];for(let j=c;j<4;j++)m[r][j]/=scale;for(let i=r+1;i<m.length;i++){const v=m[i][c];for(let j=c;j<4;j++)m[i][j]-=v*m[r][j];}r++;}return r;}
 function fit(pairs){
   const beta=[0,0,0,0],weights=pairs.map(p=>p.weight);
   for(let outer=0;outer<6;outer++){
     for(let iter=0;iter<2000;iter++){let change=0;for(let j=0;j<4;j++){let n=0,d=0;for(let i=0;i<pairs.length;i++){const p=pairs[i],v=p.x[j];n+=weights[i]*v*(p.y-dot(p.x,beta)+v*beta[j]);d+=weights[i]*v*v;}const next=d?Math.max(0,n/d):0;change=Math.max(change,Math.abs(next-beta[j]));beta[j]=next;}if(change<1e-10)break;}
     const residual=pairs.map(p=>p.y-dot(p.x,beta)),scale=Math.max(.03,1.4826*mad(residual));
     for(let i=0;i<pairs.length;i++)weights[i]=pairs[i].weight*Math.min(1,1.5*scale/Math.max(1e-12,Math.abs(residual[i])));
   }
   return beta;
 }
 function curve(rows,mode,reference,maximum){
   const pairs=[],used=new Map(),counts=new Map();let spread=0;
   for(const list of groups(rows.filter(x=>x.mode===mode),x=>key([x.cohort,x.core,x.bundle])).values()){
     const buckets=[...groups(list,x=>x.r)].filter(([,v])=>v.length>=policy.minimumPerSide).sort((a,b)=>a[0]-b[0]);
     const local=[];
     for(let i=0;i<buckets.length;i++)for(let j=i+1;j<buckets.length;j++){
       const [low,a]=buckets[i],[high,b]=buckets[j];
       local.push({x:diff(basis(low,maximum),basis(high,maximum)),y:median(b.map(x=>x.log))-median(a.map(x=>x.log)),low,high,ids:[...a,...b].map(x=>x.id)});
     }
     if(!local.length)continue;
     for(const [r,bucket]of buckets){for(const x of bucket)used.set(x.id,x);counts.set(r,(counts.get(r)||0)+bucket.length);spread=Math.max(spread,1.4826*mad(bucket.map(x=>x.log)));}
     pairs.push(...local.map(x=>({...x,weight:1/local.length})));
   }
   if(!pairs.length)return {mode,reference,maximum,status:'insufficient',reason:'같은 옵션에서 가위 횟수만 다른 표본이 각 횟수별 3건 이상 필요합니다.',count:0,pairCount:0,points:[],evidence:[]};
   const beta=fit(pairs),vectors=pairs.map(p=>p.x),dimension=rank(vectors),range=[Math.min(...counts.keys()),Math.max(...counts.keys())];
   // Include aggregate disagreement; a constrained flat curve must not silently
   // certify a strong reverse-price pattern as zero depreciation.
   spread=Math.max(spread,Math.sqrt(pairs.reduce((n,p)=>n+p.weight*(p.y-dot(p.x,beta))**2,0)/pairs.reduce((n,p)=>n+p.weight,0)));
   const valid=spread<=policy.maxLogSpread,points=[];
   for(let r=0;r<=maximum;r++){
     const x=diff(basis(r,maximum),basis(reference,maximum));
     const supported=r===reference||(r>=range[0]&&r<=range[1]&&reference>=range[0]&&reference<=range[1]&&(r!==0||counts.has(0))&&(reference!==0||counts.has(0))&&rank([...vectors,x])===dimension);
     const factor=valid&&supported?Math.exp(-dot(x,beta)):null;
     points.push({remaining:r,factor,discount:factor===null?null:1-factor,count:counts.get(r)||0,interpolated:!counts.has(r)});
   }
   return {mode,reference,maximum,status:valid?'fitted':'unstable',reason:valid?null:'같은 조건의 가격 편차가 커 감가율 적용을 보류합니다.',count:used.size,pairCount:pairs.length,range,coefficients:beta,logSpread:spread,points,evidence:[...used.keys()]};
 }
 function build(records,target,{now=Date.now(),reference=10,combinedMatch}={}){
   const seen=new Map(),aliases=new Map(),raw=[];
   for(const record of records){const x=describe(record,target,now,combinedMatch);if(!x)continue;const fingerprint=key([x.market,x.mode,x.mode==='price'?record.row.date:null,x.core,x.bundle,x.r,x.price,record.row.priceMesos,P.key(record.row)]);if(seen.has(fingerprint)){aliases.set(x.id,seen.get(fingerprint));continue;}seen.set(fingerprint,x.id);raw.push(x);}
   const cleaned=trimLowOutliers(raw),markets=new Map();
   for(const [market,list]of groups(cleaned.rows,x=>x.market)){
     const maximum=list[0].maximum,ref=Math.min(reference,maximum),sales=curve(list,'price',ref,maximum),asks=curve(list,'buy',ref,maximum);
     const candidates=list.filter(x=>x.mode==='buy'&&x.record.batch.collectionRole!=='craft');
     const anchors=groups(candidates.length?candidates:list,x=>x.optionBundle);
     const anchor=[...anchors].sort((a,b)=>b[1].length-a[1].length||a[0].localeCompare(b[0]))[0];
     markets.set(market,{market,reference:ref,maximum,sales,asks,anchor:anchor?{bundle:anchor[0],id:anchor[1][0].id,name:anchor[1][0].record.row.name}:null,rows:list});
   }
   const all=new Map(raw.map(x=>[x.id,x])),optionCache=new Map();
   function factorFor(x){
     const market=markets.get(x.market);
     const ref=Math.min(reference,x.maximum);
     if(x.r===ref)return {factor:1,reference:ref,source:'reference',count:0};
     for(const c of [market?.sales,market?.asks]){const p=c?.points.find(p=>p.remaining===x.r);if(c?.status==='fitted'&&p?.factor>0)return {factor:p.factor,reference:ref,source:c.mode==='price'?'sales':'listings',count:c.count,pairCount:c.pairCount,interpolated:p.interpolated};}
     return {factor:null,reason:x.r===0?'가위 0회 실측 비교 자료 부족 또는 편차 큼':'해당 가위 구간의 비교 자료 부족 또는 편차 큼'};
   }
   function optionFor(x){
     const m=markets.get(x.market),anchor=m?.anchor;
     if(!anchor)return {ratio:null,reason:'옵션 비교 기준 매물 없음'};
     if(x.optionBundle===anchor.bundle)return {ratio:1,source:'identical',count:0,anchorId:anchor.id};
     const cacheKey=key([x.market,x.optionBundle]);if(optionCache.has(cacheKey))return optionCache.get(cacheKey);
     for(const mode of ['price','buy']){
       const observations=[],used=new Set();let spread=0;
       const candidates=m.rows.filter(v=>v.mode===mode&&(v.optionBundle===x.optionBundle||v.optionBundle===anchor.bundle));
       // Match the same scissors count as well as primary stats and period.
       // This prevents the option estimate from absorbing scissors depreciation.
       for(const group of groups(candidates,v=>key([v.core,v.cohort,v.r])).values()){
         const a=group.filter(v=>v.optionBundle===x.optionBundle),b=group.filter(v=>v.optionBundle===anchor.bundle);
         if(a.length<policy.minimumPerSide||b.length<policy.minimumPerSide)continue;
         observations.push(median(b.map(v=>v.log))-median(a.map(v=>v.log)));for(const v of [...a,...b])used.add(v.id);
         spread=Math.max(spread,1.4826*mad(a.map(v=>v.log)),1.4826*mad(b.map(v=>v.log)));
       }
       if(observations.length){spread=Math.max(spread,1.4826*mad(observations));if(spread>policy.maxLogSpread)continue;const result={ratio:Math.exp(median(observations)),source:mode==='price'?'sales':'listings',count:used.size,groupCount:observations.length,anchorId:anchor.id,evidence:[...used]};optionCache.set(cacheKey,result);return result;}
     }
     const result={ratio:null,reason:'가위·주요 옵션이 같고 나머지 옵션만 다른 비교 자료 부족',anchorId:anchor.id};optionCache.set(cacheKey,result);return result;
   }
   return {
     forRecord(record){const recordId=aliases.get(id(record))||id(record),x=all.get(recordId),excluded=cleaned.excluded.get(recordId);if(excluded)return {excluded,scissors:{factor:null,reason:'저가 이상치로 가격 보정에서 제외'},options:{ratio:null,reason:'저가 이상치로 가격 보정에서 제외'}};if(!x)return {scissors:{factor:null,reason:'자동 보정에 필요한 상세·가위 정보 또는 최신 자료 부족'},options:{ratio:null,reason:'자동 보정 자료 미확인'}};return {scissors:factorFor(x),options:optionFor(x)};},
     summary(){return {policy,reference,eligibleCount:raw.length,excluded:[...cleaned.excluded].map(([id,reason])=>({id,...reason})),markets:[...markets.values()].map(({rows,...m})=>({...m,anchor:m.anchor?{id:m.anchor.id,name:m.anchor.name}:null}))};}
   };
 }
 root.MapleMarketAdjustments={build,basis,policy,lowOutliers};if(typeof module!=='undefined')module.exports=root.MapleMarketAdjustments;
})(globalThis);
