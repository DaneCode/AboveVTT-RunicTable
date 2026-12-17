// Run with node tests/fog-browser.cjs [brave-browser|chromium].
const {readFileSync}=require('node:fs')
const path=require('node:path')
function extract(file,start,end) {
  const source=readFileSync(path.join(__dirname,'..',file),'utf8')
  const a=source.indexOf(start), b=source.indexOf(end,a)
  if(a<0 || b<0) throw Error('Missing '+start)
  return source.slice(a,b)
}
const script=`
const battle={allowed:()=>false,conditions:()=>false},reports=[]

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
require('./browser-runner.cjs')('<body><canvas id="fog_overlay" width="96" height="64"></canvas><script>'+script+'</script>')
