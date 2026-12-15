(() => {
 let busy=false,cancelled=false,progress=null,allowBackground=false,sessionCancelled=false,sessionActive=false;
 function cancel(){cancelled=true;sessionCancelled=true;document.dispatchEvent(new Event('maple-collector-cancel'));}
 let collectorTabId=null,ownerPort=null,sessionId=null;
 const screen=MapleCollectionScreen.create(document,{onCancel:cancel,onResults:async()=>{const response=await chrome.runtime.sendMessage({channel:'maple-collector',action:'openCollector',tabId:collectorTabId});if(!response?.ok)throw Error(response?.error||'수집기를 열지 못했습니다.');}});
 const adapter=MapleAdapter.createAdapter(document,{onProgress:value=>{progress=value;screen.update(value);},isCancelled:()=>cancelled,allowBackground:()=>allowBackground});
 function startScreen(message,port=null){
  if(busy||sessionActive)return {ok:false,error:'이미 수집 중입니다.'};
  const mode=message.filters?.mode;
  if(!['A','B'].includes(mode))return {ok:false,error:'수집 화면 설정을 확인해 주세요.'};
  if(mode==='B'&&screen.mode!=='B')return {ok:false,error:'경매장 안에서 수집기를 먼저 열어 주세요.'};
  if(port&&(!message.sessionId||typeof message.sessionId!=='string'))return {ok:false,error:'수집 연결을 확인하지 못했습니다.'};
  collectorTabId=message.filters?.collectorTabId;progress=null;
  if(mode==='A')screen.mount('A');
  screen.lock(true);sessionActive=true;sessionCancelled=false;cancelled=false;
  ownerPort=port;sessionId=port?message.sessionId:null;
  return {ok:true,data:{}};
 }
 function disconnectOwner(port){
  // A normal screenFinish detaches the port first and keeps the results visible.
  if(port!==ownerPort)return;
  ownerPort=null;sessionId=null;sessionActive=false;progress=null;
  try{cancel();}finally{screen.remove();}
 }
 chrome.runtime.onConnect?.addListener(port=>{
  if(port.sender?.id!==chrome.runtime.id||port.name!=='maple-collector:screen')return;
  port.onDisconnect.addListener(()=>disconnectOwner(port));
  port.onMessage.addListener(message=>{
   if(message?.action!=='screenStart')return;
   try{port.postMessage(startScreen(message,port));}catch{disconnectOwner(port);}
  });
 });
 chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(sender.id!==chrome.runtime.id||message?.channel!=='maple-collector')return;
  if(message.action!=='status'&&(message.sessionId??null)!==sessionId){
   respond({ok:false,error:'수집 연결이 종료되었거나 다른 수집기에서 사용 중입니다.'});return;
  }
  const ok=data=>respond({ok:true,data});
  if(message.action==='progress'){ok({busy,progress,cancelled:sessionCancelled});return;}
  if(message.action==='cancel'){cancel();ok({cancelled:true});return;}
  if(message.action==='screenOpen'){
   if(busy||sessionActive){respond({ok:false,error:'현재 수집을 먼저 중단해 주세요.'});return;}
   const tabId=Number(message.filters?.tabId);if(!Number.isInteger(tabId)||tabId<=0){respond({ok:false,error:'경매장 탭을 확인하지 못했습니다.'});return;}
   screen.mount('B',chrome.runtime.getURL(`collector.html?embedded=1&auctionTab=${tabId}`));screen.lock(false);ok({});return;
  }
  if(message.action==='screenStart'){respond(startScreen(message));return;}
  if(message.action==='screenFinish'){ownerPort=null;sessionId=null;sessionActive=false;progress=null;screen.finish(message.filters?.message||'수집 종료',message.filters?.outcome);ok({});return;}
  if(busy){respond({ok:false,error:'이 탭에서 수집 중입니다. 완료 후 다시 시도하세요.'});return;}
  if(!['status','search','collect','basePrice','transferScroll','salesHistory','salesPage','currentListings','craftListings','craftPage'].includes(message.action))return;
  if(message.action!=='status'&&sessionActive&&sessionCancelled){respond({ok:false,error:'사용자가 수집을 중단했습니다.'});return;}
  busy=true;cancelled=false;progress=null;allowBackground=message.allowBackground===true;
  if(sessionActive&&message.action!=='status')screen.update(({currentListings:'현재 매물 검색 중',salesHistory:'과거 판매 기록 검색 중',salesPage:'과거 판매 기록 다음 페이지 이동 중',craftListings:'제작용 매물 검색 중',craftPage:'제작용 매물 다음 페이지 이동 중',transferScroll:'전승 스크롤 관세 포함 가격 확인 중',basePrice:'노작 가격 검색 중',collect:'열린 페이지 수집 준비 중',search:'검색 조건 적용 중'})[message.action]);
  const testMode=sessionActive?screen.mode:null;
  Promise.resolve().then(()=>adapter[message.action==='collect'?'collectDetailed':message.action](message.filters)).then(data=>{if(testMode&&message.action!=='status')data.screenTestMode=testMode;ok(data);},error=>respond({ok:false,error:error.message})).finally(()=>{busy=false;});
  return true; // Keep the asynchronous response channel open.
 });
})();
