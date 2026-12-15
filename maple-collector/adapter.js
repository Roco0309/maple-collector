(function(root) {
  'use strict';
  function createForegroundGuard(doc, isCancelled=()=>false, allowBackground=false) {
    const interrupted=()=>Object.assign(new Error('경매장 탭이 숨겨져 상세 수집을 일시 정지합니다.'),{code:'TAB_HIDDEN'});
    let revision=0;
    const changed=()=>{if(!allowBackground&&doc.visibilityState==='hidden')revision++;};
    doc.addEventListener('visibilitychange',changed);
    function check(expected=revision){
      if(isCancelled())throw new Error('사용자가 상세 수집을 중단했습니다.');
      if(!allowBackground&&(doc.visibilityState==='hidden'||expected!==revision))throw interrupted();
    }
    function pause(ms, visibleOnly=false){
      return new Promise((resolve,reject)=>{
        const expected=revision;let timer;
        const cleanup=()=>{clearTimeout(timer);doc.removeEventListener('visibilitychange',inspect);doc.removeEventListener('maple-collector-cancel',inspect);};
        function inspect(){
          try{
            if(isCancelled())throw new Error('사용자가 상세 수집을 중단했습니다.');
            if(visibleOnly){if(!allowBackground&&doc.visibilityState==='hidden')return;}
            else check(expected);
            cleanup();resolve();
          }catch(error){cleanup();reject(error);}
        }
        if(!allowBackground)doc.addEventListener('visibilitychange',inspect);
        doc.addEventListener('maple-collector-cancel',inspect);
        if(visibleOnly)inspect();else {timer=setTimeout(inspect,ms);try{check(expected);}catch(error){cleanup();reject(error);}}
      });
    }
    return {check,revision:()=>revision,sleep:ms=>pause(ms),ready:()=>pause(0,true),dispose:()=>doc.removeEventListener('visibilitychange',changed)};
  }
  function createAdapter(doc, env = {}) {
    const C=root.MapleCore;
    const P=root.MaplePurchaseCost||(typeof require==='function'?require('./purchase-cost.js'):null);
    const win=doc.defaultView;
    const getUrl=env.getUrl || (()=>win.location.href);
    const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const norm=C.normalize;
    const all=(selector,scope=doc)=>Array.from(scope.querySelectorAll(selector));
    const visible=e=>!!e && (env.isVisible?env.isVisible(e):e.getClientRects().length>0);
    const buttons=(name,scope=doc)=>all('button',scope).filter(e=>visible(e)&&(norm(e.getAttribute('aria-label'))===name||norm(e.textContent)===name));
    function button(name,scope=doc) {
      const matches=buttons(name,scope);
      if (matches.length!==1) throw new Error(`경매장 '${name}' 버튼을 명확히 찾지 못했습니다. 검색 필터 탭을 열어 주세요.`);
      return matches[0];
    }
    function main() {const e=doc.querySelector('main');if(!e)throw new Error('경매장에 로그인한 후 구매 또는 시세 화면을 열어 주세요.');return e;}
    function section(label,selector) {
      const leaves=all('span,p,label,div',main()).filter(e=>e.children.length===0&&norm(e.textContent)===label&&visible(e));
      if (leaves.length!==1) throw new Error(`검색 필터 '${label}'을 찾지 못했습니다. 조건 검색 화면을 열어 주세요.`);
      let e=leaves[0].parentElement;
      while(e&&e!==main()) {if(e.querySelector(selector))return e;e=e.parentElement;}
      throw new Error(`검색 필터 '${label}' 구조가 변경되었습니다.`);
    }
    async function wait(check,message,timeout=15000) {
      const start=Date.now();
      while(Date.now()-start<timeout) {if(env.isCancelled?.())throw new Error('사용자가 수집을 중단했습니다.');const result=check();if(result)return result;await sleep(100);}
      throw new Error(message);
    }
    function checkError() {
      const dialog=all('[role="dialog"],[role="alertdialog"]').find(visible);
      if(dialog)throw new Error(`경매장 알림: ${norm(dialog.textContent)} — 경매장에서 확인한 후 다시 시도하세요.`);
      if(!buttons('로그아웃').length)throw new Error('로그인이 필요하거나 세션이 만료되었습니다. 경매장에서 다시 로그인하세요.');
    }
    function reveal(el) {el?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});}
    async function setInput(el,value,{keepFocus=false,verifyValue=true,label='검색 입력'}={}) {
      if(env.isCancelled?.())throw new Error('사용자가 수집을 중단했습니다.');
      if (!el || el.disabled) throw new Error('입력할 검색 필드를 찾지 못했습니다.');
      const text=value==null?'':String(value);
      reveal(el);el.focus({preventScroll:true});
      Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype,'value').set.call(el,text);
      el.dispatchEvent(new win.Event('input',{bubbles:true}));
      el.dispatchEvent(new win.Event('change',{bubbles:true}));
      if(!keepFocus)el.blur();
      await sleep(80);
      if(verifyValue&&el.value.replace(/,/g,'')!==text)throw new Error(`${label}: 사이트가 입력값을 변경했습니다. 요청 ${JSON.stringify(text)}, 표시 ${JSON.stringify(el.value)}${el.isConnected?'':' (입력창 교체됨)'}. 조건을 확인하세요.`);
    }
    function comboValue(el) {return norm(el.querySelector('input')?.value??el.textContent);}
    async function choose(combo,value) {
      if(comboValue(combo)===value)return;
      reveal(combo);
      combo.click();
      const item=await wait(()=>all('[role="option"]').find(e=>visible(e)&&norm(e.textContent)===value),`옵션 '${value}'을 찾지 못했습니다.` ,4000);
      if(item.getAttribute('aria-disabled')==='true')throw new Error(`옵션 '${value}'을 선택할 수 없습니다.`);
      item.click(); await sleep(100);
      if(comboValue(combo)!==value)throw new Error(`옵션 '${value}' 적용을 확인하지 못했습니다.`);
    }
    async function chooseSearchOption(label,index,value){
      const getCombo=()=>all('[role="combobox"]',section(label,'input[type="number"]'))[index];
      const combo=getCombo();
      if(!combo)throw Error(`${label}: 옵션 입력창을 찾지 못했습니다.`);
      if(comboValue(combo)===value)return;
      reveal(combo);
      // Focus the editable search field itself; clicking the outer combobox can
      // race its focus/open state and restore the selected label over the query.
      const initial=combo.querySelector('input');
      if(initial&&!initial.disabled&&!initial.readOnly)initial.focus();else combo.click();
      await sleep(100);
      const input=await wait(()=>{
        const field=getCombo()?.querySelector('input');
        return field&&!field.disabled&&!field.readOnly&&field;
      },`${label}: 옵션명 검색 입력창을 찾지 못했습니다.`,4000);
      if(doc.activeElement!==input){input.focus();await sleep(100);}
      // Search input may show the selected label while its result list uses the query.
      // Validate the exact selected option below, not the transient search text.
      await setInput(input,value,{keepFocus:true,verifyValue:false,label:`${label} ${index+1}번째 옵션명`});
      const item=await wait(()=>{
        const current=getCombo(),id=current?.getAttribute('aria-controls')||input.getAttribute('aria-controls');
        const scope=id?doc.getElementById(id):doc;
        if(!scope)return false;
        const matches=all('[role="option"]',scope).filter(e=>visible(e)&&norm(e.textContent)===value);
        return matches.length===1&&matches[0];
      },`${label}: '${value}' 검색 결과를 찾지 못했습니다.`,8000);
      if(item.getAttribute('aria-disabled')==='true')throw Error(`${label}: '${value}'은 선택할 수 없습니다.`);
      item.click();
      await wait(()=>{
        const current=getCombo();
        return current&&comboValue(current)===value&&(!item.isConnected||!visible(item)||current.getAttribute('aria-expanded')==='false');
      },`${label}: '${value}' 선택 완료를 확인하지 못했습니다.`,4000);
    }
    function readForm() {
      const keyword=main().querySelector('input[role="combobox"]');
      const chip=all('button[aria-label]',main()).find(e=>e.getAttribute('aria-label').endsWith('정확히 일치 태그 해제'));
      const result={keyword:keyword?.value||norm(chip?.textContent),ranges:{},grades:{},options:{}};
      result.potentialExtractable=extractionSwitch()?.getAttribute('aria-checked')==='true';
      for(const [key,[label]] of Object.entries(C.ranges)) {
        const inputs=key==='price'?['최소 가격','최대 가격'].map(x=>doc.querySelector(`input[aria-label="${x}"]`)):all('input[type="number"]',section(label,'input[type="number"]'));
        if(inputs.length!==2||inputs.some(x=>!x))throw new Error(`${label} 입력 구조를 확인할 수 없습니다.`);
        result.ranges[key]={min:inputs[0].value.replace(/,/g,''),max:inputs[1].value.replace(/,/g,'')};
      }
      for(const label of ['잠재등급','에디셔널 등급'])result.grades[label]=comboValue(section(label,'[role="combobox"]').querySelector('[role="combobox"]'));
      for(const label of Object.keys(C.catalog)) {
        const scope=section(label,'input[type="number"]');
        const combos=all('[role="combobox"]',scope), numbers=all('input[type="number"]',scope);
        result.options[label]={sum:scope.querySelector('[role="switch"]')?.getAttribute('aria-checked')!=='false',rows:combos.map((e,i)=>({name:comboValue(e),value:numbers[i]?.value})).filter(x=>x.name!=='선택 안 함')};
      }
      return result;
    }
    function verify(config) {
      const actual=readForm();
      if(norm(actual.keyword)!==config.keyword)throw new Error('아이템 이름 적용이 일치하지 않습니다.');
      if(actual.potentialExtractable!==(config.potentialExtractable===true))throw new Error('잠재능력 추출 가능 조건이 일치하지 않습니다.');
      for(const key of Object.keys(C.ranges))for(const side of ['min','max'])if(actual.ranges[key][side]!==String(config.ranges[key][side]??''))throw new Error(`${C.ranges[key][0]} 조건이 일치하지 않습니다.`);
      for(const label of Object.keys(config.grades))if(actual.grades[label]!==config.grades[label])throw new Error(`${label}이 일치하지 않습니다.`);
      for(const [label,group] of Object.entries(config.options)) {
        const got=actual.options[label];
        if(got.rows.length!==group.rows.length||got.rows.some((x,i)=>x.name!==group.rows[i].name||Number(x.value)!==group.rows[i].value))throw new Error(`${label} 조건이 일치하지 않습니다.`);
        if(['잠재능력','에디셔널 잠재능력'].includes(label)&&got.sum!==group.sum)throw new Error(`${label} 합산 설정이 일치하지 않습니다.`);
      }
      return actual;
    }
    function extractionSwitch(){try{return section('잠재능력 추출 가능','[role="switch"]').querySelector('[role="switch"]');}catch{return null;}}
    function cards() {
      const marker=new URL(getUrl()).pathname==='/price'?'구매검색':'시세검색';
      return buttons(marker,main()).map(b=>{
        let e=b.parentElement;
        while(e&&e!==main()) {
          if(e.querySelector('img[alt]')&&all('p',e).some(p=>norm(p.textContent)==='메소'))return e;
          e=e.parentElement;
        }
        throw new Error('매물 카드 구조가 변경되었습니다. 수집을 중단했습니다.');
      });
    }
    function collect(config=null) {
      checkError();
      const url=new URL(getUrl());
      if(!['/buy','/price'].includes(url.pathname))throw new Error('구매 또는 시세 화면에서 수집하세요.');
      const total=C.totalCount(main().textContent);
      if(total===null)throw new Error('완료된 검색 결과가 없습니다. 먼저 검색하세요.');
      const list=cards();
      if(total>0&&!list.length)throw new Error('검색 결과 로딩이 끝나지 않았습니다.');
      if(list.length>total)throw new Error('표시된 건수와 매물 목록이 일치하지 않습니다. 로딩 완료 후 다시 수집하세요.');
      if(total===0&&!/일치하는 아이템이 없습니다\.|검색 결과가 없습니다|검색된 아이템이 없습니다|검색 결과 없음|검색결과가 없습니다/.test(main().textContent))throw new Error('빈 검색 결과의 완료를 확인하지 못했습니다.');
      const rows=list.map((card,i)=>{
        const currency=all('p',card).find(e=>norm(e.textContent)==='메소');
        const priceText=norm(currency?.previousElementSibling?.textContent);
        const priceMesos=C.parseMesos(priceText);
        if(priceMesos===null)throw new Error(`${i+1}번째 매물의 가격을 해석하지 못했습니다.`);
        const text=(card.innerText||card.textContent).trim();
        const date=all('span,div,p,time',card).map(e=>norm(e.textContent)).find(t=>/^20\d{2}-\d{2}-\d{2}$/.test(t))||text.match(/\b20\d{2}-\d{2}-\d{2}\b/)?.[0]||null;
        if(!P)throw new Error('월드 거래 정보 수집 모듈을 불러오지 못했습니다. 확장 프로그램과 경매장 탭을 새로고침하세요.');
        const purchaseCost=P.capture(card,url.pathname==='/price'?'price':'buy',priceMesos);
        return {row:i+1,name:card.querySelector('img[alt]').alt,priceMesos,priceText,crossWorld:purchaseCost.crossWorld,purchaseCost,date,remainingTime:text.match(/\d+시간\s*\d+분|\d+분\s*\d+초/)?.[0]||null,rawText:text};
      });
      const parameters=C.publicParameters(url.searchParams);
      const character=buttons('캐릭터 변경')[0];
      const worldInput=all('label',main()).find(e=>norm(e.textContent)==='현재 월드 아이템만')?.querySelector('input[type="checkbox"]');
      const marketContext={world:character?.querySelector('img[alt]')?.alt||null,scope:worldInput?(worldInput.checked?'current-world':'all-worlds'):null};
      if(url.pathname==='/price'&&rows.some(r=>!r.date))throw new Error('시세 기록의 거래 날짜를 확인하지 못했습니다. 결과를 저장하지 않았습니다.');
      let verifiedFilters;
      if(config?.potentialExtractable===true){const active=(url.searchParams.get('etcOption::activeOptions')||'').split(',');if(!verify(config).potentialExtractable||!active.includes('isPotentialPassDown'))throw Error('전승 재료 검색 결과의 추출 가능 조건을 확인하지 못했습니다.');verifiedFilters={potentialExtractable:true,evidence:'auction-form-and-result-url-v1'};}
      return {schemaVersion:1,collectedAt:new Date().toISOString(),source:'https://auction.maplestory.nexon.com'+url.pathname,mode:url.pathname==='/price'?'price':'buy',marketContext,scope:'current-page',page:Number(url.searchParams.get('page')||1),totalReported:total,collectedCount:rows.length,quota:C.quota(doc.querySelector('nav')?.textContent||''),requestedFilters:config,verifiedFilters,sourceParameters:parameters,rows,notes:['현재 페이지에 표시된 결과만 수집했습니다.','세부 툴팁 옵션은 이 버전의 수집 결과에 포함되지 않습니다.']};
    }
    async function collectDetailed(config=null,firstOnly=false) {
      const result=collect(config),list=cards(),startUrl=getUrl();
      result.schemaVersion=2;result.collectorVersion='1.1.0';
      result.notes=['현재 페이지에 표시된 결과만 수집했습니다.','상세 옵션은 매물 툴팁에서 읽으며 착용 장비 비교 패널은 제외합니다.','구성값이 표시되지 않는 능력치는 구성값을 null로 저장합니다.'];
      const oldFocus=doc.activeElement,oldX=win.scrollX,oldY=win.scrollY;
      let hovered=null,resetTooltips=false;
      const allowBackground=env.allowBackground?.()===true;
      result.backgroundCollection=allowBackground;
      const foreground=createForegroundGuard(doc,()=>!!env.isCancelled?.(),allowBackground);
      async function detailWait(check,message,timeout){
        const started=Date.now();
        while(true){
          foreground.check();cancelCheck();stablePage();
          const value=check();if(value)return value;
          if(Date.now()-started>=timeout)throw new Error(message);
          await foreground.sleep(100);
        }
      }
      function targets(img) {const path=[];for(let p=img;p&&p!==doc.body;p=p.parentElement){path.push(p);if(p===list.find(card=>card.contains(img)))break;}return path;}
      function leave(img) {
        if(!img)return;
        img.dispatchEvent(new win.MouseEvent('mouseout',{bubbles:true,relatedTarget:doc.body,view:win}));
        for(const target of targets(img))target.dispatchEvent(new win.MouseEvent('mouseleave',{relatedTarget:doc.body,view:win}));
      }
      async function position(img){
        const before=img.getBoundingClientRect();
        img.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
        const after=img.getBoundingClientRect();
        if(before.x!==after.x||before.y!==after.y){
          let previous=after;
          await foreground.sleep(100);
          await detailWait(()=>{
            cancelCheck();stablePage();
            const next=img.getBoundingClientRect(),settled=Math.abs(next.x-previous.x)<1&&Math.abs(next.y-previous.y)<1;
            previous=next;return settled;
          },'스크롤 위치가 안정되지 않았습니다.',2000);
        }
      }
      function hover(img) {
        const box=img.getBoundingClientRect(),options={bubbles:true,view:win,relatedTarget:doc.body,clientX:box.x+box.width/2,clientY:box.y+box.height/2};
        img.dispatchEvent(new win.MouseEvent('mouseover',options));
        for(const target of targets(img).reverse())target.dispatchEvent(new win.MouseEvent('mouseenter',{...options,bubbles:false}));
        img.dispatchEvent(new win.MouseEvent('mousemove',options));
      }
      function itemTooltips() {return all('[role="tooltip"]').filter(e=>visible(e)&&e.querySelector('img[alt]')&&e.textContent.includes('잠재능력'));}
      function cancelCheck() {if(env.isCancelled?.())throw new Error('사용자가 상세 수집을 중단했습니다.');}
      function stablePage(full=false) {
        if(getUrl()!==startUrl||list.some(e=>!e.isConnected))throw new Error('수집 중 검색 결과가 바뀌었습니다. 다시 수집하세요.');
        if(full){const current=cards();if(current.length!==list.length||current.some((card,i)=>card!==list[i]))throw new Error('수집 중 매물 목록 또는 순서가 바뀌었습니다. 다시 수집하세요.');}
      }
      try {
        stablePage(true);
        // Close a pre-existing tooltip before assigning a fresh tooltip to any row.
        for(const card of list)leave(card.querySelector('img[alt]'));
        for(let i=0;i<(firstOnly?Math.min(1,list.length):list.length);i++) {
          if(!allowBackground&&doc.visibilityState==='hidden')env.onProgress?.({current:i+1,total:list.length,stage:'일시 정지 · 경매장 탭으로 돌아오면 재개합니다'});
          await foreground.ready();
          cancelCheck();stablePage();checkError();
          const attemptRevision=foreground.revision();
          const row=result.rows[i],img=list[i].querySelector('img[alt]');
          const started=win.performance.now(),timing={};let stage='close',stageStarted=started;
          const nextStage=name=>{const now=win.performance.now();timing[stage]=Math.round(now-stageStarted);stage=name;stageStarted=now;};
          row.detailVisibility=doc.visibilityState;
          env.onProgress?.({current:i+1,total:list.length,name:row.name,stage:'상세 옵션 읽는 중'});
          try {
            foreground.check(attemptRevision);
            if(resetTooltips){for(const card of list)leave(card.querySelector('img[alt]'));resetTooltips=false;}
            leave(hovered);hovered=null;
            await detailWait(()=>!itemTooltips().length,'이전 매물 툴팁을 닫지 못했습니다.',3500);
            nextStage('scroll');await position(img);nextStage('open');
            hovered=img;hover(img);
            const tooltip=await detailWait(()=>{
              cancelCheck();stablePage();
              const candidates=itemTooltips().filter(t=>{try{return !!root.MapleDetails.panelFor(t,row.name);}catch{return false;}});
              return candidates.length===1?candidates[0]:false;
            },'매물 툴팁이 열리지 않았습니다.',5000);
            nextStage('parse');
            // Read only the tooltip that is already visible; do not expand it with Space.
            const details=root.MapleDetails.parse(tooltip,row.name);
            nextStage('verify');
            stablePage();cancelCheck();foreground.check(attemptRevision);
            // Card identity includes price; equal item names alone do not prove identity.
            const card=list[i],currency=all('p',card).find(e=>norm(e.textContent)==='메소');
            if(card.querySelector('img[alt]')?.alt!==row.name||C.parseMesos(norm(currency?.previousElementSibling?.textContent))!==row.priceMesos)throw new Error('매물 정보가 수집 도중 바뀌었습니다.');
            P.assertUnchanged(row,card,result.mode);
            row.details=details;row.detailStatus=details.warnings.length?'partial':'complete';row.detailError=null;
          }catch(error){
            if(error.code==='TAB_HIDDEN'){
              resetTooltips=true;
              row.detailResumeCount=(row.detailResumeCount||0)+1;
              env.onProgress?.({current:i+1,total:list.length,name:row.name,stage:'일시 정지 · 경매장 탭으로 돌아오면 이 매물부터 다시 읽습니다'});
              i--;continue;
            }
            cancelCheck();row.details=null;row.detailStatus='failed';row.detailError=error.message;row.detailFailureStage=stage;}
          finally{timing[stage]=Math.round(win.performance.now()-stageStarted);leave(hovered);hovered=null;timing.total=Math.round(win.performance.now()-started);row.detailTimingMs=timing;}
        }
        stablePage(true);cancelCheck();
      }finally {
        foreground.dispose();leave(hovered);win.scrollTo(oldX,oldY);
        if(oldFocus?.isConnected&&typeof oldFocus.focus==='function')oldFocus.focus({preventScroll:true});
      }
      result.detailSummary={complete:result.rows.filter(r=>r.detailStatus==='complete').length,partial:result.rows.filter(r=>r.detailStatus==='partial').length,failed:result.rows.filter(r=>r.detailStatus==='failed').length};
      result.finishedAt=new Date().toISOString();
      env.onProgress?.({current:list.length,total:list.length,stage:'완료'});
      return result;
    }
    async function search(raw,settings={}) {
      const config=C.validate(raw);
      checkError();
      const q=C.quota(doc.querySelector('nav')?.textContent||'');
      if(q&&q.used>=q.limit)throw new Error('오늘의 검색 횟수를 모두 사용했습니다.');
      const path=config.mode==='buy'?'/buy':'/price';
      let matchedBeforeSwitch=false;
      if(settings.reuse&&new URL(getUrl()).pathname==='/buy'){
        try{verify(config);matchedBeforeSwitch=true;}catch{}
      }
      if(new URL(getUrl()).pathname!==path) {
        button(config.mode==='buy'?'구매':'시세').click();
        await wait(()=>new URL(getUrl()).pathname===path,'화면 전환에 실패했습니다.');
        await sleep(250);
      }
      checkError();
      let reuse=false;
      if(settings.reuse){
        const matches=()=>{
          try{
            verify(config);
            const category=button(config.category,main());
            return category.getAttribute('aria-selected')==='true'||category.getAttribute('aria-pressed')==='true'||category.classList.contains('bg-white');
          }catch{return false;}
        };
        if(matchedBeforeSwitch){
          // The new tab URL can omit itemCategory until the next search.
          // Do not reset verified filters while the tab is restoring them.
          await wait(matches,'시세 탭에서 기존 검색 조건의 복원을 확인하지 못했습니다. 조건을 초기화하지 않았습니다. 경매장의 조건을 확인한 뒤 과거 판매 기록 검색을 다시 눌러 주세요.',8000);
          reuse=true;
        }else reuse=matches();
      }
      if(!reuse){
      reveal(main().querySelector('input[role="combobox"]'));
      button('초기화',main()).click();await sleep(150);
      button(config.category,main()).click();await sleep(120);
      // Reset can preserve the exact-match keyword chip; explicitly clear it.
      const clear=buttons('검색어 지우기',main());if(clear.length){clear[0].click();await sleep(100);}
      await setInput(main().querySelector('input[role="combobox"]'),config.keyword,{label:'아이템 이름'});
      if(settings.exact){
        main().querySelector('input[role="combobox"]').focus();
        const exact=await wait(()=>all('[role="option"]').find(e=>visible(e)&&e.querySelector('img[alt]')?.alt===config.keyword),'정확한 아이템 이름을 자동완성 목록에서 찾지 못했습니다.',5000);
        exact.click();await sleep(150);
      }
      for(const [key,[label]] of Object.entries(C.ranges)) {
        const pair=config.ranges[key];
        const inputs=key==='price'?['최소 가격','최대 가격'].map(x=>doc.querySelector(`input[aria-label="${x}"]`)):all('input[type="number"]',section(label,'input[type="number"]'));
        if(inputs.length!==2)throw new Error(`${label} 입력 구조가 변경되었습니다.`);
        await setInput(inputs[0],pair.min,{label:`${label} 최소`});await setInput(inputs[1],pair.max,{label:`${label} 최대`});
      }
      for(const [label,value] of Object.entries(config.grades))await choose(section(label,'[role="combobox"]').querySelector('[role="combobox"]'),value);
      const extractionToggle=extractionSwitch();
      if(!extractionToggle&&config.potentialExtractable===true)throw Error('잠재능력 추출 가능 필터를 확인하지 못했습니다.');
      if(extractionToggle&&(extractionToggle.getAttribute('aria-checked')==='true')!==(config.potentialExtractable===true)){reveal(extractionToggle);extractionToggle.click();await sleep(100);}
      for(const [label,group] of Object.entries(config.options)) {
        let scope=section(label,'input[type="number"]');
        const toggle=scope.querySelector('[role="switch"]');
        if(toggle&&(toggle.getAttribute('aria-checked')==='true')!==group.sum){toggle.click();await sleep(100);}
        for(let i=0;i<group.rows.length;i++) {
          scope=section(label,'input[type="number"]');
          if(i>=all('[role="combobox"]',scope).length){button('+',scope).click();await sleep(100);scope=section(label,'input[type="number"]');}
          await chooseSearchOption(label,i,group.rows[i].name);
          const field=await wait(()=>{
            const input=all('input[type="number"]',section(label,'input[type="number"]'))[i];
            return input&&!input.disabled&&input;
          },`${label}: 수치 입력란이 활성화되지 않았습니다.`,4000);
          await setInput(field,group.rows[i].value,{label:`${label} ${i+1}번째 수치`});
        }
      }
      }
      verify(config);
      // When the result-size control is already available, set it before searching.
      if(settings.pageSize){
        const size=all('[role="combobox"]',main()).find(e=>/개씩 보기/.test(comboValue(e)));
        if(size)await choose(size,`${settings.pageSize}개씩 보기`);
      }
      const before=getUrl();
      const beforeQuota=C.quota(doc.querySelector('nav')?.textContent||'');
      if(env.isCancelled?.())throw new Error('사용자가 수집을 중단했습니다.');
      // Input focus moves nested filter panels. Leave them at the keyword for
      // the result view and the next route, without relying on scroll position.
      reveal(main().querySelector('input[role="combobox"]'));
      button('필터 검색',main()).click();
      // A changed search URL and stable cards are required. Old results are never accepted on timeout.
      let signature='',stableSince=Date.now();
      await wait(()=>{
        checkError();
        if(getUrl()===before)return false;
        const currentQuota=C.quota(doc.querySelector('nav')?.textContent||'');
        if(!beforeQuota||!currentQuota||currentQuota.used<=beforeQuota.used)return false;
        const total=C.totalCount(main().textContent), list=cards();
        if(total===null||(total>0&&!list.length))return false;
        if(total===0&&!/일치하는 아이템이 없습니다\.|검색 결과가 없습니다|검색된 아이템이 없습니다|검색 결과 없음|검색결과가 없습니다/.test(main().textContent))return false;
        const next=JSON.stringify([total,list.map(e=>e.textContent)]);
        if(next!==signature){signature=next;stableSince=Date.now();return false;}
        return Date.now()-stableSince>1000;
      },'새 검색 결과의 완료를 확인하지 못했습니다. 경매장 알림을 확인하세요. 이전 결과는 수집하지 않았습니다.',20000);
      verify(config);
      const appliedCategory=new URL(getUrl()).searchParams.get('itemCategory');
      if(appliedCategory!==(config.category==='방어구'?'ARMOR':'WEAPON'))throw new Error('검색 결과의 장비 분류가 요청과 다릅니다. 결과를 저장하지 않았습니다.');
      if(settings.exact&&new URL(getUrl()).searchParams.get('isExactMatch')!=='true')throw Error('검색한 이름의 정확히 일치를 확인하지 못했습니다.');
      if(settings.pageSize)await pageSize(settings.pageSize);
      return settings.basic||env.includeDetails===false?collect(config):collectDetailed(config);
    }
    async function stablePage(page,size,previousCards=null,allowEnd=false){
      let signature='',since=Date.now();
      return wait(()=>{
        checkError();const u=new URL(getUrl());
        const actualPage=Number(u.searchParams.get('page')||1);
        if(Number(u.searchParams.get('limit'))!==size)return false;
        const total=C.totalCount(main().textContent),list=cards();
        if(total===null)return false;
        const ended=allowEnd&&total<=(page-1)*size;
        // A shrinking result can leave an empty requested page or redirect to
        // the new last page. Neither is a new page to save.
        if(actualPage!==page&&!(ended&&actualPage===Math.max(1,Math.ceil(total/size))))return false;
        if(list.length!==Math.min(size,Math.max(0,total-(actualPage-1)*size)))return false;
        if(total===0&&!/일치하는 아이템이 없습니다\.|검색 결과가 없습니다|검색된 아이템이 없습니다|검색 결과 없음|검색결과가 없습니다/.test(main().textContent))return false;
        if(!ended&&previousCards!==null&&JSON.stringify(list.map(e=>e.textContent))===previousCards)return false;
        const next=JSON.stringify([actualPage,total,list.map(e=>e.textContent)]);
        if(signature!==next){signature=next;since=Date.now();return false;}
        return Date.now()-since>1000&&{page:actualPage,totalReported:total,ended};
      },'페이지 전환 완료를 확인하지 못했습니다. 이전 페이지를 중복 저장하지 않았습니다.',20000);
    }
    async function pageSize(size){
      const combo=all('[role="combobox"]',main()).find(e=>/개씩 보기/.test(comboValue(e)));
      if(!combo)throw Error('페이지당 매물 수를 확인하지 못했습니다.');
      await choose(combo,`${size}개씩 보기`);
      if(Number(new URL(getUrl()).searchParams.get('page')||1)!==1)button('1',main()).click();
      await stablePage(1,size);
    }
    async function currentListings(raw){return search({...raw,mode:'buy'},{pageSize:60});}
    async function craftListings(raw){
      const config=C.validate({...raw,mode:'buy'});
      await search(config,{pageSize:60,basic:true,exact:true});
      const sorting=all('[role="combobox"]',main()).find(e=>/가격순/.test(comboValue(e)));
      if(!sorting)throw Error('제작용 매물 가격 정렬을 확인하지 못했습니다.');
      await choose(sorting,'개당 낮은 가격순');
      await wait(()=>new URL(getUrl()).searchParams.get('sortType')==='PRICE_PER_ITEM_ASC','제작용 가격순 정렬 적용 실패');
      await stablePage(1,60);verify(config);
      const batch=env.includeDetails===false?collect(config):await collectDetailed(config);
      if(batch.rows.some(r=>r.name!==config.keyword))throw Error('제작용 검색에 다른 아이템이 포함되었습니다.');
      batch.notes.push('제작용 검색: 낮은 가격순 페이지당 최대 60건, 최대 3페이지. 전체 매물 최적해를 보장하지 않습니다.');
      return batch;
    }
    async function nextResultPage(request,craft){
      const config=craft?C.validate({...request.filters,mode:'buy'}):C.salesFilters(request.filters,request.policy||'matching');
      const label=craft?'제작용':'시세',u=new URL(getUrl());
      if(!Number.isInteger(request.page)||request.page<2||request.page>(craft?3:10)||Number(u.searchParams.get('page')||1)!==request.page-1)throw Error(`${label} 페이지 순서를 확인하지 못했습니다.`);
      function verifyScope(){
        const current=new URL(getUrl());
        if(current.pathname!==(craft?'/buy':'/price')||current.searchParams.get('limit')!=='60')throw Error(`${label} 탭 또는 페이지당 표시 개수가 변경되었습니다.`);
        if(craft&&(current.searchParams.get('sortType')!=='PRICE_PER_ITEM_ASC'||current.searchParams.get('isExactMatch')!=='true'||current.searchParams.get('itemCategory')!==(config.category==='방어구'?'ARMOR':'WEAPON')))throw Error('제작용 가격 정렬·장비 분류·이름 정확히 일치 설정이 변경되었습니다.');
        if(request.exact===true&&(current.searchParams.get('isExactMatch')!=='true'||current.searchParams.get('itemCategory')!==(config.category==='방어구'?'ARMOR':'WEAPON')))throw Error('학습용 시세의 이름 정확히 일치 또는 장비 분류가 변경되었습니다.');
        verify(config);
        const worldInput=all('label',main()).find(e=>norm(e.textContent)==='현재 월드 아이템만')?.querySelector('input[type="checkbox"]');
        const market={world:buttons('캐릭터 변경')[0]?.querySelector('img[alt]')?.alt||null,scope:worldInput?(worldInput.checked?'current-world':'all-worlds'):null};
        if(market.world!==request.marketContext?.world||market.scope!==request.marketContext?.scope)throw Error(`${label} 월드 범위가 변경되었습니다 (${request.marketContext?.world||'미확인'}/${request.marketContext?.scope||'미확인'} → ${market.world||'미확인'}/${market.scope||'미확인'}).`);
      }
      verifyScope();const before=collect(config);
      function metadata(total,ended=false){return {requestedPage:request.page,previousTotalReported:request.totalReported,totalBefore:before.totalReported,totalAfter:total,countChanged:request.totalReported!==before.totalReported||before.totalReported!==total,ended};}
      function end(total){return {pageAvailable:false,mode:config.mode,marketContext:before.marketContext,totalReported:total,pagination:metadata(total,true),notes:[`${label} 결과가 ${total}건으로 확인되어 ${request.page}페이지는 수집하지 않고 다음 단계로 진행합니다.`]};}
      if(before.totalReported<=(request.page-1)*60)return end(before.totalReported);
      const previousCards=JSON.stringify(cards().map(e=>e.textContent));button(String(request.page),main()).click();
      const settled=await stablePage(request.page,60,previousCards,true);verifyScope();
      if(settled.ended)return end(settled.totalReported);
      const batch=env.includeDetails===false?collect(config):await collectDetailed(config);
      verifyScope();
      if((craft||request.exact===true)&&batch.rows.some(r=>r.name!==config.keyword))throw Error('검색 결과에 다른 아이템이 포함되었습니다.');
      batch.pagination=metadata(batch.totalReported);
      if(batch.pagination.countChanged)batch.notes.push(`${label} 결과 건수 변동: 이전 ${request.totalReported}건 → 이동 전 ${before.totalReported}건 → 현재 ${batch.totalReported}건. 같은 검색 조건을 재확인했습니다. 실시간 목록 변동으로 페이지 사이 중복·누락이 생길 수 있습니다.`);
      if(craft)batch.notes.push('제작용 검색: 낮은 가격순 페이지당 최대 60건, 최대 3페이지.');
      return batch;
    }
    async function craftPage(request){return nextResultPage(request,true);}
    async function salesPage(request){return nextResultPage(request,false);}
    async function basePrice(raw){
      const config=C.validate({mode:'buy',category:raw.category,keyword:raw.keyword,ranges:{star:{min:0,max:0}}});
      const initial=await search(config,{exact:true,basic:true});
      if(!initial.totalReported)throw Error('노작 후보가 없습니다. 가격을 자동 설정하지 않았습니다.');
      const sorting=all('[role="combobox"]',main()).find(e=>/가격순/.test(comboValue(e)));
      if(!sorting)throw Error('가격 정렬을 확인하지 못했습니다.');
      await choose(sorting,'개당 낮은 가격순');
      const size=all('[role="combobox"]',main()).find(e=>/개씩 보기/.test(comboValue(e)));
      if(!size)throw Error('페이지당 매물 수를 확인하지 못했습니다.');
      await choose(size,'20개씩 보기');
      await wait(()=>new URL(getUrl()).searchParams.get('sortType')==='PRICE_PER_ITEM_ASC'&&new URL(getUrl()).searchParams.get('limit')==='20','노작 정렬 적용을 확인하지 못했습니다.');
      const requiredPage=initial.totalReported>20?2:1;
      if(Number(new URL(getUrl()).searchParams.get('page')||1)!==requiredPage)button(String(requiredPage),main()).click();
      let signature='',since=Date.now();
      await wait(()=>{
        checkError();const u=new URL(getUrl());
        if(Number(u.searchParams.get('page')||1)!==requiredPage||!cards().length)return false;
        const next=cards().map(e=>e.textContent).join('|');
        if(next!==signature){signature=next;since=Date.now();return false;}
        return Date.now()-since>1000;
      },'노작 기준 페이지의 로딩을 확인하지 못했습니다.');
      verify(config);
      const batch=await collectDetailed(config,true);
      return root.MapleBasePrice.select(batch,config.keyword,{sort:new URL(getUrl()).searchParams.get('sortType'),pageSize:20,exact:new URL(getUrl()).searchParams.get('isExactMatch')==='true'});
    }
    async function transferScroll(request={}){
      const name='잠재능력 전승 스크롤';checkError();
      const quota=()=>C.quota(doc.querySelector('nav')?.textContent||'');
      const market=()=>{const input=all('label',main()).find(e=>norm(e.textContent)==='현재 월드 아이템만')?.querySelector('input[type="checkbox"]');return {world:buttons('캐릭터 변경')[0]?.querySelector('img[alt]')?.alt||null,scope:input?(input.checked?'current-world':'all-worlds'):null};};
      const context=market();
      if(!context.world||!context.scope||request.marketContext&&JSON.stringify(context)!==JSON.stringify(request.marketContext))throw Error('전승 스크롤 검색 월드 범위를 확인하세요.');
      if(quota()&&quota().used>=quota().limit)throw Error('전승 스크롤을 검색할 횟수가 남아 있지 않습니다.');
      if(new URL(getUrl()).pathname!=='/buy'){button('구매').click();await wait(()=>new URL(getUrl()).pathname==='/buy','구매 화면 전환 실패');await sleep(250);}
      // Reset switches the auction back to armor. Select cash after the only
      // reset and verify the rendered cash filter before spending a search.
      const cashReady=()=>{
        const tabs=buttons('캐시',main());
        if(tabs.length!==1||['aria-selected','aria-pressed'].some(k=>tabs[0].getAttribute(k)==='false'))return false;
        return all('span,p,label,div',main()).some(e=>/^펫\s*등급$/.test(norm(e.textContent))&&visible(e));
      };
      const exactTags=()=>all('button[aria-label]',main()).filter(e=>visible(e)&&e.getAttribute('aria-label').endsWith('정확히 일치 태그 해제'));
      reveal(main().querySelector('input[role="combobox"]'));
      button('초기화',main()).click();await sleep(150);
      button('캐시',main()).click();
      await wait(cashReady,'캐시 탭의 펫 등급 필터가 표시되지 않아 전승 스크롤 검색을 보류했습니다.',4000);
      const clear=buttons('검색어 지우기',main());if(clear.length){clear[0].click();await sleep(100);}
      if(exactTags().length===1)exactTags()[0].click();
      await wait(()=>!exactTags().length&&main().querySelector('input[role="combobox"]'),'이전 검색어가 남아 전승 스크롤 검색을 보류했습니다.',3000);
      await setInput(main().querySelector('input[role="combobox"]'),name,{label:'전승 스크롤 이름'});main().querySelector('input[role="combobox"]').focus();
      const exact=await wait(()=>all('[role="option"]').find(e=>visible(e)&&e.querySelector('img[alt]')?.alt===name),'전승 스크롤 이름을 자동완성에서 찾지 못했습니다.',5000);exact.click();await sleep(150);
      await wait(()=>{
        checkError();
        const tags=exactTags();
        return tags.length===1&&norm(tags[0].textContent)===name&&cashReady();
      },'캐시 필터와 전승 스크롤 정확히 일치 태그를 확인하지 못해 검색하지 않았습니다.',4000);
      if(JSON.stringify(market())!==JSON.stringify(context))throw Error('월드 범위가 바뀌어 전승 스크롤 검색을 보류했습니다.');
      const before=getUrl(),used=quota()?.used;button('필터 검색',main()).click();
      await wait(()=>{checkError();const u=new URL(getUrl());return getUrl()!==before&&quota()?.used>used&&u.pathname==='/buy'&&u.searchParams.get('keyword')===name&&C.totalCount(main().textContent)!==null;},'새 전승 스크롤 검색 완료를 확인하지 못했습니다.',20000);
      const applied=new URL(getUrl()).searchParams;
      if(applied.get('itemCategory')!=='CASH'||applied.get('isExactMatch')!=='true')
        throw Error('전승 스크롤 검색 결과가 캐시 분류 또는 정확히 일치 조건과 다릅니다.');
      await pageSize(60);
      const sorting=all('[role="combobox"]',main()).find(e=>/가격순/.test(comboValue(e)));if(!sorting)throw Error('스크롤 가격 정렬을 확인하지 못했습니다.');await choose(sorting,'개당 낮은 가격순');await stablePage(1,60);
      const rows=[],unverifiedPrices=[];let total=0,pages=0,provedLowest=false;
      function verifyCash(){const u=new URL(getUrl());if(u.pathname!=='/buy'||u.searchParams.get('keyword')!==name||u.searchParams.get('isExactMatch')!=='true'||u.searchParams.get('itemCategory')!=='CASH'||u.searchParams.get('sortType')!=='PRICE_PER_ITEM_ASC'||u.searchParams.get('limit')!=='60'||JSON.stringify(market())!==JSON.stringify(context))throw Error('전승 스크롤 검색 조건이 바뀌었습니다.');}
      for(let page=1;page<=3;page++){
        if(env.isCancelled?.())throw Error('사용자가 수집을 중단했습니다.');verifyCash();total=C.totalCount(main().textContent);const list=cards();
        for(const [i,card]of list.entries()){
          const prices=all('p',card).filter(p=>norm(p.textContent)==='메소').map(p=>C.parseMesos(norm(p.previousElementSibling?.textContent)));
          const qty=all('p',card).map(p=>norm(p.textContent)).filter(t=>/^\d+개$/.test(t));
          if(card.querySelector('img[alt]')?.alt!==name)throw Error('다른 아이템이 스크롤 검색에 포함됐습니다.');
          const priceMesos=prices[0],purchaseCost=P.capture(card,'buy',priceMesos,{kind:'single-transfer-scroll'});
          if(qty.length!==1||qty[0]!=='1개'||prices.length!==2||prices[0]!==prices[1]||purchaseCost.totalMesoEquivalent===null){unverifiedPrices.push(priceMesos);continue;}
          rows.push({schemaVersion:1,name,priceMesos,purchaseCost,crossWorld:purchaseCost.crossWorld,quantity:1,priceBasis:'one-scroll',collectedAt:new Date().toISOString(),marketContext:context,page,row:i+1,source:'https://auction.maplestory.nexon.com/buy',evidence:{method:'auction-scroll-row-v1',exactName:true,quantity:1,priceBasis:'one-scroll',unitPriceMesos:prices[0],bundlePriceMesos:prices[1]},remainingTime:norm(card.textContent).match(/\d+시간\s*\d+분/)?.[0]||null});
        }
        pages=page;const best=rows.length?Math.min(...rows.map(r=>r.purchaseCost.totalMesoEquivalent)):null;
        const lastCurrency=list.at(-1)&&all('p',list.at(-1)).find(p=>norm(p.textContent)==='메소'),lastPrice=C.parseMesos(norm(lastCurrency?.previousElementSibling?.textContent));
        if(page*60>=total||best!==null&&lastPrice!==null&&lastPrice>=best){provedLowest=best!==null&&unverifiedPrices.every(p=>p!==null&&p>=best);break;}
        if(page===3)break;const previous=JSON.stringify(list.map(e=>e.textContent));button(String(page+1),main()).click();await stablePage(page+1,60,previous);
      }
      verifyCash();const quote=rows.sort((a,b)=>a.purchaseCost.totalMesoEquivalent-b.purchaseCost.totalMesoEquivalent)[0];
      if(!quote)throw Error('수량 1개·가격·관세가 모두 확인된 전승 스크롤이 없습니다.');
      return {...quote,search:{pages,totalReported:total,eligibleCount:rows.length,unverifiedCount:unverifiedPrices.length,provedLowest,limit:60,maxPages:3},alternatives:rows.slice(0,10),notes:['관세 포함 총부담이 가장 낮은 확인된 스크롤을 선택했습니다.','유효기간과 구매 가능 여부는 사용 전에 다시 확인해야 합니다.']};
    }
    function status() {checkError();return {connected:true,collectorVersion:'1.1.0',quota:C.quota(doc.querySelector('nav')?.textContent||''),mode:new URL(getUrl()).pathname};}
    async function salesHistory(request) {
      const policy=request.policy||'matching';
      const config=C.salesFilters(request.filters,policy);
      const batch=await search(config,{reuse:request.exact!==true,pageSize:60,exact:request.exact===true});
      if(batch.mode!=='price')throw Error('시세 탭의 판매 기록인지 확인하지 못했습니다.');
      batch.salesSearchPolicy=policy;
      batch.notes.push('연속 수집은 60개씩 최대 10페이지이며 각 페이지 완료 시 저장됩니다.');
      return batch;
    }
    return {search,currentListings,craftListings,craftPage,salesHistory,salesPage,basePrice,transferScroll,collect,collectDetailed,status,readForm,verify,cards};
  }
  root.MapleAdapter={createAdapter,createForegroundGuard};
  if(typeof module!=='undefined')module.exports={createAdapter,createForegroundGuard};
})(globalThis);
