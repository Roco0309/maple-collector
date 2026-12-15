chrome.action.onClicked.addListener(tab => {
  chrome.tabs.create({url:chrome.runtime.getURL('collector.html'),...(tab?.windowId!=null?{windowId:tab.windowId}:{})});
});
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(sender.id!==chrome.runtime.id||message?.channel!=='maple-collector'||message.action!=='openCollector')return;
  (async()=>{
    const url=chrome.runtime.getURL('collector.html');let tab;
    if(Number.isInteger(message.tabId)){try{const candidate=await chrome.tabs.get(message.tabId);if(candidate.url===url)tab=candidate;}catch{}}
    if(!tab)tab=(await chrome.tabs.query({url}))[0];
    tab=tab?await chrome.tabs.update(tab.id,{active:true}):await chrome.tabs.create({url});
    await chrome.windows.update(tab.windowId,{focused:true});respond({ok:true});
  })().catch(error=>respond({ok:false,error:error.message}));
  return true;
});
