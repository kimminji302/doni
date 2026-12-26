// Optional UI extension for the bundled local store. No network or new push permissions.
(function () {
  'use strict'
  const key = 'doni_recall_v1'
  const moods = { growth: '성장', joy: '행복', living: '든든', waste: '방황' }
  const day = (d = new Date()) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000
  const stamp = n => {
    const d = new Date(n * 86400000)
    return (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일'
  }
  const object = item => {
    const final = String(item).trim().slice(-1).charCodeAt(0) - 44032
    return '‘' + item + '’' + (final >= 0 && final <= 11171 && final % 28 === 0 ? '를 ' : '을 ')
  }
  const norm = name => String(name || '').normalize('NFKC').toLowerCase().replace(/\s+/g, '')
  // A legacy purchase can put a plan category in the mood field.
  function mood(r, plans) {
    if (r.tag === 'living' && !r.category && plans.some(p => p.status === 'bought' &&
      p.tag === 'living' && norm(p.item) === norm(r.item) && Number(p.cost) === Number(r.cost))) return
    return Object.hasOwn(moods, r.tag) ? r.tag : undefined
  }
  function summary(rows, plans = []) {
    const counts = Object.fromEntries(Object.keys(moods).map(k => [k, 0]))
    for (const r of rows) if (mood(r,plans)) counts[r.tag]++
    const high = Math.max(...Object.values(counts))
    const best = Object.keys(counts).filter(k => counts[k] === high)
    return { n: rows.length, counts, lead: best.length === 1 ? best[0] : null,
      total: rows.reduce((s, r) => s + (Number(r.cost) || 0), 0) }
  }
  // Only aggregate counts and month cross the sharing boundary.
  function publicCard(month, data) {
    return { month, bars: Object.keys(moods).map(k => [moods[k], data.counts[k]]) }
  }
  function due(plans, meta, today) {
    return plans.find(p => {
      const m = meta[p.id]
      return m && ['bought','skipped'].includes(p.status) && m.status === p.status && !p.satisfaction && !m.answer &&
        Number.isInteger(m.day) && m.day > 0 && today - m.day >= 7
    })
  }
  function recall(current, plans, expenses, meta, today) {
    const name = norm(current.item)
    if (!name || meta[current.id]?.hidden) return
    const matches = plans.filter(p => {
      const m = meta[p.id]
      return p.id !== current.id && m && ['bought','skipped'].includes(p.status) && m.status === p.status && Number.isInteger(m.day) &&
        m.day <= today && today - m.day <= 90 && ['good','regret'].includes(m.answer || p.satisfaction) &&
        (norm(p.item) === name || (current.tag && current.tag === p.tag))
    }).sort((a,b) => Number(norm(b.item) === name) - Number(norm(a.item) === name) ||
      meta[b.id].day - meta[a.id].day)
    const p = matches[0]
    if (p) {
      const m = meta[p.id]
      return (norm(p.item) === name ? '같은 이름의 기록' : '같은 분야의 기록') + ' · ' + stamp(m.day) +
        '\n' + object(p.item) + (p.status === 'bought' ? '산' : '사지 않은') + ' 선택에 ‘' +
        ((m.answer || p.satisfaction) === 'good' ? '마음에 들어' : '아쉬워') + '’라고 남겼어.'
    }
    const legacy = plans.find(p => !meta[p.id] && p.status === 'bought' &&
      norm(p.item) === name && ['good','regret'].includes(p.satisfaction))
    if (legacy) return '같은 이름으로 이전에 남긴 답\n' + object(legacy.item) +
      '산 선택에 ‘' + (legacy.satisfaction === 'good' ? '여전히 좋아' : '후회돼') + '’라고 남겼어.'
    const last = expenses.filter(r => {
      const age = today - Date.parse(r.fullDate) / 86400000
      return norm(r.item) === name && age >= 0 && age <= 90 && mood(r,plans)
    }).sort((a,b) => b.fullDate.localeCompare(a.fullDate))[0]
    if (last) return '같은 이름의 지출 · ' + last.fullDate + '\n기록할 때의 기분은 ‘' + moods[last.tag] + '’이었어.'
  }
  function connect(store, storage, clock = day) {
    let meta = Object.create(null)
    try { Object.assign(meta, JSON.parse(storage.getItem(key) || '{}')) } catch {}
    function save() {
      const ids = new Set(store.plans.map(p => String(p.id)))
      for (const id of Object.keys(meta)) if (!ids.has(id)) delete meta[id]
      try {
        if (Object.keys(meta).length) storage.setItem(key, JSON.stringify(meta))
        else storage.removeItem(key)
      } catch { return false }
      return true
    }
    save()
    const status = store.updatePlanStatus
    store.updatePlanStatus = function (id, next) {
      const p = this.plans.find(p => p.id === id)
      const changed = p && p.status !== next
      const result = status.call(this, id, next)
      if (changed && ['bought','skipped'].includes(next)) {
        meta[id] = { status: next, day: clock() }
        save()
      }
      return result
    }
    const satisfaction = store.updatePlanSatisfaction
    store.updatePlanSatisfaction = function (id, value) {
      const plan = this.plans.find(p => p.id === id)
      const previous = plan?.satisfaction
      try { satisfaction.call(this, id, value) }
      catch (error) {
        if (plan) plan.satisfaction = previous
        throw error
      }
      if (meta[id]) {
        Object.assign(meta[id], {answer:value, answeredDay:clock()})
        save()
      }
    }
    const remove = store.deletePlan
    store.deletePlan = function (id) {
      const result = remove.call(this, id)
      save()
      return result
    }
    return { meta, save }
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { summary, publicCard, day, due, recall, connect }
    return
  }
  function el(tag, text, cls) {
    const e = document.createElement(tag)
    if (text) e.textContent = text
    if (cls) e.className = cls
    return e
  }
  function button(label, fn, cls) {
    const b = el('button', label, cls)
    b.type = 'button'
    b.onclick = fn
    return b
  }
  function go(label) {
    const tab = [...document.querySelectorAll('.nav-item')].find(n => n.querySelector('.nav-label')?.textContent === label)
    tab?.click()
  }
  function share(card) {
    const dialog = el('dialog', '', 'dr-dialog')
    const canvas = el('canvas')
    canvas.width = 960
    canvas.height = 1080
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff9ed'
    ctx.fillRect(0,0,960,1080)
    function label(text,x,y,size,color='#563a2a') {
      ctx.fillStyle = color
      ctx.font = 'bold ' + size + 'px "Gowun Batang", serif'
      ctx.fillText(text,x,y)
    }
    label('DONI    /    MONTHLY NOTES',85,123,29)
    label(card.month + '월, 소비에 남긴 기분',85,244,71)
    const max = Math.max(...card.bars.map(b => b[1]),1)
    card.bars.forEach(([name,count],i) => {
      const y = 390 + i * 148
      label(name,85,y,42)
      label(count + '번',702,y,40)
      ctx.fillStyle = '#eee5d6'
      ctx.fillRect(85,y+32,775,22)
      ctx.fillStyle = ['#799c83','#eca743','#bf8264','#9786ab'][i]
      ctx.fillRect(85,y+32,775*count/max,22)
    })
    label('돈이와 함께한 모든 순간들',85,1000,32)
    const link = el('a','이미지 저장')
    link.download = 'doni-month.png'
    link.href = canvas.toDataURL('image/png')
    dialog.append(canvas, el('p','금액과 항목명은 카드에 담지 않았어.'),link)
    canvas.toBlob(blob => {
      if (!blob || !navigator.canShare || !window.File) return
      const files = [new File([blob],link.download,{ type:'image/png' })]
      if (navigator.canShare({ files })) dialog.append(button('공유하기',async () => {
        try { await navigator.share({files}) }
        catch (e) { if (e.name !== 'AbortError') dialog.querySelector('p').textContent = '이미지를 저장한 뒤 공유해 줘.' }
      }))
    })
    dialog.append(button('닫기', () => dialog.close()))
    dialog.onclose = () => dialog.remove()
    document.body.append(dialog)
    dialog.showModal()
  }
  // Keep Vue-owned children intact. Only replace a slot when its contents change.
  function slot(parent, id, signature, build, before = null) {
    if (!parent) return
    const old = parent.querySelector(':scope > .' + id)
    if (!signature) { old?.remove(); return }
    const token = JSON.stringify(signature)
    if (old?.token === token) return
    const box = el('section','','dr ' + id)
    box.token = token
    build(box)
    if (old) old.replaceWith(box)
    else parent.insertBefore(box, before)
  }
  let state, answered
  // Keep the original greeting and its click handler available after the review.
  function refreshBubble(store, plan, meta, save, today) {
    const bubble = document.querySelector('.home .speech-bubble')
    if (!bubble) return
    const old = bubble.querySelector('.dr-invite')
    if (!plan) { old?.remove(); return }
    if (old?.plan === plan && old.day === today) return
    old?.remove()
    const m = meta[plan.id]
    const name = Array.from(plan.item || '')
    const title = name.length > 8 ? name.slice(0,7).join('') + '…' : name.join('')
    const invite = button('그때 고민한 ' + title + ',\n지금은 어때?  ›', event => {
      event.stopPropagation()
      const dialog = el('dialog', '', 'dr-dialog dr-review')
      dialog.setAttribute('aria-label', '지난 선택 돌아보기')
      const question = object(plan.item) + (plan.status === 'bought' ? '산' : '사지 않은') + ' 선택, 지금은 어때?'
      dialog.append(el('small',stamp(m.day) + '의 선택'),el('strong',question))
      const row = el('div','','dr-row')
      for (const [value,label] of [['good','마음에 들어'],['regret','아쉬워'],['meh','잘 모르겠어'],['pass','건너뛰기']]) {
        row.append(button(label, () => {
          dialog.close()
          if (answered || !store.plans.includes(plan) || meta[plan.id] !== m || m.answer || plan.satisfaction) return
          try {
            if (plan.status === 'bought' && value !== 'pass') store.updatePlanSatisfaction(plan.id,value)
            m.answeredDay = day()
            m.answer = value
            if (!save()) throw Error('storage')
            answered = true
          } catch {
            answered = true
            window.doniAlert?.('저장 공간을 확인해 줘. 다음에 다시 물어볼 수 있어.')
          }
          render()
        }))
      }
      dialog.append(row,button('닫기',()=>dialog.close(),'dr-close'))
      dialog.onclose = () => dialog.remove()
      document.body.append(dialog)
      dialog.showModal()
    },'dr-invite')
    invite.plan = plan
    invite.day = today
    bubble.append(invite)
  }
  function render() {
    const s = window._doniStore
    if (!s) return
    state ||= connect(s, localStorage)
    const {meta,save} = state
    const today = day()
    const home = document.querySelector('.home-bottom')
    const report = document.querySelector('.memory-page')

    if (home || report) {
      const stats = summary(s.curExpenses,s.plans)
      const {n,total,counts,lead} = stats
      const month = s.curMonth
      const title = month + '월 · ' + (n === 3 ? '첫 3건' : '기록한 지출 ' + n + '건')
      const message = n < 3 ? (n ? (3-n) + '건 더 기록하면 첫 요약을 볼 수 있어.' : '“어제 커피 5천 원, 기분 좋았어”처럼 적어봐.') :
        (lead ? '‘' + moods[lead] + '’으로 ' + counts[lead] + '번 기록했어.' : '어떤 순간이 기억에 남아?')
      const now = new Date()
      const current = month === now.getMonth() + 1 && s.curYear === now.getFullYear()
      const p = current && !answered && due(s.plans, meta, today)
      if (home) refreshBubble(s, p, meta, save, today)
      if (report) {
        report.classList.toggle('dr-empty', !n)
        report.classList.toggle('dr-sparse', n < 3)
        slot(report,'dr-report',[s.curKey,stats],box=>{
          box.append(el('small',n ? title + '  /  기록한 지출 기준' : title),el('strong',n ? total.toLocaleString('ko-KR') + '원' : '아직 기록이 없어',n ? 'dr-amount' : ''),el('p',message))
          if (n >= 3 && Object.values(counts).some(Boolean)) {
            box.append(button('기분 결산 카드 보기',()=>share(publicCard(month,stats))))
          } else box.append(button(n ? '지출 기록하기' : '첫 지출 기록하기',()=>go('썼어요')))
        }, report.querySelector('.date-nav-wrap')?.nextSibling)
      }
    }
    const page = document.querySelector('.plan-page')
    if (!page) return
    const pending = s.plans.filter(p=>p.status === 'thinking')
    page.querySelectorAll('.plan-card.thinking').forEach((card,i)=>{
      const p = pending[i]
      const fact = p && recall(p,s.plans,s.expenses,meta,today)
      slot(card,'dr-fact',fact && [p.id,fact],box=>{
        box.append(el('p',fact),button('이 기록 숨기기',()=>{
          meta[p.id] = {hidden:true}
          save()
          render()
        }))
      },card.querySelector('.card-btns'))
    })
    const bought = s.plans.filter(p=>p.status === 'bought')
    page.querySelectorAll('.plan-card.bought').forEach((card,i)=>{
      const m = meta[bought[i]?.id]
      const prompt = [...card.querySelectorAll('div')].find(e=>e.textContent === '지금도 마음에 들어?')
      prompt?.parentElement.classList.toggle('dr-wait',!!m && (today - m.day < 7 || !!m.answer))
    })
  }
  let frame
  window.refreshDoniRecall = () => {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; render() })
  }
  window.addEventListener('pageshow',window.refreshDoniRecall)
  document.addEventListener('visibilitychange',window.refreshDoniRecall)
})()
