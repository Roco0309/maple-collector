(function(root){
  'use strict';
  async function arrange(api,auctionId){
    const collector=await api.windows.getCurrent();
    const auction=await api.tabs.get(auctionId);
    if(collector.id===auction.windowId){
      // Move the logged-in auction tab, preserving its page and session.
      await api.windows.create({tabId:auctionId,type:'normal',focused:false});
    }
    await api.tabs.update(auctionId,{active:true});
    // The collector stays in its original window, with its existing size and position.
    await api.windows.update(collector.id,{focused:true});
  }
  root.MapleWindowLayout={arrange};
  if(typeof module!=='undefined')module.exports={arrange};
})(globalThis);
