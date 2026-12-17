const {writeFileSync,mkdtempSync}=require('node:fs')
const {spawn}=require('node:child_process')
module.exports=function checkPage(html){
const dir=mkdtempSync('/tmp/runic-browser-')
writeFileSync(dir+'/test.html',html)
const browser=spawn(process.argv[2]||'chromium',['--headless','--disable-background-networking','--no-first-run','--user-data-dir='+dir+'/profile','--remote-debugging-pipe','about:blank'],{stdio:['ignore','ignore','inherit','pipe','pipe']})
let buffer='',id=0
const pending=new Map()
function send(method,params={},sessionId) {
  return new Promise((resolve,reject)=>{
    pending.set(++id,{resolve,reject})
    browser.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0')
  })
}
browser.stdio[4].setEncoding('utf8').on('data',chunk=>{
  const chunks=(buffer+chunk).split('\0')
  buffer=chunks.pop()
  for(const line of chunks) {
    const msg=JSON.parse(line)
    const entry=pending.get(msg.id)
    if(!entry) continue
    pending.delete(msg.id)
    if(msg.error) entry.reject(Error(msg.error.message))
    else entry.resolve(msg.result)
  }
})
async function run(){
  const {targetId}=await send('Target.createTarget',{url:'file://'+dir+'/test.html'})
  const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true})
  for(let i=0;i<100;i++){
    await new Promise(resolve=>setTimeout(resolve,100))
    const {result}=await send('Runtime.evaluate',{expression:'document.body?.innerText'},sessionId)
    if(!result.value) continue
    if(result.value!=='PASS') throw Error(result.value)
    console.log(process.argv[2],result.value)
    return
  }
  throw Error('No browser result')
}
const timer=setTimeout(()=>{browser.kill();process.exitCode=1},20000)
run().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>{
  clearTimeout(timer)
  browser.kill()
})
}
