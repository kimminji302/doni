const test = require('node:test')
const assert = require('node:assert/strict')
const {summary,day,due,recall,publicCard,connect} = require('../decision-recall.js')
const current = {id:'x',item:'운동화',tag:'exercise',status:'thinking'}
const plan = {id:'1',item:' 운동 화 ',tag:'exercise',status:'bought',createdAt:1}
const today = day(new Date(2027,0,2,0,1))
const row = {item:'운동화',cost:99000,tag:'joy',fullDate:'2026-12-31'}
const m = {day:today-7,status:'bought'}
test('기록 3건, 동률과 분류 미상',()=>{
  const result = summary([row,row,{cost:100,tag:'food'}])
  assert.equal(result.n,3)
  assert.equal(result.total,198100)
  assert.equal(result.lead,'joy')
  assert.equal(summary([row,{...row,tag:'living'}]).lead,null)
  assert.equal(summary([]).lead,null)
  assert.equal(summary([{...row,tag:'living'}],[{...plan,tag:'living',cost:99000}]).counts.living,0)
})
test('공유 카드는 월과 감정별 횟수만 포함',()=>{
  assert.deepEqual(publicCard(1,summary([row])),{month:1,bars:[['성장',0],['행복',1],['든든',0],['방황',0]]})
})
test('연말 현지 달력 기준 7일, 과거 기록과 이미 답한 건 제외',()=>{
  const december=day(new Date(2026,11,26,23,59))
  assert.equal(today-december,7)
  for(const status of ['bought','skipped']){
    const p = {...plan,status}
    const meta = {1:{status,day:december}}
    assert.equal(due([p],meta,today-1),undefined)
    assert.equal(due([p],meta,today),p)
    assert.equal(due([p],{},today),undefined)
    assert.equal(due([{...p,satisfaction:'meh'}],meta,today),undefined)
    assert.equal(due([p],{1:{status,day:'abc'}},today),undefined)
    for(const answer of ['pass','meh','regret','good']){
      meta[1].answer=answer
      assert.equal(due([p],meta,today),undefined)
    }
  }
})
test('동일 품목이 같은 분야보다 우선, 숨김과 중립, 90일 제한',()=>{
  const other={...plan,id:'2',item:'요가매트'}
  const meta={1:{...m,answer:'good'},2:{...m,day:today-2,answer:'regret'}}
  const read=()=>recall(current,[other,plan],[],meta,today)
  assert.match(read(),/같은 이름/)
  meta[1].answer='meh'
  assert.match(read(),/같은 분야/)
  meta[2].day=today-91
  assert.equal(read(),undefined)
  meta[2].day=today-90
  assert.match(read(),/아쉬워/)
  meta.x={hidden:true}
  assert.equal(read(),undefined)
})
test('결정일 없는 구매 답변과 지출 시점의 기분을 구분',()=>{
  assert.match(recall(current,[{...plan,satisfaction:'good'}],[row],{},today),/이전에/)
  assert.match(recall(current,[plan],[row],{},today),/기록할 때/)
  assert.equal(recall(current,[],[{...row,tag:'exercise'}],{},today),undefined)
})
test('저장, 재연결, 날짜 변경, 삭제, 저장 불가 시 원래 상태 변경 보존',()=>{
  let json='bad',now=today
  const db={getItem:()=>json,setItem:(_,s)=>{json=s},removeItem:()=>{json=null}}
  const store={plans:[{...current}],updatePlanStatus(id,status){this.plans[0].status=status},deletePlan(){this.plans=[]}}
  const {meta}=connect(store,db,()=>now)
  store.updatePlanStatus('x','bought')
  now++
  store.updatePlanStatus('x','bought')
  assert.equal(meta.x.day,today)
  store.updatePlanStatus('x','skipped')
  assert.equal(meta.x.day,now)
  assert.equal(connect({...store},db).meta.x.day,now)
  db.setItem=()=>{throw Error('quota')}
  store.updatePlanStatus('x','bought')
  assert.equal(store.plans[0].status,'bought')
  store.deletePlan('x')
  assert.equal(json,null)
})
