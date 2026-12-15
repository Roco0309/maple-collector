(function(root){
  'use strict';
  const P=root.MaplePurchaseCost||(typeof require==='function'?require('./purchase-cost.js'):null);
  const sorted=v=>JSON.stringify([...(v||[])].sort());
  const lines=p=>sorted(p?.lines?.map(l=>l.text.trim()));
  function differences(a,b) {
    const reasons=[];
    if(a.name!==b.name)reasons.push('아이템 이름 다름');
    const x=a.details,y=b.details;
    if(!x||!y)return ['상세 옵션 없음'];
    if(a.detailStatus!=='complete'||b.detailStatus!=='complete'||x.warnings?.length||y.warnings?.length)reasons.push('상세 수집 미완료');
    if(x.starforce==null||x.starforce!==y.starforce)reasons.push('스타포스 다름/미확인');
    for(const k of ['potential','additionalPotential'])if(!x[k]?.grade||!y[k]?.grade||!x[k]?.lines?.length||x[k].grade!==y[k].grade||lines(x[k])!==lines(y[k]))reasons.push(k==='potential'?'잠재능력 다름':'에디셔널 다름');
    if(!x.scrollEnhancement||!y.scrollEnhancement||['successful','remaining','recoverable'].some(k=>x.scrollEnhancement[k]!==y.scrollEnhancement[k]))reasons.push('주문서 강화 상태 다름');
    if(!x.scissors||!y.scissors||x.scissors.maximum!==y.scissors.maximum||x.scissors.remaining!==y.scissors.remaining||sorted(x.tradeRestrictions)!==sorted(y.tradeRestrictions))reasons.push('교환/가위 조건 다름');
    const sx=new Map((x.stats||[]).map(s=>[s.name+'|'+s.unit,s])),sy=new Map((y.stats||[]).map(s=>[s.name+'|'+s.unit,s]));
    if(!sx.size||!sy.size)reasons.push('능력치 없음');
    for(const key of new Set([...sx.keys(),...sy.keys()])) {
      const u=sx.get(key),v=sy.get(key);
      if(!u||!v||!Number.isFinite(u.total)||!Number.isFinite(v.total)||Math.abs(u.total-v.total)>(u.unit==='%'?1:Math.max(10,Math.abs(u.total)*0.1)))reasons.push(`${key.split('|')[0]} 차이 큼`);
    }
    return reasons;
  }
  function fingerprint(row){const d=row.details;return JSON.stringify([row.name,row.date,row.priceMesos,P.key(row),d?.starforce,lines(d?.potential),lines(d?.additionalPotential),d?.stats?.map(s=>[s.name,s.unit,s.total]).sort(),d?.scrollEnhancement,d?.scissors,sorted(d?.tradeRestrictions)]);}
  function marketMatches(a,b){return !!a?.world&&!!a?.scope&&a.world===b?.world&&a.scope===b?.scope;}
  function mergeCurrent(buy,pool=[]){
    if(!buy)return buy;
    const names=new Set([buy.requestedFilters?.keyword,...(buy.rows||[]).map(r=>r.name)]),latest=new Map();
    for(const b of pool)if(b.mode==='buy'&&b.collectionRole==='craft'&&marketMatches(buy.marketContext,b.marketContext)){
      const name=b.requestedFilters?.keyword||b.rows?.[0]?.name;if(!names.has(name))continue;
      const key=JSON.stringify([name,b.craftRoute]);if(!latest.has(key)||Date.parse(b.collectedAt)>=Date.parse(latest.get(key).collectedAt))latest.set(key,b);
    }
    const seen=new Map(),rows=[];
    const craftPages=pool.filter(b=>{if(b.collectionRole!=='craft'||!marketMatches(buy.marketContext,b.marketContext))return false;const name=b.requestedFilters?.keyword||b.rows?.[0]?.name,selected=latest.get(JSON.stringify([name,b.craftRoute]));return selected===b||!!b.collectionId&&b.collectionId===selected?.collectionId;});
    for(const b of [buy,...craftPages])for(const row of b.rows||[]){
      const source={role:b.collectionRole||'target',route:b.craftRoute,collectedAt:b.collectedAt},key=fingerprint(row);
      if(seen.has(key)){seen.get(key).comparisonSources.push(source);continue;}
      const value={...row,comparisonSources:[source],sourceCollectedAt:b.collectedAt};seen.set(key,value);rows.push(value);
    }
    return {...buy,rows,collectedCount:rows.length,comparisonMerged:true,craftCount:rows.filter(r=>r.comparisonSources.some(s=>s.role==='craft')).length};
  }
  function compare(buy,price,now=Date.now()) {
    const warnings=[];
    if(buy?.mode!=='buy'||price?.mode!=='price')return {warnings:['현재 매물과 시세 기록을 각각 수집하세요.'],rows:[]};
    if(!marketMatches(buy.marketContext,price.marketContext))warnings.push('월드 범위를 확인할 수 없거나 서로 다릅니다. 두 화면을 같은 월드 범위에서 다시 수집하세요.');
    const age=now-Date.parse(buy.collectedAt);
    if(!Number.isFinite(age)||age<0||age>86400000)warnings.push('현재 매물 수집 후 24시간이 지났거나 수집 시각이 올바르지 않습니다. 다시 수집하세요.');
    const today=Date.parse(new Date(now).toISOString().slice(0,10)),seen=new Set();let duplicates=0,excluded=0;
    const history=(price.rows||[]).filter(r=>{
      const date=Date.parse(r.date),elapsed=today-date;
      if(!/^\d{4}-\d{2}-\d{2}$/.test(r.date||'')||!Number.isFinite(date)||elapsed<0||elapsed>90*86400000||P.total(r,'price')===null){excluded++;return false;}
      const key=fingerprint(r);if(seen.has(key)){duplicates++;return false;}seen.add(key);return true;
    });
    const adjustment=root.MapleMarketAdjustments||(typeof require==='function'?require('./market-adjustments.js'):null);
    const outliers=adjustment?.lowOutliers([...history.map(row=>({row,batch:price})),...(buy.rows||[]).map(row=>({row,batch:{...buy,collectedAt:row.sourceCollectedAt||buy.collectedAt}}))],{now})||new Map();
    const rows=(buy.rows||[]).map(row=>{
      const candidates=history.filter(r=>r.name===row.name).map(r=>({row:r,differences:[...differences(row,r),...(outliers.has(r)?['저가 이상치']:[])]}));
      const purchaseCost=P.quote(row,'buy'),cost=purchaseCost.totalMesoEquivalent;
      const comparable=candidates.filter(c=>!c.differences.length).map(c=>c.row),values=comparable.map(r=>P.total(r,'price')).sort((a,b)=>a-b),n=values.length;
      const median=n?(values[Math.floor((n-1)/2)]+values[Math.floor(n/2)])/2:null;
      const discount=median&&cost!==null?(1-cost/median)*100:null;
      let verdict='비교 근거 부족';
      const rowAge=now-Date.parse(row.sourceCollectedAt||buy.collectedAt);
      if(outliers.has(row))verdict='저가 이상치 · 비교 제외';
      else if(cost===null)verdict='월드 거래 미확인 · 비교 보류';
      else if(warnings.length||!Number.isFinite(rowAge)||rowAge<0||rowAge>86400000)verdict='비교 보류';
      else if(n>=3){verdict=values[n-1]/values[0]>1.5?'거래 가격 편차 큼':discount>=10?'거래 중앙값보다 10% 이상 낮음':discount>0?'거래 중앙값보다 낮음':'거래 중앙값 이상';}
      return {row,purchaseCost,priceBasis:'buyer-total-meso-equivalent',verdict,outlier:outliers.get(row)||null,count:n,median,discount,min:n?values[0]:null,max:n?values[n-1]:null,comparables:comparable,otherReferences:candidates.filter(c=>c.differences.length).sort((a,b)=>a.differences.length-b.differences.length).slice(0,3)};
    });
    return {warnings,rows,duplicates,excluded,lowOutliers:[...outliers].map(([row,reason])=>({name:row.name,date:row.date,priceMesos:row.priceMesos,...reason}))};
  }
  root.MapleCompare={compare,mergeCurrent,differences,marketMatches};
  if(typeof module!=='undefined')module.exports=root.MapleCompare;
})(globalThis);
