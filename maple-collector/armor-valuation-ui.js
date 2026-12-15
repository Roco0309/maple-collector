(function(root){
 'use strict';
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
 const button=(text,fn)=>{const b=el('button',text);b.type='button';b.onclick=fn;return b;};
 const money=n=>Number.isFinite(n)?MapleCore.formatMesos(n):'미확인';
 const rate=(a,b)=>Number.isFinite(a)&&b>0?' · '+(a>b?'+':'')+((a/b-1)*100).toFixed(1)+'%':'';
 const opt=(parent,label,values)=>{const l=el('label',label),s=el('select');l.append(s);parent.append(l);
   for(const [key,text] of values){const o=el('option',text);o.value=key;s.append(o);}return s;};
 const grades={'레전드리':'legend','유니크':'unique','에픽':'epic','레어':'rare'};
 const verdicts=['적극 추천','구매 적합','구매 고려','판단 보류','비추천'];
 const recommended=v=>verdicts.slice(0,2).includes(v);
 const tag=v=>el('span',v,'ar-tag ar-r'+verdicts.indexOf(v));
 const work=w=>({'chaos-6':'놀긍 6작',unknown:'작 미확인',wrong:'주스탯 불일치'}[w]||w?.replace('chaos-first-trace-','놀긍 첫작 + 주흔 ').replace('trace-','주흔 ')+'%');
 function box(name,value,extra){
   const d=el('div',null,'ar-box');d.append(el('small',name),el('strong',value));
   if(extra)d.append(el('small',extra));return d;
 }
 function description(x){
   const o=x.observed,v=el('div',null,'ar-gear');
   const w=x.crossWorld===true?el('b','W · 관세 10%','ar-world'):el('b',x.crossWorld===false?'동일 월드':'월드 미확인','ar-local');
   v.append(w,el('span','표시 '+money(x.listed)+' → 총부담 '+money(x.purchase)));
   if(!o)return v;
   v.append(el('b',o.star+'성'),el('span','가위 '+(o.remaining??'?')+'/'+(o.maximum??'?')),el('span',work(o.work)),
     el('span','추옵 '+Number(o.flame?.toFixed(1))));
   for(const [i,l] of ['윗잠','에디'].entries()){
     const g=o.grades[i],s=el('span',l+' '+g+' · '+(i?o.add:o.top)+'%'+(i&&o.effectiveLines?' · '+o.effectiveLines[1]+'줄':''),'ar-tag ar-'+grades[g]);
     v.append(s);
   }
   if(x.lines)for(const [i,lines]of x.lines.entries())v.append(el('small',(i?'에디  ':'윗잠  ')+(lines.join('  /  ')||'옵션 없음'),'ar-line'));
   return v;
 }
 function review(host,data){
   const {catalogue,rows}=data,wrap=el('div',null,'ar-review'),bar=el('div',null,'ar-controls');
   host.replaceChildren(wrap);
   const items=[...new Set(rows.map(r=>r.item))].sort();
   const item=opt(bar,'장비',[['','모든 장비'],...items.map(n=>[n,n.replace('에테르넬 ','')])]);
   const status=opt(bar,'판정',[['','전체 '+rows.length+'건'],['yes','추천 합계 '+rows.filter(r=>recommended(r.verdict)).length+'건'],
     ...verdicts.map(k=>[k,k+' '+rows.filter(x=>x.verdict===k).length+'건'])]);
   const path=opt(bar,'경로',[['','모든 경로'],['ready','그대로 사용'],['craft','추가 제작'],['unknown','비용 미확인']]);
   const check=rows.some(r=>r.forward)?opt(bar,'후속 검증',[['','전체'],['usable','검증 가능'],['high','10% 초과'],['near','+5% 이하'],['changed','판정 변경']]):null;
   const count=el('strong'),panel=el('div'),paging=el('div',null,'ar-nav');
   let list=[],index=0;
   const prev=button('← 이전',()=>{if(index>0){index--;paint();}});
   const next=button('다음 →',()=>{if(index<list.length-1){index++;paint();}});
   paging.append(prev,count,next);wrap.append(bar,paging,panel);
   const lookup=id=>catalogue[id];
   function paint(){
     panel.replaceChildren();prev.disabled=index===0;next.disabled=index+1>=list.length;
     count.textContent=list.length?(index+1)+' / '+list.length:'0건';
     if(!list.length){panel.append(el('p','이 조건에 해당하는 매물이 없어요.'));return;}
     const r=list[index],head=el('div',null,'ar-title'),memo=el('div',null,'ar-note');
     head.append(tag(r.verdict),el('h3',r.item),el('small',r.origin||lookup(r.uid)?.origin||r.uid.slice(0,10)));
     if(r.before)head.append(el('small','이전 판정 · '+r.before));
     panel.append(head);
     memo.append(el('strong',r.justification.join(' · ')||r.verdict));panel.append(memo);
     const costs=el('div',null,'ar-stats');
     costs.append(box('완성 총액',money(r.total),r.completion===0?'그대로 사용':r.total==null?'계산 보류':'추가 제작 '+money(r.completion)),
       box('유사 거래 '+r.sales.length+'건',money(r.marketValue),'총액 차이'+rate(r.total,r.marketValue)),
       box('현재 경쟁 '+r.current.length+'건',money(r.currentValue),'총액 차이'+rate(r.total,r.currentValue)));
     if(r.forward)costs.append(box('후속 거래 대조',r.forward.usable?money(r.forward.price):'검증 불가',
        r.forward.usable?'총액 차이'+rate(r.total,r.forward.price):r.forward.reason));
     panel.append(costs,el('h4','구매 전 상태'),description({...lookup(r.uid),...r}));
     if(r.total!=null&&r.completion>0&&r.outcome){
       const t=r.outcome;
       panel.append(el('p','완성 목표  ·  '+t.star+'성   윗잠 '+t.top+'%   에디 '+t.add+'%   '+work(t.work),'ar-note'));
     }
     const p=el('div',null,'ar-parts');
     for(const [k,l] of [['star','스타포스'],['additionalPotential','에디'],['potential','윗잠'],['scroll','주문서'],['transfer','전승']]){
       if(k==='transfer'&&!r.parts[k])continue;
       p.append(el('span',l+'  '+money(r.parts[k])));
     }
     panel.append(p);
     if(r.transfer)panel.append(el('p','전승 재료 '+money(r.transfer.donorCost)+' · 스크롤 '+money(r.transfer.scrollCost)+' · 승급비는 윗잠에 포함'));
     if(r.goalFit?.basis)panel.append(el('p','목표에 가까운 완제품 비교가 '+money(r.goalFit.basis)+' · 현재 '+r.goalFit.listings+'건 / 과거 '+r.goalFit.sales+'건'));
     if(r.craftAlternative!=null){
       const alt=rows.find(a=>a.uid===r.craftAlternative);
       if(alt)panel.append(el('p','다른 제작 경로 · '+(alt.origin||alt.uid.slice(0,10))+' · 완성 총액 '+money(alt.total)));
     }
     function peers(label,ids){
       const group=el('details'),summary=el('summary',label+'  ·  '+ids.length+'건');group.append(summary);
       let limit=0;
       function more(){
         const cut=limit+6;
         for(const id of ids.slice(limit,cut)){
           const x=lookup(id);if(!x)continue;
           const child=el('div',null,'ar-peer');
           child.append(el('small',x.date||x.origin||id.slice(0,10)),description(x));group.append(child);
         }
         limit=cut;
         if(limit<ids.length){const b=button('6건 더 보기',()=>{b.remove();more();});group.append(b);}
       }
       if(ids.length)more();else group.append(el('p','비교 가능한 매물이 없습니다.'));
       return group;
     }
     const refs=el('div',null,'ar-refs');refs.append(peers('다른 등록 매물',r.current),peers('평가 당시 판매 기록',r.sales));
     panel.append(refs,el('small','비교 카드에는 실제 총부담을 표시합니다. 위 비교 기준가에는 가위 횟수 차이를 보정했습니다.'));
   }
   function filter(){
     list=rows.filter(x=>(!item.value||x.item===item.value)&&(!status.value||(status.value==='yes'?recommended(x.verdict):x.verdict===status.value))&&
       (!path.value||path.value===(x.total==null?'unknown':x.completion?'craft':'ready'))&&
       (!check?.value||(check.value==='changed'?x.before&&x.before!==x.verdict:x.forward?.[check.value])));
     list.sort((a,b)=>verdicts.indexOf(a.verdict)-verdicts.indexOf(b.verdict)||(a.total??Infinity)-(b.total??Infinity));
     index=0;paint();
   }
   for(const control of [status,item,path,check])if(control)control.onchange=filter;
   filter();
 }
 function create(host,getPool,getProfile){
   let target=null,worker=null,last=null,key='',priceForm,message,panel,start,controls={};
   function batch(){
     if(!target)return null;
     const buy=getPool().filter(x=>x.mode==='buy'&&x.collectionRole!=='craft')
       .sort((a,b)=>Date.parse(b.collectedAt)-Date.parse(a.collectedAt))[0];
     return buy?.specTier===target.specTier&&buy.armorTarget?.name===target.name?buy:null;
   }
   function stop(){worker?.terminate();worker=null;if(start)start.disabled=false;}
   function reset(){stop();last=null;panel?.replaceChildren();}
   function refresh(){
     if(!target)return;
     const b=batch(),sig=b?JSON.stringify(getPool().filter(x=>x.collectionId===b.collectionId).map(x=>[x.collectedAt,x.basePrice?.collectedAt,x.transferScrollQuote?.collectedAt])):'';
     if(key!==sig){reset();key=sig;}
     if(!b){start.disabled=true;message.textContent='선택한 구간으로 먼저 검색해 주세요.';return;}
     if(!last&&!worker){
       start.disabled=false;
       message.textContent='같은 검색에서 모은 매물만 사용해요. '+(b.basePrice?'노작 기준가 '+money(MaplePurchaseCost.total(b.basePrice,'buy')):'노작 가격 미확인')+
         (b.transferScrollQuote?' · 전승 가격 수집됨':' · 전승 비용 비교 제외');
     }
   }
   function run(){
     const buy=batch();if(!buy)return refresh();
     if(!priceForm.reportValidity())return;
     reset();start.disabled=true;
     try{
       const profile=getProfile();
       const settings={scrollSettings:controls.scroll.read(),enhancement:{event:controls.event.value,
         mvp:Number(controls.mvp.value),pcRoom:controls.pc.value==='true',recovery:controls.recovery.value},
         potential:{miracle:controls.miracle.value==='true'},additionalPotential:{miracle:controls.miracle.value==='true'},
         transferEnabled:profile?.potentialTransfer?.enabled===true};
       message.textContent='목표까지의 제작비와 비교 매물을 계산하고 있어요. 다른 작업을 계속할 수 있습니다.';
       const w=worker=new Worker(new URL('armor-worker.js',document.baseURI));
       const error=text=>{if(w!==worker)return;stop();message.textContent=text;};
       w.onerror=()=>error('비용 계산기를 불러오지 못했습니다. 수집기 버전을 확인해 주세요.');
       w.onmessage=e=>{
         if(w!==worker)return;
         if(e.data.error){error(e.data.error);return;}
         if(batch()?.collectionId!==e.data.collectionId){reset();refresh();return;}
         last=e.data;stop();
         const n=last.rows.filter(r=>recommended(r.verdict)).length;
         message.textContent=last.rows.length+'건 중 추천 '+n+'건 · 총액 확인 '+last.rows.filter(x=>x.total!=null).length+'건'+
          (!settings.scrollSettings.tracePrice?' · 미완성 작 계산에는 주흔 단가가 필요합니다.':'');
         review(panel,last);
       };
       w.postMessage({target,settings,pool:getPool().filter(b=>b.collectionId===buy.collectionId),collectionId:buy.collectionId});
     }catch(e){stop();message.textContent=e.message;}
   }
   function setTarget(t){
     if(t&&target&&t.name===target.name&&t.specTier===target.specTier){refresh();return;}
     reset();host.replaceChildren();host.hidden=!t;target=t;key='';
     if(!t)return;
     const p=getProfile()||{},a=p.enhancement||{};
     const title=el('h3',t.name+' · '+t.specTier+'급'),desc=el('p',t.star+'성 이상 · 윗잠 '+t.main+' 환산 '+t.potential.int+'% 이상 · 에디 '+t.additionalPotential.grade+' 이상 '+t.additionalPotential.minLines+'줄 / '+t.additionalPotential.int+'% 이상');
     priceForm=el('form');priceForm.onsubmit=e=>e.preventDefault();
     controls.scroll=MapleScrollUI.settings(priceForm,p.scrollSettings||{},true);
     const options=el('div',null,'ar-controls');
     controls.event=opt(options,'스타포스 이벤트',Object.entries(MapleEnhancement.events));controls.event.value=a.event||'shining';
     controls.mvp=opt(options,'MVP',[[0,'브론즈'],[3,'실버'],[5,'골드'],[10,'다이아 이상']]);controls.mvp.value=a.mvp||0;
     controls.pc=opt(options,'PC방',[['false','미적용'],['true','적용']]);controls.pc.value=String(!!a.pcRoom);
     controls.recovery=opt(options,'흔적 복구',[['auto','평균 비용 최소'],['twelve','12성'],['original','기존 단계']]);controls.recovery.value=a.recovery||'auto';
     controls.miracle=opt(options,'미라클 타임',[['false','미적용'],['true','적용']]);
     priceForm.append(options);
     priceForm.oninput=()=>{reset();refresh();};
     start=button('이 구간의 제작비와 추천 계산',run);start.className='primary';
     message=el('p');message.setAttribute('role','status');panel=el('div');
     host.append(title,desc,priceForm,el('small','단계별 P60 비용 합계 · 등급 상승 누적 0회 · 이벤트는 강화 종류별로 따로 이용하는 가정입니다.'),start,message,panel);
     refresh();
   }
   return {setTarget,refresh,report:()=>last};
 }
 root.MapleArmorValuationUI={create,review};
})(globalThis);
