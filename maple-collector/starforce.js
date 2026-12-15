(function(root){
 'use strict';
 const levels=[120,130,140,150,160,200,250];
 const divisors={10:571,11:314,12:214,13:157,14:107,15:200,16:200,17:150,18:70,19:45,20:200,21:125,22:200};
 function maxStar(level){if(!levels.includes(level))throw Error('지원하지 않는 장비 요구 레벨');return level===120?15:level===130?20:30;}
 function cost(level,star){
   if(!Number.isInteger(star)||star<0||star>=Math.min(23,maxStar(level)))throw Error('지원 범위 밖의 강화 단계');
   return star<10?Math.round((1000+level**3*(star+1)/36)/100)*100:1000+Math.round(level**3*(star+1)**2.7/divisors[star]/100)*100;
 }
 function reference(observed,level){
   maxStar(level);
   return {...observed,itemName:level===250?observed.itemName:null,level,maxStarforce:maxStar(level),costMethod:level===250?'scouter-observed':'published-formula',steps:Object.fromEntries(Object.entries(observed.steps).filter(([s])=>Number(s)<Math.min(22,maxStar(level))).map(([s,r])=>[s,{...r,cost:cost(level,Number(s))}]))};
 }
 root.MapleStarforce={levels,maxStar,cost,reference};if(typeof module!=='undefined')module.exports=root.MapleStarforce;
})(globalThis);
