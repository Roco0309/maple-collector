(function(root){
 'use strict';
 const e=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
 async function create(container,{start,isBusy,download}){
   const R=MapleMarketResearch,store=R.openStore(),selection=e('fieldset'),checks=[];
   container.append(e('h2','학습용 과거 판매 기록'),e('p','지정한 9개 조건을 60개씩 최대 10페이지까지 순서대로 수집합니다. 잠재능력은 합산 최솟값이며 스타포스·에디셔널·가위 횟수는 제한하지 않습니다. 월드 범위는 경매장 설정을 따릅니다.'));
   for(const job of R.jobs){const label=e('label',job.label),input=e('input');input.type='checkbox';input.checked=true;input.value=job.id;label.prepend(input);selection.append(label);checks.push(input);}container.append(selection);
   const controls=e('div'),begin=e('button','선택한 조건 수집 시작'),resume=e('button','선택한 기록 이어 수집'),exportButton=e('button','학습 자료 JSON 내려받기');controls.className='result-tools';for(const b of [begin,resume,exportButton])b.type='button';begin.className='primary';controls.append(begin,resume,exportButton);
   const label=e('label','저장한 학습 기록'),runs=e('select');runs.setAttribute('aria-label','저장한 학습 기록');label.append(runs);
   const status=e('p'),summary=e('div'),viewer=e('div');status.setAttribute('role','status');status.className='research-status';
   container.append(e('p','기존 수집 결과와 별도 보관합니다. 중단한 조건은 다음 실행에서 1페이지부터 다시 검색하며 완료한 조건은 건너뜁니다. 이 브라우저의 확장 데이터를 지우면 보관 자료도 지워지므로 JSON을 내려받아 두세요.'),label,controls,status,summary,viewer);
   let current=null,storedPages=[],analysis=[],loading=false;
   const states={pending:'대기',running:'수집 중',paused:'중단 · 재개 가능',complete:'완료'};
   function busy(){selection.disabled=begin.disabled=resume.disabled=runs.disabled=isBusy()||loading;resume.disabled||=!current||current.status==='complete';exportButton.disabled=!current||loading||isBusy();}
   function draw(){
     summary.replaceChildren();viewer.replaceChildren();busy();
     if(!current){status.textContent='아직 학습용으로 수집한 기록이 없습니다.';return;}
     status.textContent=`${states[current.status]||current.status} · ${current.jobs.filter(j=>j.status==='complete').length}/${current.jobs.length}조건 · 현재 시도 ${analysis.reduce((n,j)=>n+j.rawCount,0)}건${current.error?' · '+current.error:''}`;
     const table=e('table'),h=e('tr');for(const t of ['검색 조건','상태','페이지 / 원본','상세 조건 확인','감가 추정'])h.append(e('th',t));table.append(h);
     for(const j of analysis){const job=current.jobs.find(x=>x.id===j.jobId),row=e('tr');row.append(e('td',j.label),e('td',states[j.status]),e('td',`${j.pages} / ${j.rawCount}건`),e('td',`${j.qualifiedCount}건 · 미확인 ${j.unverifiedCount}건`),e('td',j.model.markets.some(m=>m.sales.status==='fitted'&&m.sales.points.some(p=>p.remaining!==m.reference&&p.factor!=null))?'비교 가능한 구간 있음':'자료 부족 또는 편차 큼'));table.append(row);if(job.ending)row.lastChild.append(e('small',' · '+job.ending));}summary.append(table);
     const choose=e('select');choose.setAttribute('aria-label','학습 수집 조건별 결과');for(const j of analysis){const o=e('option',j.label);o.value=j.jobId;choose.append(o);}const panel=e('div');summary.append(choose,panel);
     function show(){panel.replaceChildren();viewer.replaceChildren();const a=analysis.find(x=>x.jobId===choose.value);if(!a)return;const job=current.jobs.find(x=>x.id===a.jobId);
       panel.append(e('p',`중복을 제외하고 계산 가능한 표본 ${a.model.eligibleCount}건 · 저가 제외 ${a.model.excluded.length}건. 같은 옵션에서 가위 횟수만 다른 자료를 비교합니다. 표본이 부족한 구간은 수치를 만들지 않습니다.`));
       for(const m of a.model.markets){const title=e('h3',`최대 가위 ${m.maximum}회 · 판매 비교 표본 ${m.sales.count}건`),t=e('table'),head=e('tr');for(const text of ['잔여 가위','확인된 원본 건수','기준 대비 감가'])head.append(e('th',text));t.append(head);for(let r=m.maximum;r>=0;r--){const p=m.sales.points.find(p=>p.remaining===r),tr=e('tr');tr.append(e('td',`${r}/${m.maximum}회`),e('td',String(a.scissorsRawCounts[`${r}/${m.maximum}`]||0)),e('td',r===m.reference?'기준':p?.factor!=null?`${((1-p.factor)*100).toFixed(1)}%${p.interpolated?' · 구간 추정':''}`:'계산 대기'));t.append(tr);}panel.append(title,t);}
       const rows=storedPages.filter(p=>p.jobId===job.id&&p.attempt===job.attempt).sort((a,b)=>a.batch.page-b.batch.page).flatMap(p=>p.batch.rows);
       MapleResultsUI.render(viewer,{mode:'price',rows},{cardSummary:row=>R.qualifies(row,job)?'검색 조건 상세 확인':'상세 조건 미확인 · 학습 계산 제외'});
     }choose.onchange=show;show();
   }
   async function refresh(preferred){if(loading)return;loading=true;busy();try{const list=(await store.list()).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));const selected=preferred||runs.value||list[0]?.id;runs.replaceChildren();for(const run of list){const o=e('option',`${new Date(run.createdAt).toLocaleString('ko-KR')} · ${states[run.status]} · ${run.jobs.length}조건`);o.value=run.id;runs.append(o);}runs.value=list.some(r=>r.id===selected)?selected:list[0]?.id||'';current=list.find(r=>r.id===runs.value)||null;storedPages=current?await store.pages(current.id):[];analysis=current?R.analyze(current,storedPages):[];loading=false;draw();}catch(error){loading=false;status.textContent='학습 저장소 확인 실패: '+error.message;busy();}}
   runs.onchange=()=>refresh();begin.onclick=()=>{if(isBusy())return;const jobIds=checks.filter(x=>x.checked).map(x=>x.value);if(!jobIds.length){status.textContent='수집할 조건을 선택하세요.';return;}start({jobIds});};resume.onclick=()=>{if(!isBusy()&&current)start({runId:current.id});};
   exportButton.onclick=async()=>{try{const run=await store.get(runs.value),pages=await store.pages(runs.value);download({schemaVersion:1,type:'maple-market-research',exportedAt:new Date().toISOString(),run,pages,analysis:R.analyze(run,pages)},`maple-research-${run.id}.json`);}catch(error){status.textContent='내보내기 실패: '+error.message;}};
   await refresh();return {busy,refresh,collect:async(request,transport)=>{let result;try{result=await R.collect({store,...request,...transport});return result;}finally{await refresh(result?.id||request.runId||(await store.list()).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))[0]?.id);}}};
 }
 root.MapleMarketResearchUI={create};
})(globalThis);
