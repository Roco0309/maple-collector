(function(root){
  'use strict';
  const e=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
  const money=n=>MapleCore.formatMesos(Math.ceil(n))+' 메소';
  function settings(parent,saved={},armor=false){
    const box=e('details'),grid=e('div'),c={...MapleScroll.defaults,...saved,...MapleScroll.fixedBonuses},controls={};grid.className='grid two';
    if(saved?.traceCount===undefined)c.traceCount=MapleScroll.trace250[c.rate];
    box.append(e('summary','주문서 작 분석 · 제작 비용 설정'),e('p','250제 에테르넬 메이지햇과 상의·하의·망토·신발을 지원합니다. 마법사는 INT와 마력, 전사·궁수·도적은 각각 STR·DEX·LUK와 공격력을 사용합니다. 해적은 선택한 주스탯과 공격력을 사용합니다.'));
    const rate=e('select');rate.setAttribute('aria-label','목표 주흔작');for(const n of [100,70,30,15]){const o=e('option',n+'% 주스탯 작');o.value=n;rate.append(o);}rate.value=c.rate;const label=e('label','목표 주흔작');label.append(rate);grid.append(label);controls.rate=rate;
    for(const [key,label]of [['tracePrice','주문의 흔적 1개 가격 (메소)'],['traceCount','평시 1회 주흔 소모량 (개)'],['cleanSlatePrice','순백의 주문서 10% 단가 (메소, 선택)'],['innocencePrice','이노센트 주문서 50% 단가 (메소, 선택)']]){
      const l=e('label',label),n=e('input');n.type='number';n.min=key==='tracePrice'?'0':'1';n.step=key==='traceCount'?'1':'any';n.value=c[key]??'';n.placeholder='직접 입력';n.setAttribute('aria-label',label);l.append(n);grid.append(l);controls[key]=n;
    }
    rate.onchange=()=>{controls.traceCount.value=MapleScroll.trace250[rate.value];};
    for(const [key,label]of [['half','주흔 소모량 반값']]){const l=e('label',label),n=e('input');n.type='checkbox';n.checked=c[key];n.setAttribute('aria-label',label);l.prepend(n);grid.append(l);controls[key]=n;}
    box.append(grid);
    if(armor)box.append(e('p','주흔 단가를 입력한 뒤 아래 계산 버튼을 누르면 미완성 작의 비용도 반영됩니다. 목표와 같은 주흔작이나 공·마 +6 놀긍 첫작은 이어서 완성하고, 맞지 않는 작은 초기화 비용을 포함합니다.'));
    box.append(e('p','손재주 100레벨 (+10%p), 길드 강화의 달인 (+4%p), 강화의 장인 (실패 시 4% 횟수 보존), 주흔 피버타임으로 계산합니다. 15% 주흔의 실효 성공률은 39%입니다. 순백·이노센트의 성공률에는 이 보너스를 더하지 않습니다.'));
    box.append(e('p','순백 100%는 주흔 2만 개, 이노센트 100%는 1만 2천 개, 아크 이노센트 100%는 2만 4천 개를 사용합니다. 주흔 반값은 이 소모량에도 적용합니다. 주흔 단가는 직접 입력합니다.'));
    box.append(e('p','선택 단가를 입력하면 복구·초기화에 성공할 때까지의 평균 비용을 비교해 더 저렴한 방법을 씁니다. 구매한 주문서의 실패 비용도 포함합니다. 1성 이상은 아크 이노센트로 별을 보존합니다.'));
    box.append(e('p','평시 주흔 소모량은 참고값이며 직접 수정할 수 있습니다. 놀긍 60%는 50만, 100%는 3억, 리턴은 매 시도 4억 메소입니다. 놀긍에는 손재주·피버·주흔 반값을 적용하지 않습니다.'));
    const links=e('p');for(const [key,label]of [['guide','공식 강화 가이드'],['update','메소·리턴 비용'],['chaos','놀긍 수치 확률'],['trace','주흔 수치 참고표']]){const a=e('a',label);a.href=MapleScroll.sources[key];a.target='_blank';a.rel='noreferrer';links.append(a,' · ');}box.append(links);parent.append(box);
    return {read(){const out={...MapleScroll.fixedBonuses};for(const [key,n]of Object.entries(controls)){if(['cleanSlatePrice','innocencePrice'].includes(key)&&!n.value.trim())continue;out[key]=n.type==='checkbox'?n.checked:n.value.trim()===''?null:Number(n.value);}return out;}};
  }
  function calculator(row,getConfig,selected,onApply,onClear,main){
    const box=e('details');box.className='scroll-calculator';box.append(e('summary','주문서 제작 비용 비교'));
    const a=MapleScroll.analyze(row,{main});box.append(e('p',a.label),e('p','주흔은 순백으로 완성하는 경로와, 잔여 횟수를 모두 쓴 뒤 성공 횟수가 적으면 초기화하는 경로를 비교합니다. 초기화 기준은 평균 비용이 가장 낮은 값을 찾고 각 경로의 P60도 표시합니다.'));
    if(selected){box.append(e('p','반영 중: '+selected.label+' · '+money(selected.cost)));const clear=e('button','주문서 제작 계획 해제');clear.type='button';clear.onclick=onClear;box.append(clear);}
    const run=e('button','이 매물의 주문서 비용 계산');run.type='button';const output=e('div');output.setAttribute('role','status');box.append(e('p','완작 비용은 실제 지불된 제작비나 매물 프리미엄과 다릅니다. 좋은 작의 가치 보정은 거래 비교에서 별도로 검토합니다.'),run,output);
    run.onclick=async()=>{
      run.disabled=true;output.replaceChildren(e('p','주문서 제작 경로 계산 중…'));await new Promise(r=>setTimeout(r,0));
      try{
        const config=getConfig();
        const {offers,notes,config:c,restore,reset}=MapleScroll.plansFor(row,config,{main,manual:true});
        output.replaceChildren(e('p',`${a.main} 주흔 실효 성공률 ${MapleScroll.display(c.p*100)}% · 1회 ${money(c.rollCost)}`),
          e('p',`복구는 ${restore.name} · 성공당 평균 ${money(restore.meanPerSuccess)}`),
          e('p',`초기화는 ${reset.name} · 성공당 평균 ${money(reset.meanPerSuccess)}`));
        for(const note of notes)output.append(e('p',note));
        for(const offer of offers){
          const item=e('section');item.className='scroll-offer';item.append(e('h4',offer.label),e('p',`평균 ${money(offer.mean)} · P60 ${money(offer.cost)}`));
          if(offer.evidence.expectedReturnUses!==undefined&&offer.evidence.returnMode)item.append(e('p',`평균 놀긍·리턴 사용 각각 ${offer.evidence.expectedReturnUses.toFixed(2)}회 · 실패해도 리턴 소모`));
          for(const note of offer.notes)item.append(e('p',note));
          item.append(e('p',`${offer.evidence.p60.samples.toLocaleString('ko-KR')}회 모의 제작 · P60 약 95% 통계 구간 ${money(offer.evidence.p60.interval[0])} ~ ${money(offer.evidence.p60.interval[1])}`));
          const apply=e('button','이 경로를 제작비에 반영');apply.type='button';apply.onclick=()=>{if(JSON.stringify(config)!==JSON.stringify(getConfig())){output.prepend(e('p','설정이 바뀌었습니다. 주문서 비용을 다시 계산해 주세요.'));return;}onApply({...offer,calculatedAt:new Date().toISOString()});};item.append(apply);output.append(item);
        }
        output.append(e('p','각 경로는 별도 제작 시나리오입니다. 주스탯 6/2·6/3 이상을 선별하는 리턴, 새로 놀긍 첫작을 뽑는 비용과 황금망치 추가 비용은 계산하지 않습니다.'));
      }catch(error){output.replaceChildren(e('p',error.message));}finally{run.disabled=false;}
    };
    return box;
  }
  root.MapleScrollUI={settings,calculator};
})(globalThis);
