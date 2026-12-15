(function(root){
  const Price=root.MaplePurchasePriceUI;
  const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
  function render(target,data,options={}){
    target.replaceChildren();if(!data.rows.length){target.append(el('p','조건에 맞는 결과가 없습니다.','empty'));return;}
    let page=0,selected=0;const size=12;
    const shell=el('div',null,'auction-browser'),left=el('div',null,'auction-list-area'),list=el('div',null,'auction-list'),nav=el('div',null,'auction-pagination'),detail=el('div',null,'auction-detail');
    detail.setAttribute('aria-label','선택한 매물 상세');left.append(list,nav);shell.append(left,detail);target.append(shell);
    function select(index){const scroll=list.scrollTop;selected=index;draw();list.scrollTop=scroll;list.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});}
    function draw(){
      list.replaceChildren();nav.replaceChildren();detail.replaceChildren();
      const start=page*size;
      data.rows.slice(start,start+size).forEach((row,i)=>{
        const index=start+i,d=row.details,button=el('button',null,'auction-card');button.type='button';button.setAttribute('aria-pressed',String(selected===index));
        const top=el('div',null,'card-top');top.append(el('strong',row.name),el('span',d?.starforce==null?'★ 미확인':`★ ${d.starforce}`,'card-stars'));button.append(top);
        const badges=el('div',null,'card-badges');for(const [prefix,p]of [['잠재',d?.potential],['에디',d?.additionalPotential]]){const badge=el('span',`${prefix} ${p?.grade||'미확인'}`);badge.dataset.grade=p?.grade||'';badges.append(badge);}button.append(badges);
        const lines=d?.potential?.lines?.map(x=>x.text).join(' · ');button.append(el('span',lines||'상세 옵션을 선택해 확인하세요.','card-options'));
        if(root.MapleScroll)button.append(el('span',MapleScroll.analyze(row).label,'card-options'));
        button.append(Price.render(row,data.mode,{compact:true}),el('span',data.mode==='price'?`판매일 ${row.date||'미확인'}`:`남은 시간 ${row.remainingTime||'미확인'}`,'card-time'));
        if(options.cardSummary)button.append(el('span',options.cardSummary(row),'card-options'));
        button.addEventListener('click',()=>select(index));list.append(button);
      });
      const prev=el('button','← 이전'),next=el('button','다음 →');prev.type=next.type='button';prev.disabled=page===0;next.disabled=(page+1)*size>=data.rows.length;
      prev.onclick=()=>{page--;selected=page*size;draw();};next.onclick=()=>{page++;selected=page*size;draw();};
      nav.append(prev,el('span',`${page+1} / ${Math.ceil(data.rows.length/size)} · 총 ${data.rows.length}건`),next);
      const row=data.rows[selected],price=Price.render(row,data.mode,{footnote:true});price.classList.add('selected-price');detail.append(price,MapleDetailsUI.tooltip(row));
      if(options.renderDetail)detail.append(options.renderDetail(row));
    }draw();
  }
  root.MapleResultsUI={render};
})(globalThis);
