(function(root){
 'use strict';
 const METHOD='auction-row-dom-w-v1',SIGNATURE='green-w-svg-22x23-v1';
 const normalize=x=>String(x??'').replace(/\s+/g,' ').trim();
 const all=(node,s)=>Array.from(node?.querySelectorAll?.(s)||[]);
 const attr=(node,k)=>node?.getAttribute?.(k);
 function evidence(card,mode,listedPriceMeso,options={}){
   const C=root.MapleCore||(typeof require==='function'?require('./core.js'):null);
   const currency=all(card,'p').filter(p=>normalize(p.textContent)==='메소');
   const images=all(card,'img[alt]').filter(i=>normalize(attr(i,'alt')));
   const marker=mode==='buy'?'시세검색':mode==='price'?'구매검색':null;
   const singleScroll=options.kind==='single-transfer-scroll';
   // Cash cards show both unit and bundle prices. Only the observed one-scroll
   // shape is accepted; never divide an unverified bundle into a cheap unit.
   const cashShape=singleScroll&&mode==='buy'&&images.length===1&&attr(images[0],'alt')==='잠재능력 전승 스크롤'&&all(card,'p').filter(p=>/^\d+개$/.test(normalize(p.textContent))).length===1&&all(card,'p').some(p=>normalize(p.textContent)==='1개')&&all(card,'p').some(p=>normalize(p.textContent)==='개당')&&currency.length===2;
   const priceShape=singleScroll?cashShape:currency.length===1;
   const completeCard=Boolean(marker&&images.length===1&&priceShape&&Number.isSafeInteger(listedPriceMeso)&&listedPriceMeso>0&&currency.every(p=>C?.parseMesos(normalize(p.previousElementSibling?.textContent))===listedPriceMeso)&&all(card,'button').some(b=>normalize(b.textContent)===marker));
   const svgs=all(card,'svg');let matched=0,suspect=0;
   for(const svg of svgs){
     const view=normalize(attr(svg,'viewBox')||attr(svg,'viewbox'));
     const paths=all(svg,'path'),letter=paths.some(p=>normalize(attr(p,'d')).startsWith('M6.17394 7.87779'));
     const border=paths.some(p=>String(attr(p,'stroke')).toUpperCase()==='#A0B63A');
     const shape=view==='0 0 24 25'&&attr(svg,'width')==='22'&&attr(svg,'height')==='23';
     if(shape&&letter&&border)matched++;else if(letter||border||view==='0 0 24 25')suspect++;
   }
   // Only a complete, known row can establish absence. Incomplete/changed icons
   // are not evidence that this is a same-world transaction.
   const known=completeCard&&suspect===0&&matched<=1;
   return {method:METHOD,signature:SIGNATURE,matched:known?matched===1:null,completeCard,
     reason:!completeCard?'incomplete-or-unrecognized-auction-card':suspect||matched>1?'ambiguous-or-changed-w-badge':matched?'verified-w-badge':'verified-complete-card-without-w-badge'};
 }
 function calculate(listedPriceMeso,crossWorld,ev,mode){
   const validPrice=Number.isSafeInteger(listedPriceMeso)&&listedPriceMeso>0;
   const verified=ev?.method===METHOD&&ev.signature===SIGNATURE&&ev.completeCard===true&&typeof crossWorld==='boolean'&&ev.matched===crossWorld&&['buy','price'].includes(mode);
   const known=validPrice&&verified,world=known?crossWorld:null;
   const surcharge=known?(world?Math.floor(listedPriceMeso/10)+(listedPriceMeso%10?1:0):0):null;
   const total=known?listedPriceMeso+surcharge:null,safe=total===null||Number.isSafeInteger(total);
   return {crossWorld:safe?world:null,rate:known&&safe?(world?0.10:0):null,listedPriceMeso:validPrice?listedPriceMeso:null,
     surchargeMesoEquivalent:safe?surcharge:null,totalMesoEquivalent:safe?total:null,
     status:known&&safe?(world?'verified-cross-world':'verified-same-world'):'unknown',evidence:ev||{method:METHOD,signature:SIGNATURE,matched:null,completeCard:false,reason:'no-row-dom-evidence'},
     meaning:known&&safe?(mode==='buy'?(world?'other-world-listing':'same-world-listing'):(world?'cross-world-trade':'same-world-trade')):'unconfirmed'};
 }
 function capture(card,mode,listedPriceMeso,options){const ev=evidence(card,mode,listedPriceMeso,options);return calculate(listedPriceMeso,ev.matched,ev,mode);}
 function quote(row,mode='buy'){
   const stored=row?.purchaseCost,ev=stored?.evidence||row?.crossWorldEvidence;
   const world=typeof row?.crossWorld==='boolean'?row.crossWorld:stored?.crossWorld;
   if(row?.crossWorld!==undefined&&stored?.crossWorld!==undefined&&row.crossWorld!==stored.crossWorld)return calculate(row.priceMesos,null,{...ev,matched:null,reason:'conflicting-stored-world-evidence'},mode);
   return calculate(row?.priceMesos,world,ev,mode);
 }
 const total=(row,mode='buy')=>quote(row,mode).totalMesoEquivalent;
 function maxListedForTotal(budget,row,mode='buy'){
   const q=quote(row,mode);if(q.status==='unknown'||!Number.isFinite(budget)||budget<0)return null;
   const cap=Math.floor(budget);if(!Number.isSafeInteger(cap))return null;if(!q.crossWorld)return cap;
   let n=Math.floor(cap/1.1);const cost=x=>x+Math.floor(x/10)+(x%10?1:0);
   while(cost(n)>cap)n--;while(cost(n+1)<=cap)n++;return n;
 }
 const key=row=>{const q=quote(row);return JSON.stringify([q.crossWorld,q.status,q.evidence.method,q.evidence.signature,q.evidence.matched]);};
 function assertUnchanged(row,card,mode){const next=capture(card,mode,row.priceMesos),old=quote(row,mode);if(next.crossWorld!==old.crossWorld||next.status!==old.status||next.evidence.completeCard!==old.evidence.completeCard)throw Error('매물의 W 배지 또는 월드 거래 정보가 수집 도중 바뀌었습니다.');}
 function label(row,mode='buy',format=x=>String(x)){
   const q=quote(row,mode),raw=Number.isSafeInteger(row?.priceMesos)?format(row.priceMesos)+' 메소':'미확인';
   const kind=mode==='price'?'판매 표시가':'등록가';
   if(q.status==='unknown')return `${kind} ${raw} · 월드 거래 미확인 · 총부담 미산정`;
   const world=mode==='price'?(q.crossWorld?'W · 타서버 간 거래':'동일 서버 거래'):(q.crossWorld?'W · 타서버 매물':'동일 서버 매물');
   return `${kind} ${raw} · ${world} · 총부담 환산 ${format(q.totalMesoEquivalent)} 메소${q.crossWorld?' (10% 관세 환산 포함)':''}`;
 }
 root.MaplePurchaseCost={capture,quote,total,key,assertUnchanged,label,calculate,maxListedForTotal};
 if(typeof module!=='undefined')module.exports=root.MaplePurchaseCost;
})(globalThis);
