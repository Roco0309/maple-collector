(function(root) {
  'use strict';
  const norm=value=>String(value??'').replace(/\s+/g,' ').trim();
  const all=(selector,scope)=>Array.from(scope.querySelectorAll(selector));
  function amount(text) {
    const m=norm(text).replace(/,/g,'').replace(/−/g,'-').match(/^([+-]?\d+(?:\.\d+)?)(%|초)?$/);
    return m?{value:Number(m[1]),unit:m[2]||'flat'}:null;
  }
  function optionLine(text) {
    const raw=norm(text),m=raw.replace(/−/g,'-').match(/^(.*?)\s*([+-]\d+(?:\.\d+)?)(%|초)?$/);
    return {text:raw,stat:m?norm(m[1]):null,value:m?Number(m[2]):null,unit:m?(m[3]||'flat'):null};
  }
  function rawLines(panel) {
    const lines=[];
    function visit(node) {if(node.nodeType===3){const text=norm(node.textContent);if(text)lines.push(text);}else if(node.nodeType===1&&!['svg','script','style'].includes(node.tagName.toLowerCase()))for(const child of node.childNodes)visit(child);}
    visit(panel);return lines;
  }
  function panelFor(tooltip,name) {
    // The tooltip contains sibling panels, including an equipped item with the same name.
    const panels=Array.from(tooltip.firstElementChild?.children||[]).filter(e=>
      all('img[alt]',e).some(img=>img.getAttribute('alt')===name)&&
      !e.textContent.includes('현재 장착중인 장비')&&e.textContent.includes('잠재능력'));
    if(panels.length!==1)throw new Error('매물 툴팁을 착용 장비와 명확히 구분하지 못했습니다.');
    return panels[0];
  }
  const sourceClasses={
    'text-pc-item-tooltip-option-yellow-orange':'starforce',
    'text-pc-item-tooltip-option-purple-soft':'scroll',
    'text-pc-item-tooltip-option-green-mint':'additional'
  };
  function transferEvidence(rawText) {
    const text=norm(rawText),restrictionCodes=[],matchedTexts=[];
    for(const [code,pattern] of [
      ['potential-extraction-blocked',/(?<!에디셔널)(?<!에디셔널 )잠재능력\s*추출\s*불가/],
      ['equipment-trace',/장비의\s*흔적/],
      ['memento-engraved',/메멘토\s*각인/],
      ['binding-mark',/귀속의\s*표식/],
      ['expires-on-logout',/로그아웃\s*시\s*(?:사라|소멸)/],
      ['green-pc-locked',/(?:그린\s*PC.{0,20}잠금|잠금.{0,20}그린\s*PC)/i],
      ['enhancement-blocked',/(?:강화\s*불가|강화할\s*수\s*없|강화를\s*할\s*수\s*없)/],
      ['scissors-unusable',/가위.{0,16}(?:사용\s*불가|사용할\s*수\s*없)/]
    ]){
      // Additional-option enhancement restrictions do not prohibit upper
      // potential transfer (for example, rings without flame enhancement).
      const searchable=code==='enhancement-blocked'?text.replace(/추가\s*옵션\s*(?:강화\s*불가|강화할\s*수\s*없|강화를\s*할\s*수\s*없)/g,''):text;
      const match=searchable.match(pattern);if(match){restrictionCodes.push(code);matchedTexts.push(match[0]);}
    }
    // Absence of a tooltip warning is not proof that extraction is available.
    // Only a verified auction extraction filter can establish that separately.
    return {schemaVersion:1,extractionAllowed:restrictionCodes.includes('potential-extraction-blocked')?false:null,restrictionCodes,evidence:{method:'auction-tooltip-text-v1',matchedTexts}};
  }
  function parse(tooltip,name) {
    const panel=panelFor(tooltip,name),lines=rawLines(panel),rawText=lines.join('\n'),text=norm(panel.textContent),warnings=[];
    const title=all('div',panel).find(e=>e.children.length===0&&norm(e.textContent).startsWith(name));
    if(!title)throw new Error('아이템 제목을 확인하지 못했습니다.');
    const displayName=norm(title.textContent);
    const starIcons=all('svg',panel).filter(e=>e.classList.contains('text-pc-item-tooltip-option-yellow')||e.classList.contains('text-white/20'));
    const lit=starIcons.filter(e=>e.classList.contains('text-pc-item-tooltip-option-yellow')).length;
    const starText=text.match(/스타포스\s*:\s*(\d+성|없음)\s*\(최대\s*(\d+)성\)/);
    if(starText)starText[1]=starText[1]==='없음'?'0':starText[1].replace('성','');
    if(starText&&starIcons.length&&Number(starText[1])!==lit)warnings.push('스타포스 별 아이콘과 문자 수치가 일치하지 않습니다.');
    const starforce=starText?Number(starText[1]):starIcons.length?lit:null;
    if(starforce===null)warnings.push('스타포스 표시를 확인하지 못했습니다.');
    const stats=[];
    for(const label of all('div.shrink-0',panel)) {
      const valueBox=label.nextElementSibling;
      if(!valueBox||!valueBox.matches('div')||!valueBox.firstElementChild)continue;
      const total=amount(valueBox.firstElementChild.textContent);
      if(!total||valueBox.firstElementChild.tagName!=='SPAN')continue;
      // Exclude tier badges and metadata; stat labels are plain text siblings of numeric spans.
      if(label.children.length||/^\d+$/.test(norm(label.textContent)))continue;
      const tuple=Array.from(valueBox.children).find(e=>norm(e.textContent).startsWith('('));
      const parts={base:null,starforce:null,scroll:null,additional:null},segments=[],unknown=[];
      if(tuple) {
        parts.base=0;parts.starforce=0;parts.scroll=0;parts.additional=0;
        let baseSeen=false;
        for(const piece of Array.from(tuple.children)) {
          const original=norm(piece.textContent);
          if(original===')')continue;
          const numeric=amount(original.replace(/^\(/,''));
          let source=original.startsWith('(')?'base':Object.entries(sourceClasses).find(([cls])=>piece.classList.contains(cls))?.[1]||'unknown';
          const segment={text:original,source,value:numeric?.value??null,unit:numeric?.unit??null,colorClass:piece.getAttribute('class')||null};
          segments.push(segment);
          if(source==='base')baseSeen=true;
          if(!numeric||numeric.unit!==total.unit||source==='unknown')unknown.push(segment);
          else parts[source]+=numeric.value;
        }
        if(!baseSeen)unknown.push({text:'기본값 누락',source:'unknown'});
      }
      const sum=tuple&&!unknown.length?Object.values(parts).reduce((a,b)=>a+b,0):null;
      const sumMatches=sum===null?null:Math.abs(sum-total.value)<0.000001;
      if(unknown.length||sumMatches===false)warnings.push(`${norm(label.textContent)} 구성값을 확인해야 합니다.`);
      stats.push({name:norm(label.textContent),total:total.value,unit:total.unit,...parts,breakdownDisplayed:!!tuple,sumMatches,segments,unknownComponents:unknown,raw:norm(label.parentElement.textContent)});
    }
    if(!stats.length)warnings.push('능력치 행을 읽지 못했습니다.');
    function potential(label) {
      const heading=all('span,p',panel).find(e=>e.children.length===0&&new RegExp('^'+label+'\\s*:').test(norm(e.textContent)));
      if(!heading){warnings.push(`${label} 표시를 읽지 못했습니다.`);return {grade:null,lines:[]};}
      const grade=norm(heading.textContent).split(':').slice(1).join(':').trim();
      if(grade==='없음')return {grade,lines:[]};
      const group=heading.parentElement.parentElement;
      const rows=Array.from(group.children).filter(e=>e!==heading.parentElement);
      const options=rows.map(e=>{
        const option=norm(e.querySelector('span')?.textContent||e.textContent);
        return {...optionLine(option),markerColor:e.querySelector('div[style]')?.style.backgroundColor||null};
      }).filter(x=>x.text);
      if(!options.length)warnings.push(`${label} 옵션 줄을 읽지 못했습니다.`);
      return {grade,lines:options};
    }
    const potentialValue=potential('잠재능력'),additionalPotential=potential('에디셔널 잠재능력');
    const scissors=text.match(/가위 사용 잔여 횟수\s*:\s*(\d+)\s*\/\s*(\d+)/);
    const scroll=text.match(/주문서 강화\s*(\d+회|없음)\s*\(잔여\s*(\d+)회,\s*복구 가능\s*(\d+)회\)/);
    const jobLabel=all('div',panel).find(e=>e.children.length===0&&norm(e.textContent)==='착용 직업');
    const levelLabel=all('div',panel).find(e=>e.children.length===0&&norm(e.textContent)==='요구 레벨');
    const setLabel=all('div',panel).find(e=>norm(e.textContent)==='세트효과'&&(!e.children.length||Array.from(e.children).every(x=>x.tagName.toLowerCase()==='svg')));
    const setRow=setLabel?.parentElement.parentElement;
    const setName=setRow?norm(setRow.textContent).replace(/^세트효과/,'').trim():null;
    const tiers=[];
    const additionalHeading=all('span',panel).find(e=>norm(e.textContent)==='추가옵션');
    if(additionalHeading) {
      const grid=additionalHeading.parentElement.nextElementSibling;
      if(grid)for(const row of Array.from(grid.children)) {
        const tier=norm(row.firstElementChild?.textContent),value=norm(row.lastElementChild?.textContent);
        if(/^\d+$/.test(tier)&&value)tiers.push({tier:Number(tier),...optionLine(value)});
        else warnings.push('추가옵션 단계 행을 해석하지 못했습니다.');
      }
    }
    const trade=all('.text-pc-item-tooltip-option-orange',panel).map(e=>norm(e.textContent)).filter(x=>!x.includes('가위 사용 잔여 횟수'));
    const powerLabel=all('span',panel).find(e=>norm(e.textContent)==='전투력 증가량');
    return {name,displayName,upgradeCount:Number(displayName.match(/\(\+(\d+)\)$/)?.[1]||0),starforce,maxStarforce:starText?Number(starText[2]):starIcons.length||null,
      category:all('.text-pc-item-tooltip-option-gray-label',panel).map(e=>norm(e.textContent)),job:norm(jobLabel?.nextElementSibling?.textContent)||null,requiredLevelText:norm(levelLabel?.nextElementSibling?.textContent)||null,setEffect:setName,
      tradeRestrictions:trade,scissors:scissors?{remaining:Number(scissors[1]),maximum:Number(scissors[2])}:null,combatPowerChangeText:norm(powerLabel?.nextElementSibling?.textContent)||null,
      stats,potential:potentialValue,additionalPotential,scrollEnhancement:scroll?{successful:scroll[1]==='없음'?0:Number(scroll[1].replace('회','')),remaining:Number(scroll[2]),recoverable:Number(scroll[3])}:null,
      additionalOptionTiers:tiers,expanded:!!starText||!!additionalHeading,rawText,warnings,potentialTransfer:transferEvidence(rawText)};
  }
  root.MapleDetails={parse,panelFor,amount,optionLine,transferEvidence};
  if(typeof module!=='undefined')module.exports=root.MapleDetails;
})(globalThis);
