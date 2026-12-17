const fs=require('node:fs')
const read=file=>fs.readFileSync(__dirname+'/../selfhost/'+file+'.js','utf8')
require('./browser-runner.cjs')(`<body><details open><section id="battle"></section></details>
<script>
${read('combat')}
${read('combat-panel')}
const check=(condition,msg)=>{if(!condition)throw Error(msg)}
try{
  const token=id=>({
    options:{id,name:id,hitPointInfo:{current:18},custom_conditions:[]},
    get baseHp(){return this.options.hitPointInfo.current},maxHp:20,tempHp:0,ac:14,
    isPlayer:()=>true,hasCondition(name){return this.options.custom_conditions.some(c=>c.name===name)},
    place_sync_persist(){this.updated=true}
  })
  const actor=token('a'),target=token('b')
  window.DM=true
  window.CURRENT_SCENE_DATA={id:'scene'}
  window.TOKEN_OBJECTS={a:actor,b:target}
  const frame={publicTokens:new Map([['x',actor],['y',target]]),actors:new Set(['x']),labels:new Map([['x','Hero'],['y','Enemy']])}
  const panel=runicCombatPanel(document,()=>frame,()=>{})
  const el=id=>document.getElementById(id)
  el('enabled').click()
  el('allowGuests').click()
  const proposal={id:'q',until:Date.now()+90000,actor:'x',target:'y',name:'Guest',kind:'damage',amount:'6',damageType:'fire',bonus:0,mode:'normal'}
  panel.review(proposal,frame)
  check(!target.updated,'no automatic approval')
  check(el('resolve').disabled,'review before approve')
  el('review').click()
  frame.publicTokens.delete('y')
  el('resolve').click()
  check(!target.updated,'hidden target')
  frame.publicTokens.set('y',target)
  el('resolve').click()
  el('resolve').click()
  check(target.baseHp===12 && panel.result.text.includes('Hero → Enemy'),'approve once')
  panel.sent(panel.result)
  el('undo').click()
  check(target.baseHp===18,'undo')
  el('concentration').click()
  el('turns').value=2
  el('schedule').click()
  for(let i=0;i<3;i++) window.dispatchEvent(new CustomEvent('runic-turn',{detail:{start:'b',end:'a'}}))
  check(target.baseHp===6 && !target.options.runicCombat.effect,'two turns')
  check(target.options.runicCombat.pending.length===2,'concentration prompts')
  el('con').value=20
  el('save').click()
  check(target.options.runicCombat.pending.length===1,'resolve pending save')
  el('resolve').click()
  window.dispatchEvent(new CustomEvent('runic-turn',{detail:{start:'b'}}))
  check(el('kind').value==='death' && target.baseHp===0,'death prompt')
  el('conditionRules').click()
  el('target').value='a'
  el('target').onchange()
  el('concentration').click()
  el('target').value='b'
  el('target').onchange()
  el('condition').value='Stunned'
  el('link').checked=true
  el('addCondition').click()
  check(target.options.runicCombat.conditions[0].source==='a','link condition')
  el('target').value='a'
  el('target').onchange()
  el('concentration').click()
  check(!target.options.runicCombat.conditions.length,'release linked condition')
  el('undo').click()
  check(target.options.runicCombat.conditions.length===1 && actor.hasCondition('Concentration(Reminder)'),'undo link')
  el('actor').value='b'
  el('kind').value='attack'
  el('kind').onchange()
  el('resolve').click()
  check(el('battleLog').textContent.includes('prevents actions'),'incapacitated')
  el('override').click()
  el('kind').value='damage'
  el('amount').value='1'
  el('resolve').click()
  check(actor.baseHp===17 && !el('override').checked,'single roll override')
  el('target').value='b'
  el('target').onchange()
  el('link').checked=false
  el('duration').value='1'
  el('addCondition').click()
  window.dispatchEvent(new CustomEvent('runic-turn',{detail:{start:'a',end:'b'}}))
  check(!target.options.runicCombat.conditions.length,'end of turn expiration')
  document.body.textContent='PASS'
}catch(error){document.body.textContent=error.stack}
</script></body>`)
