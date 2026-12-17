// Run with node tests/fog-browser.cjs [brave-browser|chromium].
const {readFileSync,writeFileSync,mkdtempSync}=require('node:fs')
const {spawn}=require('node:child_process')
const path=require('node:path')
const dir=mkdtempSync('/tmp/runic-fog-')
function extract(file,start,end) {
  const source=readFileSync(path.join(__dirname,'..',file),'utf8')
  const a=source.indexOf(start), b=source.indexOf(end,a)
  if(a<0 || b<0) throw Error('Missing '+start)
  return source.slice(a,b)
}
const script=`
${extract('Fog.js','function redraw_fog()', 'function redraw_text()')}
${extract('Fog.js','function elevationAtPixel(', 'function redraw_drawn_light')}
${extract('selfhost/live.js','  const ids=new Map()', '  function display(')}
function check(value,label) {if(!value) throw Error(label)}
try {
  const fog=document.querySelector('canvas')
  const scene=window.CURRENT_SCENE_DATA={id:'a',scale_factor:.5,conversion:1}
  window.FOG_OF_WAR=true
  window.TOKEN_OBJECTS={left:{options:{id:'left',left:6,top:6,size:4}},right:{options:{id:'right',left:38,top:6,size:4}}}
  const original=CanvasRenderingContext2D.prototype.getImageData
  CanvasRenderingContext2D.prototype.getImageData=function(...args){
    const image=original.apply(this,args)
    for(let i=3;i<image.data.length;i+=4) image.data[i]+=image.data[i]<4?2:-2
    return image
  }
  window.REVEALED=[[0,0,0,0,2,0]]
  check(project(scene,fog).tokens.length===0,'uninitialized canvas')
  redraw_fog()
  check(project(scene,fog).tokens.length===2,'reveal all at half scale')
  window.REVEALED.push([0,0,24,32,0,1,.5])
  redraw_fog()
  const hidden=project(scene,fog)
  check(hidden.tokens.length===1 && !frame.clear(.16,.25) && frame.clear(.84,.25),'hide rectangle')
  check(hidden.image.startsWith('data:image/webp'),'guest image')
  window.REVEALED.push([0,0,24,32,0,0,.5])
  redraw_fog()
  check(project(scene,fog).tokens.length===2,'reveal rectangle')
  const ctx=fog.getContext('2d')
  ctx.fillStyle='rgba(0,0,0,0.004)'
  ctx.fillRect(10,10,20,20)
  check(project(scene,fog).tokens.length===1,'faint fog')
  check(project({...scene,id:'b'},fog).tokens.length===0,'scene transition')
  window.REVEALED=[]
  redraw_fog()
  check(project(scene,fog).tokens.length===0,'hide all')
  const heights={'rgba(100,154,0,1)':10,'rgba(104,150,0,1)':20}
  check(elevationAtPixel([101,153,1,255],0,heights)===10,'noise')
  check(elevationAtPixel([102,152,0,255],0,heights)===undefined,'tie')
  check(elevationAtPixel([100,154,0,0],0,heights)===undefined,'transparent')
  document.body.textContent='PASS'
} catch(error){ document.body.textContent=error.stack }
`
writeFileSync(dir+'/test.html','<body><canvas id="fog_overlay" width="96" height="64"></canvas><script>'+script+'</script>')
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
