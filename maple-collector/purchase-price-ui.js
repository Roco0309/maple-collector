(function(root){
 'use strict';
 const P=root.MaplePurchaseCost,C=root.MapleCore;
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
 function amount(value){
   const n=el('strong',null,'purchase-price-amount');
   if(value===null||!Number.isFinite(value)){n.append(el('span','미확인'));return n;}
   for(const part of C.formatMesos(value).split(/\s+/))n.append(el('span',part,'purchase-price-number'));
   n.append(el('small','메소','purchase-price-unit'));return n;
 }
 function footnote(){return el('small','관세는 메이플포인트로 지불 · 금액은 메소 환산','purchase-price-footnote');}
 function render(row,mode='buy',options={}){
   const q=P.quote(row,mode),known=q.status!=='unknown',charged=known&&q.crossWorld;
   const box=el('span',null,'purchase-price'+(options.compact?' purchase-price-compact':''));
   box.dataset.priceState=known?(charged?'charged':'free'):'unknown';box.setAttribute('role','group');box.setAttribute('aria-label','관세 제외·포함 가격');
   const status=el('span',null,'purchase-price-status');
   const badge=el('span',known?(charged?'W 관세 10%':'관세 없음'):'관세 미확인','purchase-price-badge');
   const meaning=known?(mode==='price'?(charged?'타서버 간 거래':'동일 서버 거래'):(charged?'타서버 매물':'동일 서버 매물')):'거래 월드 미확인';
   status.append(badge,el('span',meaning,'purchase-price-meaning'));box.append(status);
   const grid=el('span',null,'purchase-price-grid');
   for(const [label,value,cls] of [['관세 제외',q.listedPriceMeso,'purchase-price-excluded'],['관세 포함',q.totalMesoEquivalent,'purchase-price-included']]){
     const cell=el('span',null,cls);cell.append(el('span',label,'purchase-price-label'),amount(value));grid.append(cell);
   }
   box.append(grid,el('span',!known?'추가 부담 미확인':charged?`+ 관세 10% ${C.formatMesos(q.surchargeMesoEquivalent)} 메소`:'추가 부담 0메소','purchase-price-surcharge'));
   if(options.footnote)box.append(footnote());return box;
 }
 root.MaplePurchasePriceUI={render,footnote};
})(globalThis);
