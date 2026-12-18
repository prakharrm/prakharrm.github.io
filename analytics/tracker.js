(() => {
  const script = document.currentScript
  const path = script.dataset.path
  const root = 'prakharmahant.me'
  const cookie = key => document.cookie.split('; ').find(s => s.startsWith('pm_'+key+'='))?.split('=')[1]
  const set = (key,value,seconds) => {
    document.cookie = 'pm_'+key+'='+value+'; Domain='+root+'; Path=/; Secure; SameSite=Lax; Max-Age='+seconds
  }
  if (!location.hostname.endsWith('.'+root) && location.hostname !== root) return
  if (!path || path !== location.pathname || navigator.globalPrivacyControl || navigator.doNotTrack === '1' || cookie('off')) return
  const endpoint = new URL('/collect',script.src)
  const uuid = () => crypto.randomUUID()
  const slug = s => s && /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(s) ? s : ''
  const visitor = cookie('v') || uuid()
  set('v',visitor,90*86400)
  if (cookie('v') !== visitor) return
  const params = new URLSearchParams(location.search)
  const campaign = slug(params.get('ref') || '')
  const utm = ['source','medium','campaign','term','content'].map(k => slug(params.get('utm_'+k) || '')).join('|')
  let source = ''
  try { source = new URL(document.referrer).hostname } catch {}
  let session, page, last, input = Date.now(), depth = 0
  const queue = []
  const visible = new Set()
  const observer = new IntersectionObserver(entries => {
    for (const e of entries) e.isIntersecting ? visible.add(e.target) : visible.delete(e.target)
  })
  const selector = 'section,footer,[data-section]'
  document.querySelectorAll(selector).forEach(el => observer.observe(el))
  new MutationObserver(records => {
    for (const record of records) for (const el of record.addedNodes) {
      if (el.nodeType !== 1) continue
      if (el.matches(selector)) observer.observe(el)
      el.querySelectorAll(selector).forEach(child => observer.observe(child))
    }
  }).observe(document.body,{childList:true,subtree:true})
  function emit(type,label='',value=0) {
    if (queue.length < 120) queue.push({id:uuid(),visitor,session,page,path,time:Date.now(),type,label,value,
      ...(type==='view' ? {campaign,utm,source} : {})})
  }
  function start() {
    session = cookie('s') || uuid()
    set('s',session,1800)
    page = uuid()
    last = Date.now()
    depth = 0
    emit('view')
  }
  function sample() {
    const now = Date.now()
    const elapsed = Math.min(15000,now-last,Math.max(0,input+60000-last))
    last = now
    if (elapsed > 0 && !cookie('off')) {
      if (cookie('s') !== session) start()
      set('s',session,1800)
      emit('active','',elapsed)
      for (const el of visible) {
        if (!el.isConnected) { visible.delete(el); continue }
        const key = slug(el.dataset.section || el.id || el.classList[0] || el.localName)
        if (key) emit('section',key,elapsed)
      }
      const reached = Math.min(100,Math.round(100*(scrollY+innerHeight)/document.documentElement.scrollHeight))
      if (reached > depth) emit('depth','',depth=reached)
    }
  }
  function flush() {
    if (cookie('off')) queue.length=0
    if (!queue.length) return
    const batch = queue.splice(0,40)
    fetch(endpoint,{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',keepalive:true,
      body:JSON.stringify(batch)}).catch(()=>{ if(queue.length<80) queue.unshift(...batch) })
  }
  for (const name of ['pointerdown','keydown','scroll','touchstart','pointermove']) {
    addEventListener(name,()=>{const now=Date.now(); if(now-input>60000) last=now; input=now},{passive:true})
  }
  document.addEventListener('click',e=>{
    const el=e.target.closest?.('button,a,[role=button],[data-cta]')
    if(!el || cookie('off')) return
    if(cookie('s')!==session) start()
    emit('click',slug(el.dataset.cta || el.id || el.classList[0]) || (el.protocol==='mailto:'?'email':el.localName))
  },true)
  start()
  flush()
  setInterval(()=>{if(!document.hidden) sample(); flush()},10000)
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){sample();flush()} else last=input=Date.now()
  })
  addEventListener('pagehide',flush)
})()
