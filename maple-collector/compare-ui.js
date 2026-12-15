(function(root){
  const Price=root.MaplePurchasePriceUI;
  const e=(tag,text)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;return x;};
  const money=n=>n==null?'—':MapleCore.formatMesos(n)+' 메소';
  function render(target,buy,price){
    target.replaceChildren();
    for(const [label,data] of [['현재 매물',buy],['판매 기록',price]])target.append(e('p',data?`${label}: ${data.rows.length}건 / 검색 결과 ${data.totalReported}건 · ${data.page}페이지 · ${new Date(data.collectedAt).toLocaleString('ko-KR')}`:`${label}: 아직 수집하지 않았습니다.`));
    if(buy?.comparisonMerged)target.append(e('p',`일반 검색 + 제작용 검색 합계 ${buy.rows.length}건 · 제작용 검색에서 확인된 매물 ${buy.craftCount}건 (중복은 한 건으로 표시). 추가 제작비를 반영한 비교는 위의 03 종합 비교에서 확인하세요.`));
    const result=MapleCompare.compare(buy,price);
    for(const warning of result.warnings){const p=e('p',warning);p.className='detail-warning';target.append(p);}
    if(!result.rows.length)return;
    target.append(Price.footnote());
    target.append(e('p',`현재 저장된 페이지끼리 비교합니다. 날짜/가격 제외 ${result.excluded}건 · 중복 가능 기록 제외 ${result.duplicates}건. 동일 날짜·가격·옵션은 보수적으로 한 건으로 계산합니다.`));
    if(result.lowOutliers?.length)target.append(e('p',`저가 이상치 ${result.lowOutliers.length}건을 비교 계산에서 제외했습니다. 같은 옵션·가위 횟수의 충분한 표본으로 판단하며, 수집 원본은 유지합니다.`));
    for(const item of result.rows){
      const box=e('article');box.className='item-details';
      box.append(e('h3',`${item.row.name} · ${item.row.details?.starforce??'?'}성`),Price.render(item.row,'buy'),e('strong',item.verdict));
      if(item.row.comparisonSources?.some(s=>s.role==='craft'))box.append(e('p','제작용 검색에서 확인된 매물'));
      box.append(e('p',`비교 가능한 거래 ${item.count}건 · 구매자 총부담 환산 중앙값 ${money(item.median)}`));
      if(item.discount!==null)box.append(e('p',`총부담 거래 범위 ${money(item.min)} ~ ${money(item.max)} · 현재 총부담은 중앙값보다 ${Math.abs(item.discount).toFixed(1)}% ${item.discount>=0?'낮음':'높음'}`));
      const details=e('details');details.append(e('summary','비교 근거와 옵션 차이'));
      for(const row of item.comparables){const ref=e('div');ref.className='purchase-price-reference';ref.append(e('p',`${row.date} · 비교 기준 충족`),Price.render(row,'price',{compact:true}),MapleDetailsUI.render(row));details.append(ref);}
      for(const reference of item.otherReferences){const ref=e('div');ref.className='purchase-price-reference';ref.append(e('p',`${reference.row.date} · 계산에서 제외: ${reference.differences.join(', ')}`),Price.render(reference.row,'price',{compact:true}),MapleDetailsUI.render(reference.row));details.append(ref);}
      if(!item.comparables.length&&!item.otherReferences.length)details.append(e('p','같은 이름의 최근 90일 판매 기록이 없습니다.'));
      box.append(details);target.append(box);
    }
  }
  root.MapleCompareUI={render};
})(globalThis);
