// Purchase profiles chosen by the user. These labels are shopping targets,
// not measured character scores. No character data is needed.
(function(root){
 'use strict';
 const P=root.MapleArmorCost||(typeof require==='function'?require('./armor-cost.js'):null);
 const defaults={
   '6만':[18,21,8,'에픽',2],'8만':[18,27,8,'에픽',2],
   '10만':[21,30,14,'레전드리',2],'12만':[23,33,19,'레전드리',3]
 };
 const jobs={나이트:['STR'],메이지:['INT'],시프:['LUK'],아처:['DEX'],파이렛:['STR','DEX']};
 const sub={STR:'DEX',INT:'LUK',DEX:'STR',LUK:'DEX'};
 const grade=['없음','레어','에픽','유니크','레전드리'];
 const groups={
  common:['트와일라이트 마크','도미네이터 펜던트','블랙빈 마크','골든 클로버 벨트'],
  dawn:['가디언 엔젤링','데이브레이크 펜던트'],
  dark:['루즈 컨트롤 머신 마크','마력이 깃든 안대','커맨더 포스 이어링','고통의 근원','거대한 공포','몽환의 벨트'],
  radiant:['황홀한 악몽','근원의 속삭임','굶주리는 핏빛 원혼'],
  meister:['마이스터링'],control:['컴플리트 언더컨트롤']
 };
 const compact=n=>String(n).replace(/\s/g,'');
 const byName=new Map(Object.entries(groups).flatMap(([group,items])=>items.map(n=>[compact(n),group])));
 const permitted={'6만':['common','dawn'],'8만':['dark','dawn','meister'],
  '10만':['dark','dawn','meister','control'],'12만':['dark','dawn','radiant','control']};
 function equipment(name){
   const group=byName.get(compact(name));
   if(group)return {group,slot:'장신구',mains:Object.keys(sub)};
   const m=/^(에테르넬|아케인셰이드)(나이트|시프|메이지|파이렛|아처)(글러브|슈즈|숄더|케이프|팬츠|아머|셔츠|코트|로브|후드|햇)$/.exec(compact(name));
   if(!m)return null;
   const [,series,job,slot]=m;
   if(series==='아케인셰이드'&&!['슈즈','케이프','글러브','숄더'].includes(slot))return null;
   return {group:series,slot,job,mains:[...jobs[job]]};
 }
 function target(tier,name,main){
   const eq=equipment(name);
   if(!eq||!Object.hasOwn(defaults,tier))return null;
   if(eq.group==='아케인셰이드'&&tier!=='6만')return null;
   if(!['에테르넬','아케인셰이드'].includes(eq.group)&&!permitted[tier].includes(eq.group))return null;
   if(!main&&eq.mains.length===1)main=eq.mains[0];
   if(!eq.mains.includes(main))return null;
   let [star,top,add,rank,minLines]=defaults[tier];
   if(tier==='8만'&&eq.group==='dawn')star=21;
   if(tier==='10만'&&eq.group==='control')star=18;
   if(tier==='12만'&&eq.group==='radiant'){star=18;minLines=2;}
   if(tier==='12만'&&eq.group==='control'){star=22;top=30;add=16;}
   const glove=eq.slot==='글러브';
   const gloveOptions={'6만':[[1,1]],'8만':[[1,1],[2,0]],'10만':[[2,0]],'12만':[[2,1]]};
   return {name,main,star,specTier:tier,group:eq.group,slot:eq.slot,
     potential:{int:glove?0:top,grade:null,cooldown:0,...(glove?{gloveOptions:gloveOptions[tier]}:{})},
     additionalPotential:{int:add,grade:rank,minLines,cooldown:0}};
 }
 function crit(p){
   return p.lines.map(l=>typeof l==='string'?l:l.text||(l.stat+' +'+l.value+l.unit))
      .map(line=>Number(/크리티컬\s*데미지\s*\+\s*(\d+)%/.exec(line)?.[1]||0)).filter(n=>n>0);
 }
 function check(tier,name,main,details){
   const t=target(tier,name,main);
   if(!t)return {eligible:false,matches:false,reasons:['대상 장비와 주스탯 범위 확인 필요'],observed:null};
   const reasons=[],missing=message=>({eligible:true,matches:false,reasons:[message],observed:null,target:t});
   if(!details||!Number.isInteger(details.starforce)||details.starforce<0||details.starforce>30)
     return missing('스타포스 확인 필요');
   const {potential:p,additionalPotential:a,starforce:star}=details;
   if([p,a].some(v=>!grade.includes(v?.grade)||v.grade!=='없음'&&!v.lines?.length))return missing('잠재 등급 또는 줄 정보 확인 필요');
   let u,l;
   try{u=P.measureForStat('potential',p,t.main);l=P.measureForStat('additionalPotential',a,t.main);}
   catch(e){return missing(e.message)}
   const glove=t.potential.gloveOptions,critLines=glove?crit(p).length:0,additionalCritical=glove?crit(a):[];
   const add=Number((l.equivalent+3*additionalCritical.reduce((a,b)=>a+b,0)).toFixed(4));
   const addLines=l.effectiveLines+additionalCritical.length;
   if(star<t.star)reasons.push('스타포스');
   if(glove?!glove.some(([count,stat])=>critLines>=count&&u.effectiveLines>=stat):u.equivalent<t.potential.int)
     reasons.push(glove?'장갑 크뎀·주스탯':'윗잠');
   if(grade.indexOf(a.grade)<grade.indexOf(t.additionalPotential.grade))reasons.push('에디 등급');
   if(add<t.additionalPotential.int)reasons.push('에디 환산');
   if(addLines<t.additionalPotential.minLines)reasons.push('에디 유효 줄');
   return {eligible:true,matches:!reasons.length,target:t,reasons,observed:{star,above:star>t.star,top:u.equivalent,
      critLines,additionalCritical,hasPreferredCritical:additionalCritical.some(v=>v>=3),add,addLines}};
 }
 root.MapleSpecTiers={tiers:Object.keys(defaults),equipment,target,check};
 if(typeof module!=='undefined')module.exports=root.MapleSpecTiers;
})(globalThis);

