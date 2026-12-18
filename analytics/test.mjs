import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {randomUUID} from 'node:crypto'
const token=randomUUID(), origin='https://analytics.prakharmahant.me'
if(!process.env.TEST_DATABASE_URL)throw Error('Set TEST_DATABASE_URL to a fresh disposable Neon branch')
const server=spawn(process.execPath,['analytics/local.mjs'],{env:{...process.env,DATABASE_URL:process.env.TEST_DATABASE_URL,CRON_SECRET:token,ADMIN_TOKEN:token,PORT:'18921',SITES:'',TRUST_PROXY:'0'},stdio:['ignore','pipe','inherit']})
try{
 await once(server.stdout,'data')
 const call=(path,data,headers={})=>fetch('http://127.0.0.1:18921/'+path,{method:data?'POST':'GET',body:data?JSON.stringify(data):undefined,headers:{origin,...headers}})
 const link={code:'t'+randomUUID(),host:'pitch.prakharmahant.me',path:'/tastedubs/',name:'Test'}
 const url='report?from=0&to='+(Date.now()+60000)
 assert.equal((await call(url)).status,401)
 assert.equal((await call('login',{token:'bad'})).status,401)
 assert.equal((await call('login',{token},{origin:'https://evil.example'})).status,403)
 const login=await call('login',{token})
 const admin={cookie:login.headers.get('set-cookie').split(';')[0]}
 assert.equal((await call('links',link,admin)).status,204)
 assert.equal((await call('links',link,admin)).status,409)
 assert.equal((await call('purge')).status,403)
 assert.equal((await call('purge',null,{authorization:'Bearer '+token})).status,204)
 const event={id:randomUUID(),visitor:randomUUID(),session:randomUUID(),page:randomUUID(),path:'/tastedubs/',time:Date.now(),type:'view',label:'',value:0,campaign:link.code}
 const pitch={origin:'https://pitch.prakharmahant.me'}
 assert.equal((await call('collect',[event])).status,403)
 assert.equal((await call('collect',[{...event,path:'/private'}],pitch)).status,400)
 assert.equal((await call('collect',[{...event,id:randomUUID()}],{...pitch,'user-agent':'WhatsApp'})).status,204)
 assert.equal((await call('collect',[event,event],pitch)).status,204)
 assert.equal((await call('collect',[{...event,id:randomUUID(),page:randomUUID(),campaign:'',path:'/'}],{origin:'https://prakharmahant.me'})).status,204)
 const report=await (await call(url+'&ref='+link.code,null,admin)).json()
 assert.equal(report.links[0].code,link.code)
 const detail=await (await call('api/analytics?route=report&from=0&to='+(Date.now()+60000)+'&session='+event.session,null,admin)).json()
 assert.equal(detail.timeline.length,2)
 assert.equal((await call('api/analytics?route=tracker.js')).status,200)
 assert.equal(report.trend[0].views,2)
 assert.deepEqual(report.totals,{visitors:1,views:2,sessions:1,ms:0,live:1})
 assert.equal(report.hosts.length,2)
 await call('logout',{},admin)
 assert.equal((await call(url,null,admin)).status,401)
 for(let i=0;i<6;i++)await call('login',{token:'wrong'})
 assert.equal((await call('login',{token})).status,429)
 console.log('API checks passed')
}finally{server.kill()}
