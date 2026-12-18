const $=id=>document.getElementById(id)
const day=86400000, date=t=>new Date(t).toISOString().slice(0,10)
const stamp=t=>new Date(t).toISOString().slice(0,19).replace('T',' ')
const duration=t=>Math.round(t/1000)+'s'
$('from').value=date(Date.now()-day*29)
$('to').value=date(Date.now())
let query, data, version=0
function node(tag,text){
  const el=document.createElement(tag)
  el.textContent=text??''
  return el
}
function locked(){
  version++
  $('app').hidden=true
  $('login').hidden=false
  $('token').value=''
}
async function api(path,body){
  const res=await fetch(path,body?{method:'POST',body:JSON.stringify(body)}:{})
  if(res.status===401){locked();if(!body)return}
  if(!res.ok)throw Error(({401:'Invalid token',409:'Code already taken',429:'Too many requests. Try again in a minute.'})[res.status]||'Request failed. Check your filters and connection.')
  if(res.status===200)return res.json()
}
function action(fn){return async e=>{
  e?.preventDefault()
  $('error').textContent=''
  try{await fn()}catch(err){$('error').textContent=err.message}
}}
function table(parent,title,headers,rows){
  const box=node('article'),t=node('table')
  parent.append(box)
  box.append(node('h2',title))
  if(!rows.length){box.append(node('p','No activity in this range.'));return}
  box.append(t)
  for(const [i,row] of [headers,...rows].entries()){
    const tr=t.insertRow()
    for(const value of row){
      const td=node(i?'td':'th')
      td.append(value??0)
      tr.append(td)
    }
  }
}
function chart(){
  if(!data)return
  const key=$('metric').value
  const points=[]
  for(let t=+query.from;t<+query.to;t+=day){
    const name=date(t)
    points.push([name,data.trend.find(r=>r.name===name)?.[key]||0])
  }
  const max=Math.max(1,...points.map(p=>p[1]))
  $('bars').replaceChildren()
  for(const [name,n] of points){
    const b=node('button')
    b.style.height=Math.max(1,n/max*100)+'%'
    b.title=name+' · '+n+' '+key
    b.setAttribute('aria-label',b.title)
    b.onclick=b.onfocus=b.onmouseenter=()=>$('readout').textContent=b.title
    $('bars').append(b)
  }
  $('bars').lastChild.onclick()
  $('axis').replaceChildren(node('p',points[0][0]),node('p',points.at(-1)[0]))
}
$('metric').onchange=chart
function sessionButton(id){
  const b=node('button',id.slice(0,8))
  b.onclick=action(async()=>{
    const v=version
    const result=await api('/report?'+new URLSearchParams({...query,session:id}))
    if(v!==version)return
    const box=$('detail')
    box.hidden=false
    box.replaceChildren()
    table(box,'Session '+id.slice(0,8)+' · first 1,000 events',['UTC','Page','Event','Detail'],result.timeline.map(r=>[
      stamp(r.time),r.host+r.path,r.type,[r.label,r.campaign,r.value?(r.type==='depth'?r.value+'%':duration(r.value)):''].join(' ')]))
    box.scrollIntoView()
  })
  return b
}
function render(){
  const d=data,t=d.totals
  $('detail').hidden=true
  $('login').hidden=true
  $('app').hidden=false
  $('stats').replaceChildren()
  for(const [label,value] of Object.entries({'Visitors':t.visitors,'Returning':d.returning,'Page views':t.views,'Sessions':t.sessions,'Active · 1m':t.live,'Avg / view':duration(t.ms/(t.views||1))})){
    const box=node('aside')
    box.append(node('p',label),node('strong',value||0))
    $('stats').append(box)
  }
  chart()
  const grid=$('tables')
  grid.replaceChildren()
  for(const [key,title] of Object.entries({hosts:'Websites',pages:'Pages',sections:'Section visibility',clicks:'Interactions',sources:'Referring hosts',utms:'UTM · source | medium | campaign | term | content',devices:'Device · browser · OS',campaigns:'Tagged arrivals'})){
    const extra=key==='pages'
    if(key==='sections')table(grid,title,['Section','Views reached','Visible time'],d.sections.map(r=>[r.name,r.views,duration(r.ms)]))
    else if(key==='clicks')table(grid,title,['Control','Clicks'],d.clicks.map(r=>[r.name,r.hits]))
    else table(grid,title,['Name','Visitors','Views','Sessions',...(extra?['Max scroll','Active']:[])],d[key].map(r=>[r.name,r.visitors,r.views,r.sessions,...(extra?[(r.depth||0)+'%',duration(r.ms)]:[])]))
  }
  table(grid,'Recent sessions · select to inspect',['Session','Last event UTC','Views','Active'],d.sessions.map(r=>[sessionButton(r.name),stamp(r.latest),r.views,duration(r.ms)]))
  $('links').replaceChildren()
  $('ref').options.length=1
  for(const l of d.links)$('ref').add(new Option(l.name+' · '+l.code,l.code))
  $('ref').value=query.ref
  table($('links'),'Saved links',['Alias','Share URL'],d.links.map(l=>[l.name,'https://'+l.host+l.path+'?ref='+l.code]))
  if(!$('destination').length)for(const [host,paths] of Object.entries(d.sites)){
    $('site').add(new Option(host,host))
    for(const path of paths)$('destination').add(new Option(host+path,JSON.stringify({host,path})))
  }
}
async function load(){
  const next={from:$('from').valueAsNumber,to:$('to').valueAsNumber+day,host:$('site').value,ref:$('ref').value}
  if(next.from>=next.to||next.to-next.from>366*day)throw Error('Choose 1–366 days.')
  const v=++version
  const result=await api('/report?'+new URLSearchParams(next))
  if(result&&v===version){query=next;data=result;render()}
}
$('filters').onsubmit=action(load)
$('unlock').onsubmit=action(async()=>{await api('/login',{token:$('token').value});$('token').value='';await load()})
$('logout').onclick=action(async()=>{await api('/logout',{});location.reload()})
$('create').onsubmit=action(async()=>{
  await api('/links',{...JSON.parse($('destination').value),code:$('code').value,name:$('alias').value})
  $('create').reset()
  await load()
})
action(load)()
