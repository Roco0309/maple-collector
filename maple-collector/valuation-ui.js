(function(root){
 'use strict';
 const P=root.MaplePurchaseCost,Price=root.MaplePurchasePriceUI;
 const profileURL=new URL('cost-profile.json',document.currentScript.src).href;
 const levelsURL=new URL('starforce-levels.json',document.currentScript.src).href;
 const e=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
 const money=n=>n==null?'계산 대기':MapleCore.formatMesos(n)+' 메소';
 async function create(container,getPool,saved={},save=async()=>{}){
   let profile={...await fetch(profileURL).then(r=>r.json()),...saved.profile},target=saved.target||{name:'에테르넬 메이지햇',star:22,potential:{cooldown:2,int:20},additionalPotential:{cooldown:1,int:7}},last=null,searchError=null;
   if(target.name==='에테르넬 메이지햇'&&target.potential.cooldown===2&&target.potential.int===23&&!saved.targetRevision){target={...target,potential:{...target.potential,int:20}};}
   const persist=()=>save({target,profile,targetRevision:2});
   profile.marketAdjustmentMode||='automatic';
   profile.potentialTransfer={enabled:true,...profile.potentialTransfer};
   profile.enhancement=MapleEnhancement.settings(profile.enhancement);profile.adjustments||={};for(const key of ['potential','additionalPotential'])profile[key].grantCost=0;const controls={};
   const form=e('form'),grid=e('div');grid.className='grid two';
   function input(parent,key,label,value,min=0,max=null){const l=e('label',label),n=e('input');n.type='number';n.step=(['star','cooldown','int','addiCooldown','addiInt','referenceScissors'].includes(key)||key.includes('Stack'))?'1':'any';n.min=min;if(max!==null)n.max=max;n.value=value??'';n.placeholder='미확인';controls[key]=n;l.append(n);parent.append(l);return n;}
   form.append(e('p','목표는 01 검색 조건에서 자동으로 가져옵니다. 현재 제작비 계산 지원: 에테르넬 메이지햇 (250레벨 모자). 금액은 억 메소 단위입니다. 올스탯 %는 INT %에 합산합니다.'));
   const reference=e('p','메이플 스카우터 계산도 참고할 수 있습니다. 에디 효율 환산 %는 캐릭터별 마력·고정 스탯 등을 포함하므로 이 화면의 INT % 조건과 다를 수 있습니다. 현재 자동 연동은 지원하지 않습니다. '),link=e('a','스카우터 열기');link.href='https://maplescouter.com/ko';link.target='_blank';link.rel='noreferrer';reference.append(link);form.append(reference);
   input(grid,'star','목표 스타포스',target.star,0,22);input(grid,'cooldown','잠재 쿨감 (초)',target.potential.cooldown,0,6);input(grid,'int','잠재 INT (%)',target.potential.int,0,39);input(grid,'addiCooldown','에디셔널 쿨감 (초)',target.additionalPotential.cooldown,0,3);input(grid,'addiInt','에디셔널 INT (%)',target.additionalPotential.int,0,27);
   input(grid,'scissorsRate','가위 1회 부족당 감가율 (%, 사용자 가정)',profile.scissorsRate==null?null:profile.scissorsRate*100,0,19);input(grid,'referenceScissors','비교 기준 가위 잔여 횟수',profile.referenceScissors,0,10);
   input(grid,'starTolerance','구매해도 좋은 스타포스 부족 허용치',profile.starTolerance,0,2);input(grid,'intTolerance','잠재/에디 INT 부족 허용치 (%p)',profile.intTolerance,0,5);input(grid,'maxDistance','유사 매물 범위 (클수록 넓음)',profile.maxDistance,0,20);form.append(grid);
   function select(parent,key,label,values,value){const l=e('label',label),n=e('select');n.setAttribute('aria-label',label);for(const [v,t]of Object.entries(values)){const o=e('option',t);o.value=v;n.append(o);}n.value=String(value);controls[key]=n;l.append(n);parent.append(l);return n;}
   const combinedMode=select(form,'allowCombinedInt','구매 목표에 적용할 INT 기준',{
     false:'윗잠·에디 각각 충족',true:'윗잠·에디 INT 합산도 허용'
   },profile.allowCombinedInt===true);
   form.append(e('p','합산을 허용해도 각 쿨감과 등급, 목표 INT 합을 충족해야 합니다. 윗잠이나 에디가 목표보다 2%p 넘게 부족하면 합산 비용은 참고용으로만 표시합니다. 검색 범위는 그대로입니다.'));
   const adjustmentMode=select(form,'marketAdjustmentMode','가위·옵션 가격 보정',{'automatic':'판매 기록 우선 자동 추정','manual':'직접 입력 (기존 방식)'},profile.marketAdjustmentMode);
   const toggleAdjustment=()=>{controls.scissorsRate.disabled=controls.referenceScissors.disabled=adjustmentMode.value==='automatic';};adjustmentMode.onchange=toggleAdjustment;toggleAdjustment();
   const eventGrid=e('div');eventGrid.className='grid two';
   select(eventGrid,'event','스타포스 이벤트',MapleEnhancement.events,profile.enhancement.event);
   select(eventGrid,'mvp','MVP 할인',{'0':'브론즈 · 0%','3':'실버 · 3%','5':'골드 · 5%','10':'다이아 이상 · 10%'},profile.enhancement.mvp);
   select(eventGrid,'pcRoom','PC방 할인',{'false':'미사용','true':'사용 · 현재 1~17성에서 5%'},profile.enhancement.pcRoom);
   select(eventGrid,'recovery','파괴 후 복구',{'auto':'단계별 기대 비용이 낮은 방식','twelve':'노작 1개로 12성 복구','original':'노작 + 메소로 원래 단계 복구'},profile.enhancement.recovery);
   form.append(eventGrid,e('p','스타포스는 기본 샤이닝입니다. MVP·PC방 할인율을 더한 뒤 이벤트 할인을 곱하고 최종 1회 비용을 올림합니다. PC방은 강화 전 현재 1~17성 기준입니다. 원래 단계 복구 비용은 사용자 제공 반올림 표로 계산합니다.'));
   const cube=e('details');cube.append(e('summary','잠재 재설정 비용과 계산 가정'));
   cube.append(e('p','공식 확률표 2026-10-01 확인. 1회 비용은 2026-10-01 스카우터 놀이터에서 확인했으며 MVP 일반·할인 미적용입니다. 기존 옵션 유지·동일 옵션 재등장 제외에 따른 미세한 확률 변화는 반영하지 않은 근사 기댓값입니다. 등급별 누적 횟수는 아래 입력값부터, 등급 상승 직후 목표 옵션이 나올 가능성은 제외해 보수적으로 계산합니다. 프라임 큐브는 포함하지 않습니다. 윗잠 전승은 아래에서 별도 경로로 비교합니다.'));
   for(const [key,label] of [['potential','잠재'],['additionalPotential','에디셔널']]){
     input(cube,key+'Cost',label+' 레전드리 1회 비용 (억)',profile[key].rollCost/1e8);
     cube.append(e('p',label+' 최초 부여 비용: 0메소 (고정)'));
     select(cube,key+'Miracle',label+' 미라클 타임',{'false':'일반','true':'등급업 확률 2배 · 천장 유지'},profile[key].miracle===true);
     for(let i=0;i<3;i++)input(cube,key+'Stack'+i,label+' '+['레어→에픽','에픽→유니크','유니크→레전드리'][i]+' 누적 횟수 (현재 월드)',profile[key].stacks?.[i]??0,0,profile[key].rankUps[i].cap-1);

     const a=e('a',label+' 공식 확률표');a.href=profile[key].source;a.target='_blank';a.rel='noreferrer';cube.append(a);
   }cube.append(e('p','잠재와 에디의 비교 비용은 각각 누적 성공 확률 60%에 도달하는 비용(P60)입니다. 평균은 계산 근거에 별도로 표시합니다.'));cube.append(e('p','샤이닝과 미라클은 서로 다른 시기에 사용하는 제작 계획입니다. 등급별 스택은 월드 공용이며 매물별 독립 제작 시나리오에 동일하게 적용합니다. 여러 매물을 연속 제작할 때 스택 재사용을 뜻하지 않습니다.'));form.append(cube);
   const transferSettings=e('details');transferSettings.append(e('summary','윗잠 전승 스크롤 제작 경로'));
   select(transferSettings,'potentialTransferEnabled','윗잠 전승 제작비 비교',{'true':'사용 · 추출 가능 재료와 스크롤 자동 검색','false':'사용하지 않음'},profile.potentialTransfer.enabled);
   transferSettings.append(e('p','같은 장비의 레전드리 윗잠을 전승합니다. 재료 장비는 소멸하며 받는 장비의 스타포스·에디·작·추옵·가횟은 유지됩니다. 받는 장비가 레전드리 미만이면 등급업 비용만 추가합니다.'));
   transferSettings.append(e('p','재료 장비와 스크롤 각각의 관세 포함 총부담을 더합니다. 추출 가능 여부·가격·관세가 미확인이거나 수집 후 24시간이 지난 자료는 확정 비용에서 제외합니다. 구매 후 장착·해제 등 사용 준비와 스크롤 유효기간은 별도로 확인해야 합니다.'));
   const transferQuoteView=e('div');transferQuoteView.className='transfer-quote';transferSettings.append(transferQuoteView);
   function showTransferQuote(){const q=profile.potentialTransfer.scrollQuote;transferQuoteView.replaceChildren();if(!q){transferQuoteView.append(e('p',profile.potentialTransfer.lastError?'스크롤 수집 보류: '+profile.potentialTransfer.lastError:'스크롤 가격 수집 대기 · 제작용 검색을 포함해 새 검색을 진행하면 자동으로 확인합니다.'));return;}transferQuoteView.append(e('h4','잠재능력 전승 스크롤 · 1장'),Price.render(q,'buy',{footnote:true}),e('small',`${new Date(q.collectedAt).toLocaleString('ko-KR')} · ${q.marketContext?.world||'월드 미확인'} · ${q.search?.pages||1}페이지 확인${q.search?.provedLowest?' · 정렬 범위에서 최저 총부담 확인':' · 확인 범위 내 최저 총부담'}`));if(profile.potentialTransfer.lastError)transferQuoteView.append(e('p','최근 수집 보류: '+profile.potentialTransfer.lastError));}
   showTransferQuote();form.append(transferSettings);
   const scrollSettings=root.MapleScrollUI?.settings(form,profile.scrollSettings);
   // Discard outdated calculated plans before drawing, not only after form submit.
   if(scrollSettings){const fixed=scrollSettings.read();if(Object.keys(root.MapleScroll.fixedBonuses).some(k=>profile.scrollSettings?.[k]!==fixed[k])){profile.scrollPlans={};profile.scrollSettings=fixed;}}
   const levelData=await fetch(levelsURL).then(r=>r.json()),levelView=e('details');levelView.append(e('summary','레벨별 1회 강화 비용 자료'));
   levelView.append(e('p',levelData.verification+' 이벤트·MVP·PC방·파괴방지 할인 없는 일반 장비 기준입니다. 종합 매물 평가는 현재 250레벨 에테르넬 메이지햇 전용입니다.'));
   const levelSelect=e('select');levelSelect.setAttribute('aria-label','강화 비용 자료의 요구 레벨');for(const l of Object.keys(levelData.levels)){const o=e('option',l+'레벨');o.value=l;levelSelect.append(o);}levelSelect.value='250';levelView.append(levelSelect);const levelTable=e('table');levelView.append(levelTable);
   function showLevels(){const r=levelData.levels[levelSelect.value];levelTable.replaceChildren();const h=e('tr');for(const t of ['강화 단계','1회 비용 (메소)'])h.append(e('th',t));levelTable.append(h);for(const [s,v]of Object.entries(r.steps)){const tr=e('tr');tr.append(e('td',`${s} → ${Number(s)+1}성`),e('td',MapleCore.formatMesos(v.cost)));levelTable.append(tr);}}levelSelect.onchange=showLevels;showLevels();form.append(levelView);
   const stars=e('details');stars.append(e('summary','스타포스 단계별 비용·확률 입력'));
   input(stars,'replacementCost','파괴 복구용 노작 1개 가격 (억 메소)',profile.replacementCost==null?null:profile.replacementCost/1e8);
   const baseEvidence=e('div');stars.append(baseEvidence);
   function showBase(){const b=profile.basePrice;baseEvidence.replaceChildren();if(!b){baseEvidence.append(e('p','노작 자동 검색 자료 없음. 금액을 직접 입력할 수 있습니다.'));return;}baseEvidence.append(e('p',`노작 자동 검색: ${b.name}`),Price.render(b,'buy',{footnote:true}),e('small',`${b.page}페이지 첫 매물 · ${new Date(b.collectedAt).toLocaleString('ko-KR')} · ${b.marketContext.world} / ${b.marketContext.scope==='current-world'?'현재 월드':'전체 월드'}`));}showBase();
   controls.replacementCost.addEventListener('input',()=>{profile.basePrice=null;showBase();});
   stars.append(e('p','기본 성공·파괴 확률과 1회 비용은 2026-10-01 저장 자료입니다. 파괴 감소는 성공 확률을 유지하고 실패 확률로 이동합니다. 원래 단계 복구는 140/160/200/250제 표가 있으며 120제 최대 15성, 130제 최대 20성 제한을 적용합니다.'));
   form.append(stars);
   const calculate=e('button','설정 저장하고 매물 평가');calculate.type='submit';calculate.className='primary';form.append(calculate);
   const settings=e('details');settings.className='valuation-settings';settings.append(e('summary','평가 목표 · 강화 비용 · 가위 감가율 설정'),form);
   const status=e('p'),calibration=e('details'),results=e('div'),overview=e('div'),toolbar=e('div'),filter=e('select'),sort=e('select');calibration.className='market-calibration';overview.className='valuation-overview';toolbar.className='valuation-toolbar';
   const {verdicts,tierPolicy:policy}=MapleValuation;
   filter.setAttribute('aria-label','평가 결과 필터');for(const value of ['전체',...verdicts]){const o=e('option',value);o.value=value;filter.append(o);}
   const rankLabel='추천 순 · 비슷한 가격이면 옵션 우선';
   sort.setAttribute('aria-label','매물 평가 정렬');for(const [value,label]of [['verdict',rankLabel],['cost','구매 + 제작비 낮은 순'],['price','총부담 낮은 순']]){const o=e('option',label);o.value=value;sort.append(o);}filter.onchange=sort.onchange=()=>draw();const source=e('select');source.setAttribute('aria-label','비교 매물 구분');for(const [v,t]of [['all','전체 현재·제작용 매물'],['target','일반 검색 매물'],['craft','제작용 매물'],['price','과거 판매 기록']]){const o=e('option',t);o.value=v;source.append(o);}
   source.onchange=()=>{filter.value='전체';filter.disabled=source.value==='price';sort.options[0].textContent=filter.disabled?'최근 거래 순':rankLabel;draw();};toolbar.append(source,filter,sort);
   const guide=e('details');guide.append(e('summary','구매 판정 기준'),
     e('p',`합산 허용 시 개별 부족분이 ${policy.keepGap}%p를 넘으면 비용만 참고하고 개별 경로로 판정합니다. 별, 작, 등급과 쿨감은 별도 조건을 확인합니다.`),
     e('p',`목표보다 사양이 높은 장비는 같은 작과 목표 별·쿨감을 갖추고 개별 INT 조건을 충족하면서 합이 목표보다 ${policy.goalExcess}%p 이내로 높은 완제품과도 비교합니다. 적정 완제품 ${policy.goalListings}종 이상과 이틀 이상 실거래 3종 이상으로 정한 비교가보다 ${policy.goalCaution*100}% 넘게 비싸면 구매 고려, ${policy.goalReject*100}% 넘게 비싸면 비추천으로 제한합니다. 근거가 부족한 매물은 보류합니다.`),
     e('p',`가위·옵션 차이를 보정한 관세 포함 금액과 필요한 제작비를 합쳐 비교합니다. 이미 목표를 충족한 일반 검색 매물 ${policy.minListings}종 이상, 최근 ${policy.recentDays}일간 판매된 유사 장비 ${policy.minSales}종 이상이 필요합니다. 시세와 경쟁가 계산에서는 같은 옵션 구성을 한 번만 세며 평가 대상과 같은 구성은 제외합니다. 판매가 차이가 ${policy.maxSaleSpread}배를 넘으면 시세 근거로 쓰지 않습니다.`),
     e('p',`가위가 더 적은 대안은 이 매물의 가위 횟수로 환산합니다. 동급 이상이면서 ${policy.advantage*100}% 이상 저렴하거나, 옵션이 더 좋으면서 비용이 같거나 낮으면 대안 후보로 봅니다.`),
     e('p',`완제품의 관세 포함 구매가가 자체 시세의 ${policy.suspicious*100}% 이상 ${(1+policy.fit)*100}% 이하인지 확인합니다. 적정한 우위 대안이 서로 다른 옵션으로 ${policy.minVetoListings}종 이상이고 완성 비용이 이 중 최저 비교가보다 ${policy.nearPremium*100}% 넘게 높으면 비추천합니다. 차이가 작거나 대안이 한 종류이면 구매 고려 또는 판단 보류입니다. 대상 자체가 비싼 경우는 별도로 판정합니다.`),
     e('p',`추천 순에서는 같은 판정 안에서 관세와 제작비를 합한 최저 총액부터 ${policy.nearPremium*100}% 이내씩 묶습니다. 각 묶음에서 스타포스, 에디, 윗잠, 작, 가위 순으로 보고 동률이면 추옵이 좋은 장비를 먼저 보여줍니다. 추옵만으로 대안을 제외하거나 우위로 판단하지 않습니다.`),
     e('p',`별·작·쿨감·윗잠 및 에디 등급이 같고 윗잠과 에디 INT 차이가 각각 ${policy.trendIntGap}%p 이내인 판매 기록부터 비교합니다. ${policy.minSales}종 미만이면 기존 유사 거래의 단순 중앙값을 유지합니다.`),
     e('p',`같은 급의 거래가 충분하면 최근 거래일수록 시세에 크게 반영합니다. 거래일이 ${policy.halfLifeDays}일 멀어질 때마다 기본 가중치가 절반이 되고, 거래 한 건의 비중은 ${policy.maxWeight*100}%를 넘지 않습니다.`),
     e('p',`최근 ${policy.trendDays}일과 그 이전 거래에서 별과 작, 잠재 조건이 같은 장비를 짝지어 비교합니다. 양쪽 모두 거래일이 ${policy.minTrendDates}일 이상이고 ${policy.minSales}쌍 이상이면, 과거 거래에만 시세 변화의 일부를 최대 ±${policy.maxTrendShift*100}%까지 반영합니다.`),
     e('p',`등록가 중앙값과 실거래 시세를 각각 ${policy.fit*100}% 넘게 초과하지 않으면 구매 적합입니다. 최근 시세 또는 등록 매물 ${policy.strongListings}종 이상의 최저가보다 ${policy.advantage*100}% 이상 저렴하거나, 비슷한 예산의 실거래 ${policy.minSales}종보다 옵션이 좋으면 적극 추천합니다.`),
     e('p',`최근 거래 시세보다 ${policy.ceiling*100}% 넘게 비싸면 비추천합니다. 등록가를 근거로 비추천하려면 중앙값과 서로 다른 매물 ${policy.minVetoListings}종 이상의 가격을 각각 ${policy.ceiling*100}% 넘게 초과해야 합니다.`),
     e('p',`같은 별과 완작 상태에서 주요 옵션과 잠재 등급이 모두 동등 이상인 실거래도 확인합니다. 가위 보정 후 가중 중앙값과 ${policy.minSaleDates}일 이상에 걸친 거래 ${policy.minSales}종보다 완성 비용이 각각 ${policy.ceiling*100}% 넘게 비싸면 비추천합니다. 이 근거로 적정가를 추정하지는 않습니다.`),
     e('p','판단 보류나 구매 고려 중 등록가 또는 유사 실거래와의 차이가 큰 매물에는 고가 주의를 표시합니다. 이 안내는 판정과 추천 상한을 변경하지 않습니다.'));
   status.setAttribute('role','status');container.append(settings,status,calibration,guide,overview,toolbar,results);
   const num=key=>controls[key].value.trim()===''?null:Number(controls[key].value);
   function read(){
     target={...target,star:num('star'),potential:{...target.potential,cooldown:num('cooldown'),int:num('int')},additionalPotential:{...target.additionalPotential,cooldown:num('addiCooldown'),int:num('addiInt')}};
     for(const n of [target.star,target.potential.cooldown,target.potential.int,target.additionalPotential.cooldown,target.additionalPotential.int])if(n===null||!Number.isFinite(n))throw Error('목표 조건을 입력하세요.');
     if(!Number.isInteger(target.star)||target.star<0||target.star>22)throw Error('현재 평가 목표는 0~22성 정수로 입력하세요.');
     profile.enhancement=MapleEnhancement.settings({event:controls.event.value,mvp:Number(controls.mvp.value),pcRoom:controls.pcRoom.value==='true',recovery:controls.recovery.value});
     profile.scissorsRate=num('scissorsRate')==null?null:num('scissorsRate')/100;profile.referenceScissors=num('referenceScissors');profile.starTolerance=num('starTolerance');profile.intTolerance=num('intTolerance');profile.maxDistance=num('maxDistance');
     profile.marketAdjustmentMode=controls.marketAdjustmentMode.value;
     profile.allowCombinedInt=combinedMode.value==='true';
     profile.potentialTransfer.enabled=controls.potentialTransferEnabled.value==='true';
     for(const key of ['potential','additionalPotential']){profile[key].rollCost=num(key+'Cost')==null?null:num(key+'Cost')*1e8;profile[key].grantCost=0;profile[key].miracle=controls[key+'Miracle'].value==='true';profile[key].stacks=[0,1,2].map(i=>num(key+'Stack'+i));}
     profile.replacementCost=num('replacementCost')==null?null:num('replacementCost')*1e8;profile.starStates={};
     if(scrollSettings){const next=scrollSettings.read();if(JSON.stringify(profile.scrollSettings)!==JSON.stringify(next))profile.scrollPlans={};profile.scrollSettings=next;}

   }
   function featuresLabel(ref){const f=MapleValuation.features(ref.row);return `${ref.row.name} · ${f.star}성`;}
   const evidenceSource={sales:'판매 기록',listings:'등록가 참고',reference:'기준 횟수',identical:'추옵을 제외한 보정 조건 일치'};
   function drawCalibration(){
     calibration.replaceChildren();const model=last?.marketCalibration;calibration.hidden=!model;if(!model)return;
     calibration.append(e('summary',`가위·옵션 자동 보정 근거 · 표본 ${model.eligibleCount}건 · 저가 제외 ${model.excluded.length}건`));
     calibration.append(e('p','판매 기록을 먼저 사용하며 부족한 구간만 등록가를 참고합니다. 같은 주요 옵션·주문서/추가옵션으로 묶고, 각 가위 횟수에 3건 이상이 있을 때 추정합니다. 표본이 부족한 구간은 계산 대기로 남깁니다.'));
     calibration.append(e('p','최대 10회 장비는 8~10회·5회 미만, 최대 5회 장비는 4~5회·2회 이하를 구분해 남은 횟수가 적을수록 감가가 커지는 곡선을 맞춥니다. 0회는 실제 0회 비교 자료가 있어야 합니다. 감가율 자체를 고정값으로 지정하지 않습니다.'));
     for(const m of model.markets){
       const market=JSON.parse(m.market);calibration.append(e('h4',`${market[1]} · ${market[2]==='current-world'?'현재 월드':'전체 월드'} · 최대 ${m.maximum}회`));
       calibration.append(e('p',`판매 표본 ${m.sales.count}건 · 등록 표본 ${m.asks.count}건 · 기준 ${m.reference}회`));
       const table=e('table'),head=e('tr');for(const label of ['가위 잔여','기준 대비 감가','근거'])head.append(e('th',label));table.append(head);
       for(let r=m.maximum;r>=0;r--){const sold=m.sales.points.find(p=>p.remaining===r),ask=m.asks.points.find(p=>p.remaining===r),point=sold?.factor!=null?sold:ask;const source=sold?.factor!=null?'판매 기록':'등록가 참고',line=e('tr');line.append(e('td',`${r}회`),e('td',r===m.reference?'0% (기준)':point?.factor!=null?`${((1-point.factor)*100).toFixed(1)}%`:'계산 대기'),e('td',r===m.reference?'기준 횟수':point?.factor!=null?source+(point.interpolated?' · 구간 추정':''):'자료 부족 또는 편차 큼'));table.append(line);}
       calibration.append(table);
       const identity=x=>JSON.stringify([x.batch.collectionId||x.batch.collectedAt,x.batch.mode,x.batch.craftRoute,x.batch.page,x.row.row]);
       const anchor=last.records.find(x=>identity(x)===m.anchor?.id);
       if(anchor){const detail=e('details');detail.append(e('summary','옵션 차이 비교 기준 매물'),e('p','현재 목표 검색 매물에서 가장 많이 관측된 나머지 옵션 조합을 우선 기준으로 삼습니다. 해당 자료가 없으면 다른 유효한 수집 자료를 사용합니다. 같은 주요 옵션·가위 횟수에서 두 조합이 각각 3건 이상 관측되어야 차이를 적용합니다. 추옵 차이는 보정액에 반영하지 않습니다. 기준과 같은 조합은 보정액이 0입니다.'));detail.addEventListener('toggle',()=>{if(detail.open&&!detail.dataset.loaded){detail.dataset.loaded='true';detail.append(MapleDetailsUI.tooltip(anchor.row));}});calibration.append(detail);}
     }
     if(model.excluded.length){const list=e('ul');for(const x of model.excluded)list.append(e('li',`같은 조건의 중앙값 ${money(x.peerMedian)} 대비 ${(x.priceRatio*100).toFixed(1)}% · 비교 ${x.peerCount}건 · 저가 이상치`));calibration.append(e('p','같은 조건·가위 횟수의 다른 표본이 5건 이상이고, 중앙값의 절반 미만이며 가격 분산을 고려한 범위도 벗어난 저가를 제외합니다. 원본은 수집 결과에 보관하며, 판매 실수인지 확정한 것은 아닙니다.'),list);}
   }
   function automaticEvidence(item){
     const box=e('div'),m=item.marketEvidence;if(!m)return box;
     const s=m.scissors,o=m.options;
     box.append(e('p',s.factor>0?`가위 감가: ${((1-s.factor)*100).toFixed(1)}% · 기준 ${s.reference}회 · ${evidenceSource[s.source]}${s.count?' '+s.count+'건':''}`:s.reason));
     const manual=item.adjustment?.reviewed&&item.adjustment?.ratio==null;
     box.append(e('p',manual?`옵션 차이: 저장한 수동 보정 ${money(item.adjustment.mesos)} 적용`:o.ratio>0?`옵션 차이: ${evidenceSource[o.source]}${o.count?' '+o.count+'건':''} · ${money(item.adjustment?.mesos)}`:o.reason));
     if(m.excluded)box.append(e('p','저가 이상치로 평가와 시세 기준에서 제외했습니다.'));
     return box;
   }
   function resetAdjustment(parent,item){const key=item.batch.collectedAt+'|'+item.row.row;if(!profile.adjustments[key])return;const b=e('button','수동 보정 해제');b.type='button';b.onclick=async()=>{delete profile.adjustments[key];await persist();draw();};parent.append(b);}
   function draw(){
     if(searchError){last=null;results.replaceChildren();overview.replaceChildren();calibration.hidden=true;status.textContent='평가 대기 · '+searchError;return;}
     last=MapleValuation.assess(getPool(),target,profile);results.replaceChildren();overview.replaceChildren();status.textContent=`목표 ${target.star}성 · 잠재 쿨감 ${target.potential.cooldown}초 / INT ${target.potential.int}% · 에디 쿨감 ${target.additionalPotential.cooldown}초 / INT ${target.additionalPotential.int}% · 평가·제작 후보 ${last.rows.length}건. 스타포스·잠재·에디 각각의 P60 비용을 합산합니다. 합계가 전체 제작 성공률 60%를 뜻하지는 않습니다.`;
     drawCalibration();
     status.append(document.createTextNode(profile.allowCombinedInt?' 윗잠과 에디 INT 합산 허용 · 현재 옵션 유지 비용도 비교합니다.':' 윗잠과 에디 INT를 각각 평가합니다.'));
     for(const label of verdicts){const box=e('div');box.dataset.verdict=label;box.append(e('span',label),e('strong',last.rows.filter(r=>r.verdict===label).length+'건'));overview.append(box);}
     if(!last.rows.length&&source.value!=='price'){results.append(e('p','평가할 에테르넬 메이지햇 매물이 없습니다. 현재 매물과 과거 시세를 수집해 주세요.'));return;}
     status.append(document.createTextNode(` 제작용 검색에서 확인된 후보 ${last.rows.filter(r=>r.isCraftCandidate).length}건 (중복 포함 출처 보존).`));
     const candidates=source.value==='price'?last.records.filter(r=>r.batch.mode==='price'):last.rows.filter(r=>source.value==='all'||(source.value==='craft'?r.isCraftCandidate:r.batch.collectionRole!=='craft'));
     const selected=candidates.filter(r=>filter.value==='전체'||r.verdict===filter.value);
     const total=r=>r.purchasePrice==null||r.completionCost.cost==null?null:r.purchasePrice+r.completionCost.cost;
     const visible=sort.value==='verdict'?
       (source.value==='price'?selected.sort((a,b)=>(b.row.date||'').localeCompare(a.row.date||'')):MapleValuation.rankRecommendations(selected)):
       selected.sort((a,b)=>sort.value==='price'?(a.purchasePrice??Infinity)-(b.purchasePrice??Infinity):(total(a)??Infinity)-(total(b)??Infinity));
     const byRow=new Map(last.rows.map(r=>[r.row,r]));
     function renderRecord(item){const card=e('article');card.className='valuation-card';card.dataset.verdict=item.verdict||'판매 기록';const f=MapleValuation.features(item.row);
       if(item.batch.mode==='price'){card.append(e('h3','과거 판매 기록'),e('p',`판매일 ${item.row.date} · 목표까지 추가 제작비 ${money(item.completionCost.cost)} · 보정 금액 ${money(item.normalized)}`),adjustment(item));return card;}
       if(item.isCraftCandidate)card.append(e('p','제작용 검색: '+[...new Set(item.sources.filter(s=>s.role==='craft').map(s=>MapleCrafting.labels[s.route]||s.route))].join(' · ')));
       card.append(e('h3',`${item.row.name} · ${f.star}성`),e('strong','구매 목표 기준 · '+item.verdict),e('p',`잠재 쿨감 ${f.cooldown}초 / INT ${f.int}% · 에디 쿨감 ${f.additional.cooldown}초 / INT ${f.additional.int}% · 가위 ${f.scissors??'?'}회`));
       const ev=item.evidence,trend=ev.marketTrend;
       const delta=ratio=>ratio==null?'차이 미확인':((ratio-1)*100).toLocaleString('ko-KR',{signDisplay:'exceptZero',maximumFractionDigits:1})+'%';
       const fit=item.goalFit,keep=item.completionCost.combined;
       const method=(id,cost)=>({'combined-keep':'현재 상태 그대로 사용','combined-partial':'양쪽 잠재 유지 후 별·작만 강화','potential-transfer':'윗잠 전승'}[id]||
         (cost==null?'제작비 산출 보류':cost===0?'현재 상태 그대로 사용':'개별 목표로 직접 강화'));
       if(!keep)card.append(e('p',method(item.completionCost.selectedMethod,item.completionCost.cost)+' · 구매와 제작 합계 '+money(item.purchaseAndCraft)));
       if(keep){
         const line=e('div');line.className='route-choice';
         line.append(e('strong',method(item.completionCost.selectedMethod,item.completionCost.cost)),
           e('p',`현재 INT ${keep.top}% + ${keep.add}% = ${keep.sum}% · 합산 목표 ${keep.minimum}%`),
           e('p',[keep.topGap&&`윗잠 ${keep.topGap}%p 부족`,keep.addGap&&`에디 ${keep.addGap}%p 부족`].filter(Boolean).join(' · ')),
           e('p',keep.reason.join(' · ')));
         if(keep.referenceCost!=null&&item.purchasePrice!=null)
           line.append(e('p','합산 참고 총액 '+money(item.purchasePrice+keep.referenceCost)+' · 개별 목표 판정에는 사용하지 않습니다.'));
         if(item.paths){
           const {individual,combined}=item.paths;
           const selected=item.paths.selected;
           if(individual.total!=null&&combined.total!=null)
             line.append(e('strong',`합산 경로가 ${money(individual.total-combined.total)} 저렴${selected==='individual'?'하지만 개별 경로를 선택했습니다.':'합니다.'}`));
           for(const key of [selected,selected==='individual'?'combined':'individual']){
             const path=item.paths[key],label=(key===selected?'선택':'비교')+' · '+(key==='individual'?'개별':'합산');
             const detail=e('details');
             detail.append(e('summary',`${label} · ${money(path.total)} · ${path.verdict}`),
               e('p',`${method(path.method,path.cost)} · 관세 포함 ${money(item.purchasePrice)} + 제작 ${money(path.cost)}`),
               e('p',`별 ${money(path.star)} · 작 ${money(path.scroll)} · 윗잠 ${money(path.upper)} · 에디 ${money(path.additional)}${path.transfer?' · 전승 재료와 스크롤 '+money(path.transfer):''}`),
               e('p',`유사 매물 ${path.listings}종 · ${money(path.currentValue)} · 실거래 ${path.sales}종 · ${money(path.marketValue)}`),
               e('p',`동급 시세와 매물 기준 ${path.marketVerdict} · 구매 목표 기준 ${path.verdict}`),
               e('p',path.justification.join(' · ')));
             line.append(detail);
           }
         }
         card.append(line);
       }
       if(fit.aboveGoal||item.marketVerdict!==item.verdict){
         card.append(e('p',`동급 시세와 매물 기준 · ${item.marketVerdict}`));
         if(fit.aboveGoal){
           if(fit.median==null)card.append(e('p',`목표 근처 등록 ${fit.benchmarks.length}종 · 거래 ${fit.sales.count}종(${fit.sales.days}일). 등록 2종과 이틀 이상 거래 3종, 일관된 가격 근거가 필요해 추가 비용 판정을 보류했습니다.`));
           else{
             const peers=e('details');
             peers.append(e('summary',`목표 비교가 ${money(Math.round(fit.basis))} 대비 ${delta(item.purchaseAndCraft/fit.basis)}`),
               e('p',`등록 ${fit.benchmarks.length}종의 중앙값 ${money(Math.round(fit.median))} · ${fit.sales.days}일에 걸친 거래 ${fit.sales.count}종의 가중 중앙값 ${money(Math.round(fit.sales.median))}`),
               e('p','두 중앙값과 등록 2종·이틀 이상 거래 3종을 확보하는 금액 중 가장 높은 쪽이 비교가입니다. 30% 초과 시 최대 구매 고려, 50% 초과 시 비추천으로 제한합니다. 근거가 부족한 판정은 보류합니다.'),
               e('p','사양이 더 높은 장비에 추가로 지불하는 금액을 비교합니다. 가위가 더 적은 대안은 대상 가위 횟수에 맞춰 환산했습니다.'));
             for(const v of fit.benchmarks)peers.append(e('p',`${v.star}성 · 윗잠 ${v.top}% · 에디 ${v.add}% · 가위 ${v.scissors}회 · 관세 포함 ${money(v.price)} · 비교가 ${money(Math.round(v.comparable))}`));
             card.append(peers);
           }
         }
       }
       const compare=e('div');compare.className='valuation-paths';
       for(const [label,value,caption] of [
         ['이 매물 보정 총액',item.normalized,'관세·필요 제작비 반영'],
         ['유사 등록 '+ev.current.length+'종',ev.currentValue,ev.currentUsable?'중앙값 대비 '+delta(ev.currentRatio):'표본 부족'],
         ['최근 '+policy.recentDays+'일 거래 '+ev.recent.length+'종',ev.marketValue,ev.marketUsable?(trend.sameBand?'가중 시세 대비 ':'단순 중앙값 대비 ')+delta(ev.marketRatio):'시세 근거 부족']
       ]){const box=e('div');box.append(e('span',label),e('strong',value==null?'확인 대기':money(value)),e('span',caption));compare.append(box);}
       card.append(e('p',item.justification.join(' · ')),compare);
       function showSaleEvidence(band,warning=false){
         const panel=e('details'),list=e('div'),markup=policy.ceiling*100;
         panel.append(e('summary',warning?`고가 주의 · 유사 실거래 ${band.peers.length}종 보기`:`동등 이상 장비 실거래 ${band.peers.length}종 · ${band.triggered?'고가 기준 충족':'참고'}`),
           e('p',`관세 포함 완성 비용 ${money(item.purchaseAndCraft)} · 거래 가중 중앙값 ${money(Math.round(band.median))}`),
           e('p',warning?'주요 옵션이 비슷해도 잠재 등급이나 세부 옵션이 다를 수 있어 참고용으로 표시합니다.':`대상이 ${markup}% 넘게 비싼 거래는 ${band.days}일에 걸쳐 ${band.cheaper}종입니다. 가중 중앙값과 ${policy.minSaleDates}일 이상에 걸친 거래 ${policy.minSales}종을 모두 ${markup}% 넘게 초과해야 고가 근거가 됩니다.`),
           e('p',`실제 판매된 장비의 관세 포함 금액을 대상 가위 ${f.scissors}회에 맞췄습니다. 옵션 가격은 따로 보정하지 않았습니다.`),list);
         panel.addEventListener('toggle',()=>{
           if(!panel.open||panel.dataset.loaded)return;
           panel.dataset.loaded='true';
           const rows=band.peers.map(x=>({...x.record.row,_peer:x}));
           MapleResultsUI.render(list,{mode:'price',rows},{cardSummary:r=>{
             const x=r._peer;
             return `가위 보정 ${money(Math.round(x.adjusted))} · 비중 ${(100*x.weight).toFixed(1)}%${x.cheaper?' · 대상이 '+markup+'% 초과':''}`;
           }});
         });
         card.append(panel);
       }
       if(ev.priceWarning){
         const note=e('p');
         note.append(e('strong','고가 주의'),document.createTextNode(' · '+ev.priceWarning.reasons.join(' ')));
         card.append(note);
         if(ev.priceWarning.sales)showSaleEvidence(ev.priceWarning.sales,true);
       }
       const superior=ev.superiorSales;
       if(superior.peers.length)showSaleEvidence(superior);
       if(ev.alternativeChecks.length){
         const panel=e('details'),checks=ev.alternativeChecks;
         panel.append(e('summary',`완제품 대안 자체 시세 확인 · 후보 ${checks.length}건 중 서로 다른 ${ev.dominant.length}종 통과`));
         panel.append(e('p',`옵션 구성이 같은 매물은 한 번만 셉니다. 통과한 대안이 ${policy.minVetoListings}종 미만이거나 최저 비교가와의 차이가 ${policy.nearPremium*100}% 이내이면 대안만으로 비추천하지 않습니다.`));
         if(ev.bestComparable!==null)panel.append(e('p',`최저 비교가 ${money(Math.round(ev.bestComparable))} · 대상 완성 비용 ${delta(item.purchaseAndCraft/ev.bestComparable)}`));
         panel.append(e('p',`관세 포함 구매가로 대안 자체의 시세를 확인합니다. 대상과 가위 횟수를 맞춘 금액은 두 매물을 비교할 때만 사용합니다.`));
         const labels={fair:'시세 기준 통과',unknown:'시세 근거 부족',overpriced:'자체 시세 '+(1+policy.fit)*100+'% 초과',suspicious:'비정상 저가 의심'};
         for(const check of [...checks].sort((a,b)=>Number(b.status==='fair')-Number(a.status==='fair')||a.comparable-b.comparable)){
           const ref=check.record,info=e('details'),v=MapleValuation.features(ref.row);
           const quote=check.marketUsable?`시세 ${money(Math.round(check.marketValue))} (${delta(check.marketRatio)})`:'시세 미확인';
           info.append(e('summary',`${labels[check.status]} · ${v.star}성 가위 ${v.scissors}회 · 실구매 ${money(check.total)} · ${quote}`));
           info.addEventListener('toggle',()=>{
             if(!info.open||info.dataset.loaded)return;
             info.dataset.loaded='true';
             const evRef=byRow.get(ref.row).evidence;
             info.append(Price.render(ref.row,'buy',{compact:true}),e('p',`대상과 비교한 금액 ${money(Math.round(check.comparable))} · 대안의 최근 유사 거래 ${check.count}종`));
             if(check.status!=='fair')info.append(e('p','이 대안은 직접적인 비추천 근거에서 제외했습니다.'));
             else if(!ev.dominant.includes(ref))info.append(e('p','같은 옵션의 다른 매물이 있어 중복 집계하지 않았습니다.'));
             else if(ev.dominant.length<policy.minVetoListings)info.append(e('p','한 종류만 통과해 구매 시 주의할 대안으로 표시합니다. 구매 추천 상한을 낮출 수 있지만 이 대안만으로 비추천하지 않습니다.'));
             info.append(MapleDetailsUI.render(ref.row));
             if(evRef.recent.length){
               const sales=e('details'),list=e('div');
               sales.append(e('summary',`대안과 비슷한 실거래 ${evRef.recent.length}종 보기`),list);
               sales.addEventListener('toggle',()=>{
                 if(!sales.open||sales.dataset.loaded)return;
                 sales.dataset.loaded='true';
                 MapleResultsUI.render(list,{mode:'price',rows:[...evRef.recent].sort((a,b)=>b.row.date.localeCompare(a.row.date)).map(x=>x.row)});
               });
               info.append(sales);
             }
           });
           panel.append(info);
         }
         card.append(panel);
       }
       for(const kind of ['listing','craft','reference']){
         const a=ev.scissorsAlternatives[kind];
         if(!a)continue;
         const info=e('details'),ref=a.record;
         info.append(e('summary',`${a.dominates?'더 유리한':'참고'} ${a.craft?'제작 대안':'완제품'} · 가위 ${a.remaining}회 → ${a.reference}회 환산 ${money(Math.round(a.comparable))}`),
           e('p',`관세와 제작비를 포함한 대안 총액 ${money(a.total)} · 가위 보정 후 이 매물의 총액 ${money(a.targetTotal)} 대비 ${delta(a.comparable/a.targetTotal)}`));
         if(!a.dominates)info.append(e('p',`가격 차이가 ${policy.advantage*100}% 미만이라 이 대안만으로 추천에서 제외하지 않습니다.`));
         info.addEventListener('toggle',()=>{if(info.open&&!info.dataset.loaded){info.dataset.loaded='true';info.append(MapleDetailsUI.render(ref.row));}});
         card.append(info);
       }
       if(ev.recent.length){
         const panel=e('details');
         panel.append(e('summary',`장비별 시세 · 최근 ${policy.trendDays}일 ${trend.freshCount}종 · 이전 ${trend.olderCount}종`),
           e('p',`유사 거래 전체 ${trend.similarCount}종 중앙값 ${money(trend.previousMedian)} · 같은 급 ${trend.bandCount}종`));
         if(trend.sameBand)panel.append(e('p',`같은 급의 단순 중앙값 ${money(trend.plainMedian)} · 거래일 가중 중앙값 ${money(trend.weightedMedian)}`));
         if(!ev.marketUsable)panel.append(e('p','표본 수나 가격 편차가 기준을 충족하지 않아 판정 시세로 쓰지 않습니다.'));
         else if(!trend.sameBand)panel.append(e('p','같은 급의 거래가 부족해 시세 변화를 반영하지 않고 기존 유사 거래 중앙값을 사용합니다.'));
         else if(trend.change===null)panel.append(e('p',`기간별 비교 자료가 부족해 거래일 가중치만 반영했습니다. 비교 가능한 거래 ${trend.matchedCount}쌍 · 최근 ${trend.freshDates}일, 이전 ${trend.olderDates}일에 거래됨`));
         else panel.append(e('p',`비교 가능한 거래 ${trend.matchedCount}쌍 · 최근 시세 변화 ${delta(1+trend.change)} · 비교 가능한 이전 거래에만 ${delta(1+trend.shift)} 적용`));
         if(ev.marketUsable&&trend.sameBand)panel.append(e('p',`판정에 사용한 시세 ${money(trend.value)} · 유사 거래 전체 중앙값 대비 ${delta(trend.value/trend.previousMedian)}`));
         card.append(panel);
       }
       card.append(e('p',`목표까지 추가 제작비: ${money(item.completionCost.cost)} · 구매+제작: ${money(item.purchaseAndCraft)} · 가위/옵션 보정 후: ${money(item.normalized)}`));
       card.append(automaticEvidence(item));
       const part=item.completionCost.parts;if(part)card.append(e('p',`스타포스 P60 ${money(part.star)} · 잠재 P60 ${money(part.potential?.cost)} · 에디셔널 P60 ${money(part.additionalPotential?.cost)}`));
       if(part?.scrollPlan)card.append(e('p',`주문서 P60 ${money(part.scroll)} · ${part.scrollPlan.label}`));
       const transfer=item.completionCost;
       if(transfer.transferCandidates?.length||transfer.transferBlockers?.length){
         const view=e('details');view.className='transfer-routes';view.append(e('summary',`윗잠 전승 경로 · ${transfer.selectedMethod==='potential-transfer'?'선택됨':keep?.selected?'기존 윗잠 유지':'직접 강화 유지'}`));
         view.append(e('p',`직접 강화 추가 비용 ${money(transfer.directCost)} · 선택 경로 추가 비용 ${money(transfer.cost)}`));
         for(const candidate of transfer.transferCandidates||[]){const block=e('details');block.append(e('summary',`${candidate.selected?'선택 · ':''}전승 재료 ${candidate.donor?.row?.name||target.name} · 추가 비용 ${money(candidate.cost)}`));
           block.append(e('p',`받는 장비 구매 포함 총액 ${money(item.purchasePrice!==null&&candidate.cost!==null?item.purchasePrice+candidate.cost:null)}`),e('p',`재료 장비 총부담 ${money(candidate.donorCost)} + 스크롤 총부담 ${money(candidate.scrollCost)} + 받는 장비 레전드리 등급업 P60 ${money(candidate.receiverRankUp?.cost)}`));
           if(candidate.donor?.row)block.append(e('h4','소멸하는 전승 재료'),Price.render(candidate.donor.row,'buy',{compact:true}));
           if(profile.potentialTransfer.scrollQuote)block.append(e('h4','사용하는 스크롤 · 1장'),Price.render(profile.potentialTransfer.scrollQuote,'buy',{compact:true}));
           if(candidate.reasons?.length)block.append(e('p',candidate.reasons.join(' / ')));if(candidate.preparation?.length)block.append(e('p','사용 전 확인: '+candidate.preparation.join(' / ')));
           block.addEventListener('toggle',()=>{if(block.open&&!block.dataset.loaded){block.dataset.loaded='true';if(candidate.donor?.row)block.append(MapleDetailsUI.tooltip(candidate.donor.row));if(candidate.transferredRow)block.append(e('h4','전승 후 받는 장비'),e('p','옵션 표시는 전승 후 예상 상태입니다. 툴팁 원문은 전승 전 수집 기록입니다.'),MapleDetailsUI.tooltip(candidate.transferredRow));}});view.append(block);
         }
         if(transfer.transferBlockers?.length)view.append(e('p','전승 비교 보류: '+[...new Set(transfer.transferBlockers)].join(' / ')));card.append(view);
       }
       if(root.MapleScrollUI){const key=item.batch.collectedAt+'|'+item.row.row;card.append(MapleScrollUI.calculator(item.row,()=>scrollSettings.read(),profile.scrollPlans?.[key],async plan=>{if(JSON.stringify(profile.scrollSettings)!==JSON.stringify(plan.config))profile.scrollPlans={};profile.scrollSettings=plan.config;profile.scrollPlans||={};profile.scrollPlans[key]=plan;delete profile.scrollCompletionCosts?.[key];await persist();draw();},async()=>{delete profile.scrollPlans?.[key];await persist();draw();}));}
       const effectiveStar=target.star-(profile.starTolerance||0);card.append(e('p',f.star>=effectiveStar?`스타포스 ${f.star}성 → 목표 ${target.star}성: ${f.star>=target.star?'목표 충족':'허용 부족 범위'} · 추가 비용 0메소`:`스타포스 ${f.star}성 → ${target.star}성: P60 비용 적용`));
       for(const [label,actual,goal,cost]of [['윗잠',f,target.potential,part?.potential?.cost],['아랫잠',f.additional,target.additionalPotential,part?.additionalPotential?.cost]])if(cost>0)card.append(e('p',label==='윗잠'&&transfer.selectedMethod==='potential-transfer'?`윗잠: 전승을 위한 레전드리 등급업 P60 ${money(cost)} · 옵션 재설정 비용 중복 적용 없음`:`${label} 현재 쿨감 ${actual.cooldown}초 / INT ${actual.int}% → 목표 쿨감 ${goal.cooldown}초 / INT ${Math.max(0,goal.int-(profile.intTolerance||0))}%: 목표 조합 달성까지 P60 비용 ${money(cost)}`));
       if(item.completionCost.cost===null&&item.completionCost.knownCost!==null)card.append(e('p',`확인된 추가 비용 소계 ${money(item.completionCost.knownCost)} · 미확인 비용이 있어 총액과 최저 대안 선정은 보류합니다.`));
       const work=item.row.details?.scrollEnhancement;
       if(work&&(work.remaining>0||work.recoverable>0||!work.successful)&&!part?.scrollPlan){
         const key=item.batch.collectedAt+'|'+item.row.row,l=e('label','주문서 강화 완료 비용 (억 메소, 사용자 가정)'),n=e('input');n.type='number';n.min='0';n.step='any';n.value=profile.scrollCompletionCosts?.[key]==null?'':profile.scrollCompletionCosts[key]/1e8;l.append(n);const b=e('button','주문서 비용 반영');b.type='button';b.onclick=async()=>{if(n.value.trim()===''||!Number.isFinite(Number(n.value))||Number(n.value)<0)return;profile.scrollCompletionCosts||={};profile.scrollCompletionCosts[key]=Math.ceil(Number(n.value)*1e8);await persist();draw();};card.append(e('p',`주문서 강화 잔여 ${work.remaining}회 · 복구 가능 ${work.recoverable}회. 스타포스 계산 결과는 보존하며, 완료 비용 입력 후 총액에 반영합니다.`),l,b);
       }
       const audit=e('details');audit.append(e('summary',`제작용 대안 반영 내역 · 비용 비교 ${item.craftComparison.filter(x=>x.costIncluded).length}건 / 최종 판단 ${item.craftComparison.filter(x=>x.verdictIncluded).length}건`));
       for(const check of item.craftComparison){const ref=check.record;const box=e('details');box.append(e('summary',`${featuresLabel(ref)} · ${check.costIncluded?'비용 비교 반영':'비용 비교 보류'}`),Price.render(ref.row,ref.batch.mode,{compact:true}),e('p',`확인된 추가 제작비 ${money(ref.completionCost.knownCost)} · 구매+제작 총액 ${money(check.costIncluded?ref.purchasePrice+ref.completionCost.cost:null)}`),e('p',check.verdictIncluded?'최종 적합도 비교 반영':check.reasons.join(' / ')||'비용 참고용 · 판정 근거에서 제외'));box.addEventListener('toggle',()=>{if(box.open&&!box.dataset.loaded){box.dataset.loaded='true';box.append(MapleDetailsUI.render(ref.row));}});audit.append(box);}
       if(!item.craftComparison.length)audit.append(e('p','이 매물 자체를 제외한 제작용 후보가 없습니다. 제작용 수집 결과를 확인하세요.'));card.append(audit);
       const paths=e('div');paths.className='valuation-paths';
       for(const [label,value]of [['이 매물 구매 + 목표까지 제작',item.purchaseAndCraft],['다른 목표 충족 매물 구매',item.completedAlternative?.total],['다른 매물 구매 + 목표까지 제작',item.craftAlternative?.total]]){const box=e('div');box.append(e('span',label),e('strong',money(value)));paths.append(box);}card.append(paths,e('p','위 비용은 스타포스·잠재 목표 기준입니다. 주문서·추가옵션·가위 차이는 위 보정 비교에서 확인하세요.'));
       card.append(e('p',`참고 자료 · 90일 이내 판매 ${item.sales.length}건 보정 중앙값 ${money(item.median)} · 제작 포함 대안 최저 ${money(item.alternative?.normalized)}`));

       if(item.recommendedPriceLimit!==null)card.append(e('p',`현재 비교 조건에서 구매 적합 이상인 등록가 상한 ${money(item.recommendedPriceLimit)}`));
       const adjust=e('details');adjust.append(e('summary','옵션 차이 보정 직접 입력'));adjust.append(e('p','자동 추정 자료가 부족할 때 보정액을 직접 지정할 수 있습니다. 나쁜 옵션은 양수, 좋은 옵션은 음수입니다. 직접 입력한 값은 자동 보정보다 우선합니다.'));resetAdjustment(adjust,item);
       adjust.append(MapleDetailsUI.render(item.row));const key=item.batch.collectedAt+'|'+item.row.row,l=e('label','옵션 차이 보정액 (억 메소)'),n=e('input');n.type='number';n.step='any';n.value=profile.adjustments[key]?.mesos==null?'':profile.adjustments[key].mesos/1e8;l.append(n);adjust.append(l);const b=e('button','이 보정액 적용');b.type='button';b.onclick=async()=>{if(n.value.trim()===''||!Number.isFinite(Number(n.value)))return;profile.adjustments[key]={mesos:Number(n.value)*1e8,reviewed:true,source:'user-assumption'};await persist();draw();};adjust.append(b);card.append(adjust);
       for(const [label,value]of [['윗잠',part?.potential],['아랫잠',part?.additionalPotential]])if(value?.p60&&value.cost>0){const info=e('details');info.append(e('summary',label+' P60 계산 근거'),e('p',`비교에 사용하는 P60 ${money(value.cost)} · 평균 ${money(value.mean)}`));if(value.chance)info.append(e('p',`1회 목표 조합 확률 ${(value.chance*100).toFixed(6)}%${value.p60.rollTrials?' · P60 재설정 '+value.p60.rollTrials.toLocaleString('ko-KR')+'회':''}`));info.append(e('p',label==='윗잠'&&transfer.selectedMethod==='potential-transfer'?'전승 경로는 천장·누적 실패·미라클을 반영한 레전드리 등급업 비용 분포만 사용합니다. 전승 재료의 윗잠을 그대로 옮기므로 옵션 재설정 비용은 추가하지 않습니다.':'등급 상승이 필요하면 천장·누적 실패·미라클을 반영한 비용 분포와 옵션 재설정 비용 분포를 합쳐 P60을 계산합니다. 현재 모델은 레전드리까지 올린 뒤 목표 옵션을 뽑으며, 등급 상승 순간의 목표 옵션 획득은 반영하지 않습니다.'));card.append(info);}
       if(part?.starPlan){const plan=e('details');plan.append(e('summary','스타포스 P60 산출과 복구 전략'));const q=part.starPlan.p60;plan.append(e('p',`평균 ${money(part.starPlan.mean)} · P60 ${money(q.cost)} · ${q.samples.toLocaleString('ko-KR')}회 모의 강화`),e('p',`P60 추정의 약 95% 통계 구간: ${money(q.interval[0])} ~ ${money(q.interval[1])}. 자동 복구는 평균 비용을 최소화하는 전략을 사용하며 그 전략의 P60을 추정합니다.`));for(const [stage,r]of Object.entries(part.starPlan.policy))plan.append(e('p',`${stage}성 파괴 → ${r.to}성 복구 · ${r.method==='original'?'노작+메소':'노작 1개'} · ${money(r.cost)}`));if(part.starPlan.approximate)plan.append(e('p','원래 단계 복구 메소는 사용자 제공 반올림 표를 사용한 근삿값입니다.'));for(const warning of part.starPlan.warnings||[])plan.append(e('p',warning));card.append(plan);}
       const refs=e('details');refs.append(e('summary','판정에 사용한 매물과 전체 참고 자료'));const refTabs=e('div'),refView=e('div');refTabs.className='result-tools';

       const currentSet=new Set(ev.current);
       const used=new Set([...ev.current,...ev.recent,...ev.inferior,...ev.betterCraft]);
       if(ev.dominant.length>=policy.minVetoListings)for(const x of ev.dominant)used.add(x);
       if(superior.triggered)for(const x of superior.peers)used.add(x.record);
       function showRefs(kind){
         for(const button of refTabs.children)button.setAttribute('aria-pressed',String(button.dataset.kind===kind));
         const list=kind==='actual'?item.references.filter(x=>currentSet.has(x)):kind==='recent'?[...ev.recent].sort((a,b)=>b.row.date.localeCompare(a.row.date)):item.references.filter(r=>kind==='price'?r.batch.mode==='price':r.batch.mode==='buy'&&(kind==='craft'?r.isCraftCandidate:r.batch.collectionRole!=='craft'));
         const weights=kind==='recent'?new Map(ev.recent.map((x,i)=>[x,trend.prices[i]])):null;
         const summary=r=>{
           const weight=weights?.get(r._reference);
           if(weight&&ev.marketUsable)return `시세 비중 ${(100*weight.weight).toFixed(1)}% · ${weight.factor===1?'목표 보정':'시세 변화 반영 '+delta(weight.factor)} ${money(weight.value)}`;
           if(ev.dominant.length<policy.minVetoListings&&ev.dominant.includes(r._reference))return '단일 대안 · 목표 보정 '+money(r._reference.normalized);
           return (used.has(r._reference)&&!weight?'판정 근거 · ':'참고 · ')+'목표 보정 '+money(r._reference.normalized);
         };
         MapleResultsUI.render(refView,{mode:kind==='price'||kind==='recent'?'price':'buy',rows:list.map(r=>({...r.row,_reference:r}))},{cardSummary:summary,renderDetail:r=>adjustment(r._reference)});
       }
       for(const [kind,label]of [['actual','유사 등록 '+ev.current.length+'종'],['recent','최근 거래 '+ev.recent.length+'종'],['target','등록 전체'],['price','거래 전체'],['craft','제작용 매물']]){
         const b=e('button',label);b.type='button';b.dataset.kind=kind;b.onclick=()=>showRefs(kind);refTabs.append(b);
       }
       refs.append(refTabs,refView);
       refs.addEventListener('toggle',()=>{if(refs.open&&!refView.children.length)showRefs(ev.current.length?'actual':ev.recent.length?'recent':'target');});
       card.append(refs);return card;
     }
     function adjustment(ref){const box=e('div');box.append(e('p',`목표까지 제작비 ${money(ref.completionCost.cost)} · 보정 금액 ${money(ref.normalized)}`),e('p',ref.reasons.join(' / ')),automaticEvidence(ref));resetAdjustment(box,ref);const key=ref.batch.collectedAt+'|'+ref.row.row,l=e('label','옵션 차이 보정액 (억 메소)'),n=e('input');n.type='number';n.step='any';n.value=profile.adjustments[key]?.mesos==null?'':profile.adjustments[key].mesos/1e8;l.append(n);const b=e('button','이 비교 기록 보정 적용');b.type='button';b.onclick=async()=>{if(n.value.trim()===''||!Number.isFinite(Number(n.value)))return;profile.adjustments[key]={mesos:Number(n.value)*1e8,reviewed:true,source:'user-assumption'};await persist();draw();};box.append(l,b);return box;}
     MapleResultsUI.render(results,{mode:source.value==='price'?'price':'buy',rows:visible.map(item=>({...item.row,_assessment:item}))},{cardSummary:r=>`${r._assessment.verdict||'판매 기록'}${r._assessment.evidence?.priceWarning?' · 고가 주의':''} · 구매+제작 ${money(total(r._assessment))}`,renderDetail:r=>renderRecord(r._assessment)});
   }

   form.onsubmit=async event=>{event.preventDefault();try{read();await persist();draw();}catch(error){status.textContent=error.message;}};
   async function setBasePrice(base){
     if(base.name!==target.name)return false;
     if(!base.marketContext?.world||!['current-world','all-worlds'].includes(base.marketContext.scope)||!Number.isSafeInteger(base.priceMesos)||base.priceMesos<=0)throw Error('노작 가격 근거가 올바르지 않습니다.');
     const amount=P.total(base,'buy');profile.basePrice=base;profile.replacementCost=amount;controls.replacementCost.value=amount===null?'':amount/1e8;
     for(const state of Object.values(profile.starStates||{}))for(const t of state.transitions||[])if(t.kind==='destroy'&&t.costSource==='replacement')t.cost=profile.replacementCost;
     await persist();showBase();draw();return profile.replacementCost!==null;
   }
   async function setTransferScrollQuote(quote,error=null){profile.potentialTransfer.lastError=error;profile.potentialTransfer.scrollQuote=quote||null;await persist();showTransferQuote();draw();}
   function report(){
     if(!last)return {schemaVersion:2,target,profile,error:searchError};
     const key=x=>x?`${x.batch.collectionId||x.batch.collectedAt}|${x.batch.collectionRole||x.batch.mode}|${x.batch.craftRoute||''}|${x.batch.page}|${x.row.row}`:null;
     const compactCompletion=c=>({...c,transferredRow:undefined,transferCandidates:(c.transferCandidates||[]).map(t=>({...t,donor:{key:key(t.donor),name:t.donor?.row?.name,potential:t.donor?.row?.details?.potential},transferredRow:undefined}))});
     const compactBand=v=>({...v,peers:v.peers.map(a=>({...a,record:key(a.record)}))});
     const compactEvidence=ev=>Object.fromEntries(Object.entries(ev).map(([k,v])=>[k,
       k==='scissorsAlternatives'?Object.fromEntries(Object.entries(v).map(([kind,a])=>[kind,{...a,record:key(a.record)}])):
       k==='alternativeChecks'?v.map(a=>({...a,record:key(a.record)})):
       k==='superiorSales'?compactBand(v):
       k==='priceWarning'&&v?.sales?{...v,sales:compactBand(v.sales)}:
       Array.isArray(v)?v.map(key):v]));
     // Raw rows are already included in the export pool; references must not duplicate entire batches.
     return {schemaVersion:2,target,profile,tierPolicy:policy,marketCalibration:last.marketCalibration,records:last.records.map(x=>({key:key(x),collectedAt:x.batch.collectedAt,mode:x.batch.mode,route:x.batch.craftRoute,row:x.row.row,purchaseCost:x.purchaseCost,purchasePrice:x.purchasePrice,priceBasis:x.priceBasis,sources:x.sources,isCraftCandidate:x.isCraftCandidate,completionCost:compactCompletion(x.completionCost),normalized:x.normalized,marketEvidence:x.marketEvidence,adjustment:x.adjustment,reasons:x.reasons})),rows:last.rows.map(x=>({key:key(x),verdict:x.verdict,marketVerdict:x.marketVerdict,goalFit:x.goalFit,paths:x.paths,justification:x.justification,evidence:compactEvidence(x.evidence),reasons:x.reasons,purchaseAndCraft:x.purchaseAndCraft,median:x.median,recommendedPriceLimit:x.recommendedPriceLimit,completedAlternative:key(x.completedAlternative),craftAlternative:key(x.craftAlternative),sales:x.sales.map(key),alternatives:x.alternatives.map(key),references:x.references.map(key),craftComparison:x.craftComparison.map(c=>({key:key(c.record),costIncluded:c.costIncluded,verdictIncluded:c.verdictIncluded,reasons:c.reasons}))}))};
   }
   for(const key of ['star','cooldown','int','addiCooldown','addiInt'])controls[key].disabled=true;
   function setSearchFilters(filters){try{if(filters.keyword!=='에테르넬 메이지햇')throw Error('제작비와 구매 추천은 에테르넬 메이지햇 전용입니다. 다른 장비의 가격은 아래 거래 비교에서 확인하세요.');target=MapleCrafting.targetFromFilters(filters);searchError=null;for(const [key,value]of Object.entries({star:target.star,cooldown:target.potential.cooldown,int:target.potential.int,addiCooldown:target.additionalPotential.cooldown,addiInt:target.additionalPotential.int}))controls[key].value=value;draw();return true;}catch(error){searchError=error.message;draw();return false;}}
   function setSearchError(message){searchError=message;draw();}
   draw();return {refresh:draw,setBasePrice,setTransferScrollQuote,report,setSearchFilters,setSearchError,prepare:async()=>{if(searchError)throw Error(searchError);if(!form.reportValidity())throw Error('평가 목표와 강화 설정을 확인하세요.');read();await persist();return {target,profile};},settings:()=>({target,profile,targetRevision:2})};
 }
 root.MapleValuationUI={create};
})(globalThis);
