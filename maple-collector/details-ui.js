(function(root){
  'use strict';
  const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
  function table(headings,rows) {
    const wrap=el('div',null,'detail-table-wrap'),t=el('table'),head=el('thead'),tr=el('tr');
    for(const name of headings)tr.append(el('th',name));head.append(tr);t.append(head);const body=el('tbody');
    for(const row of rows){const line=el('tr');for(const cell of row)line.append(el('td',cell==null?'—':String(cell)));body.append(line);}t.append(body);wrap.append(t);return wrap;
  }
  function render(row) {
    const box=el('details',null,'item-details'),summary=el('summary',row.detailStatus==='complete'?'상세 옵션 보기':row.detailStatus==='partial'?'상세 옵션 · 확인 필요':'상세 수집 실패');box.append(summary);
    const d=row.details;
    if(!d){box.append(el('p',row.detailError||'이전 버전 결과입니다. 열린 결과 수집으로 상세 옵션을 가져오세요.','detail-warning'));return box;}
    const heading=el('div',null,'detail-heading');heading.append(el('strong',d.displayName),el('span',d.starforce==null?'스타포스 미확인':`${d.starforce}성 / 최대 ${d.maxStarforce??'—'}성`));box.append(heading);
    box.append(el('p',[d.category?.join(' / '),d.job,d.requiredLevelText,d.setEffect].filter(Boolean).join(' · '),'detail-meta'));
    if(d.tradeRestrictions?.length)box.append(el('p',d.tradeRestrictions.join(' · '),'detail-meta'));
    if(d.scissors)box.append(el('p',`가위 잔여 ${d.scissors.remaining} / ${d.scissors.maximum}회`,'detail-meta'));
    const label=el('p','흰색: 기본 · 노란색: 스타포스 · 파란색: 주문서 · 녹색: 추가옵션','detail-legend');box.append(label);
    box.append(table(['능력치','합계','기본','스타포스','주문서','추가옵션'],d.stats.map(s=>[s.name,s.total+(s.unit==='%'?'%':''),s.base,s.starforce,s.scroll,s.additional])));
    box.append(el('p','— 표시는 툴팁에서 구성값을 따로 표시하지 않은 경우입니다.','hint'));
    for(const [label,potential]of [['잠재능력',d.potential],['에디셔널 잠재능력',d.additionalPotential]]){
      box.append(el('h3',`${label} · ${potential?.grade??'미확인'}`));const list=el('ul');for(const line of potential?.lines||[])list.append(el('li',line.text));box.append(list);
    }
    if(d.scrollEnhancement){const s=d.scrollEnhancement;box.append(el('p',`주문서 강화 ${s.successful}회 · 잔여 ${s.remaining}회 · 복구 가능 ${s.recoverable}회`));}
    if(d.additionalOptionTiers?.length){box.append(el('h3','추가옵션 상세'));box.append(table(['단계','옵션'],d.additionalOptionTiers.map(x=>[x.tier,x.text])));}
    if(d.warnings?.length)for(const warning of d.warnings)box.append(el('p',warning,'detail-warning'));
    const raw=el('details',null,'detail-raw');raw.append(el('summary','툴팁 원문'),el('pre',d.rawText));box.append(raw);return box;
  }
  function tooltip(row){
    const d=row.details,box=el('article',null,'auction-tooltip');
    if(!d){box.append(el('h3',row.name),el('p',row.detailError||'상세 옵션이 없습니다. 다시 수집해 주세요.','detail-warning'));return box;}
    const stars=el('div',null,'tooltip-stars');
    if(Number.isInteger(d.starforce)){
      const count=Math.min(30,Math.max(d.starforce,d.maxStarforce||0));
      for(let start=0;start<count;start+=5){
        const group=el('span',null,'star-group');
        for(let i=start;i<Math.min(start+5,count);i++){const star=el('span','★',i<d.starforce?'lit':'');star.setAttribute('aria-hidden','true');group.append(star);}
        stars.append(group);
      }
      stars.setAttribute('aria-label',`스타포스 ${d.starforce}성`);
    }else stars.textContent='스타포스 미확인';
    box.append(stars,el('h3',d.displayName||row.name,'tooltip-name'));
    for(const line of d.tradeRestrictions||[])box.append(el('p',line,'tooltip-trade'));
    if(d.scissors)box.append(el('p',`가위 사용 잔여 횟수: ${d.scissors.remaining??'—'} / ${d.scissors.maximum??'—'}`,'tooltip-trade'));
    const meta=el('div',null,'tooltip-meta');meta.append(el('span',d.category?.join(' · ')||'장비'),el('strong',[d.job,d.requiredLevelText].filter(Boolean).join(' · ')));box.append(meta);
    if(d.setEffect)box.append(el('p',d.setEffect,'tooltip-set'));
    if(d.combatPowerChangeText)box.append(el('p',`수집 당시 전투력 증감 ${d.combatPowerChangeText}`,'tooltip-power'));
    const stats=el('div',null,'tooltip-stats');
    for(const stat of d.stats||[]){
      const line=el('div',null,'tooltip-stat'),unit=stat.unit==='%'?'%':'';
      line.append(el('span',stat.name,'stat-name'),el('strong',stat.total==null?'—':`${stat.total>=0?'+':''}${stat.total}${unit}`));
      if(stat.breakdownDisplayed){
        const parts=el('span',null,'stat-parts');parts.append(' (');
        for(const [key,label] of [['base','기본'],['starforce','스타포스'],['scroll','주문서'],['additional','추가옵션']]){
          const value=stat[key];if(value===0&&key!=='base')continue;
          const part=el('span',value==null?' ?':`${key!=='base'&&value>=0?'+':''}${value}${unit}`,'stat-'+key);part.title=label;parts.append(part);
        }parts.append(')');line.append(parts);
      }stats.append(line);
    }box.append(stats);
    const legend=el('p',null,'tooltip-legend');for(const [key,label]of [['base','기본'],['starforce','스타포스'],['scroll','주문서'],['additional','추가옵션']])legend.append(el('span',label,'stat-'+key));box.append(legend);
    if(d.scrollEnhancement){const x=d.scrollEnhancement;box.append(el('p',`주문서 강화 ${x.successful??'—'}회 (잔여 ${x.remaining??'—'}회, 복구 ${x.recoverable??'—'}회)`));}
    if(root.MapleScroll){const a=MapleScroll.analyze(row),section=el('section',null,'tooltip-scroll');section.append(el('h4','주문서 작 분석'),el('p',a.label));box.append(section);}
    for(const [label,p] of [['잠재능력',d.potential],['에디셔널 잠재능력',d.additionalPotential]]){
      const section=el('section',null,'tooltip-potential');const grade=p?.grade||'미확인';section.dataset.grade=grade;section.append(el('h4',`${label} · ${grade}`));
      for(const line of p?.lines||[])section.append(el('p','▪ '+line.text));
      if(!p?.lines?.length)section.append(el('p',grade==='없음'?'잠재능력 없음':'옵션 정보 없음'));
      box.append(section);
    }
    if(row.detailStatus!=='complete')box.append(el('p','일부 상세 정보를 확인하지 못했습니다.','detail-warning'));
    for(const warning of d.warnings||[])box.append(el('p',warning,'detail-warning'));
    const original=render(row);original.querySelector('summary').textContent='구성값 표 · 추가옵션 단계 · 원문';box.append(original);return box;
  }
  root.MapleDetailsUI={render,tooltip};
})(globalThis);
