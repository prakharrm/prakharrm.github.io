import {neon} from '@neondatabase/serverless'
import {createHmac,randomBytes, timingSafeEqual,createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'

const env=process.env
const secret=env.ADMIN_TOKEN || ''
const origin='https://analytics.prakharmahant.me'
const sites=JSON.parse(env.SITES || '{"pitch.prakharmahant.me":["/tastedubs/"],"prakharmahant.me":["/"]}')
const days=Number(env.RETENTION_DAYS || 90)
if(secret.length<32 || !Number.isInteger(days) || days<1) throw Error('Check ADMIN_TOKEN and RETENTION_DAYS')
for(const host of Object.keys(sites)) if(!/^([a-z0-9-]+\.)*prakharmahant\.me$/.test(host)) throw Error('Invalid host')
const sql=neon(env.DATABASE_URL)
const digest=value=>createHmac('sha256',secret).update(value).digest('hex')
async function allowed(kind,ip){
  const bucket=digest(kind+':'+ip+':'+Math.floor(Date.now()/60000))
  const [result]=await sql`INSERT INTO portfolio_analytics.limits AS l VALUES (${bucket},1,now()+interval '2 minutes')
    ON CONFLICT(bucket) DO UPDATE SET hits=l.hits+1 RETURNING hits`
  return result.hits <= (kind==='login'?6:180)
}
async function purge(){
  await sql.transaction([
    sql`DELETE FROM portfolio_analytics.events WHERE time < ${Date.now()-days*86400000}`,
    sql`DELETE FROM portfolio_analytics.limits WHERE expires < now()`,
    sql`DELETE FROM portfolio_analytics.admin_sessions WHERE expires < now()`
  ])
}
const slug=s=>typeof s==='string' && /^[a-zA-Z][\w-]{0,47}$/.test(s)
const uuid=s=>typeof s==='string' && /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/.test(s)
const hash=s=>createHash('sha256').update(s).digest()
function row(e,host,ua){
  const {id,visitor,session,page,path,time,type,label,value,campaign='',utm='',source=''}=e
  if(![id,visitor,session,page].every(uuid)||!sites[host].includes(path)||!Number.isSafeInteger(time)
    ||time<Date.now()-3600000||time>Date.now()+60000||!Number.isInteger(value)
    ||!['view','click','active','section','depth'].includes(type)
    ||(['section','click'].includes(type)?!slug(label):label!=='')
    ||(['view','click'].includes(type)?value!==0:value<1||value>(type==='depth'?100:15000))
    ||(campaign!==''&&!slug(campaign))||typeof utm!=='string'||utm.split('|').length>5
    ||utm.split('|').some(s=>s&&!slug(s))||typeof source!=='string'||source.length>253||!/^[a-z0-9.-]*$/.test(source)) throw Error()
  const match=rules=>rules.find(([re])=>re.test(ua))?.[1] || 'Other'
  return [id,visitor,session,page,host,path,time,type,label,value,type==='view'?campaign:'',utm,source,
    /ipad|tablet|android(?!.*mobile)/i.test(ua)?'Tablet':/mobile/i.test(ua)?'Mobile':'Desktop',
    match([[/Edg/,'Edge'],[/Firefox|FxiOS/,'Firefox'],[/Chrome|CriOS/,'Chrome'],[/Safari/,'Safari']]),
    match([[/Android/,'Android'],[/iPhone|iPad/,'iOS'],[/Windows/,'Windows'],[/Mac/,'macOS'],[/Linux/,'Linux']])]
}
async function report(q){
  const from=Number(q.get('from')),to=Number(q.get('to')),host=q.get('host')||'',ref=q.get('ref')||''
  if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from>=to) throw Error()
  const filter=` FROM portfolio_analytics.events AS events WHERE time >= $1 AND time < $2 AND ($3='' OR host=$3)
    AND ($4='' OR session IN (SELECT session FROM portfolio_analytics.events WHERE campaign=$4))`
  const run=(select,tail='',...args)=>sql.query('SELECT '+select+filter+' '+tail,[from,to,host,ref,...args])
  const metrics=`count(distinct visitor)::int visitors,count(*) FILTER (WHERE type='view')::int views,
    count(distinct session)::int sessions,coalesce(sum(value) FILTER (WHERE type='active'),0)::float8 ms`
  const group=(key,where='')=>run(key+' AS name,'+metrics,where+' GROUP BY 1 ORDER BY views DESC LIMIT 100')
  const sid=q.get('session')
  if(sid&&!uuid(sid))throw Error()
  const queries={links:sql`SELECT * FROM portfolio_analytics.links ORDER BY created DESC`,
    totals:run(metrics+`,count(distinct case when type in ('view','active','click') and time> ${Date.now()-60000} then visitor end)::int live`),
    returning:run('count(distinct visitor)::int n',`AND EXISTS(SELECT 1 FROM portfolio_analytics.events old WHERE old.visitor=events.visitor AND old.session<>events.session AND old.time<events.time AND old.type='view')`),
    trend:run("to_char(to_timestamp(time/1000) AT TIME ZONE 'UTC','YYYY-MM-DD') name,"+metrics,"GROUP BY 1 ORDER BY 1"),
    hosts:group('host'),pages:run("host||path name,"+metrics+",max(case when type='depth' then value end) depth",'GROUP BY 1 ORDER BY views DESC'),
    sections:run("label name,count(distinct page) views,sum(value) ms","AND type='section' GROUP BY label ORDER BY ms DESC"),
    clicks:run("label name,count(*) hits","AND type='click' GROUP BY label ORDER BY hits DESC"),
    sources:group("coalesce(nullif(source,''),'Direct')","AND type='view'"),
    utms:group("utm","AND type='view' AND replace(utm,'|','')<>''"),
    devices:group("device||' · '||browser||' · '||os","AND type='view'"),
    campaigns:group('campaign',"AND campaign<>''"),
    sessions:run('session name,max(time)::float8 latest,'+metrics,'GROUP BY session ORDER BY latest DESC LIMIT 100'),
    timeline:sid?run('time::float8 AS time,host,path,type,label,value,campaign','AND session=$5 ORDER BY time,seq LIMIT 1000',sid):sql`SELECT 1 WHERE false`}
  const results=await sql.transaction(Object.values(queries),{isolationLevel:'RepeatableRead',readOnly:true})
  const data=Object.fromEntries(Object.keys(queries).map((key,i)=>[key,results[i]]))
  return {sites,days,...data,totals:data.totals[0],returning:data.returning[0].n}
}
const assets={'/dashboard':['dashboard.html','text/html'],'/dashboard.js':['dashboard.js','text/javascript'],
 '/tracker.js':['tracker.js','text/javascript'],'/privacy':['privacy.html','text/html'],'/privacy.js':['privacy.js','text/javascript']}
