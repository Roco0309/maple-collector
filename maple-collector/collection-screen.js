(function(root){
 'use strict';
 function create(doc,{onCancel=()=>{},onClose=()=>{},onResults=()=>{}}={}){
  let host,shadow,status,closeButton,cancelButton,resultButton,title,note,mode,locked=false;
  const events=['pointerdown','pointerup','pointermove','pointerover','pointerout','pointerenter','pointerleave','mousedown','mouseup','mousemove','mouseover','mouseout','mouseenter','mouseleave','click','dblclick','wheel','keydown','keyup','touchstart','touchmove'];
  function block(event){
   if(!locked||!event.isTrusted||event.composedPath().includes(host))return;
   event.stopImmediatePropagation();if(event.cancelable)event.preventDefault();
  }
  function mount(nextMode,url){
   if(host&&mode===nextMode)return;
   remove();mode=nextMode;host=doc.createElement('div');host.dataset.mapleCollectionScreen=mode;
   host.style.cssText='all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;display:block!important;background:#e9eeeb!important;';
   shadow=host.attachShadow({mode:'open'});
   const style=doc.createElement('style');style.textContent=':host{color-scheme:light}*{box-sizing:border-box}.shell{position:absolute;inset:0;background:#e9eeeb;color:#263d32;font:16px "Segoe UI","Malgun Gothic",sans-serif;display:flex;flex-direction:column}.bar{padding:14px 24px;display:flex;align-items:center;gap:16px;flex-shrink:0;background:#e9eeeb;border-bottom:1px solid #bdcbbf}.status{flex:1}.center{flex:1;display:grid;place-content:center;text-align:center;gap:20px}button{padding:10px 18px;border:1px solid #809b89;background:#fff;border-radius:8px;color:#263d32;font:inherit;cursor:pointer}button:disabled{opacity:.5;cursor:default}iframe{width:100%;flex:1;min-height:0;border:0;background:#f4f6f2}';
   const shell=doc.createElement('div');shell.className='shell';const bar=doc.createElement('div');bar.className='bar';
   status=doc.createElement('span');status.className='status';status.setAttribute('role','status');status.textContent=mode==='A'?'수집 준비 중':'경매장 안의 수집기';
   const cancel=cancelButton=doc.createElement('button');cancel.textContent='수집 중단';cancel.onclick=()=>{cancel.disabled=true;onCancel();status.textContent='중단 요청을 처리하고 있습니다.';};
   closeButton=doc.createElement('button');closeButton.textContent='경매장으로 돌아가기';closeButton.onclick=()=>{if(!locked){remove();onClose();}};
   bar.append(status,cancel,closeButton);shell.append(bar);
   if(mode==='B'){const frame=doc.createElement('iframe');frame.title='경매장 안의 매물 수집기';frame.src=url;shell.append(frame);}
   else{const center=doc.createElement('div');center.className='center';title=doc.createElement('h1');note=doc.createElement('p');resultButton=doc.createElement('button');resultButton.textContent='결과 확인 / 다시 검색';resultButton.onclick=async()=>{try{await onResults();remove();}catch(e){update(e.message);}};center.append(title,note,resultButton);shell.append(center);}
   shadow.append(style,shell);
   for(const name of events)host.addEventListener(name,event=>{
    if(!event.isTrusted)return;
    event.stopPropagation();
    if(name==='wheel'&&event.cancelable)event.preventDefault();
   },{passive:false});
   doc.documentElement.append(host);
   for(const name of events)doc.defaultView.addEventListener(name,block,{capture:true,passive:false});
  }
  function lock(value){locked=value;if(closeButton)closeButton.disabled=value;if(cancelButton){cancelButton.hidden=!value;cancelButton.disabled=!value;}if(resultButton)resultButton.hidden=value;if(value){update('검색 준비 중');if(title)title.textContent='매물 정보를 수집하고 있습니다';if(note)note.textContent='검색 조건을 적용하고 있습니다. 잠시 기다려 주세요.';}}
  function finish(message,outcome='complete'){lock(false);update(message);if(title)title.textContent=outcome==='error'?'검색 중 오류가 발생했습니다':outcome==='cancelled'?'수집을 중단했습니다':'수집이 완료되었습니다';if(note)note.textContent=message;}
  function update(value){if(status)status.textContent=typeof value==='string'?value:`${value.stage} · ${value.current}/${value.total}건`;}
  function remove(){locked=false;for(const name of events)doc.defaultView.removeEventListener(name,block,true);host?.remove();host=shadow=null;title=note=resultButton=cancelButton=closeButton=status=null;}
  return {mount,lock,update,finish,remove,get mode(){return host?mode:null;}};
 }
 root.MapleCollectionScreen={create};
})(globalThis);
