// Shared by the DM panel and the rule tests. No campaign data leaves this module.
const runicRules=(()=>{
  const types='untyped acid bludgeoning cold fire force lightning necrotic piercing poison psychic radiant slashing thunder'.split(' ')
  function die(sides){
    const limit=2**32-(2**32%sides)
    const bytes=new Uint32Array(1)
    do crypto.getRandomValues(bytes); while(bytes[0]>=limit)
    return bytes[0]%sides+1
  }
  function amount(value,critical,roll){
    if(/^[1-9]\d{0,3}$/.test(value)) return Number(value)
    const match=/^([1-9]|1\d|20)d(4|6|8|10|12|20|100)([+-]\d{1,3})?$/.exec(value)
    if(!match) throw Error('Enter a positive amount or dice such as 2d6+3 (up to 20 dice).')
    let total=Number(match[3]||0)
    for(let i=0;i<Number(match[1])*(critical?2:1);i++) total+=roll(Number(match[2]))
    return Math.max(0,total)
  }
  function defense(monster,type,config){
    if(!monster || type==='untyped') return 'normal'
    const found=new Set()
    for(const id of monster.damageAdjustments||[]){
      const entry=config?.damageAdjustments?.find(d=>d.id===id)
      if(entry?.name?.toLowerCase()===type) found.add(Number(entry.type))
    }
    for(const [i,key] of ['damage_resistances','damage_immunities','damage_vulnerabilities'].entries()){
      const raw=monster[key] || monster.resistances_and_immunities?.[key+'_display']
      // Do not infer conditional defenses such as nonmagical weapon damage.
      if(typeof raw==='string' && raw.toLowerCase().split(',').every(s=>types.includes(s.trim())) &&
        raw.toLowerCase().split(',').some(s=>s.trim()===type)) found.add(i+1)
    }
    return found.has(2)?'immune':found.has(1)===found.has(3)?'normal':found.has(1)?'resist':'vulnerable'
  }
  const conditions=['Blinded','Frightened','Incapacitated','Invisible','Paralyzed','Poisoned','Prone','Restrained','Stunned','Unconscious']
  const disables=['Incapacitated','Paralyzed','Stunned','Unconscious','Petrified']
  function active(options){
    const values=[...(options.conditions||[]),...(options.custom_conditions||[]),...(options.runicCombat?.conditions||[])]
    return new Set(values.filter(c=>c && !(parseInt(c.duration)<=0)).map(c=>c.name||c))
  }
  // Estimate square-grid distance between the nearest occupied squares.
  function nearby(actor,target,scene){
    const x=Number(scene?.hpps),y=Number(scene?.vpps)||x,feet=Number(scene?.fpsq)
    if(!(x>0 && y>0 && feet>0) || (scene.gridType && scene.gridType!=1) ||
      (scene.upsq && !/^ft\.?$|^feet$/i.test(scene.upsq))) return null
    function gap(axis,grid){
      const center=t=>parseFloat(t[axis])+Number(t.size)/2
      const extra=t=>Math.max(0,Number(t.size)/grid-1)/2
      return Math.abs(center(actor)-center(target))/grid-extra(actor)-extra(target)
    }
    const distance=Math.max(gap('left',x),gap('top',y))*feet
    return Number.isFinite(distance)?distance<=5.001:null
  }
  function modifiers(actor,target,{kind,mode='normal',near,fear,override}){
    const reasons=[],plus=[],minus=[]
    const blocked=disables.find(c=>actor.has(c))
    if(override || kind==='death') return {mode,critical:false,reasons:override?['DM override']:[]}
    if(blocked) return {blocked:true,reasons:[blocked+' prevents actions and reactions']}
    if(!['attack','check'].includes(kind)) return {mode,reasons}
    if(mode==='advantage' || actor.has('Advantage')) plus.push('actor advantage')
    if(mode==='disadvantage' || actor.has('Disadvantage')) minus.push('actor disadvantage')
    if(actor.has('Poisoned')) minus.push('poisoned actor')
    if(actor.has('Frightened')){
      if(fear) minus.push('fear source visible')
      else reasons.push('fear source treated as unseen')
    }
    let critical=false
    if(kind==='attack'){
      for(const c of ['Blinded','Restrained','Prone']) if(actor.has(c)) minus.push(c+' actor')
      if(actor.has('Invisible')) plus.push('invisible actor')
      for(const c of ['Blinded','Restrained','Paralyzed','Stunned','Unconscious']) if(target.has(c)) plus.push(c+' target')
      if(target.has('Invisible')) minus.push('invisible target')
      if(target.has('Prone') || target.has('Paralyzed') || target.has('Unconscious')){
        if(near==null) return {blocked:true,reasons:['Choose distance for this target.']}
        if(target.has('Prone')) (near?plus:minus).push('prone target '+(near?'within 5 ft':'beyond 5 ft'))
        critical=near && (target.has('Paralyzed') || target.has('Unconscious'))
        if(critical) reasons.push('Critical on hit within 5 ft')
      }
    }
    if(plus.length) reasons.push('Advantage from '+plus.join(', '))
    if(minus.length) reasons.push('Disadvantage from '+minus.join(', '))
    if(plus.length && minus.length) reasons.push('Opposing modifiers cancel')
    mode=plus.length && !minus.length?'advantage':minus.length && !plus.length?'disadvantage':'normal'
    return {mode,critical,reasons}
  }
  function expire(list,phase,roll=die){
    const log=[],keep=[]
    for(const condition of list){
      if(condition.phase!==phase){keep.push(condition);continue}
      const c={...condition}
      if(c.dc){
        const total=roll(20)+c.bonus
        log.push(c.name+' save '+total+' vs DC '+c.dc+(total>=c.dc?' passed':' failed'))
        if(total>=c.dc) continue
      }
      if(c.turns && --c.turns===0) log.push(c.name+' expired')
      else keep.push(c)
    }
    return {keep,log}
  }
  function d20(mode,roll=die){
    const n=roll(20)
    return mode==='advantage'?Math.max(n,roll(20)):mode==='disadvantage'?Math.min(n,roll(20)):n
  }
  function resolve(state,a,roll=die){
    const s=structuredClone(state)
    if(![s.hp,s.temp,s.max].every(Number.isInteger) || s.max<=0 || s.hp<0 || s.temp<0) throw Error('Set the target’s current and maximum HP first.')
    if(s.hp>0) delete s.death
    const d=s.death||{success:0,failure:0}
    if(d.dead) throw Error('Reset death saves before reviving this token.')
    const lines=[]
    if(a.kind==='death'){
      if(s.hp!==0 || d.stable) throw Error('Death saves require an unstable token at 0 HP.')
      const n=roll(20)
      if(n===20) {s.hp=1;delete s.death;lines.push('Natural 20 · restored 1 HP')}
      else {
        if(n>=10) d.success++
        else d.failure+=n===1?2:1
        d.failure=Math.min(3,d.failure)
        d.dead=d.failure>=3
        d.stable=d.success>=3
        s.death=d
        lines.push('Death save '+n+' · '+d.success+' successes, '+d.failure+' failures'+(d.dead?' · dead':d.stable?' · stable':''))
      }
      return {state:s,text:lines.join(' ')}
    }
    let critical=false
    if(a.kind==='attack'){
      if(!Number.isInteger(a.bonus) || Math.abs(a.bonus)>50 || !Number.isInteger(a.ac) || a.ac<1 || a.ac>100)
        throw Error('Check the attack bonus and target AC.')
      const n=d20(a.mode,roll)
      const hit=n===20 || (n!==1 && n+a.bonus>=a.ac)
      critical=hit && (n===20 || !!a.critical)
      lines.push('d20 '+n+' → '+(n+a.bonus)+' · '+(critical?'critical hit':hit?'hit':'miss'))
      if(!hit) return {state:s,text:lines[0]}
    }
    const raw=amount(a.amount,critical,roll)
    if(a.kind==='heal'){
      s.hp=Math.min(s.max,s.hp+raw)
      if(s.hp>0) delete s.death
      return {state:s,text:'Healed '+(s.hp-state.hp)+' HP'}
    }
    if(!['attack','damage'].includes(a.kind)) throw Error('Unknown action')
    const multiplier={normal:1,resist:.5,immune:0,vulnerable:2}[a.defense]
    if(!Number.isFinite(multiplier) || !types.includes(a.damageType)) throw Error('Check the damage type and defense.')
    const damage=Math.floor(raw*multiplier)
    lines.push(damage+' '+a.damageType+' damage')
    if(damage){
      const loss=Math.max(0,damage-s.temp)
      s.temp=Math.max(0,s.temp-damage)
      s.hp=Math.max(0,s.hp-loss)
      if(s.hp===0){
        if(state.hp===0){
          if(d.stable) {d.success=0;d.failure=0;d.stable=false}
          d.failure=Math.min(3,d.failure+(critical?2:1))
        }
        d.dead=d.failure>=3 || loss-state.hp>=s.max
        s.death=d
        lines.push(d.dead?'dead':'at 0 HP')
        s.concentrating=false
      } else if(s.concentrating){
        const dc=Math.max(10,Math.floor(damage/2))
        if(Number.isInteger(a.con)){
          const total=roll(20)+a.con
          s.concentrating=total>=dc
          lines.push('Concentration '+total+' vs DC '+dc+' · '+(s.concentrating?'held':'lost'))
        } else {
          s.pending=[...(s.pending||[]),dc]
          lines.push('Concentration save needed · DC '+dc)
        }
      }
    }
    if(!s.concentrating) delete s.pending
    return {state:s,text:lines.join(' · '),raw}
  }
  return {types,resolve,defense,die,conditions,active,nearby,modifiers,expire,d20}
})()
if(typeof module!=='undefined' && module.exports) module.exports=runicRules