export default async function handler(req,res){
  const send=(status,data)=>{res.writeHead(status);res.end(JSON.stringify(data))}
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Type','application/json')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'unsafe-inline'; frame-ancestors https://prakharmahant.me; base-uri 'none'; form-action 'self'")
  try{
    const {pathname,searchParams:q}=new URL(req.url,origin)
    const p=pathname==='/api/analytics'?'/'+(req.query?.route||q.get('route')):pathname
    if(p==='/purge'){
      if(req.method!=='GET'||!env.CRON_SECRET||!timingSafeEqual(hash(req.headers.authorization||''),hash('Bearer '+env.CRON_SECRET)))return send(403)
      await purge()
      return send(204)
    }
    const h=req.headers,post=req.method==='POST'
    if(p==='/privacy'){
      res.setHeader('Content-Type','text/html; charset=utf-8')
      return res.end(readFileSync(new URL('privacy.html',import.meta.url),'utf8').replace('configured by the administrator',days+' days'))
    }
    if(req.method==='GET'&&Object.hasOwn(assets,p)){
      const [file,mime]=assets[p]
      res.setHeader('Content-Type',mime+'; charset=utf-8')
      return res.end(readFileSync(new URL(file,import.meta.url)))
    }
    const collect=p==='/collect'
    const host=Object.keys(sites).find(x=>h.origin==='https://'+x)
    if(collect){
      if(!post||!host)return send(403)
      res.setHeader('Access-Control-Allow-Origin',h.origin)
      if(/bot|spider|crawl|preview|facebookexternalhit|whatsapp|slack|headless|curl|wget/i.test(h['user-agent']||'')||h['sec-gpc']==='1'||h.dnt==='1')return send(204)
    }else if(post && h.origin!==origin)return send(403)
    const ip=env.VERCEL?h['x-real-ip']:req.socket.remoteAddress
    if(!await allowed(p==='/login'?'login':collect?'collect':'admin',ip))return send(429)
    let body
    if(post){
      let raw=''
      if(req.body!==undefined){
        raw=typeof req.body==='string'?req.body:Buffer.isBuffer(req.body)?req.body.toString():JSON.stringify(req.body)
        if(raw.length>32768)return send(413)
      }else{
        req.setEncoding('utf8')
        for await(const chunk of req){raw+=chunk;if(raw.length>32768)return send(413)}
      }
      body=JSON.parse(raw)
    }
    if(collect){
      if(!Array.isArray(body)||!body.length||body.length>40)return send(400)
      const rows=body.map(e=>row(e,host,h['user-agent']||''))
      await sql.transaction(rows.map(r=>sql.query(
        'INSERT INTO portfolio_analytics.events (id,visitor,session,page,host,path,time,type,label,value,campaign,utm,source,device,browser,os) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) ON CONFLICT(id) DO NOTHING',r)))
      return send(204)
    }
    if(post&&p==='/login'){
      if(typeof body.token!=='string'||!timingSafeEqual(hash(body.token),hash(secret)))return send(401)
      const token=randomBytes(32).toString('hex')
      await sql`INSERT INTO portfolio_analytics.admin_sessions VALUES (${digest(token)},now()+interval '8 hours')`
      res.setHeader('Set-Cookie','__Host-admin='+token+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800')
      return send(204)
    }
    const token=h.cookie?.match(/(?:^|; )__Host-admin=([a-f0-9]{64})/)?.[1]
    if(!token||!(await sql`SELECT 1 FROM portfolio_analytics.admin_sessions WHERE digest=${digest(token)} AND expires>now()`).length)return send(401)
    if(post&&p==='/logout'){await sql`DELETE FROM portfolio_analytics.admin_sessions WHERE digest=${digest(token)}`;return send(204)}
    if(post&&p==='/links'){
      const {code,name,host,path}=body
      if(!slug(code)||typeof name!=='string'||!name.trim()||name.length>80||!Object.hasOwn(sites,host)||!sites[host].includes(path))return send(400)
      return send((await sql`INSERT INTO portfolio_analytics.links(code,name,host,path) VALUES (${code},${name},${host},${path}) ON CONFLICT DO NOTHING RETURNING code`).length?204:409)
    }
    if(req.method==='GET'&&p==='/report')return send(200,await report(q))
    send(404)
  }catch(err){
    if(err.name==='NeonDbError'||err.code){console.error('Database request failed',err.code||err.name);return send(500)}
    send(400)
  }
}
