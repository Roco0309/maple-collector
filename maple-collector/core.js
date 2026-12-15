(function (root) {
  'use strict';
  const common = ['보스 몬스터 데미지 % 증가','몬스터 방어율 무시','데미지 %증가','공격력 %증가','마력 %증가','올스탯 %증가','STR %증가','DEX %증가','INT %증가','LUK %증가','크리티컬 확률 증가','상태 이상 내성 증가','모든 속성 내성 증가','크리티컬 데미지 증가','스킬 재사용 대기시간 감소','아이템 획득 확률 증가','최대 HP %증가','최대 MP %증가','공격력 증가','마력 증가'];
  const flat = ['STR 증가','DEX 증가','INT 증가','LUK 증가','최대 HP 증가','최대 MP 증가','올스탯 증가','4차 이하 스킬 레벨 증가','공격 시 HP 회복','공격 시 MP 회복'];
  const catalog = {
    '잠재능력': [...common, ...['헤이스트','미스틱 도어','샤프 아이즈','하이퍼 바디','컴뱃 오더스','어드밴스드 블레스','윈드 부스터'].map(x=>`<쓸만한 ${x}> 스킬`), ...flat,'HP 회복 아이템 및 스킬 효율 증가','메소 획득량 증가'],
    '에디셔널 잠재능력': [...common,...flat,...['STR','DEX','INT','LUK'].map(x=>`캐릭터 9레벨 당 ${x} 증가`),'HP 회복 아이템 및 스킬 효율 증가','메소 획득량 증가'],
    '추가 옵션': ['STR','DEX','INT','LUK','공격력','마력','보스 데미지 %','데미지 %','올스탯 %','최대 HP','최대 MP','착용 제한 레벨 감소'],
    '주문서 강화': ['STR 증가','DEX 증가','INT 증가','LUK 증가','최대 HP 증가','최대 MP 증가','공격력 증가','마력 증가']
  };
  const grades = ['전체','없음','레어','에픽','유니크','레전드리'];
  const ranges = { price: ['가격',9999999999999], level:['레벨',300], star:['스타포스',30], scroll:['주문서 강화 잔여 횟수',100], scissors:['가위 사용 횟수',100], ring:['특수 스킬 반지 레벨',10] };
  const normalize = text => String(text ?? '').replace(/\s+/g,' ').trim();
  function integer(value, label, max = Number.MAX_SAFE_INTEGER) {
    if (value === '' || value == null) return null;
    const s = String(value).trim();
    if (!/^\d+$/.test(s) || !Number.isSafeInteger(Number(s)) || Number(s)>max) throw new Error(`${label}: 0부터 ${max.toLocaleString('ko-KR')}까지의 정수를 입력하세요.`);
    return Number(s);
  }
  function validate(raw) {
    const keyword = normalize(raw.keyword);
    if (!keyword || keyword.length>100) throw new Error('아이템 이름을 1~100자로 입력하세요.');
    if (!['buy','price'].includes(raw.mode)) throw new Error('현재 매물 또는 시세를 선택하세요.');
    if (!['방어구','무기'].includes(raw.category)) throw new Error('현재 버전은 방어구와 무기를 지원합니다.');
    const result = {keyword, mode:raw.mode, category:raw.category, ranges:{}, grades:{}, options:{}};
    if(raw.potentialExtractable===true)result.potentialExtractable=true;
    for (const [key,[label,max]] of Object.entries(ranges)) {
      const pair = raw.ranges?.[key] || {};
      const min = integer(pair.min,`${label} 최솟값`,max), high = integer(pair.max,`${label} 최댓값`,max);
      if (min!==null && high!==null && min>high) throw new Error(`${label}: 최솟값이 최댓값보다 큽니다.`);
      result.ranges[key]={min,max:high};
    }
    for (const label of ['잠재등급','에디셔널 등급']) {
      const grade = raw.grades?.[label] || '전체';
      if (!grades.includes(grade)) throw new Error(`지원하지 않는 ${label}입니다.`);
      result.grades[label]=grade;
    }
    for (const [label,names] of Object.entries(catalog)) {
      const group=raw.options?.[label] || {rows:[],sum:true};
      if (!Array.isArray(group.rows) || group.rows.length>3) throw new Error(`${label}은 최대 3개까지 입력하세요.`);
      const rows=group.rows.map(row=>{
        if (!names.includes(row.name)) throw new Error(`지원하지 않는 ${label}: ${row.name}`);
        const value=integer(row.value,`${label} 최솟값`,999999);
        if (value===null || value<1) throw new Error(`${label}의 최솟값은 1 이상이어야 합니다.`);
        return {name:row.name,value};
      });
      if (new Set(rows.map(x=>x.name)).size!==rows.length) throw new Error(`${label}에 같은 옵션을 중복해서 넣을 수 없습니다.`);
      result.options[label]={rows,sum:group.sum!==false};
    }
    return result;
  }
  function parseMesos(text) {
    let s=normalize(text).replace(/,/g,'').replace(/\s*메소$/,'').replace(/\s/g,'');
    if (!s || !/^(?:(\d+)조)?(?:(\d+)억)?(?:(\d+)만)?(\d+)?$/.test(s)) return null;
    const match=s.match(/^(?:(\d+)조)?(?:(\d+)억)?(?:(\d+)만)?(\d+)?$/);
    const value=Number(match[1]||0)*1e12+Number(match[2]||0)*1e8+Number(match[3]||0)*1e4+Number(match[4]||0);
    return Number.isSafeInteger(value)?value:null;
  }
  function totalCount(text) {
    const m=String(text).match(/검색\s*결과\s*([\d,]+)건/);
    return m?Number(m[1].replace(/,/g,'')):null;
  }
  function quota(text) {
    const m=normalize(text).match(/검색 횟수\s*(\d+)\s*\/\s*(\d+)/);
    return m?{used:Number(m[1]),limit:Number(m[2])}:null;
  }
  function salesFilters(raw,policy='similar') {
    if(!['similar','matching'].includes(policy))throw Error('판매 기록 검색 기준을 확인하세요.');
    return validate(policy==='matching'?{...raw,mode:'price'}:{keyword:raw.keyword,category:raw.category,mode:'price'});
  }
  function formatMesos(value){
    if(typeof value!=='number'||!Number.isFinite(value))return '—';
    let remaining=Math.round(Math.abs(value));
    if(!Number.isSafeInteger(remaining))return '—';
    const parts=[];
    for(const [unit,label] of [[1e12,'조'],[1e8,'억'],[1e4,'만'],[1,'']]){
      const amount=Math.floor(remaining/unit);
      if(amount)parts.push(`${amount}${label}`);
      remaining%=unit;
    }
    return (value<0&&parts.length?'-':'')+(parts.join(' ')||'0');
  }
  // Persist only public search controls, never arbitrary URL parameters.
  function publicParameters(input){
    const values=typeof input?.get==='function'?input:new URLSearchParams(input||{});
    const result={};
    for(const name of ['keyword','page','limit','searchTab','sortType','itemCategory','isExactMatch']){
      const value=values.get(name);
      if(typeof value==='string'&&value.length<=100)result[name]=value;
    }
    return result;
  }
  const exportField=(key,value)=>key==='sourceParameters'?publicParameters(value):value;
  const api={catalog,grades,ranges,normalize,validate,parseMesos,totalCount,quota,salesFilters,formatMesos,publicParameters,exportField};
  root.MapleCore=api;
  if (typeof module!=='undefined') module.exports=api;
})(globalThis);
