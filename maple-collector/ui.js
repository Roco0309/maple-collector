(() => {
  'use strict';
  const C=MapleCore,$=id=>document.getElementById(id);
  const extension=typeof chrome!=='undefined'&&!!chrome.runtime?.id;
  const embedded=new URLSearchParams(location.search).get('embedded')==='1';
  const embeddedTab=Number(new URLSearchParams(location.search).get('auctionTab'));
  if(embedded)document.body.classList.add('embedded');
  let latest=null,busy=false,stopRequested=false,datasets={},pool=[],valuationUI=null,displayedCraft=[],researchUI=null;
  const tierSelect=$('spec-tier'),armorTransfer=$('armor-transfer');
  let armorUI=null,armorTarget=null,previousGoal=null;
  function craftBatches(){return pool.filter(b=>b.collectionRole==='craft').slice().reverse();}
  function showCraft(){
    const batches=displayedCraft=MapleCrafting.resultViews(pool,datasets.buy),select=$('craft-batch');select.replaceChildren();
    batches.forEach((b,i)=>select.append(el('option',`${b.craftCombined?'전체 경로':MapleCrafting.labels[b.craftRoute]||b.craftRoute} · ${b.craftCombined?'모든 페이지':b.page+'페이지'} · ${b.rows.length}건 · ${new Date(b.collectedAt).toLocaleString('ko-KR')}`,{value:String(i)})));
    const index=batches.findIndex(b=>b.collectionId===datasets.buy?.collectionId);select.value=String(Math.max(0,index));
    $('craft-controls').hidden=false;
    if(batches.length)render(batches[Math.max(0,index)]);
    else{latest=null;$('summary').hidden=true;$('export').disabled=true;$('export-craft').disabled=true;$('craft-evidence').textContent='저장된 제작용 검색 결과가 없습니다. 제작용 네 경로 검색을 켜고 수집해 주세요.';$('results').replaceChildren();for(const mode of ['buy','price','craft'])$('result-'+mode).setAttribute('aria-pressed',String(mode==='craft'));}
  }
  function salesView(){
    const last=datasets.price;
    if(!last?.collectionId)return last;
    const pages=pool.filter(b=>b.mode==='price'&&b.collectionId===last.collectionId).sort((a,b)=>a.page-b.page);
    const rows=pages.flatMap(b=>b.rows.map(row=>({...row,sourcePage:b.page})));
    return {...last,rows,collectedCount:rows.length,page:pages.length>1?`${pages[0].page}–${last.page}`:last.page,scope:'collected-pages'};
  }
  const comparisonBuy=()=>MapleCompare.mergeCurrent(datasets.buy,pool);
  const compareView=()=>MapleCompareUI.render($('comparison'),comparisonBuy(),salesView());
  function el(tag,text,attributes={}) {const node=document.createElement(tag);if(text!=null)node.textContent=text;for(const [key,value]of Object.entries(attributes))node.setAttribute(key,value);return node;}
  function message(text,error=false){$('message').textContent=text;$('message').classList.toggle('error',error);}
  function optionRow(label,row={name:'',value:''}) {
    const wrapper=el('div',null,{class:'option-row'}),select=el('select',null,{'aria-label':`${label} 옵션`});
    select.append(el('option','선택 안 함',{value:''}));for(const name of C.catalog[label])select.append(el('option',name,{value:name}));select.value=row.name;
    const value=el('input',null,{type:'number',min:'1',max:'999999',placeholder:'최소', 'aria-label':`${label} 최솟값`});value.value=row.value;
    const remove=el('button','×',{type:'button','aria-label':`${label} 조건 삭제`});remove.addEventListener('click',()=>{wrapper.remove();$('filters').dispatchEvent(new Event('change',{bubbles:true}));});
    wrapper.append(select,value,remove);return wrapper;
  }
  for(const [key,[label,max]] of Object.entries(C.ranges)) {
    const wrapper=el('label',label+(key==='price'?' (메소)':'')),row=el('div',null,{class:'range'});
    for(const side of ['min','max']) {if(side==='max')row.append(el('span','~'));row.append(el('input',null,{type:'number',name:`${key}-${side}`,min:'0',max:String(max),placeholder:side==='min'?'최소':'최대','aria-label':`${label} ${side==='min'?'최소':'최대'}`}));}
    wrapper.append(row);$('ranges').append(wrapper);
  }
  for(const label of ['잠재등급','에디셔널 등급']) {const wrapper=el('label',label),select=el('select',null,{name:label});for(const grade of C.grades)select.append(el('option',grade));wrapper.append(select);$('grades').append(wrapper);}
  for(const label of Object.keys(C.catalog)) {
    const group=el('div',null,{class:'option-group','data-group':label}),heading=el('div',null,{class:'option-heading'});heading.append(el('strong',label));
    if(['잠재능력','에디셔널 잠재능력'].includes(label)){const sum=el('label','합산'),check=el('input',null,{type:'checkbox','aria-label':`${label} 합산`});check.checked=true;sum.prepend(check);heading.append(sum);}
    const rows=el('div',null,{class:'option-rows'});rows.append(optionRow(label));
    const add=el('button','+ 조건 추가',{type:'button',class:'add'});add.addEventListener('click',()=>{if(rows.children.length<3)rows.append(optionRow(label));else message('각 옵션 그룹은 최대 3개까지 지원합니다.',true);});group.append(heading,rows,add);$('option-groups').append(group);
  }
  function read() {
    const f=$('filters').elements,raw={mode:f.mode.value,category:f.category.value,keyword:f.keyword.value,ranges:{},grades:{},options:{}};
    for(const key of Object.keys(C.ranges))raw.ranges[key]={min:f[`${key}-min`].value,max:f[`${key}-max`].value};
    for(const label of ['잠재등급','에디셔널 등급'])raw.grades[label]=f[label].value;
    for(const group of document.querySelectorAll('[data-group]')){
      const rows=Array.from(group.querySelectorAll('.option-row')).map(row=>({name:row.querySelector('select').value,value:row.querySelector('input').value}));
      if(rows.some(row=>!row.name&&row.value!==''))throw new Error(`${group.dataset.group}: 최솟값에 해당하는 옵션을 선택하세요.`);
      raw.options[group.dataset.group]={sum:group.querySelector('input[type="checkbox"]')?.checked!==false,rows:rows.filter(row=>row.name)};
    }
    return C.validate(raw);
  }
  function restore(filters,goalOnly=false) {
    const f=$('filters').elements;
    if(!goalOnly){f.mode.value=filters.mode;f.category.value=filters.category;f.keyword.value=filters.keyword;}
    for(const [key,pair] of Object.entries(filters.ranges))if(!goalOnly||key==='star')
      for(const side of ['min','max'])f[`${key}-${side}`].value=pair[side]??'';
    for(const [label,value]of Object.entries(filters.grades))f[label].value=value;
    for(const group of document.querySelectorAll('[data-group]')){
      if(goalOnly&&!['잠재능력','에디셔널 잠재능력'].includes(group.dataset.group))continue;
      const saved=filters.options[group.dataset.group];const rows=group.querySelector('.option-rows');rows.replaceChildren();
      for(const row of saved.rows.length?saved.rows:[{name:'',value:''}])rows.append(optionRow(group.dataset.group,row));
      const sum=group.querySelector('input[type="checkbox"]');if(sum)sum.checked=saved.sum;
    }
  }
  function armorProfile(){
    const profile=valuationUI.settings().profile;
    return {...profile,potentialTransfer:{enabled:armorTransfer.checked}};
  }
  function showTier(target){
    if(!armorUI)return;
    const changed=target?.name!==armorTarget?.name||target?.specTier!==armorTarget?.specTier;
    armorTarget=target;
    tierSelect.value=target?.specTier||'';
    $('valuation').hidden=!!target;
    $('armor-transfer-controls').hidden=!target;
    armorTransfer.disabled=!$('craft-search').checked;
    if(target){
      const a=target.additionalPotential;
      $('spec-tier-hint').textContent=`${target.specTier} · ${target.star}성 이상 · 윗잠 ${target.main} 환산 ${target.potential.int}% 이상 · 에디 ${a.grade} 이상, 환산 ${a.int}% 이상, 유효 ${a.minLines}줄 이상. 등급은 전체로 검색하고 상세 옵션에서 판정합니다. 현재 매물과 판매 기록은 에디 ${target.main} %로 검색하므로 공격력·마력, 9레벨당 주스탯, 올스탯으로 목표를 충족한 장비가 빠질 수 있습니다. 별·잠재 조건을 직접 바꾸면 일반 검색으로 전환됩니다.`;
    }else{
      previousGoal=null;
      $('spec-tier-hint').textContent='구간을 선택하면 스타포스와 잠재 조건을 채우고 제작비와 구매 적합성을 평가합니다.';
    }
    if(changed)armorUI.setTarget(target);
  }
  function updateTierControl(){
    if(!armorUI)return false;
    const f=$('filters').elements,keyword=f.keyword.value.trim().replace(/\s+/g,' ');
    const supported=f.mode.value==='buy'&&f.category.value==='방어구'&&MapleCrafting.armorNames.includes(keyword);
    $('spec-tier-controls').hidden=!supported;
    if(armorTarget&&(!supported||armorTarget.name!==keyword)){
      if(previousGoal)restore(previousGoal,true);
      showTier(null);
    }
    return supported;
  }
  function chooseTier(){
    if(busy||!updateTierControl())return;
    try{
      if(tierSelect.value){
        const f=$('filters').elements;
        const empty=C.validate({mode:'buy',category:'방어구',keyword:f.keyword.value});
        if(!previousGoal){try{previousGoal=read();}catch{previousGoal=empty;}}
        restore(MapleCrafting.armorFilters(empty,tierSelect.value),true);
      }else if(previousGoal)restore(previousGoal,true);
      syncEvaluation();
    }catch(e){showTier(null);message(e.message,true);}
  }
  let screenSession=null;
  async function startScreen(mode,collectorTabId){
    const filters={mode,collectorTabId};
    if(!chrome.tabs.connect)return send('screenStart',filters);
    const id=crypto.randomUUID();
    const port=chrome.tabs.connect(Number($('auction-tab').value),{name:'maple-collector:screen',frameId:0});
    screenSession={id,port,lost:false};
    let timer;
    try{
      await new Promise((resolve,reject)=>{
        timer=setTimeout(()=>reject(Error('경매장 응답이 없습니다. 경매장 탭을 새로고침하고 다시 연결하세요.')),8000);
        port.onDisconnect.addListener(()=>{
          void chrome.runtime.lastError;
          if(screenSession?.port!==port)return;
          screenSession.lost=true;stopRequested=true;
          reject(Error('경매장 연결이 끊겼습니다. 경매장 탭을 새로고침하고 다시 연결하세요.'));
        });
        port.onMessage.addListener(response=>response?.ok?resolve():reject(Error(response?.error||'수집 화면을 열지 못했습니다.')));
        port.postMessage({action:'screenStart',filters,sessionId:id});
      });
    }finally{clearTimeout(timer);}
  }
  function closeScreenConnection(){
    const port=screenSession?.port;screenSession=null;
    try{port?.disconnect();}catch{}
  }
  async function send(action,filters) {
    if(!extension)throw new Error('미리보기에서는 경매장에 연결할 수 없습니다.');
    if(screenSession?.lost)throw Error('경매장 연결이 끊겨 수집을 중단했습니다.');
    const id=Number($('auction-tab').value);if(!id)throw new Error('로그인한 경매장 탭을 선택하세요.');
    let response;
    try{response=await chrome.tabs.sendMessage(id,{channel:'maple-collector',action,filters,sessionId:screenSession?.id,allowBackground:$('background-collection').checked});}catch{throw new Error('확장 프로그램 설치 후 경매장 탭을 새로고침하고 연결 확인을 눌러 주세요.');}
    if(!response?.ok)throw new Error(response?.error||'경매장 응답이 없습니다.');return response.data;
  }
  function showQuota(q) {
    const valid=q&&Number.isFinite(q.used)&&Number.isFinite(q.limit)&&q.used>=0&&q.limit>0;
    const remaining=valid?Math.max(0,q.limit-q.used):null;
    $('quota-remaining').textContent=valid?remaining.toLocaleString('ko-KR'):'—';
    $('quota-detail').textContent=valid?`오늘 ${q.used.toLocaleString('ko-KR')}회 사용 / 총 ${q.limit.toLocaleString('ko-KR')}회`:'경매장 연결 후 확인할 수 있습니다.';
    $('quota-note').textContent=valid?`매일 자정 초기화 · ${new Date().toLocaleTimeString('ko-KR')} 확인`:'매일 자정 초기화';
    $('quota-progress').hidden=!valid;
    if(valid){$('quota-progress').max=q.limit;$('quota-progress').value=remaining;}
    $('quota-card').classList.toggle('quota-low',valid&&remaining<=10);
  }
  function requireCollectorVersion(status){
    if(status.collectorVersion!=='1.1.0')throw Error('수집기와 경매장 탭의 버전이 다릅니다. 경매장 탭을 새로고침하고 수집기를 다시 열어 주세요.');
  }
  async function connect() {
    showQuota(null);
    if(!extension){$('connection-status').textContent='화면 미리보기 · Edge에 확장 프로그램을 설치하면 연결됩니다.';return;}
    const previous=$('auction-tab').value,tabs=await chrome.tabs.query({url:'https://auction.maplestory.nexon.com/*'});$('auction-tab').replaceChildren();
    for(const tab of tabs.filter(tab=>!embedded||tab.id===embeddedTab))$('auction-tab').append(el('option',`${tab.title||'메이플 옥션'} · ${tab.id}`,{value:String(tab.id)}));
    if(tabs.some(t=>String(t.id)===previous))$('auction-tab').value=previous;
    if(!tabs.length){$('connection-status').textContent='이 브라우저에서 경매장을 열고 로그인해 주세요.';return;}
    try{const data=await send('status');requireCollectorVersion(data);$('connection-status').textContent='경매장에 연결되었습니다.';showQuota(data.quota);if(!embedded&&$('screen-test-mode').value==='legacy')await MapleWindowLayout.arrange(chrome,Number($('auction-tab').value));}catch(e){$('connection-status').textContent=e.message;}
  }
  function render(data) {
    const craft=data.collectionRole==='craft';
    latest=data;$('summary').hidden=false;$('summary').replaceChildren(el('strong',`${data.rows.length}건`),el('span',`${craft?'제작용 · '+(data.craftCombined?'전체 경로':MapleCrafting.labels[data.craftRoute]||data.craftRoute):data.mode==='buy'?'현재 매물':'시세 기록'} · ${data.craftCombined?'같은 검색 묶음':data.page+'페이지'} / ${data.craftCombined?'경로별 검색 결과 합계':'검색 결과'} ${data.totalReported.toLocaleString('ko-KR')}건`),el('span',data.requestedFilters?.keyword||data.sourceParameters?.keyword||'경매장에 열린 검색 결과'));
    $('export').disabled=false;$('clear-results').disabled=false;$('results').replaceChildren();
    for(const mode of ['buy','price','craft'])$('result-'+mode).setAttribute('aria-pressed',String((craft?'craft':data.mode)===mode));
    $('craft-controls').hidden=!craft;
    if(craft){
      $('export-craft').disabled=false;
      const counts=data.detailSummary||{},f=data.requestedFilters||{};
      const text=[`수집 시각: ${new Date(data.collectedAt).toLocaleString('ko-KR')}`,`상세 완료 ${counts.complete??0}건 · 일부 확인 ${counts.partial??0}건 · 실패 ${counts.failed??0}건`,`월드: ${data.marketContext?.world||'미확인'} / ${data.marketContext?.scope==='all-worlds'?'전체 월드':data.marketContext?.scope==='current-world'?'현재 월드':'미확인'}`,`스타포스: ${f.ranges?.star?.min??'제한 없음'} ~ ${f.ranges?.star?.max??'제한 없음'}`];
      for(const label of ['잠재능력','에디셔널 잠재능력']){const group=f.options?.[label];text.push(`${label}: ${group?.rows?.length?group.rows.map(r=>`${r.name} ${r.value} 이상`).join(' / ')+(group.sum?' (합산)':''):'제한 없음'}`);}
      text.push('경로별 원본 결과입니다. 다른 경로와 중복되는 매물도 그대로 표시합니다. 낮은 가격순 페이지당 최대 60건, 경로당 최대 3페이지입니다.');
      if(data.craftCombined){
        text.splice(2);text.push('같은 검색에서 저장한 모든 경로를 표시합니다. 중복 매물과 상세 확인 실패 매물도 포함합니다.');
        for(const [route,label]of Object.entries(MapleCrafting.labels)){const batches=data.sourceBatches.filter(b=>b.craftRoute===route);text.push(batches.length?`${label}: 저장 ${batches.reduce((n,b)=>n+b.rows.length,0)}건 / 경매장 검색 결과 ${batches[0].totalReported}건`:`${label}: 저장된 결과 없음 (미수집·중단·보관 만료 여부 확인 필요)`);}
        text.push('각 경로는 가격순 최대 3페이지·180건을 수집합니다. 아래 목록은 12건씩 표시하며 다음 버튼으로 모든 저장 매물을 볼 수 있습니다.');
      }
      for(const b of data.craftCombined?data.sourceBatches:[data])for(const note of b.notes||[])if(/결과 건수 변동|페이지는 수집하지/.test(note)&&!text.includes(note))text.push(note);
      $('craft-evidence').textContent=text.join('\n');
    }
    MapleResultsUI.render($('results'),data,{cardSummary:row=>craft?`${MapleCrafting.labels[row.craftSource?.route||data.craftRoute]||'제작용'} · 상세 ${{complete:'완료',partial:'일부 확인',failed:'실패'}[row.detailStatus]||'미확인'}`:null});
  }
  async function saveBatch(data){
    const craft=data.collectionRole==='craft';
    const nextPool=[...pool,data].slice(-30),nextDatasets=craft?{...datasets}:{...datasets,[data.mode]:data};
    const storedLatest=craft?(nextDatasets.buy||nextDatasets.price||null):data;
    let storedPool=await MapleResultStorage.pack(nextPool);
    while(new TextEncoder().encode(JSON.stringify({latest:storedLatest,datasets:nextDatasets,pool:storedPool})).length>8000000){
      const i=nextPool.findIndex(b=>b!==data&&b.collectionId!==data.collectionId&&b!==nextDatasets.buy&&b!==nextDatasets.price);
      if(i<0)throw Error('저장 공간이 부족합니다. 완료한 페이지를 JSON으로 내보낸 뒤 저장 결과를 정리해 주세요.');
      nextPool.splice(i,1);storedPool=await MapleResultStorage.pack(nextPool);
    }
    await chrome.storage.local.set({latest:storedLatest,datasets:nextDatasets,pool:storedPool});
    pool=nextPool;datasets=nextDatasets;if(!craft)render(data);compareView();
    // The armor worker sees the completed (or interrupted) collection once.
    if(!armorTarget)valuationUI?.refresh();
  }
  function checkStop(){if(stopRequested)throw Error('사용자가 수집을 중단했습니다. 완료한 페이지는 저장되어 있습니다.');}
  async function savePaginationEnd(last,result){
    last.paginationEnd=result.pagination;last.notes.push(...result.notes);
    await chrome.storage.local.set({pool:await MapleResultStorage.pack(pool),datasets});
  }
  async function collectSales(filters,policy='matching',collectionId=crypto.randomUUID()){
    checkStop();
    const first=await send('salesHistory',{filters,policy});
    first.collectionId=collectionId;
    await saveBatch(first);
    let last=first,count=first.collectedCount,pages=1;
    for(let page=2;page<=Math.min(10,Math.ceil(last.totalReported/60));page++){
      checkStop();message(`과거 판매 기록 ${page}/${Math.min(10,Math.ceil(last.totalReported/60))}페이지 수집 중 · 현재 ${count}건 저장`);
      const batch=await send('salesPage',{filters,policy,page,totalReported:last.totalReported,marketContext:first.marketContext});
      if(batch.pageAvailable===false){await savePaginationEnd(last,batch);break;}
      batch.collectionId=collectionId;
      await saveBatch(batch);count+=batch.collectedCount;last=batch;pages=page;
    }
    return {pages,count};
  }
  async function run(action,researchRequest=null) {
    if(busy)return;
    busy=true;stopRequested=false;
    let progressTimer=null,screenStarted=false,acceptProgress=true,outcome='complete',finishMessage='수집이 종료되었습니다. 결과는 수집기에서 확인하세요.';
    try{
      const filters=['search','salesHistory'].includes(action)?read():null;
      if(!extension)throw Error('이 화면은 미리보기입니다. Edge 또는 Chrome에 확장 프로그램을 설치해 실행하세요.');
      const craftEnabled=!!filters&&configureSearch(filters)&&action==='search';
      const target=armorTarget;
      const craftSettings=craftEnabled?(target?{target,profile:armorProfile()}:await valuationUI?.prepare()):null;
      const transferEnabled=craftEnabled&&craftSettings.profile?.potentialTransfer?.enabled===true;
      const craftPlans=craftEnabled?MapleCrafting.plans(filters,craftSettings.target,{potentialTransfer:transferEnabled}):[];
      const steps=transferEnabled?5:craftEnabled?4:3,reservedSearches=transferEnabled?2:1;
      $('fields').disabled=true;researchUI?.busy();
      message('새 검색을 준비하고 있습니다. 경매장 연결 확인 중…');
      for(const id of ['capture','reconnect','show-tab','auction-tab','background-collection','screen-test-mode','open-embedded'])$(id).disabled=true;
      const status=await send('status');
      requireCollectorVersion(status);
      const screenMode=embedded?'B':$('screen-test-mode').value;
      if(screenMode==='A'||screenMode==='B'){
        const collectorTab=embedded?null:await chrome.tabs.getCurrent?.();
        await startScreen(screenMode,collectorTab?.id);screenStarted=true;
        const tab=await chrome.tabs.update(Number($('auction-tab').value),{active:true});
        await chrome.windows.update(tab.windowId,{focused:true});
      }else await MapleWindowLayout.arrange(chrome,Number($('auction-tab').value));
      $('cancel').hidden=false;
      message($('background-collection').checked?'백그라운드 수집 테스트 중 · 숨김 상태에서도 읽기를 시도합니다.':'경매장이 숨김 상태가 되면 상세 수집이 일시 정지됩니다.');
      progressTimer=setInterval(async()=>{try{const state=await send('progress');if(!acceptProgress)return;if(state.cancelled)stopRequested=true;const p=state.progress;if(p&&busy)message(`${p.stage} · ${p.current}/${p.total}건${p.name?' · '+p.name:''}`);}catch{}},1500);
      if(action==='collect'){
        const data=await send('collect');await saveBatch(data);message(`열린 페이지 ${data.collectedCount}건 저장 완료`);
      }else if(action==='research'){
        if(!researchUI)throw Error('학습 수집 화면을 준비하지 못했습니다. 수집기를 새로고침하세요.');
        const study=await researchUI.collect(researchRequest,{send,checkStop,onProgress:stage=>message('학습용 시세 · '+stage)});
        message(`학습용 시세 수집 완료 · ${study.jobs.length}조건 · ${study.jobs.reduce((n,j)=>n+j.pages,0)}페이지 · ${study.jobs.reduce((n,j)=>n+j.count,0)}건. 학습용 과거 판매 기록에서 확인하세요.`);
      }else if(action==='salesHistory'||filters.mode==='price'){
        const sales=await collectSales(filters,action==='salesHistory'?$('sales-policy').value:'matching');
        message(`과거 판매 기록 ${sales.pages}페이지 · ${sales.count}건 저장 완료`);
      }else{
        await chrome.storage.local.set({filters:target?{...filters,specTier:target.specTier,
          armorTransferEnabled:armorTransfer.checked,armorCraftEnabled:craftEnabled}:filters});
        message(`1/${steps} 현재 매물 검색 · 60개씩 보기로 수집합니다.`);
        const buy=await send('currentListings',filters);buy.collectionId=crypto.randomUUID();buy.craftSearchRoutes=craftPlans.map(p=>p.route);
        if(target){buy.specTier=target.specTier;buy.armorTarget=target;buy.armorTransferEnabled=transferEnabled;}
        await saveBatch(buy);checkStop();
        message(`2/${steps} 같은 조건의 과거 판매 기록을 수집합니다.`);
        const sales=await collectSales(filters,'matching',buy.collectionId);checkStop();
        let craftCount=0,craftNote='';
        for(const plan of craftPlans){
          checkStop();const q=(await send('status')).quota;checkStop();
          if(q&&q.limit-q.used<=reservedSearches){craftNote=` · 제작용 검색 일부 보류: 재료 가격 검색 ${reservedSearches}회 확보`;break;}
          message(`3/${steps} 제작용 매물 · ${plan.label} · 낮은 가격순 최대 3페이지·180건`);
          const collectCraft=async(action,request,page)=>{try{return await send(action,request);}catch(error){throw Error(`제작용 · ${plan.label} · ${page}페이지: ${error.message}`);}};
          const first=await collectCraft('craftListings',plan.filters,1);let last=first;
          for(let page=1;page<=Math.max(1,Math.min(3,Math.ceil(last.totalReported/60)));page++){
            checkStop();if(page>1){const quota=(await send('status')).quota;checkStop();if(quota&&quota.limit-quota.used<=reservedSearches){craftNote=' · 제작용 페이지 일부 보류: 재료 가격 검색 횟수 확보';break;}message(`3/${steps} 제작용 매물 · ${plan.label} · ${page}/${Math.min(3,Math.ceil(last.totalReported/60))}페이지`);}
            const batch=page===1?first:await collectCraft('craftPage',{filters:plan.filters,page,totalReported:last.totalReported,marketContext:first.marketContext},page);
            if(batch.pageAvailable===false){await savePaginationEnd(last,batch);break;}
            if(JSON.stringify(batch.marketContext)!==JSON.stringify(buy.marketContext))throw Error('제작용 검색 도중 월드 범위가 변경되었습니다.');
            batch.collectionRole='craft';batch.craftRoute=plan.route;batch.craftTarget=craftSettings.target;batch.collectionId=buy.collectionId;
            await saveBatch(batch);craftCount+=batch.collectedCount;last=batch;checkStop();
          }
        }
        let transferNote='';
        if(transferEnabled){
          message(`4/${steps} 전승 스크롤 가격 검색 · 관세 포함 총부담을 비교합니다.`);
          try{
            checkStop();const quote=await send('transferScroll',{marketContext:buy.marketContext});buy.transferScrollQuote=quote;
            if(target)await chrome.storage.local.set({pool:await MapleResultStorage.pack(pool),datasets});
            else await valuationUI?.setTransferScrollQuote(quote);
            transferNote=' · 전승 스크롤 가격 수집 완료';
          }catch(error){
            if(stopRequested)throw error;
            if(!target)await valuationUI?.setTransferScrollQuote(null,error.message);
            transferNote=' · 전승 스크롤 수집 보류: '+error.message;
          }
        }
        let baseNote='';const names=[...new Set(buy.rows.map(r=>r.name))];if(!names.length&&craftEnabled)names.push(craftSettings.target.name);
        if(names.length===1){
          message(`${steps}/${steps} 노작 가격 검색 · 20개 기준으로 가격을 확인합니다.`);
          try{
            checkStop();const base=await send('basePrice',{keyword:names[0],category:filters.category});
            if(JSON.stringify(base.marketContext)!==JSON.stringify(buy.marketContext))throw Error('노작 검색 도중 월드 범위가 변경되었습니다.');
            buy.basePrice=base;await chrome.storage.local.set({pool:await MapleResultStorage.pack(pool),datasets});
            if(!target&&names[0]==='에테르넬 메이지햇')await valuationUI?.setBasePrice(base);baseNote=MaplePurchaseCost.total(base,'buy')===null?' · 노작 관세 미확인 · 자동 반영 보류':' · 노작 가격 수집 완료';
          }catch(error){if(stopRequested)throw error;baseNote=' · 노작 수집 보류: '+error.message;}
        }else baseNote=' · 현재 매물의 아이템 이름이 하나로 확인되지 않아 노작 수집을 보류했습니다.';
        render(buy);await chrome.storage.local.set({latest:buy});if(!target)valuationUI?.refresh();
        message(`완료 · 현재 매물 ${buy.collectedCount}건 · 과거 기록 ${sales.pages}페이지 ${sales.count}건${craftEnabled?' · 제작용 '+craftCount+'건(중복 포함)':''}${craftNote}${transferNote}${baseNote}`,baseNote.includes('보류')||transferNote.includes('보류')||!!craftNote);
      }
      acceptProgress=false;finishMessage=$('message').textContent;clearInterval(progressTimer);progressTimer=null;
      try{showQuota((await send('status')).quota);}catch{showQuota(null);}
    }catch(e){acceptProgress=false;outcome=stopRequested||e.message.includes('중단')?'cancelled':'error';finishMessage=e.message;message(`${e.message} 완료한 페이지와 이전 수집 결과는 유지됩니다.`,true);}
    finally{
      acceptProgress=false;clearInterval(progressTimer);
      if(screenStarted){try{await send('screenFinish',{message:finishMessage,outcome});}catch{}}
      closeScreenConnection();
      busy=false;$('cancel').hidden=true;$('fields').disabled=false;researchUI?.busy();
      for(const id of ['capture','reconnect','show-tab','auction-tab','background-collection','screen-test-mode','open-embedded'])$(id).disabled=false;
      if(armorTarget)armorUI.refresh();
    }
  }
  $('open-embedded').addEventListener('click',async()=>{
    if(busy)return;
    try{const tabId=Number($('auction-tab').value);await send('screenOpen',{tabId});const tab=await chrome.tabs.update(tabId,{active:true});await chrome.windows.update(tab.windowId,{focused:true});}catch(e){message(e.message,true);}
  });
  function configureSearch(filters){
    const eligible=updateTierControl();
    let target=null;
    if(eligible&&tierSelect.value){
      try{target=MapleCrafting.targetFromFilters(filters,tierSelect.value);}
      catch{ /* Edited target fields now describe a regular search. */ }
    }
    showTier(target);
    const supported=!!target||(!eligible&&valuationUI?.setSearchFilters(filters));
    if(eligible&&!target)valuationUI?.setSearchError('이 장비의 제작비와 구매 적합성은 01 검색 조건에서 구매 구간을 선택하면 확인할 수 있습니다.');
    const craft=$('craft-search'),buy=filters.mode==='buy';
    craft.disabled=!buy||!supported;
    const ready=!craft.disabled&&craft.checked;
    $('craft-availability').textContent=!buy?'시세 기록만 수집합니다.':target?
      '구간 목표에 맞춰 스타포스·윗잠·에디 보유 매물과 제작 경로를 비교합니다.':eligible?
      '일반 검색에서는 현재 매물·과거 시세·노작 가격만 수집합니다.':supported?
      '입력한 스타포스·윗잠·에디 최소 조건을 사용합니다. 빈 항목은 제한하지 않습니다.':
      '이 조건은 제작비와 추천 판정을 지원하지 않습니다. 현재 매물·과거 시세·노작 검색과 유사 거래 비교를 이용할 수 있습니다.';
    $('search').textContent=!buy?'과거 시세 수집':ready?'매물 · 시세 · 제작용 · 노작 수집':'매물 · 시세 · 노작 수집';
    return ready;
  }
  let evaluationTimer;
  function syncEvaluation(){
    if(busy||!valuationUI)return;
    try{updateTierControl();configureSearch(read());}
    catch(error){showTier(null);valuationUI.setSearchError(error.message);}
  }
  tierSelect?.addEventListener('change',chooseTier);
  armorTransfer?.addEventListener('change',()=>{
    if(!armorTarget||busy)return;
    armorUI.setTarget(null);
    armorUI.setTarget(armorTarget);
  });
  for(const name of ['input','change'])$('filters').addEventListener(name,event=>{
    if(event.target===tierSelect||busy)return;
    clearTimeout(evaluationTimer);
    if(armorUI){
      updateTierControl();
      if(armorTarget){syncEvaluation();return;}
    }
    evaluationTimer=setTimeout(syncEvaluation,350);
  });
  $('filters').addEventListener('submit',e=>{e.preventDefault();run('search');});$('capture').addEventListener('click',()=>run('collect'));$('reconnect').addEventListener('click',()=>connect().catch(e=>message(e.message,true)));$('auction-tab').addEventListener('change',()=>connect().catch(e=>message(e.message,true)));
  $('sales-search').addEventListener('click',()=>run('salesHistory'));
  $('relax-search').addEventListener('click',()=>{if(busy)return;try{const filters=read();filters.ranges.star={min:null,max:null};filters.grades={'잠재등급':'전체','에디셔널 등급':'전체'};for(const label of ['잠재능력','에디셔널 잠재능력'])filters.options[label]={sum:true,rows:[]};restore(filters);syncEvaluation();message('비교용으로 스타포스·잠재 조건을 풀었습니다. 조건을 확인한 뒤 검색 버튼을 누르세요. 평가 목표도 변경된 조건에 맞춰 갱신됩니다.');}catch(error){message(error.message,true);}});
  $('cancel').addEventListener('click',async()=>{try{stopRequested=true;await send('cancel');message('수집을 중단하고 있습니다.');}catch(e){message(e.message,true);}});
  $('show-tab').addEventListener('click',async()=>{if(!extension){message('Edge 확장 프로그램으로 설치해 주세요.',true);return;}const id=Number($('auction-tab').value);if(id){const tab=await chrome.tabs.update(id,{active:true});await chrome.windows.update(tab.windowId,{focused:true});}else await chrome.tabs.create({url:'https://auction.maplestory.nexon.com/buy?searchTab=condition'});});
  function download(data,name){const url=URL.createObjectURL(new Blob([JSON.stringify(data,C.exportField,2)],{type:'application/json'}));const a=el('a',null,{href:url,download:name});a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  $('export').addEventListener('click',()=>{if(latest)download(latest,`maple-${latest.collectionRole==='craft'?'craft-'+latest.craftRoute:latest.mode}-${latest.collectedAt.replace(/[:.]/g,'-')}.json`);});
  $('result-craft').addEventListener('click',showCraft);
  $('craft-batch').addEventListener('change',()=>{const b=displayedCraft[Number($('craft-batch').value)];if(b)render(b);});
  $('export-craft').addEventListener('click',()=>{if(latest?.collectionRole!=='craft')return;const batches=latest.craftCombined?latest.sourceBatches:craftBatches().filter(b=>latest.collectionId?b.collectionId===latest.collectionId:b===latest);download({schemaVersion:1,type:'craft-search-results',exportedAt:new Date().toISOString(),collectionId:latest.collectionId,availableRoutes:[...new Set(batches.map(b=>b.craftRoute))],missingRoutes:(latest.missingRoutes||datasets.buy?.craftSearchRoutes||Object.keys(MapleCrafting.labels).filter(r=>r!=='transfer')).filter(r=>!batches.some(b=>b.craftRoute===r)),batches},`maple-craft-results-${latest.collectedAt.replace(/[:.]/g,'-')}.json`);});
  $('clear-results').addEventListener('click',()=>{
    if(busy)return;
    const dialog=el('dialog',null,{class:'panel','aria-labelledby':'clear-title'});
    const actions=el('form',null,{method:'dialog',class:'result-tools'});
    actions.append(el('button','취소',{value:'cancel',autofocus:''}),el('button','결과 지우기',{value:'delete'}));
    dialog.append(el('h2','저장한 수집 결과를 지울까요?',{id:'clear-title'}),
      el('p','현재 매물, 과거 시세, 제작용 매물을 모두 지웁니다. 지운 결과는 복구할 수 없습니다.'),
      el('p','별도로 저장한 학습용 과거 판매 기록과 검색 조건, 평가 설정은 유지됩니다.'),actions);
    dialog.addEventListener('close',async()=>{
      dialog.remove();
      if(dialog.returnValue!=='delete'||busy)return;
      try{if(extension)await chrome.storage.local.remove(['latest','datasets','pool']);}
      catch(error){message('저장 결과를 지우지 못했습니다. '+error.message,true);return;}
      latest=null;datasets={};pool=[];displayedCraft=[];
      $('craft-controls').hidden=true;$('craft-batch').replaceChildren();$('craft-evidence').textContent='';
      compareView();if(armorTarget)armorUI.refresh();else valuationUI?.refresh();$('results').replaceChildren(el('p','저장된 결과를 지웠습니다.'));
      $('summary').hidden=true;$('export').disabled=true;$('export-craft').disabled=true;$('clear-results').disabled=true;
      message('새 검색을 시작할 수 있습니다.');
    },{once:true});
    document.body.append(dialog);dialog.showModal();
  });
  for(const mode of ['buy','price'])$('result-'+mode).addEventListener('click',()=>{
    const data=mode==='buy'?datasets.buy:salesView();
    if(data)render(data);else{
      $('craft-controls').hidden=true;
      latest=null;$('summary').hidden=true;$('export').disabled=true;
      for(const value of ['buy','price','craft'])$('result-'+value).setAttribute('aria-pressed',String(value===mode));
      $('results').replaceChildren(el('p',mode==='buy'?'아직 수집한 현재 매물이 없습니다.':'아직 수집한 과거 시세가 없습니다.',{class:'empty'}));
    }
  });
  $('view-buy').addEventListener('click',()=>{if(datasets.buy)render(datasets.buy);else message('현재 매물을 먼저 수집하세요.');});
  $('view-price').addEventListener('click',()=>{if(datasets.price)render(salesView());else message('과거 판매 기록 검색 버튼을 눌러 시세를 수집하세요.');});
  $('export-comparison').addEventListener('click',()=>{
    if(armorTarget)armorUI.refresh();else valuationUI?.refresh();
    const valuation=armorTarget?armorUI.report():valuationUI?.report();
    let settings=valuationUI?.settings();
    if(armorTarget){
      settings={target:armorTarget,specTier:armorTarget.specTier,armorTransferEnabled:armorTransfer.checked,
        armorCraftEnabled:$('craft-search').checked,profile:valuation?.settings||null};
    }
    const report={exportedAt:new Date().toISOString(),datasets,pool,valuation,settings,comparison:MapleCompare.compare(comparisonBuy(),salesView())};
    download(report,'maple-comparison.json');
  });
  async function init(){
    let saved={};
    if(extension){
      saved=await chrome.storage.local.get(['filters','latest','datasets','pool','valuationSettings']);
      datasets=saved.datasets||{};
      if(saved.filters){
        try{restore(C.validate(saved.filters));}
        catch{message('저장 조건을 읽지 못해 기본값으로 시작합니다.',true);}
      }
      if(saved.latest?.collectionRole==='craft')saved.latest=datasets.buy||null;
      if(saved.latest){
        if(!datasets[saved.latest.mode])datasets[saved.latest.mode]=saved.latest;
        render(saved.latest);
        message(`저장된 결과 · ${new Date(saved.latest.collectedAt).toLocaleString('ko-KR')}`);
      }
    }
    pool=await MapleResultStorage.unpack(saved.pool)||Object.values(datasets);
    valuationUI=await MapleValuationUI.create($('valuation'),()=>pool,saved.valuationSettings||{},async valuationSettings=>{
      if(extension)await chrome.storage.local.set({valuationSettings});
    });
    if(tierSelect&&globalThis.MapleArmorValuationUI?.create&&globalThis.MapleSpecTiers){
      armorTransfer.checked=valuationUI.settings().profile.potentialTransfer?.enabled===true;
      armorUI=MapleArmorValuationUI.create($('armor-valuation'),()=>pool,armorProfile);
      for(const tier of MapleSpecTiers.tiers)tierSelect.append(el('option',tier,{value:tier}));
      if(saved.filters?.specTier&&updateTierControl()){
        tierSelect.value=saved.filters.specTier;
        if(typeof saved.filters.armorTransferEnabled==='boolean')armorTransfer.checked=saved.filters.armorTransferEnabled;
        if(typeof saved.filters.armorCraftEnabled==='boolean')$('craft-search').checked=saved.filters.armorCraftEnabled;
        previousGoal=C.validate({mode:'buy',category:'방어구',keyword:saved.filters.keyword});
      }
    }
    researchUI=await MapleMarketResearchUI.create($('market-research'),{start:request=>run('research',request),isBusy:()=>busy,download});
    syncEvaluation();compareView();await connect();
  }
  init().catch(e=>message(e.message,true));
})();
