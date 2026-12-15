(function(root){
  'use strict';
  const P=root.MaplePurchaseCost||(typeof require==='function'?require('./purchase-cost.js'):null);
  function select(batch,name,view){
    if(batch.mode!=='buy'||!view.exact||view.sort!=='PRICE_PER_ITEM_ASC'||view.pageSize!==20)throw Error('노작 검색 이름·정렬·페이지 크기 확인 필요');
    if(!Number.isInteger(batch.totalReported)||batch.totalReported<1)throw Error('노작 후보 없음');
    const page=batch.totalReported>20?2:1;
    if(batch.page!==page)throw Error('노작 가격 기준 페이지 불일치');
    const row=batch.rows?.[0];
    if(!row||row.row!==1||row.name!==name||!Number.isSafeInteger(row.priceMesos)||row.priceMesos<=0)throw Error('노작 기준 매물 이름 또는 가격 확인 필요');
    if(batch.rows.some((r,i)=>r.name!==name||(i>0&&r.priceMesos<batch.rows[i-1].priceMesos)))throw Error('노작 결과의 이름 또는 가격 오름차순 불일치');
    if(row.details?.starforce!==0||row.details?.scrollEnhancement?.successful!==0||row.details?.upgradeCount!==0)throw Error('기준 매물의 0성·주문서 강화 0회를 확인하지 못했습니다. 자동 가격 적용을 보류합니다.');
    if(!batch.marketContext?.world||!['current-world','all-worlds'].includes(batch.marketContext.scope))throw Error('노작 검색의 월드 범위 확인 필요');
    const purchaseCost=P.quote(row,'buy');
    return {schemaVersion:2,name,priceMesos:row.priceMesos,crossWorld:purchaseCost.crossWorld,purchaseCost,collectedAt:batch.collectedAt,marketContext:batch.marketContext,page,row:1,pageSize:20,totalReported:batch.totalReported,pageCount:Math.ceil(batch.totalReported/20),rule:page===2?'second-page-first':'single-page-lowest',source:batch.source,quota:batch.quota,sort:view.sort,definition:{starforce:0,scrollSuccessful:0,potential:'any',additionalOptions:'any'},countScope:'star-zero-search',selectedRow:row,notes:['페이지 수와 기준 매물은 경매장 표시 가격 순서의 0성 정확한 이름 검색 결과 기준입니다. 주문서 성공 횟수는 기준 매물 툴팁에서 별도로 확인했습니다.','복구 비용에는 W 배지 확인 후 총부담 환산액을 사용합니다. 월드 거래 미확인은 자동 적용하지 않습니다.']};
  }
  root.MapleBasePrice={select};
  if(typeof module!=='undefined')module.exports=root.MapleBasePrice;
})(globalThis);
