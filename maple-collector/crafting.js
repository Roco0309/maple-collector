(function(root){
 'use strict';
 const C=root.MapleCore||(typeof require==='function'?require('./core.js'):null);
 const labels={star:'스타포스 보유',potential:'목표 잠재 보유',additional:'목표 에디 보유',both:'목표 잠재·에디 보유',transfer:'윗잠 전승 재료 · 추출 가능'};
 const armorNames=Object.freeze(['에테르넬 아처케이프','에테르넬 아처슈즈','에테르넬 나이트케이프',
   '에테르넬 나이트팬츠','에테르넬 메이지슈즈','에테르넬 시프팬츠']);
 function armorTarget(raw,tier){
   if(raw.mode!=='buy'||raw.category!=='방어구'||!armorNames.includes(raw.keyword))return null;
   const specs=root.MapleSpecTiers||(typeof require==='function'?require('./spec-tiers.js'):null);
   return specs?.target(tier,raw.keyword)||null;
 }
 const group=(goal,main='INT')=>({sum:true,rows:[...(goal.cooldown>0?[{name:'스킬 재사용 대기시간 감소',value:goal.cooldown}]:[]),...(goal.int>0?[{name:main+' %증가',value:goal.int}]:[])]});
 function armorFilters(raw,tier){
   const t=armorTarget(raw,tier);
   if(!t)throw Error('이 장비의 구매 구간을 확인하세요.');
   // The auction only accepts specific grades. Enforce the minimum grade,
   // equivalent stat and effective line count on the collected tooltips.
   return C.validate({...raw,ranges:{...raw.ranges,star:{min:t.star}},grades:{},options:{
     ...raw.options,'잠재능력':group(t.potential,t.main),'에디셔널 잠재능력':group(t.additionalPotential,t.main)
   }});
 }
 function targetFromFilters(raw,tier){
  const f=C.validate(raw),goal={name:f.keyword,star:f.ranges.star.min??0,source:'search-filters'};
   if(tier){
     const expected=armorFilters(f,tier);
     if(JSON.stringify(f)!==JSON.stringify(expected))throw Error('구간 목표와 검색 조건이 달라 일반 검색으로 전환합니다.');
     return armorTarget(f,tier);
   }
  if(goal.star>22)throw Error('현재 비용 자료는 목표 22성까지 지원합니다.');
  for(const [label,key,gradeKey]of [['잠재능력','potential','잠재등급'],['에디셔널 잠재능력','additionalPotential','에디셔널 등급']]){
   const group=f.options[label],value={cooldown:0,int:0,grade:f.grades[gradeKey]==='전체'?null:f.grades[gradeKey]};
   if(!group.sum&&group.rows.length)throw Error(`${label}: 현재 계산은 합산 조건을 지원합니다. 합산을 켜 주세요.`);
   for(const row of group.rows){if(row.name==='스킬 재사용 대기시간 감소')value.cooldown=row.value;else if(row.name==='INT %증가')value.int=row.value;else throw Error(`${label}: ${row.name}의 제작 비용은 아직 지원하지 않습니다.`);}
   goal[key]=value;
  }
  return goal;
 }
 function plans(raw,target,options={}){
  if(raw.keyword!==target.name)throw Error('검색 아이템과 평가 목표가 다릅니다.');
  if(target.specTier)target=targetFromFilters(raw,target.specTier);
  const armor=!!target.specTier,main=armor?target.main:'INT';
  return Object.entries(labels).filter(([route])=>route!=='transfer'||options.potentialTransfer===true).map(([route,label])=>{
   // Clear price, scrolls, flames and scissors too: these differences are assessed after collection.
   const filters=C.validate({keyword:target.name,category:raw.category,mode:'buy',ranges:route==='star'?{star:{min:target.star}}:{},grades:{
     '잠재등급':['potential','both'].includes(route)?target.potential.grade||'전체':'전체',
     '에디셔널 등급':!armor&&['additional','both'].includes(route)?target.additionalPotential.grade||'전체':'전체'
   },options:{
     '잠재능력':['potential','both'].includes(route)?group(target.potential,main):{rows:[],sum:true},
     '에디셔널 잠재능력':['additional','both'].includes(route)?group(target.additionalPotential,main):{rows:[],sum:true}
   }});
   if(route==='transfer'){filters.potentialExtractable=true;filters.grades['잠재등급']='레전드리';filters.options['잠재능력']=group(target.potential,main);filters.ranges.scissors={min:1,max:null};}
   return {route,label,filters};
  });
 }
 function resultViews(pool,buy){
  const batches=pool.filter(b=>b.collectionRole==='craft').slice().reverse(),groups=new Map();
  if(buy?.collectionId)groups.set(buy.collectionId,[]);
  for(const b of batches){const key=b.collectionId||b;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(b);}
  const views=[];
  for(const [id,list]of groups){
   const seed=list[0]||buy;if(!seed)continue;
   const rows=list.flatMap(b=>(b.rows||[]).map(r=>({...r,craftSource:{route:b.craftRoute,page:b.page,row:r.row,collectedAt:b.collectedAt}})));
   const expected=buy?.craftSearchRoutes||Object.keys(labels).filter(route=>route!=='transfer');
   const missingRoutes=expected.filter(route=>!list.some(b=>b.craftRoute===route));
   const summary={complete:0,partial:0,failed:0,unknown:0};for(const r of rows)summary[r.detailStatus in summary?r.detailStatus:'unknown']++;
   views.push({...seed,mode:'buy',collectionRole:'craft',craftRoute:'all',craftCombined:true,collectionId:typeof id==='string'?id:undefined,sourceBatches:list,rows,collectedCount:rows.length,totalReported:Object.keys(labels).reduce((n,route)=>n+(list.find(b=>b.craftRoute===route)?.totalReported||0),0),detailSummary:summary,missingRoutes});
   views.push(...list);
  }
  return views;
 }
 root.MapleCrafting={plans,labels,targetFromFilters,resultViews,armorNames,armorTarget,armorFilters};if(typeof module!=='undefined')module.exports=root.MapleCrafting;
})(globalThis);
