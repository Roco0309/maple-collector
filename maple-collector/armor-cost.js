(function(root){
  'use strict';
  const data=root.MapleArmorCostData||(typeof require==='function'?require('./armor-cost-data.js'):null);
  const grades=['레어','에픽','유니크','레전드리'];
  // research/eternal-six-customs-2026-12-01/cost_model.py (RANK) and
  // additional-equivalence.json (potential-equivalence-v4-substat).
  const ranks={
    potential:[[.150000001275,10],[.035,42],[.014,107]],
    additionalPotential:[[.02381,62],[.009804,152],[.007,214]]
  };
  const secondary={STR:'DEX',DEX:'STR',INT:'LUK',LUK:'DEX'};
  const slots={팬츠:'하의',슈즈:'신발',케이프:'망토',코트:'상의'};
  const mainByJob={나이트:'STR',시프:'LUK',메이지:'INT',아처:'DEX'};

  function item(name,main){
    const match=/^에테르넬 (나이트|시프|메이지|아처|파이렛)(팬츠|슈즈|케이프|코트)$/.exec(name);
    if(!match)return null;
    const stat=mainByJob[match[1]]||(['STR','DEX'].includes(main)?main:null);
    if(!stat||(main!=null&&stat!==main))return null;
    return {slot:slots[match[2]],main:stat,power:stat==='INT'?'마력':'공격력'};
  }
  function equipment(name,key,main){
    const info=item(name,main);
    if(!info)throw Error('지원하는 에테르넬 방어구와 주스탯을 확인하세요.');
    if(!Object.hasOwn(ranks,key))throw Error('잠재능력 종류를 확인하세요.');
    return info;
  }
  function lineText(line){
    const text=typeof line==='string'?line:line?.text;
    if(typeof text==='string'&&text.trim())return text.trim().replace(/\s+/g,' ');
    if(line?.stat&&Number.isFinite(line.value)&&['flat','%'].includes(line.unit))
      return line.stat+' +'+line.value+(line.unit==='%'?'%':'');
    throw Error('잠재능력 옵션 줄을 확인하세요.');
  }
  // A secondary stat contributes to equivalent %, but cannot fill a required
  // line. Keep both measurements together for collected and rerolled options.
  function score(text,{main,power},key){
    const stat=/^(STR|DEX|INT|LUK|올스탯)\s*\+\s*(\d+(?:\.\d+)?)%$/.exec(text);
    if(stat){
      const weight=stat[1]===main?1:stat[1]==='올스탯'?1.1:stat[1]===secondary[main]?0.1:0;
      const value=Math.round(Number(stat[2])*weight*10000);
      return {value,effective:value>0&&(stat[1]===main||stat[1]==='올스탯')?1:0};
    }
    if(key==='additionalPotential'){
      const attack=/^(공격력|마력)\s*\+\s*(\d+)$/.exec(text);
      if(attack?.[1]===power&&Number(attack[2])>0)return {value:40000,effective:1};
      const level=/^(?:캐릭터\s*(?:기준\s*)?)?9\s*(?:레벨|렙)\s*당\s*(STR|DEX|INT|LUK)\s*\+\s*(\d+)$/.exec(text);
      if(level?.[1]===main&&['1','2'].includes(level[2]))return {value:level[2]==='1'?33000:69000,effective:1};
      if(/레벨|렙/.test(text)&&text.includes(main))throw Error('레벨당 주스탯 환산 기준 미확인');
    }
    return {value:0,effective:0};
  }
  function measure(name,key,p,main){
    return measureForStat(key,p,equipment(name,key,main).main);
  }
  function measureForStat(key,p,main){
    if(!Object.hasOwn(secondary,main)||!Object.hasOwn(ranks,key))throw Error('주스탯 또는 잠재 종류 오류');
    const info={main,power:main==='INT'?'마력':'공격력'};
    if(!Array.isArray(p?.lines)||p.lines.length>3)throw Error('잠재능력 옵션 줄을 확인하세요.');
    if(Object.hasOwn(p,'grade')&&p.grade!=='없음'&&!grades.includes(p.grade))throw Error('현재 잠재 등급을 확인하세요.');
    if(p.grade==='없음'&&p.lines.length)throw Error('잠재 등급과 옵션 줄이 일치하지 않습니다.');
    let sum=0,effectiveLines=0;
    for(const line of p.lines){
      const result=score(lineText(line),info,key);
      sum+=result.value;
      effectiveLines+=result.effective;
    }
    return {equivalent:sum/10000,effectiveLines};
  }
  function equivalent(name,key,p,main){return measure(name,key,p,main).equivalent;}
  function effectiveLines(name,key,p,main){return measure(name,key,p,main).effectiveLines;}
  function assess(name,key,p,goal,main){
    const target=goal?.equivalent;
    if(!Number.isFinite(target)||target<0)throw Error('목표 환산 %를 입력하세요.');
    const minLines=goal.minLines??0;
    if(!Number.isInteger(minLines)||minLines<0||minLines>3)throw Error('목표 유효 줄 수는 0~3줄입니다.');
    const minimum=goal.grade===null?0:grades.indexOf(goal.grade);
    if(minimum<0)throw Error('목표 잠재 등급을 확인하세요.');
    // As in the existing calculator, the initial grant is free, at rare.
    const start=p?.grade==='없음'?0:grades.indexOf(p?.grade);
    if(start<0)throw Error('현재 잠재 등급을 확인하세요.');
    const {equivalent:actual,effectiveLines:actualLines}=measure(name,key,p,main);
    return {actual,actualLines,target,minLines,minimum,start,met:start>=minimum&&actual>=target&&actualLines>=minLines};
  }
  function satisfied(name,key,p,goal,main){return assess(name,key,p,goal,main).met;}

  const limits={skill:1,invincible:1,ignore:2,hitInvincible:2};
  function group(text){
    if(text.includes('쓸만한'))return 'skill';
    if(text.includes('피격 후 무적시간'))return 'invincible';
    if(/피격 시.*데미지.*무시/.test(text))return 'ignore';
    if(/피격 시.*무적/.test(text))return 'hitInvincible';
    return null;
  }
  // Collapse interchangeable lines, retaining the exclusion group. Normalize
  // again on every draw, after removing options forbidden by earlier lines.
  function chance(tables,info,key,target,minLines){
    if(tables?.length!==3)throw Error('부위별 잠재 옵션 확률표 미확인');
    const rows=tables.map(table=>{
      const outcomes=new Map();
      let sum=0;
      for(const [text,percent] of table){
        const {value,effective}=score(text,info,key),type=group(text),id=value+'|'+effective+'|'+type;
        if(!/^\d+(?:\.\d+)?%$/.test(percent))throw Error('잠재 옵션 확률 표기 오류');
        const p=Number(percent.slice(0,-1))/100;
        if(!(p>=0&&p<=1))throw Error('잠재 옵션 확률 오류');
        if(!outcomes.has(id))outcomes.set(id,{value,effective,type,p:0});
        outcomes.get(id).p+=p;
        sum+=p;
      }
      if(Math.abs(sum-1)>.001)throw Error('잠재 옵션 확률 합계 오류');
      return [...outcomes.values()];
    });
    const counts={skill:0,invincible:0,ignore:0,hitInvincible:0};
    function walk(i,value,lines){
      if(i===3)return value/10000>=target&&lines>=minLines?1:0;
      if(lines+3-i<minLines)return 0;
      let probability=0,total=0;
      for(const row of rows[i]){
        if(row.type&&counts[row.type]>=limits[row.type])continue;
        if(row.type)counts[row.type]++;
        probability+=row.p*walk(i+1,value+row.value,lines+row.effective);
        if(row.type)counts[row.type]--;
        total+=row.p;
      }
      return probability/total;
    }
    return walk(0,0,0);
  }

  function add(map,cost,mass){
    if(mass>0)map.set(cost,(map.get(cost)||0)+mass);
  }
  // Each capped rank emits finished paths and paths entering the next rank
  // after a miss on the promotion roll. Only legendary has an infinite tail.
  function distribution(start,costs,success,steps){
    let active=new Map([[0,1]]);
    const done=new Map();
    for(let i=start;i<3&&active.size;i++){
      const next=new Map(),{p,cap}=steps[i];
      let remaining=1;
      for(let n=1;n<=cap&&remaining>0;n++){
        const promotion=n===cap?1:p;
        const finish=remaining*((1-promotion)*success[i]+promotion*success[i+1]);
        const advance=remaining*promotion*(1-success[i+1]);
        for(const [spent,mass] of active){
          const total=spent+n*costs[i];
          add(done,total,mass*finish);
          add(next,total,mass*advance);
        }
        remaining*=(1-promotion)*(1-success[i]);
      }
      active=next;
    }
    const roll=costs[3],q=success[3];
    if(active.size&&!(q>0))throw Error('현재 부위의 확률표에서 도달할 수 없는 잠재 목표입니다.');
    const logFailure=Math.log1p(-q);
    let mean=0,highest=0;
    for(const [spent,mass] of done){mean+=spent*mass;highest=Math.max(highest,spent);}
    for(const [spent,mass] of active){mean+=(spent+roll/q)*mass;highest=Math.max(highest,spent);}
    function cdf(budget){
      let sum=0;
      for(const [spent,mass] of done)if(spent<=budget)sum+=mass;
      for(const [spent,mass] of active){
        const n=Math.floor((budget-spent)/roll);
        if(n>0)sum+=mass*(-Math.expm1(n*logFailure));
      }
      return Math.min(1,sum);
    }
    function percentile(probability){
      const trials=active.size?(q===1?1:Math.ceil(Math.log1p(-probability)/logFailure)):0;
      let low=0,high=highest+trials*roll;
      if(!Number.isSafeInteger(high))throw Error('잠재 비용 범위 초과');
      while(low<high){
        const mid=low+Math.floor((high-low)/2);
        if(cdf(mid)+1e-12>=probability)high=mid;
        else low=mid+1;
      }
      const result={cost:low,probability,method:'discrete-cdf',cdfAtCost:cdf(low),cdfBelowCost:cdf(low-1)};
      if(start===3)result.rollTrials=low/roll;
      return result;
    }
    const p60=percentile(.6);
    return {mean,p60,cost:p60.cost,p90:percentile(.9).cost};
  }

  const cache=new Map();
  function potentialCost(name,key,p,goal,options={}){
    const info=equipment(name,key,options.main);
    const {start,minimum,actual,actualLines,target,minLines,met}=assess(name,key,p,goal,options.main);
    const summary={...info,actual,actualLines,target,minLines};
    if(met)return {...summary,mean:0,cost:0,p90:0,chance:null,minimumResultGrade:goal.grade?grades[start]:p.grade,
      p60:{cost:0,probability:.6,method:'already-satisfied',cdfAtCost:1,cdfBelowCost:0}};
    const requireOptions=target>0||minLines>0;
    if(requireOptions&&p.lines.length===2)throw Error('두 줄 잠재의 각인 비용과 세 줄 전환 여부를 확인하세요.');
    const profile=data?.[key]?.[info.slot];
    if(profile?.costs?.length!==4||profile.costs.some(n=>!Number.isSafeInteger(n)||n<=0))
      throw Error('부위별 재설정 비용 미확인');
    const steps=ranks[key].map(([p,cap],i)=>{
      const stack=options.stacks?.[i]??0;
      if(!Number.isInteger(stack)||stack<0||stack>=cap)throw Error('등급 상승 누적 횟수를 확인하세요.');
      return {p:options.miracle===true?Math.min(1,2*p):p,cap:cap-stack};
    });
    const id=JSON.stringify([key,info.slot,info.main,start,minimum,target,minLines,steps]);
    if(!cache.has(id)){
      // On these armor parts a rare line is worth at most 4% equivalent
      // (see the lower-tier lines of the epic tables). No rare odds were saved.
      const unknownRare=minimum===0&&requireOptions&&target<=12;
      const up=start===3?0:steps[start].cap===1?1:steps[start].p;
      if(unknownRare&&start===0&&up<1)
        throw Error('레어에서 달성할 수 있는 목표의 재설정 확률표가 없습니다.');
      const success=grades.map((grade,i)=>i<minimum?0:!requireOptions?1:
        i===0?0:chance(profile.tables?.[i],info,key,target,minLines));
      const result=distribution(start,profile.costs,success,steps);
      result.chance=start===3?success[3]:(1-up)*success[start]+up*success[start+1];
      result.chanceByGrade=Object.fromEntries(grades.map((g,i)=>[g,i===0&&unknownRare?null:success[i]]));
      const firstGrade=up===1?start+1:start;
      result.minimumResultGrade=grades.find((g,i)=>i>=firstGrade&&success[i]>0);
      if(cache.size>=128)cache.delete(cache.keys().next().value);
      cache.set(id,result);
    }
    const result=cache.get(id);
    return {...summary,...result,p60:{...result.p60},chanceByGrade:{...result.chanceByGrade}};
  }
  root.MapleArmorCost={item,measure,measureForStat,equivalent,effectiveLines,satisfied,potentialCost};
  if(typeof module!=='undefined')module.exports=root.MapleArmorCost;
})(globalThis);
