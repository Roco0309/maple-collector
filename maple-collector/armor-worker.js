// Keep the 100,000-trial star estimates off the page's event loop.
'use strict';
importScripts('purchase-cost.js','details.js','potential-transfer.js','compare.js','scroll.js',
  'enhancement.js','market-adjustments.js','valuation.js','armor-cost-data.js','armor-cost.js',
  'spec-tiers.js','armor-valuation.js');
self.onmessage=async({data})=>{
  try{
    const {target,settings}=data;
    const group=data.pool.filter(b=>b.collectionId===data.collectionId&&data.collectionId);
    const buy=group.find(b=>b.mode==='buy'&&b.collectionRole!=='craft');
    const goal=MapleSpecTiers.target(target.specTier,target.name,target.main);
    function matches(t){
      return t?.name===goal.name&&t.specTier===goal.specTier&&t.main===goal.main&&t.star===goal.star&&
        ['potential','additionalPotential'].every(k=>['int','grade','cooldown','minLines'].every(f=>t[k]?.[f]===goal[k][f]));
    }
    if(!buy||!goal||buy.specTier!==goal.specTier||!matches(buy.armorTarget)||!matches(target))
      throw Error('현재 매물과 구매 목표가 달라요. 같은 구간으로 다시 수집해 주세요.');
    const response=await fetch('starforce-levels.json');
    if(!response.ok)throw Error('강화 비용표를 읽지 못했습니다.');
    const starReference=(await response.json()).levels[250];
    // Never carry a price quote, applied scroll plan, or a hat probability table
    // across equipment, even if saved in the previous panel.
    const profile={starReference,basePrice:buy.basePrice,scrollSettings:settings.scrollSettings,
      enhancement:settings.enhancement,potential:settings.potential,additionalPotential:settings.additionalPotential,
      potentialTransfer:{enabled:!!settings.transferEnabled,scrollQuote:buy.transferScrollQuote},
      armorPolicy:'balanced',specTier:goal.specTier,allowCombinedInt:false};
    // A growth scroll can change the blue values independently of trace work.
    // Preserve the listing for review but never use it as a comparable or donor.
    const growth=new Set(),seenGrowth=new Map();
    for(const batch of group){
      const route=batch.craftRoute||batch.mode;
      batch.rows=(batch.rows||[]).filter(row=>{
        const text=row.details?.rawText||'';
        if(!/성장\s*레벨|이그드라실의\s*축복/.test(text))return true;
        const w=MaplePurchaseCost.quote(row,batch.mode).crossWorld;
        const key=JSON.stringify([batch.mode,batch.marketContext,row.date,row.name,row.priceMesos,w,text,row.details.stats]);
        if(w!==null&&seenGrowth.has(key)&&seenGrowth.get(key)!==route)return false;
        seenGrowth.set(key,route);
        growth.add(row);
        row.detailStatus='partial';
        return true;
      });
    }
    const now=Date.now(),result=MapleArmorValuation.assess(group,goal,profile,now);
    const catalogue={},ids=new Map();
    function origin(row,batch){
      const place=batch.mode==='price'?'시세':batch.collectionRole==='craft'?({star:'스타',potential:'윗잠',
        additional:'에디',both:'양잠',transfer:'전승'})[batch.craftRoute]||'제작':'현재';
      return place+' '+batch.page+'p · '+row.row+'번';
    }
    for(const [i,x] of result.records.entries()){
      const {id,...o}=x.observed||{},d=x.row.details,uid=String(i);
      ids.set(x.row,uid);
      catalogue[uid]={item:x.row.name,origin:origin(x.row,x.batch),date:x.row.date,
        observed:x.observed?o:null,listed:x.row.priceMesos,crossWorld:x.purchaseCost.crossWorld,purchase:x.purchasePrice,
        lines:[d?.potential,d?.additionalPotential].map(p=>(p?.lines||[]).map(l=>l.text||''))};
    }
    const rows=result.rows.map(x=>{
      const c=x.completionCost,v=x.evidence,p=c.parts,{id,...o}=c.outcome||{},uid=ids.get(x.row);
      return {uid,...catalogue[uid],verdict:x.verdict,justification:growth.has(x.row)?['성장 장비의 특수 주문서 증가분을 분리할 수 없어 제작비 판단 보류']:x.justification,goalFit:x.goalFit,
        completion:c.cost,method:c.selectedMethod,total:x.purchaseAndCraft,outcome:c.outcome?o:null,actions:c.actions,
        parts:{star:p.star,scroll:p.scroll,potential:p.potential?.cost,additionalPotential:p.additionalPotential?.cost,
          transfer:p.potentialTransfer?.cost??0},transfer:c.transfer,
        marketValue:v.marketValue,currentValue:v.currentValue,
        current:v.current.map(a=>ids.get(a.row)),sales:v.recent.map(a=>ids.get(a.row)),
        craftAlternative:ids.get(x.craftAlternative?.row)};
    });
    self.postMessage({rows,catalogue,settings,target:goal,collectionId:buy.collectionId,now,collectedAt:buy.collectedAt,
      spare:buy.basePrice?MaplePurchaseCost.total(buy.basePrice,'buy'):null,scrollQuoted:!!buy.transferScrollQuote});
  }catch(e){self.postMessage({error:e.message||'방어구 평가 실패'});}
};

