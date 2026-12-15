(function(root){
  'use strict';
  const finite=n=>typeof n==='number'&&Number.isFinite(n);
  const integer=n=>Number.isSafeInteger(n)&&n>=0;
  const sources={
    guide:'https://maplestory.nexon.com/Guide/N23GameInformation/Articles/374',
    update:'https://maplestory.nexon.com/News/Update/813',
    chaos:'https://maplestory.nexon.com/Guide/OtherProbability/game/gameOrderSheet',
    trace:'https://namu.moe/w/주문의%20흔적'
  };
  // Reference values for ordinary 120+ armor, not gloves, accessories or weapons.
  // Identification is a match to final numbers, never proof of the scroll history.
  const armor={100:{stat:3,hp:30,defense:3},70:{stat:4,hp:70,defense:5},30:{stat:7,hp:120,defense:10},15:{stat:10,hp:170,defense:15}};
  const trace250={100:850,70:1100,30:1325,15:1560};
  const chaosDistribution=[[0,.183827],[1,.330081],[2,.238669],[3,.138661],[4,.049438],[6,.059324]];
  const fixedBonuses=Object.freeze({diligence:10,guild:4,protection:4,fever:true});
  const defaults={rate:15,tracePrice:null,traceCount:trace250[15],...fixedBonuses,half:false};
  // Item cards also load this module without the potential-cost tables.
  const armorName=/^에테르넬 (메이지|나이트|아처|시프|파이렛)(슈즈|팬츠|케이프|코트)$/;
  const slots={슈즈:'신발',팬츠:'하의',케이프:'망토',코트:'상의'};
  const mainStats={메이지:'INT',나이트:'STR',아처:'DEX',시프:'LUK'};
  function equipmentLevel(d){
    const m=d?.requiredLevelText?.match(/^Lv\.\s*(\d+)(?:\s*\(\s*(\d+)\s*[−-]\s*(\d+)\s*\))?$/);
    if(!m||m[2]&&Number(m[2])-Number(m[3])!==Number(m[1]))return null;
    return Number(m[2]||m[1]);
  }
  function armorProfile(row,main){
    const d=row?.details;
    if(equipmentLevel(d)!==250||d.name&&d.name!==row.name)return null;
    const m=armorName.exec(row.name);
    if(!m&&row.name!=='에테르넬 메이지햇')return null;
    const slot=m?slots[m[2]]:'모자';
    const stat=m?mainStats[m[1]]||(['STR','DEX'].includes(main)?main:null):'INT';
    if(!stat||main!=null&&main!==stat)return null;
    if(d.category?.length&&(!d.category.includes('방어구')||!d.category.includes(slot)))return null;
    return {main:stat,power:stat==='INT'?'마력':'공격력',slot};
  }
  // Base-only tooltip rows have no component tuple. Compare the displayed
  // total with observed bases in the six-customs and top10 organized.json
  // snapshots. A missing/failed breakdown on an upgraded stat stays unknown.
  function baseOnly(row,stat){
    if(stat.breakdownDisplayed!==false||stat.scroll!==null||!finite(stat.total)||stat.unit!=='flat'||stat.sumMatches===false||stat.unknownComponents?.length)return false;
    const m=armorName.exec(row.name);
    if(!m||equipmentLevel(row.details)!==250)return false;
    const [,job,part]=m;
    if(part==='케이프')return stat.total===({STR:50,DEX:50,INT:50,LUK:50,'공격력':9,'마력':9,'방어력':600})[stat.name];
    if(part==='팬츠'&&!['시프','나이트','파이렛'].includes(job)||part==='코트'&&job!=='파이렛')return false;
    const shoe=part==='슈즈',value=shoe?55:50;
    const stats=job==='시프'?{DEX:value,LUK:value}:job==='메이지'?{INT:value,LUK:value}:{STR:value,DEX:value};
    return stat.total===({...stats,'방어력':325,[job==='메이지'?'마력':'공격력']:shoe?12:6,...(shoe?{'이동속도':10,'점프력':7}:{})})[stat.name];
  }
  function chaosRemainder(values,expected,count=1){
    const gains={},ordinary=new Set(['STR','DEX','INT','LUK','공격력','마력','방어력','이동속도','점프력']);
    // With rolls in {0,1,2,3,4,6}, every sum from 0 through 6n is
    // attainable except 6n-1. HP and MP use units of ten.
    for(const name of new Set([...Object.keys(values),...Object.keys(expected)])){
      const value=(values[name]??0)-(expected[name]??0);gains[name]=value;
      if(value===0)continue;
      const scale=['최대 HP','최대 MP'].includes(name)?10:ordinary.has(name)?1:null;
      if(scale===null||!integer(value/scale)||value/scale>6*count||value/scale===6*count-1)return null;
    }
    const powers=['공격력','마력'].filter(name=>gains[name]===6*count);
    return powers.length?{gains,powers}:null;
  }
  function state(row){
    const d=row?.details,s=d?.scrollEnhancement;
    if(!s||!['successful','remaining','recoverable'].every(k=>integer(s[k])))throw Error('주문서 성공·잔여·복구 횟수를 확인해야 합니다.');
    const n=s.successful+s.remaining+s.recoverable;
    if(n<1||n>30)throw Error('현재 확인된 주문서 횟수는 1~30회 범위여야 합니다.');
    if(integer(d.upgradeCount)&&d.upgradeCount!==s.successful)throw Error('아이템 이름과 주문서 성공 횟수가 다릅니다.');
    return {n,s:s.successful,r:s.remaining,f:s.recoverable};
  }
  function analyze(row,{main,power}={}){
    const profile=armorProfile(row,main);
    main??=profile?.main??(row?.name?.startsWith('에테르넬 파이렛')?null:'INT');
    power??=profile?.power??(main==='INT'?'마력':'공격력');
    const d=row?.details,out={main,power,label:'주문서 상태 미확인',candidates:[],averagePower:null,averageMain:null,notes:[],sources};
    try{Object.assign(out,state(row));}catch(e){out.notes.push(e.message);return out;}
    out.full=out.r===0&&out.f===0;
    out.label=out.full?'전체 횟수 성공 · 작 종류 미확인':out.r===0?'횟수 소진 · 복구 가능':'주문서 강화 진행 중';
    const stats=d.stats||[],values={};let reliable=row.detailStatus==='complete'&&stats.length>0;
    for(const x of stats){
      if(x.unit!=='flat'){
        if(x.scroll!=null&&x.scroll!==0||x.sumMatches===false||x.unknownComponents?.length)reliable=false;
        continue;
      }
      if(Object.hasOwn(values,x.name)){reliable=false;continue;}
      if(baseOnly(row,x)){values[x.name]=0;continue;}
      if(!finite(x.scroll)||x.sumMatches===false||x.unknownComponents?.length){reliable=false;continue;}
      values[x.name]=x.scroll;
    }
    out.gains=values;out.reliable=reliable;
    if(out.s>0){if(finite(values[power]))out.averagePower=values[power]/out.s;if(finite(values[main]))out.averageMain=values[main]/out.s;}
    if(!out.s){out.label=out.f?'성공한 작 없음 · 실패 횟수 복구 필요':'주문서 강화 전';return out;}
    if(!reliable){out.notes.push('구성값이 없는 능력치를 0으로 가정하지 않습니다. 작 종류 추정을 보류합니다.');return out;}
    const level=equipmentLevel(d);
    const category=d.category||[];
    const chaosEligible=category.includes('방어구')&&!stats.some(x=>x.unit!=='flat'&&x.scroll!==null&&x.scroll!==0);
    if(chaosEligible&&out.s===1){const c=chaosRemainder(values,{});if(c)out.candidates.push({kind:'chaos-first',chaosCount:1,chaosGains:c.gains,powers:c.powers,confidence:'inferred'});}
    if(level>=120&&level<=250&&category.includes('방어구')&&category.some(x=>['모자','상의','하의','한벌옷','신발','망토','어깨장식','방패'].includes(x))){
      for(const [rate,ref]of Object.entries(armor))for(const stat of ['STR','DEX','INT','LUK']){
        const expected={[stat]:ref.stat*out.s,'최대 HP':ref.hp*out.s,'방어력':ref.defense*out.s};
        // The fourth successful trace grants one attack OR magic point.
        for(const bonus of out.s>=4?['공격력','마력']:[null]){
          const target={...expected};if(bonus)target[bonus]=1;
          if([...new Set([...Object.keys(values),...Object.keys(target)])].every(k=>(values[k]||0)===(target[k]||0)))out.candidates.push({kind:'trace',rate:Number(rate),stat,bonus,confidence:'inferred'});
        }
      }
      if(chaosEligible&&out.s>1){
        const traceCount=out.s-1;
        for(const [rate,ref]of Object.entries(armor))for(const stat of ['STR','DEX','INT','LUK']){
          const expected={[stat]:ref.stat*traceCount,'최대 HP':ref.hp*traceCount,'방어력':ref.defense*traceCount};
          // Require at least four trace successes for the known +1 bonus;
          // the three-trace boundary is left unresolved rather than guessed.
          if(traceCount===3)continue;
          for(const bonus of traceCount>=4?['공격력','마력']:[null]){
            const target={...expected};if(bonus)target[bonus]=1;
            const c=chaosRemainder(values,target);
            if(c)out.candidates.push({kind:'chaos-first-trace',rate:Number(rate),stat,bonus,traceCount,chaosCount:1,chaosGains:c.gains,powers:c.powers,confidence:'inferred'});
          }
        }
      }
    }
    if(chaosEligible&&out.s>1&&out.full){
      const c=chaosRemainder(values,{},out.s);
      if(c)out.candidates.push({kind:'chaos',chaosCount:out.s,chaosGains:c.gains,powers:c.powers,confidence:'inferred'});
    }
    if(out.candidates.length===1){
      const c=out.candidates[0];
      out.wrongStat=!!main&&!!(c.stat&&c.stat!==main||c.bonus&&c.bonus!==power||c.powers&&!c.powers.includes(power));
      if(c.kind==='trace')out.label=`주흔 ${c.rate}% ${out.full?'완작':'작'} 추정 · ${c.stat}`;
      else if(c.kind==='chaos')out.label=`놀긍 ${c.powers.join('/')} +6 완작 추정 · ${out.s}회`;
      else {
        out.label=c.kind==='chaos-first-trace'?`놀긍 첫작 + ${c.rate}% ${out.full?'완작':'작 · 미완성'} 추정 · ${c.stat}`:`놀긍 첫작 추정 · ${c.powers.join('/')} +6${out.full?' · 전체 횟수 성공':' · 미완성'}`;
        out.notes.push(`놀긍 1회 ${c.powers.join('/')} +6${c.traceCount?` + 주흔 ${c.rate}% ${c.traceCount}회`:''} 조합과 수치가 일치합니다.${c.bonus?' 주흔 공/마 +1 보너스를 분리해 계산했습니다.':''}`);
        out.notes.push('‘첫작’은 추정 조합의 표기입니다. 실제 강화 순서와 리턴 사용 여부는 수집 정보만으로 확인할 수 없습니다.');
      }
      if(out.wrongStat)out.label+=` · ${main}/${power} 불일치`;
    }
    else if(out.averagePower!==null&&out.averageMain!==null)out.label=`${display(out.averagePower)}/${display(out.averageMain)}작 수치 · ${out.full?'전체 횟수 성공':'미완성'} · 종류 미확인`;
    out.notes.push('평균은 툴팁의 주문서 증가분 ÷ 성공 횟수입니다. 혼합작·리턴 사용 이력은 최종 수치만으로 확정할 수 없습니다.');
    if(out.candidates.some(x=>x.kind==='trace'))out.notes.push('주흔 참고표와 표시된 구성값이 일치합니다. 같은 수치의 혼합작 가능성이 있어 추정으로 표시합니다.');
    if(out.full)out.notes.push('현재 표시된 횟수를 모두 성공했습니다. 황금망치 등으로 추가 가능한 횟수까지 확인한 것은 아닙니다.');
    return out;
  }
  function display(n){return Number(n.toFixed(2)).toString();}
  function settings(input={}){
    const c={...defaults,...input};
    if(![15,30,70,100].includes(c.rate))throw Error('지원하는 주흔 확률을 선택하세요.');
    if(input.traceCount===undefined)c.traceCount=trace250[c.rate];
    for(const [key,max]of [['diligence',10],['guild',4],['protection',4]])if(!finite(c[key])||c[key]<0||c[key]>max)throw Error('손재주·길드 보너스 범위를 확인하세요.');
    // Fixed user policy also supersedes old saved zero-bonus settings.
    Object.assign(c,fixedBonuses);
    if(!finite(c.tracePrice)||c.tracePrice<0)throw Error('주문의 흔적 1개 가격을 입력하세요.');
    if(!integer(c.traceCount)||c.traceCount<1)throw Error('장비와 주문서에 맞는 평시 1회 주흔 소모량을 입력하세요.');
    for(const key of ['cleanSlatePrice','innocencePrice'])if(c[key]!=null&&(!finite(c[key])||c[key]<=0||!integer(Math.ceil(c[key]))))throw Error('순백·이노센트의 구매 단가를 확인하거나 비워 두세요.');
    c.p=Math.min(1,((c.fever?{15:25,30:45,70:95,100:100}[c.rate]:c.rate)+c.diligence+c.guild)/100);
    c.g=c.protection/100;
    const unit=amount=>Math.ceil(Math.floor(amount*(c.half ? .5 : 1))*c.tracePrice);
    c.rollCost=unit(c.traceCount);c.restoreCost=unit(20000);c.resetCost=unit(12000);c.arcCost=unit(24000);
    for(const k of ['rollCost','restoreCost','resetCost','arcCost'])if(!integer(c[k]))throw Error('주문서 비용 범위를 초과했습니다.');
    return c;
  }
  // scroll_cost_v5.py and scroll_cost_v7.py compare all supplier pairs.
  // For any fixed threshold the required counts do not depend on the supplier,
  // so minimizing each mean per success separately gives the same policy.
  function suppliers(c,starforce){
    const source=(name,price,success=1)=>({name,price:Math.ceil(price),success,meanPerSuccess:Math.ceil(price)/success});
    let restore=source('주흔 순백 100%',c.restoreCost);
    let reset=starforce>0?source('아크 이노센트 100%',c.arcCost):source('이노센트 100%',c.resetCost);
    if(c.cleanSlatePrice!=null){
      const bought=source('순백의 주문서 10%',c.cleanSlatePrice,.1);
      if(bought.meanPerSuccess<restore.meanPerSuccess)restore=bought;
    }
    if(!starforce&&c.innocencePrice!=null){
      const bought=source('이노센트 주문서 50%',c.innocencePrice,.5);
      if(bought.meanPerSuccess<reset.meanPerSuccess)reset=bought;
    }
    return {restore,reset};
  }
  function binomial(n,p){const a=Array(n+1).fill(0);a[0]=1;for(let i=0;i<n;i++)for(let j=i+1;j>=0;j--)a[j]=(a[j]||0)*(1-p)+(j?a[j-1]*p:0);return a;}
  function random(seed=0x5343524c){return ()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};}
  function geometric(p,rng){return p===1?1:Math.floor(Math.log1p(-rng())/Math.log1p(-p))+1;}
  function simulate(draw,samples=30000){
    const rng=random(),a=new Float64Array(samples);let sum=0;
    for(let i=0;i<samples;i++){const cost=draw(rng);if(!integer(cost))throw Error('주문서 비용 계산 범위를 초과했습니다.');a[i]=cost;sum+=cost;}a.sort();
    const at=Math.ceil(samples*.6)-1,delta=Math.ceil(1.96*Math.sqrt(samples*.6*.4));
    return {cost:a[at],probability:.6,samples,method:'fixed-seed-simulation',interval:[a[Math.max(0,at-delta)],a[Math.min(samples-1,at+delta)]],sampleMean:sum/samples};
  }
  const cache=new Map();
  function memo(key,fn){if(cache.has(key))return cache.get(key);const result=fn();if(cache.size>=80)cache.delete(cache.keys().next().value);cache.set(key,result);return result;}
  function tracePlans(initial,config,{resetFirst=false,starforce=0,samples=30000}={}){
    const {n}=initial,c=settings(config);if(!integer(starforce))throw Error('스타포스 보존 여부를 확인하세요.');
    if(![initial.s,initial.r,initial.f].every(integer)||initial.s+initial.r+initial.f!==n||n<1||n>30)throw Error('주문서 횟수가 올바르지 않습니다.');
    if(!integer(samples)||samples<100||samples>100000)throw Error('모의 강화 횟수가 올바르지 않습니다.');
    return memo(JSON.stringify(['trace',initial,c,resetFirst,starforce>0,samples]),()=>{
      const supply=suppliers(c,starforce),reset=supply.reset.meanPerSuccess,denom=1-(1-c.p)*c.g,q=c.p/denom;
      const pay=(source,rng)=>source.price*geometric(source.success,rng);
      // Policies: consume all available slots; reset below threshold, otherwise
      // finish exclusively with clean slates. No early-abort policy is claimed.
      const clean=(s,r)=>{const need=n-s;return need*c.rollCost/c.p+(n-s-r+need*(1-c.p)*(1-c.g)/c.p)*supply.restore.meanPerSuccess;};
      function mean(threshold,s,r){
        const full=binomial(n,q);let restart=0,finish=0;
        for(let k=0;k<=n;k++){if(k<threshold)restart+=full[k];else finish+=full[k]*clean(k,0);}
        if(1-restart<1e-10)return Infinity;
        const fresh=(n*c.rollCost/denom+restart*reset+finish)/(1-restart);
        let result=r*c.rollCost/denom;
        binomial(r,q).forEach((prob,k)=>{result+=prob*(s+k<threshold?reset+fresh:clean(s+k,0));});return result;
      }
      const start=resetFirst?{s:0,r:n}:initial,upfront=resetFirst?reset:0;
      const policies=Array.from({length:n+1},(_,threshold)=>({threshold,mean:upfront+mean(threshold,start.s,start.r)}));
      const best=policies.slice(1).filter(x=>Number.isFinite(x.mean)).reduce((a,b)=>!a||b.mean<a.mean?b:a,null);
      function quote(policy){
        const draw=rng=>{let s=start.s,r=start.r,total=resetFirst?pay(supply.reset,rng):0,phase=policy.threshold===0?'clean':'initial',steps=0;
          while(s<n){if(++steps>200000)throw Error('초기화 반복이 너무 많은 조건입니다. 결과를 잘라내지 않고 계산을 중단했습니다.');
            if(!r){if(phase==='initial'&&s<policy.threshold){total+=pay(supply.reset,rng);s=0;r=n;continue;}phase='clean';total+=pay(supply.restore,rng);r++;}
            total+=c.rollCost;if(rng()<c.p){s++;r--;}else if(rng()>=c.g)r--;
          }return total;};
        return {...policy,p60:simulate(draw,samples),resetFirst,...supply,resetType:supply.reset.name,policyBasis:'평균 비용 기준 · 잔여 횟수 소진 시점에만 초기화 판단'};
      }
      return {config:c,initial,clean:quote(policies[0]),restart:best?quote(best):null,thresholds:policies,notes:['초기화 기준은 잔여 횟수 소진 시점의 평균 비용을 최소화한 값입니다. P60 자체를 최소화한 전략은 아닙니다.']};
    });
  }
  function chaosPlan(initial,{success=1,returnMode=false,scrollCost=300000000,restoreCost=0,resetCost=0,restoreSuccess=1,resetSuccess=1,resetFirst=false,samples=30000}={}){
    if(![.6,1].includes(success)||![1,.1].includes(restoreSuccess)||![1,.5].includes(resetSuccess)||![scrollCost,restoreCost,resetCost].every(integer))throw Error('놀긍 확률과 비용을 확인하세요.');
    if(!integer(samples)||samples<100||samples>100000)throw Error('모의 강화 횟수가 올바르지 않습니다.');
    const {n}=initial;if(![initial.s,initial.r,initial.f].every(integer)||n!==initial.s+initial.r+initial.f||n<1||n>30)throw Error('주문서 횟수가 올바르지 않습니다.');
    const start=resetFirst?{s:0,r:n,f:0}:initial,need=n-start.s,p=success*(returnMode?.059324:1),cost=scrollCost+(returnMode?400000000:0);
    return memo(JSON.stringify(['chaos',initial,success,returnMode,scrollCost,restoreCost,resetCost,restoreSuccess,resetSuccess,resetFirst,samples]),()=>{
      const mean=(resetFirst?resetCost/resetSuccess:0)+need*cost/p+(start.f+(returnMode?0:need*(1-p)/p))*restoreCost/restoreSuccess;
      const p60=simulate(rng=>{
        let attempts=0,total=resetFirst?geometric(resetSuccess,rng)*resetCost:0;
        for(let i=0;i<need;i++)attempts+=geometric(p,rng);
        const recover=start.f+(returnMode?0:attempts-need);
        for(let i=0;i<recover;i++)total+=geometric(restoreSuccess,rng)*restoreCost;
        return total+attempts*cost;
      },samples);
      return {mean,p60,probability:p,returnMode,success,resetFirst,expectedAttempts:need/p,expectedReturnUses:returnMode?need/p:0,initial,notes:[returnMode?'공/마 +6만 채택합니다. 주스탯 평균 2 또는 3 이상을 보장하는 비용은 아닙니다.':'상승량을 가리지 않고 성공분을 채택하며 실패 횟수는 순백으로 복구합니다.',...(success===.6&&returnMode?['60% 주문서의 옵션별 분포는 공개된 100% 놀긍 표와 같다고 가정합니다.']:[])]};
    });
  }
  function projectedGains(n,main,power,rate,first){
    const t=n-(first?1:0),ref=armor[rate];
    const gains={[main]:t*ref.stat,'최대 HP':t*ref.hp,'방어력':t*ref.defense};
    if(t>=4)gains[power]=1;
    for(const [k,v] of Object.entries(first||{}))if(v)gains[k]=(gains[k]||0)+v;
    return gains;
  }
  // Follow research/eternal-six-customs-2026-12-01/completion.py. Preserve a
  // matching +6 chaos first success only on a no-reset route. An incompatible
  // existing scroll must be cleared before pricing the target trace work.
  function plansFor(row,config,{main,samples=30000,manual=false}={}){
    const profile=armorProfile(row,main);
    if(!profile)throw Error('지원하는 에테르넬 250제 방어구와 주스탯을 확인하세요.');
    if(row.detailStatus!=='complete')throw Error('상세 수집을 완료한 매물에서 계산해 주세요.');
    const initial=state(row),a=analyze(row,profile),starforce=row.details.starforce;
    if(!manual&&a.full&&!a.wrongStat)return null;
    if(!integer(starforce))throw Error('스타포스 보존 여부를 확인해야 합니다.');
    if(!manual&&initial.s>0&&!a.reliable)throw Error('기존 주문서 수치 미확인 · 초기화 여부를 직접 선택하세요.');
    if(!initial.s&&Object.values(a.gains).some(v=>v!==0))throw Error('주문서 성공 횟수와 증가 수치가 일치하지 않습니다.');
    if(!manual&&!(config?.tracePrice>0))throw Error('작 비용 계산을 위해 주문의 흔적 1개 가격을 입력하세요.');
    const c=settings(config),offers=[],notes=[],supply=suppliers(c,starforce);
    if(!manual&&!c.rollCost)throw Error('주흔 단가와 반값 적용 후 소모량을 확인하세요.');
    const base={itemName:row.name,main:a.main,power:a.power,automatic:!manual,config:{...config},
      signature:JSON.stringify([row.details.scrollEnhancement,row.details.stats,starforce])};
    const matched=a.candidates.length===1&&!a.wrongStat?a.candidates[0]:null;
    const keep=!initial.s||matched&&(matched.kind==='chaos-first'||matched.rate===c.rate);
    function addTrace(resetFirst){
      const first=!resetFirst&&matched?.chaosGains||null;
      const q=tracePlans(initial,c,{resetFirst,starforce,samples});
      for(const v of [q.clean,q.restart]){
        if(!v||first&&v.threshold)continue;
        const start=resetFirst?`${v.resetType}로 초기화`:first?`놀긍 첫작 ${a.power} +6 유지`:initial.s?'현재 주흔작 유지':'주흔작 시작';
        const finish=v.threshold?`${v.resetType} 병행`:'순백으로 완성';
        offers.push({...base,workKind:first?'chaos-first-trace':'trace',rate:c.rate,
          projectedGains:projectedGains(initial.n,a.main,a.power,c.rate,first),
          label:`${start} · ${c.rate}% ${a.main} 주흔 · ${finish}`,
          cost:v.p60.cost,mean:v.mean,evidence:{...v,preserveChaosFirst:!!first,successProbability:c.p,rollCost:c.rollCost},
          notes:[...(v.threshold?[`잔여 횟수 소진 후 성공 ${v.threshold}회 미만이면 ${v.resetType}로 초기화합니다.`,...q.notes]:[]),
            ...(resetFirst?['초기화로 지워지는 기존 작의 가치 차이는 별도로 검토하세요.']:[]),
            ...(first?['놀긍 첫작 추정 수치를 유지하기 위해 초기화하지 않습니다.']:!resetFirst&&initial.s?['표시된 증가분이 목표 주흔작과 일치합니다.']:[])]});
      }
    }
    if(keep&&!a.full)addTrace(false);
    if(!keep)notes.push(`기존 작이 목표 ${a.main}/${a.power} 작과 일치하지 않거나 미확인 상태여서 주흔 경로는 초기화 비용부터 계산합니다.`);
    if(!keep||manual&&(initial.s>0||initial.f>0))addTrace(true);
    if(manual){
      const x=row.details.stats?.find(x=>x.name===a.power&&x.unit==='flat');
      for(const resetFirst of [false,true]){
        if(resetFirst?!initial.s&&!initial.f:a.full)continue;
        const hasPower=x&&x.total>0&&x.sumMatches!==false&&!x.unknownComponents?.length&&(!resetFirst||baseOnly(row,x)||
          [x.base,x.starforce,x.additional].every(finite)&&x.base+x.starforce+x.additional>0);
        if(!hasPower){notes.push(`${resetFirst?'초기화 후':'현재'} ${a.power} 보유 여부를 확인하지 못해 해당 놀긍 경로는 보류합니다.`);continue;}
        for(const success of [1,.6])for(const returnMode of [false,true]){
          const q=chaosPlan(initial,{success,returnMode,scrollCost:success===1?300000000:500000,
            restoreCost:supply.restore.price,restoreSuccess:supply.restore.success,resetCost:supply.reset.price,resetSuccess:supply.reset.success,resetFirst,samples});
          offers.push({...base,workKind:'chaos',rate:null,
            label:`${resetFirst?supply.reset.name+'로 초기화':'현재 성공분 유지'} · 놀긍 ${success*100}% · ${returnMode?'남은 횟수 '+a.power+' +6 리턴':'떡작 + 실패분 순백 복구'}`,
            cost:q.p60.cost,mean:q.mean,evidence:{...q,...supply},
            notes:[...q.notes,...(!resetFirst&&initial.s?['기존 성공분은 그대로 인정합니다. 기존 작의 종류에 따라 혼합작이 될 수 있습니다.']:[])]});
        }
      }
    }
    return {offers,notes,config:c,...supply};
  }
  function completionPlan(row,config,options={}){
    const q=plansFor(row,config,{...options,manual:false});
    if(!q)return null;
    return q.offers.reduce((best,next)=>next.mean<best.mean?next:best);
  }
  root.MapleScroll={analyze,armorProfile,completionPlan,plansFor,state,settings,tracePlans,chaosPlan,defaults,fixedBonuses,trace250,armor,chaosDistribution,sources,display};
  if(typeof module!=='undefined')module.exports=root.MapleScroll;
})(globalThis);
