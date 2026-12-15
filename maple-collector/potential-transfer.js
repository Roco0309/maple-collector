(function(root){
 'use strict';
 const P=root.MaplePurchaseCost||(typeof require==='function'?require('./purchase-cost.js'):null);
 const D=root.MapleDetails||(typeof require==='function'?require('./details.js'):null);
 const VERSION='potential-transfer-v1';
 const SCROLL_NAME='잠재능력 전승 스크롤';
 const DAY=86400000;
 const normalize=value=>String(value??'').replace(/\s+/g,' ').trim();
 const clone=value=>JSON.parse(JSON.stringify(value));
 function stable(value){
  if(Array.isArray(value))return value.map(stable);
  if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])]));
  return value;
 }
 function fingerprint(row){
  if(!row)return null;
  const d=row.details||{};
  return JSON.stringify(stable([row.name,row.priceMesos,P?.key(row),d.starforce,d.potential,d.additionalPotential,d.scissors,d.stats,d.scrollEnhancement,d.tradeRestrictions]));
 }
 function sameListing(receiver,donor,context={}){
  if(receiver===donor)return true;
  if(context.receiverKey&&context.donorKey&&context.receiverKey===context.donorKey)return true;
  if(receiver?.listingId&&donor?.listingId&&receiver.listingId===donor.listingId)return true;
  const a=context.receiverBatch,b=context.donorBatch;
  if(a&&b&&a.collectionId&&a.collectionId===b.collectionId&&a.craftRoute===b.craftRoute&&a.page===b.page&&Number.isInteger(receiver?.row)&&receiver.row===donor?.row)return true;
  // Repeated search routes can contain the same physical listing without an ID.
  return Boolean(receiver&&donor&&fingerprint(receiver)===fingerprint(donor));
 }
 function validMarket(market){return Boolean(normalize(market?.world)&&['current-world','all-worlds'].includes(market?.scope));}
 function sameMarket(a,b){return validMarket(a)&&validMarket(b)&&a.world===b.world&&a.scope===b.scope;}
 function fresh(collectedAt,now,maxAgeMs){const age=now-Date.parse(collectedAt);return Number.isFinite(age)&&age>=0&&age<=maxAgeMs;}
 function parseEvidence(details){
  const raw=[details?.rawText,...(details?.tradeRestrictions||[])].filter(Boolean).join('\n');
  const parsed=D.transferEvidence(raw),stored=details?.potentialTransfer;
  return {...parsed,extractionAllowed:stored?.extractionAllowed===false?false:parsed.extractionAllowed,restrictionCodes:[...new Set([...parsed.restrictionCodes,...(stored?.restrictionCodes||[])])]};
 }
 function extractionEvidence(row,batch){
  const parsed=parseEvidence(row?.details);
  if(parsed.extractionAllowed===false)return {allowed:false,source:'tooltip',evidence:parsed};
  const verified=batch?.mode==='buy'&&batch?.requestedFilters?.potentialExtractable===true&&batch?.verifiedFilters?.potentialExtractable===true;
  return {allowed:verified?true:null,source:verified?'verified-auction-filter':'unconfirmed',evidence:parsed};
 }
 const forbiddenType=details=>[...(details?.category||[]),details?.name||''].some(value=>/^(?:보조무기|블레이드|방패|대검|태도)$/.test(normalize(value)));
 const restrictionLabels={
  'equipment-trace':'장비의 흔적',
  'memento-engraved':'메멘토 각인',
  'binding-mark':'귀속의 표식',
  'expires-on-logout':'로그아웃 시 소멸',
  'green-pc-locked':'그린 PC 잠금',
  'enhancement-blocked':'강화 불가'
 };
 function eligibility(receiver,donor,context={}){
  const reasons=[],preparation=[],a=context.receiverBatch,b=context.donorBatch;
  const now=context.now??Date.now(),maxAgeMs=context.maxAgeMs??DAY;
  if(!Number.isFinite(now)||!Number.isFinite(maxAgeMs)||maxAgeMs<0)reasons.push('전승 가격의 유효 시간 설정 확인 필요');
  if(!receiver||!donor||!normalize(receiver.name)||normalize(receiver.name)!==normalize(donor.name))reasons.push('전승 재료와 수신 장비가 동일한 아이템이어야 합니다.');
  if(sameListing(receiver,donor,context))reasons.push('수신 장비와 전승 재료가 같은 매물이거나 중복 매물일 수 있습니다.');
  if(a?.mode!=='buy'||b?.mode!=='buy')reasons.push('전승에는 현재 등록 매물만 사용할 수 있습니다.');
  if(!sameMarket(a?.marketContext,b?.marketContext))reasons.push('전승 재료와 수신 장비의 월드 범위 확인 필요');
  if(!fresh(a?.collectedAt,now,maxAgeMs)||!fresh(b?.collectedAt,now,maxAgeMs))reasons.push('전승 재료와 수신 장비의 가격을 다시 수집하세요.');
  const rd=receiver?.details,dd=donor?.details;
  if(receiver?.detailStatus!=='complete'||donor?.detailStatus!=='complete'||!rd||!dd)reasons.push('전승 재료와 수신 장비의 상세 수집 완료 필요');
  if(dd?.potential?.grade!=='레전드리'||!dd?.potential?.lines?.length)reasons.push('전승 재료의 레전드리 윗잠 확인 필요');
  const extraction=extractionEvidence(donor,b);
  if(extraction.allowed!==true)reasons.push(extraction.allowed===false?'전승 재료가 잠재능력 추출불가 상태입니다.':'전승 재료의 잠재능력 추출 가능 검색 검증 필요');
  // Auction equipment becomes untradeable after purchase. Zero scissors then
  // makes it ineligible as a donor even if it was tradeable in the search row.
  if(!Number.isInteger(dd?.scissors?.remaining)||dd.scissors.remaining<=0)reasons.push('구매 후 전승 재료의 가위 잔여 횟수가 1회 이상인지 확인 필요');
  for(const [label,details,isDonor] of [['수신 장비',rd,false],['전승 재료',dd,true]]){
   if(forbiddenType(details))reasons.push(`${label}: 전승을 지원하지 않는 장비 종류입니다.`);
   const parsed=parseEvidence(details);
   for(const code of parsed.restrictionCodes){
    if(code==='memento-engraved'&&!isDonor)continue;
    if(restrictionLabels[code])reasons.push(`${label}: ${restrictionLabels[code]} 상태는 전승에 사용할 수 없습니다.`);
    if(isDonor&&code==='scissors-unusable')reasons.push('전승 재료에 가위를 사용할 수 없습니다.');
   }
  }
  const receiverGrade=rd?.potential?.grade;
  const knownGrade=['없음','레어','에픽','유니크','레전드리'].includes(receiverGrade);
  if(!knownGrade)reasons.push('수신 장비의 잠재 등급 확인 필요');
  const requiresLegendaryRankUp=knownGrade&&receiverGrade!=='레전드리';
  if(requiresLegendaryRankUp)preparation.push('수신 장비의 윗잠을 레전드리까지 등급 상승');
  preparation.push('수신 장비 구매 후 장착·해제하여 교환불가 상태 준비');
  preparation.push('게임 내 전승 화면에서 두 장비의 사용 가능 여부 최종 확인');
  const receiverPurchaseCost=P.quote(receiver,'buy'),donorPurchaseCost=P.quote(donor,'buy');
  if(receiverPurchaseCost.totalMesoEquivalent===null||donorPurchaseCost.totalMesoEquivalent===null)reasons.push('수신 장비와 전승 재료의 관세 포함 구매가 확인 필요');
  return {version:VERSION,eligible:reasons.length===0,status:reasons.length?'blocked':'conditional',reasons:[...new Set(reasons)],preparation,requiresLegendaryRankUp,extractionEvidence:extraction,receiverPurchaseCost,donorPurchaseCost};
 }
 function prepare(receiver,donor,context={}){
  const result=eligibility(receiver,donor,context);
  let transferredRow=null;
  if(result.eligible){
   transferredRow=clone(receiver);
   transferredRow.details.potential=clone(donor.details.potential);
   transferredRow.details.potentialTransfer={schemaVersion:1,extractionAllowed:false,restrictionCodes:['potential-extraction-blocked'],evidence:{method:'projected-potential-transfer-v1',matchedTexts:[]},projected:true};
  }
  return {...result,transferredRow,donorCost:result.donorPurchaseCost.totalMesoEquivalent};
 }
 function quoteScroll(scrollQuote,context={}){
  const reasons=[],preparation=[],now=context.now??Date.now(),maxAgeMs=context.maxAgeMs??DAY;
  if(!Number.isFinite(now)||!Number.isFinite(maxAgeMs)||maxAgeMs<0)reasons.push('전승 스크롤 가격의 유효 시간 설정 확인 필요');
  if(scrollQuote?.schemaVersion!==1||normalize(scrollQuote?.name)!==SCROLL_NAME)reasons.push('잠재능력 전승 스크롤 이름·견적 형식 확인 필요');
  if(scrollQuote?.quantity!==1||scrollQuote?.priceBasis!=='one-scroll')reasons.push('전승 스크롤 1장의 실제 구매 가격 확인 필요');
  const evidence=scrollQuote?.evidence;
  if(evidence?.method!=='auction-scroll-row-v1'||evidence.exactName!==true||evidence.quantity!==1||evidence.priceBasis!=='one-scroll')reasons.push('전승 스크롤의 이름·수량·단가 수집 근거 확인 필요');
  if(!sameMarket(scrollQuote?.marketContext,context.marketContext))reasons.push('전승 스크롤과 수신 장비의 월드 범위 확인 필요');
  if(!fresh(scrollQuote?.collectedAt,now,maxAgeMs))reasons.push('전승 스크롤 가격을 다시 수집하세요.');
  if(scrollQuote?.validUntil!==undefined&&scrollQuote.validUntil!==null){
   const expiry=Date.parse(scrollQuote.validUntil);
   if(!Number.isFinite(expiry)||expiry<=now)reasons.push('전승 스크롤의 사용 가능 기간 확인 필요');
  }
  preparation.push('구매 전 스크롤의 남은 사용 기간을 확인하고 기간 내 사용');
  const purchaseCost=P.quote(scrollQuote,'buy');
  if(purchaseCost.totalMesoEquivalent===null)reasons.push('전승 스크롤의 관세 포함 구매가 확인 필요');
  return {usable:reasons.length===0,reasons,preparation,purchaseCost,cost:reasons.length?null:purchaseCost.totalMesoEquivalent};
 }
 root.MaplePotentialTransfer={VERSION,SCROLL_NAME,parseEvidence,fingerprint,sameListing,sameMarket,extractionEvidence,eligibility,prepare,quoteScroll};
 if(typeof module!=='undefined')module.exports=root.MaplePotentialTransfer;
})(globalThis);
