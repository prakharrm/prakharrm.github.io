import {readFileSync as read} from 'node:fs'
import https from 'node:https'
import http from 'node:http'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const token=randomUUID(),root='prakharmahant.me',base='https://analytics.'+root
if(!process.env.TEST_DATABASE_URL)throw Error('Set TEST_DATABASE_URL to a fresh disposable Neon branch')
const api=spawn(process.execPath,['local.mjs'],{env:{...process.env,ADMIN_TOKEN:token,DATABASE_URL:process.env.TEST_DATABASE_URL,PORT:'18923'},stdio:['ignore','pipe','inherit']})
await once(api.stdout,'data')
const proxy=https.createServer({key:read('.test-key.pem'),cert:read('.test-cert.pem')},(req,res)=>{
 const host=req.headers.host
 if(host===root && req.url==='/dashboard/')return res.end(read('../dashboard/index.html'))
 if(host===root||host==='pitch.'+root){
  res.setHeader('Content-Type','text/html')
  return res.end('<section id="hero"><button class="buy">Go</button></section><script defer src="'+base+'/tracker.js" data-path="'+(host===root?'/':'/tastedubs/')+'"></script>')
 }
 const out=http.request({hostname:'127.0.0.1',port:18923,path:req.url,headers:req.headers,method:req.method},r=>{
   res.writeHead(r.statusCode,r.headers);r.pipe(res)
 })
 req.pipe(out)
}).listen(18924,'127.0.0.1')
const chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless','--user-data-dir='+process.cwd()+'/.test-'+randomUUID(),'--no-first-run','--disable-background-networking','--no-proxy-server','--ignore-certificate-errors','--remote-debugging-port=0','--host-resolver-rules=MAP *.prakharmahant.me 127.0.0.1:18924, MAP prakharmahant.me 127.0.0.1:18924, MAP * ~NOTFOUND','--user-agent=Mozilla/5.0 Chrome/130','about:blank'],{windowsHide:true})
const timeout=setTimeout(()=>{chrome.kill();api.kill();process.exit(2)},90000)
try{
 const port=await new Promise(resolve=>chrome.stderr.on('data',s=>{const m=String(s).match(/127.0.0.1:(\d+)\//);if(m)resolve(m[1])}))
 const pages=await(await fetch('http://127.0.0.1:'+port+'/json')).json()
 const ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl)
 await once(ws,'open')
 let id=0
 function command(method,params){
  return new Promise(resolve=>{
   const key=++id
   ws.onmessage=e=>{const r=JSON.parse(e.data);if(r.id===key)resolve(r.result)}
   ws.send(JSON.stringify({method,params,id:key}))
  })
 }
 const wait=ms=>new Promise(r=>setTimeout(r,ms))
 const go=async url=>{await command('Page.navigate',{url});await wait(2500)}
 const js=async expression=>(await command('Runtime.evaluate',{expression,returnByValue:true})).result.value
 await go('https://pitch.'+root+'/tastedubs/?ref=browser001&utm_source=demo')
 await js('document.querySelector("button").click()')
 await go('https://'+root+'/')
 await go(base+'/dashboard')
 await js('document.querySelector("#token").value="'+token+'";document.querySelector("#unlock").requestSubmit()')
 await wait(4000)
 const stats=await js('Array.from(document.querySelectorAll("strong"),s=>s.textContent)')
 console.log(stats)
 assert.deepEqual(stats.slice(0,4),['1','0','2','1'])
 await js('document.querySelector("#alias").value="Demo";document.querySelector("#code").value="browser001";document.querySelector("#create").requestSubmit()')
 await wait(3000)
 await js('document.querySelector("#tables button").click()')
 await wait(3000)
 const contents=await js('document.body.innerText')
 for(const s of ['buy','hero','browser001','?ref=browser001','demo','depth'])assert.ok(contents.includes(s),s)
 await go('https://'+root+'/dashboard/')
 const tree=await command('Page.getFrameTree',{})
 assert.equal(tree.frameTree.childFrames[0].frame.url,base+'/dashboard')
 console.log('Chrome checks passed')
 await command('Browser.close',{})
}finally{clearTimeout(timeout);chrome.kill();api.kill();proxy.closeAllConnections();proxy.close()}
