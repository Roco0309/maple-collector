(function(root){
 'use strict';
 const C=root.MapleCore||(typeof require==='function'?require('./core.js'):null);
 const M=()=>root.MapleMarketAdjustments||(typeof require==='function'?require('./market-adjustments.js'):null);
 const jobs=[...['STR','INT','DEX','LUK'].map(stat=>({id:'mark-'+stat.toLowerCase(),name:'루즈 컨트롤 머신 마크',stat,minimum:27,option:stat+' %증가'})),...['나이트','시프','메이지','아처','파이렛'].map((job,i)=>({id:'glove-'+i,name:`에테르넬 ${job}글러브`,stat:'크리티컬 데미지',minimum:16,option:'크리티컬 데미지 증가'}))].map(job=>({...job,label:`${job.name} · ${job.stat} ${job.minimum}% 이상`}));
 const filters=job=>C.validate({keyword:job.name,mode:'price',category:'방어구',options:{'잠재능력':{sum:true,rows:[{name:job.option,value:job.minimum}]}}});
 const marketEqual=(a,b)=>!!a?.world&&['current-world','all-worlds'].includes(a.scope)&&a.world===b?.world&&a.scope===b?.scope;
 function qualifies(row,job){
   if(row.name!==job.name||row.detailStatus!=='complete'||!row.details?.potential?.lines?.length)return false;
   const names=['STR','INT','DEX','LUK'].includes(job.stat)?[job.stat,'올스탯']:[job.stat];
   const value=row.details.potential.lines.filter(l=>names.includes(l.stat)&&l.unit==='%').reduce((n,l)=>n+(Number.isFinite(l.value)?l.value:0),0);
   return value>=job.minimum;
 }
 function createRun(ids,{id=crypto.randomUUID(),at=new Date().toISOString()}={}){
   if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!jobs.some(j=>j.id===id)))throw Error('수집할 학습 조건을 선택하세요.');
   return {schemaVersion:1,id,createdAt:at,updatedAt:at,status:'pending',pageSize:60,maxPages:10,marketContext:null,jobs:jobs.filter(j=>ids.includes(j.id)).map(j=>({...j,filters:filters(j),status:'pending',attempt:null,pages:0,count:0,totalReported:null}))};
 }
 async function collect({store,send,checkStop=()=>{},onProgress=()=>{},runId,jobIds,uuid=()=>crypto.randomUUID(),now=()=>new Date().toISOString()}){
   const run=runId?await store.get(runId):createRun(jobIds,{id:uuid(),at:now()});
   if(!run||run.schemaVersion!==1||run.pageSize!==60||run.maxPages!==10)throw Error('학습 수집 기록을 확인하지 못했습니다.');
   if(run.status==='complete')return run;
   const save=async page=>{run.updatedAt=now();await store.save(run,page);};
   run.status='running';run.error=null;await save();
   const quota=async()=>{checkStop();const q=(await send('status')).quota;if(!q||!Number.isInteger(q.used)||!Number.isInteger(q.limit)||q.used<0||q.limit<=0)throw Error('남은 검색 횟수를 확인하지 못해 학습 수집을 멈췄습니다.');if(q.used>=q.limit)throw Error('오늘 검색 횟수를 모두 사용했습니다. 완료한 조건은 보관했습니다.');checkStop();};
   let current;
   try{
     for(const job of run.jobs){
       if(job.status==='complete')continue;current=job;await quota();
       job.status='running';job.attempt=uuid();job.pages=0;job.count=0;job.totalReported=null;job.ending=null;await save();
       let last=null;
       for(let page=1;page<=Math.min(run.maxPages,last?Math.max(1,Math.ceil(last.totalReported/60)):1);page++){
         if(page>1)await quota();checkStop();onProgress(`${run.jobs.indexOf(job)+1}/${run.jobs.length} · ${job.label} · ${page}/10페이지`);
         const batch=await send(page===1?'salesHistory':'salesPage',{filters:job.filters,policy:'matching',exact:true,...(page>1?{page,totalReported:last.totalReported,marketContext:run.marketContext}:{})});
         if(batch.pageAvailable===false){if(!last||!marketEqual(run.marketContext,batch.marketContext))throw Error('학습 페이지 종료 시 월드 범위가 달라졌습니다.');job.ending='검색 결과 감소로 다음 페이지가 없어 종료';job.totalReported=batch.totalReported;await save();break;}
         if(batch.mode!=='price'||batch.page!==page||!Array.isArray(batch.rows)||batch.rows.length>60||batch.collectedCount!==batch.rows.length||!Number.isSafeInteger(batch.totalReported)||batch.totalReported<0||batch.rows.some(r=>r.name!==job.name))throw Error('학습 수집의 아이템·페이지·결과 건수가 요청과 다릅니다.');
         if(!marketEqual(batch.marketContext,batch.marketContext)||run.marketContext&&!marketEqual(run.marketContext,batch.marketContext))throw Error('학습 수집의 월드 범위가 변경되었거나 미확인입니다.');
         if(JSON.stringify(C.validate(batch.requestedFilters))!==JSON.stringify(job.filters))throw Error('학습 수집의 검색 조건이 요청과 다릅니다.');
         run.marketContext||=batch.marketContext;batch.collectionId=job.attempt;batch.collectionRole='research';batch.researchRunId=run.id;batch.researchJobId=job.id;
         const previous={pages:job.pages,count:job.count,totalReported:job.totalReported};
         job.pages=page;job.count+=batch.rows.length;job.totalReported=batch.totalReported;
         try{await save({key:[run.id,job.id,job.attempt,page].join('|'),runId:run.id,jobId:job.id,attempt:job.attempt,batch});}catch(error){Object.assign(job,previous);throw error;}last=batch;
         checkStop();if(page>=Math.ceil(batch.totalReported/60))break;
       }
       job.status='complete';job.ending||=job.totalReported>job.pages*60?'최대 10페이지 도달':'검색 결과 마지막 페이지';await save();
     }
     run.status='complete';await save();return run;
   }catch(error){run.status='paused';run.error=error.message;if(current&&current.status==='running')current.status='paused';await save();throw error;}
 }
 function analyze(run,pages,{now=Date.now()}={}){
   return run.jobs.map(job=>{
     const batches=pages.filter(p=>p.jobId===job.id&&p.attempt===job.attempt).map(p=>p.batch),all=batches.flatMap(batch=>batch.rows.map(row=>({row,batch}))),qualified=all.filter(x=>qualifies(x.row,job));
     const target={name:job.name,star:0,potential:{cooldown:0,int:0},additionalPotential:{cooldown:0,int:0}},model=M().build(qualified,target,{now}).summary();
     const buckets={};for(const x of qualified){const s=x.row.details.scissors;if(s&&[5,10].includes(s.maximum)&&Number.isInteger(s.remaining)&&s.remaining>=0&&s.remaining<=s.maximum){const key=`${s.remaining}/${s.maximum}`;buckets[key]=(buckets[key]||0)+1;}}
     return {jobId:job.id,label:job.label,status:job.status,pages:batches.length,rawCount:all.length,qualifiedCount:qualified.length,unverifiedCount:all.length-qualified.length,scissorsRawCounts:buckets,model};
   });
 }
 function openStore(){
   let opening;
   const db=()=>opening||=(new Promise((resolve,reject)=>{const request=indexedDB.open('maple-market-research',1);request.onupgradeneeded=()=>{const d=request.result;d.createObjectStore('runs',{keyPath:'id'});d.createObjectStore('pages',{keyPath:'key'}).createIndex('runId','runId');};request.onsuccess=()=>{request.result.onversionchange=()=>request.result.close();resolve(request.result);};request.onerror=()=>reject(request.error);request.onblocked=()=>reject(Error('학습 저장소가 다른 수집기 탭에서 열려 있습니다. 다른 탭을 닫아 주세요.'));}));
   async function read(store,method,arg,index){const d=await db();return new Promise((resolve,reject)=>{const tx=d.transaction(store,'readonly'),source=index?tx.objectStore(store).index(index):tx.objectStore(store),request=source[method](arg);request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});}
   return {list:()=>read('runs','getAll'),get:id=>read('runs','get',id),pages:id=>read('pages','getAll',id,'runId'),save:async(run,page)=>{const d=await db();return new Promise((resolve,reject)=>{const tx=d.transaction(['runs','pages'],'readwrite');tx.objectStore('runs').put(run);if(page)tx.objectStore('pages').put(page);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error||Error('학습 자료 저장 실패'));tx.onabort=()=>reject(tx.error||Error('학습 자료 저장을 완료하지 못했습니다.'));});}};
 }
 root.MapleMarketResearch={jobs,filters,qualifies,createRun,collect,analyze,openStore};if(typeof module!=='undefined')module.exports=root.MapleMarketResearch;
})(globalThis);
