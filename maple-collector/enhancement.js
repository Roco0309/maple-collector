(function(root){
 'use strict';
 const events={none:'이벤트 없음',recovery:'흔적 복구 20% 할인',cost:'강화 비용 30% 할인',destroy:'파괴 확률 30% 감소',shining:'샤이닝 스타포스'};
 const defaults={event:'shining',mvp:0,pcRoom:false,recovery:'auto'};
 const quantileCache=new Map();
 function percentile(states,start,target,probability=.6,samples=100000){
  if(start>=target)return {cost:0,probability,samples:0,method:'already-satisfied',interval:[0,0]};
  if(!(probability>0&&probability<1)||!Number.isInteger(samples)||samples<1000)throw Error('분위수 계산 설정 오류');
  const key=JSON.stringify([states,start,target,probability,samples]);if(quantileCache.has(key))return quantileCache.get(key);
  // Fixed seed makes the same inputs reproducible; no samples are silently discarded.
  let seed=0x6d2b79f5;const random=()=>{seed=(seed+0x6d2b79f5)|0;let t=seed;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
  const compiled={};for(const [id,s]of Object.entries(states)){let cumulative=0;if(!Number.isFinite(s.cost)||s.cost<0)throw Error('강화 비용 오류');compiled[id]={cost:s.cost,transitions:s.transitions.map(t=>{if(t.p<0||!Number.isFinite(t.p)||!Number.isFinite(t.cost??0)||(t.cost??0)<0)throw Error('강화 확률/복구 비용 오류');cumulative+=t.p;return {limit:cumulative,to:Number(t.to),cost:t.cost??0};})};if(Math.abs(cumulative-1)>1e-7)throw Error('강화 확률 합계 오류');}
  const costs=new Float64Array(samples);let steps=0;
  for(let i=0;i<samples;i++){let stage=start,cost=0;while(stage!==target){if(++steps>100000000)throw Error('P60 계산 한도 초과 · 결과를 추정하지 않았습니다.');const s=compiled[stage];if(!s)throw Error('강화 단계 자료 없음');cost+=s.cost;const u=random();const t=s.transitions.find(t=>u<t.limit)||s.transitions[s.transitions.length-1];cost+=t.cost;stage=t.to;}if(!Number.isSafeInteger(cost))throw Error('P60 비용 범위 초과');costs[i]=cost;}
  costs.sort();const index=Math.ceil(samples*probability)-1,margin=Math.ceil(1.96*Math.sqrt(samples*probability*(1-probability)));
  const result={cost:costs[index],probability,samples,method:'seeded-monte-carlo',seed:'0x6d2b79f5',interval:[costs[Math.max(0,index-margin)],costs[Math.min(samples-1,index+margin)]]};
  if(quantileCache.size>=64)quantileCache.delete(quantileCache.keys().next().value);quantileCache.set(key,result);return result;
 }
 // User-provided rounded mesos, ordered by level 140 / 160 / 200 / 250.
 const restoration={15:[1,1.49,2.22,4.33,8.46],16:[1,3.59,5.35,10.5,20.4],17:[1,6.06,9.04,17.7,34.5],18:[1,13.8,20.6,40.1,78.3],19:[2,22.8,34.1,66.5,130],20:[2,40.2,60,118,229],21:[3,50.5,75.4,148,288],22:[4,82.9,124,242,473]};
 const maxStars=level=>level===120?15:level===130?20:30;
 function settings(value={}){const s={...defaults,...value};if(!(s.event in events)||![0,3,5,10].includes(s.mvp)||!['auto','twelve','original'].includes(s.recovery)||typeof s.pcRoom!=='boolean')throw Error('강화 이벤트/혜택 설정 오류');return s;}
 // Exact integer rounding after all discounts, avoiding binary floating point extra mesos.
 function discounted(cost,numerator,denominator){if(!Number.isSafeInteger(cost)||cost<0)throw Error('기본 강화 비용 오류');return Number((BigInt(cost)*BigInt(numerator)+BigInt(denominator)-1n)/BigInt(denominator));}
 function stepCost(cost,stage,value){const s=settings(value),pc=s.pcRoom&&stage>=1&&stage<=17?5:0;return discounted(cost,(100-s.mvp-pc)*(['cost','shining'].includes(s.event)?70:100),10000);}
 function restoreCost(level,stage,base,value){if(!Number.isSafeInteger(base)||base<0)throw Error('노작 가격 미확인');const s=settings(value),row=restoration[stage],index=[140,160,200,250].indexOf(level);if(!row||index<0)throw Error(`${level}제 ${stage}성 원래 단계 복구 비용 미확인`);const extra=Math.round(row[index+1]*1e8);return {items:row[0],extra:discounted(extra,['recovery','shining'].includes(s.event)?80:100,100),total:base*row[0]+discounted(extra,['recovery','shining'].includes(s.event)?80:100,100)};}
 function quote(reference,start,target,base,value,solve){
  const s=settings(value),level=reference?.level;
  if(!reference||!Number.isInteger(start)||!Number.isInteger(target)||target<0||target>maxStars(level))throw Error('아이템 레벨의 최대 강화 단계를 확인하세요.');
  if(start>=target)return {mean:0,p60:percentile({},start,target),policy:{},settings:s,approximate:false};
  const states={},policy={},choices={},warnings=new Set();
  for(let n=0;n<target;n++){
   const row=reference.steps[n];if(!row)throw Error(`${n}성 강화 비용/확률 미확인`);
   const p=row.successPercent/100,d=row.destroyPercent/100*(n<=21&&['destroy','shining'].includes(s.event)?.7:1);
   if(!(p>0&&p<=1)||d<0||p+d>1)throw Error('강화 확률 오류');
   let original=null;if(d>0){if(!Number.isSafeInteger(base)||base<0)throw Error('노작 가격 미확인');try{original=restoreCost(level,n,base,s);}catch(e){if(s.recovery==='original')throw e;if(s.recovery==='auto')warnings.add(e.message+' · 12성 복구로 계산');}}
   choices[n]=original;
   policy[n]=d>0&&s.recovery==='original'?'original':'twelve';
   states[n]={cost:stepCost(row.cost,n,s),transitions:[{p,to:String(n+1)},{p:1-p-d,to:String(n)},{p:d,to:String(d>0&&policy[n]==='twelve'?12:n),cost:d>0?(policy[n]==='original'?original.total:base):0,kind:'destroy'}]};
  }
  // Policy iteration: compare recovery choices including the future re-upgrade cost.
  if(s.recovery==='auto')for(let iteration=0;iteration<50;iteration++){
   const values={};for(let n=0;n<target;n++)values[n]=solve(states,String(n),String(target));values[target]=0;
   let changed=false;for(let n=0;n<target;n++)if(choices[n]){const choice=choices[n].total+values[n]<base+values[12]-0.001?'original':'twelve';if(choice!==policy[n]){changed=true;policy[n]=choice;const t=states[n].transitions[2];t.to=String(choice==='original'?n:12);t.cost=choice==='original'?choices[n].total:base;}}
   if(!changed)break;if(iteration===49)throw Error('복구 전략 계산이 수렴하지 않았습니다.');
  }
  const used={};for(const [n,state]of Object.entries(states))if(state.transitions[2].p>0)used[n]={method:policy[n],cost:state.transitions[2].cost,to:Number(state.transitions[2].to)};
  return {mean:solve(states,String(start),String(target)),p60:percentile(states,start,target),policy:used,policyBasis:s.recovery==='auto'?'minimum-mean-cost':'fixed-'+s.recovery,settings:s,warnings:[...warnings],approximate:Object.values(used).some(x=>x.method==='original'),states};
 }
 root.MapleEnhancement={events,defaults,settings,maxStars,stepCost,restoreCost,percentile,quote};
 if(typeof module!=='undefined')module.exports=root.MapleEnhancement;
})(globalThis);
