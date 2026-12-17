// The DM is the only writer. Guest requests populate the same editable controls.
function runicCombatPanel(root,refresh,send){
  const el=id=>root.querySelector('#'+id)
  el('battle').innerHTML=`
    <style>
      #battle {border-block:1px solid #45626b;padding:9px 0;margin:8px 0}
      #battle label {display:block;margin:4px 0}
      #battle select,#battle input:not([type=checkbox]) {width:100%;box-sizing:border-box;background:#10232c;color:white;border:1px solid #56737a;padding:5px;border-radius:4px;font:inherit}
      #battle .pair {display:grid;grid-template-columns:1fr 1fr;gap:6px}
      #battle [hidden]{display:none!important}
      #battle button:disabled {opacity:.5}
      #proposal,#battleLog {color:#ebc991;white-space:pre-line}
      #battleLog {max-height:100px;overflow:auto}
    </style>
    <label><input type="checkbox" id="enabled"> Combat automation</label>
    <div id="controls" hidden>
    <label><input type="checkbox" id="conditionRules"> Apply condition rules</label>
    <label><input type="checkbox" id="allowGuests"> Allow guest requests</label>
    <label><input type="checkbox" id="shareRolls"> Share results for visible tokens</label>
    <p id="proposal" hidden></p>
    <button id="review" hidden>Review guest action</button>
    <div class="pair"><label>Actor<select id="actor"></select></label><label>Target<select id="target"></select></label></div>
    <button id="pick">Target selected token</button>
    <p id="stats"></p>
    <div id="ruleOptions" hidden>
    <label>Attack distance<select id="range"><option value="auto">Estimate from grid</option><option value="near">Within 5 ft</option><option value="far">Beyond 5 ft</option></select></label>
    <label><input id="fear" type="checkbox"> Actor sees fear source</label>
    <label><input id="override" type="checkbox"> Ignore conditions for this roll</label>
    <p id="why"></p>
    </div>
    <label>Action<select id="kind"><option value="attack">Attack vs AC</option><option value="damage">Damage</option><option value="heal">Heal</option><option value="death">Death save for target</option></select></label>
    <div id="attackFields">
    <div class="pair"><label>Attack bonus<input type="number" id="bonus" value="0"></label><label>Target AC<input type="number" id="ac"></label></div>
    <select id="mode" aria-label="Attack roll"><option>normal</option><option>advantage</option><option>disadvantage</option></select></div>
    <label>Amount or dice<input id="amount" value="1d8" maxlength="12"></label>
    <div class="pair" id="damageFields">
    <label>Damage type<select id="damageType"></select></label>
    <label>Defense<select id="defense"><option value="auto">Auto</option><option>normal</option><option>resist</option><option>immune</option><option>vulnerable</option></select></label></div>
    <label>CON save bonus<input id="con" type="number" placeholder="Blank to prompt"></label>
    <button id="resolve">Roll & apply</button> <button id="reject" hidden>Decline</button>
    <p id="battleLog" role="status"></p>
    <div id="conditionControls" hidden>
    <div class="pair"><label>Check bonus<input id="checkBonus" type="number" value="0"></label><button id="check">Actor ability check</button></div>
    <label>Target condition<select id="condition"></select></label>
    <div class="pair"><label>Timing<select id="timing"><option value="end">Turn end</option><option value="start">Turn start</option></select></label>
    <label>Turns<input type="number" id="duration" min="1" max="100" placeholder="Unlimited"></label>
    <label>Save DC<input type="number" id="saveDC" placeholder="No save"></label>
    <label>Save bonus<input type="number" id="saveBonus" value="0"></label></div>
    <label><input type="checkbox" id="link"> End with actor’s concentration</label>
    <button id="addCondition">Set condition</button> <button id="removeCondition">Remove</button>
    <p id="effects"></p>
    </div>
    <button id="undo" disabled>Undo last change</button>
    <button id="resetDeath">Reset death saves</button>
    <button id="concentration">Start concentration</button>
    <button id="save" hidden>Roll concentration save</button>
    <div id="recurring">
    <label>Recurring damage or healing<select id="phase"><option value="start">Start of target’s turn</option><option value="end">End of target’s turn</option></select></label>
    <label>Turns<input type="number" min="1" max="100" id="turns" value="3"></label>
    <button id="schedule">Set effect</button> <button id="cancel">Clear effect</button>
    </div></div>`
  for(const c of runicRules.conditions) el('condition').add(new Option(c,c))
  for(const type of runicRules.types) el('damageType').add(new Option(type,type))
  const key='runic-combat:'+location.pathname
  const on=id=>el(id).checked
  const value=id=>el(id).value
  const selected=()=>window.TOKEN_OBJECTS?.[value('target')]
  const name=t=>t.options.name||'Token'
  const scene=()=>window.CURRENT_SCENE_DATA?.id
  const note=text=>{el('battleLog').textContent=(text+'\n'+el('battleLog').textContent).split('\n').slice(0,5).join('\n')}
  const guard=fn=>()=>{try {fn()} catch(e){note(e.message)}}
  let pending,waiting,result,undo,lastScene
  const state=t=>{
    const s=structuredClone(t.options.runicCombat||{})
    s.hp=t.baseHp
    s.max=t.maxHp
    s.temp=t.tempHp
    s.concentrating=t.hasCondition('Concentration(Reminder)')
    if(!s.concentrating) delete s.pending
    if(s.hp>0) delete s.death
    return s
  }
  function commit(t,s){
    const {hp,temp,max,concentrating,...extra}=s
    // Resolve concentration here, including damage absorbed by temporary HP.
    // The baseHp setter would also emit a second, different reminder.
    t.options.hitPointInfo={...t.options.hitPointInfo,current:hp,temp,maximum:max}
    t.options.runicCombat=extra
    const reminder='Concentration(Reminder)'
    if(t.hasCondition(reminder)!==concentrating){
      t.options.custom_conditions=(t.options.custom_conditions||[]).filter(c=>c.name!==reminder)
      if(concentrating) t.options.custom_conditions.push({name:reminder})
    }
    const other=window.all_token_objects?.[t.options.id]
    if(other && other!==t){
      for(const k of ['hitPointInfo','runicCombat','custom_conditions']) other.options[k]=structuredClone(t.options[k])
    }
    t.place_sync_persist(0)
  }
  function apply(t,s,text,publicText){
    const before=state(t)
    if(JSON.stringify(before)!==JSON.stringify(s)){
      const changes=[{t,before,next:s}]
      if(before.concentrating && !s.concentrating && on('conditionRules')){
        for(const token of Object.values(window.TOKEN_OBJECTS)){
          const next=token===t?s:state(token)
          if(!next.conditions?.some(c=>c.source===t.options.id)) continue
          if(token!==t) changes.push({t:token,before:state(token),next})
          next.conditions=next.conditions.filter(c=>c.source!==t.options.id)
          note(name(token)+' · concentration link ended')
        }
      }
      for(const change of changes){
        commit(change.t,change.next)
        change.after=JSON.stringify(state(change.t))
      }
      undo={changes,scene:scene()}
      el('undo').disabled=false
    }
    if(publicText && on('shareRolls')) send(t,publicText)
    note(name(t)+' · '+text)
    stats()
  }
  function monster(t){
    const o=t.options
    return window.cached_monster_items?.[o.monster]?.monsterData || window.cached_open5e_items?.[o.itemId]?.monsterData
  }
  function autoDefense(t,type){
    return runicRules.defense(monster(t),type,window.ddbConfigJson)
  }
  const acting=()=>window.TOKEN_OBJECTS?.[value('actor')]
  function rule(kind){
    const actor=acting(), target=selected()
    const mode=value('mode')
    if(!on('conditionRules') || !actor || !target) return {mode,reasons:[]}
    const near=value('range')==='auto'?runicRules.nearby(actor.options,target.options,window.CURRENT_SCENE_DATA):value('range')==='near'
    return runicRules.modifiers(runicRules.active(actor.options),runicRules.active(target.options),
      {kind,mode,near,fear:on('fear'),override:on('override')})
  }
  function resetRoll(){
    el('override').checked=false
    el('fear').checked=false
    el('range').value='auto'
  }
  function stats(){
    const t=selected()
    el('stats').textContent=''
    if(!t) return
    const s=state(t),d=s.death
    el('why').textContent=rule(value('kind')).reasons.join(' · ')
    el('effects').textContent=(s.conditions||[]).map(c=>c.name+' · '+c.phase+
      (c.turns?' × '+c.turns:'')+(c.dc?' · DC '+c.dc:'')+(c.source?' · concentration':'')).join(' / ')
    const lines=[s.hp+'/'+s.max+' HP'+(s.temp?' + '+s.temp+' temp':'')]
    if(d) lines.push(d.dead?'Dead':d.stable?'Stable':d.success+' saves, '+d.failure+' failures')
    if(s.pending?.length) lines.push('CON DC '+s.pending.join(', '))
    if(s.effect) lines.push(s.effect.kind+' '+s.effect.amount+' · '+s.effect.phase+' × '+s.effect.turns)
    el('stats').textContent=lines.join(' · ')
    el('concentration').textContent=s.concentrating?'End concentration':'Start concentration'
    el('save').hidden=!s.pending?.length
    el('defense').options[0].text='Auto · '+autoDefense(t,value('damageType'))
  }
  function targetChanged(){
    resetRoll()
    const t=selected()
    el('ac').value=t?.ac||''
    const con=t?.options.abilities?.[2]?.save ?? t?.options.customStat?.[2]?.save
    el('con').value=con!=null && con!=='' && Number.isInteger(Number(con))?Number(con):''
    el('defense').value='auto'
    stats()
  }
  function fields(){
    el('conditionControls').hidden=el('ruleOptions').hidden=!on('conditionRules')
    el('check').disabled=!!pending || !!waiting
    const kind=value('kind')
    el('attackFields').hidden=kind!=='attack'
    el('amount').parentElement.hidden=kind==='death'
    el('damageFields').hidden=['heal','death'].includes(kind)
    el('recurring').hidden=!!pending || !['damage','heal'].includes(kind)
    el('reject').hidden=el('proposal').hidden=!pending && !waiting
    el('review').hidden=!waiting
    el('resolve').disabled=!!waiting || !!result
    el('resolve').textContent=pending?'Approve & roll':'Roll & apply'
    for(const id of ['actor','target','pick','kind']) el(id).disabled=!!pending
    stats()
  }
  function populate(){
    if(lastScene!==scene()){
      lastScene=scene()
      undo=pending=waiting=result=null
      el('resolve').disabled=false
      el('undo').disabled=true
      el('battleLog').textContent=''
      fields()
    }
    const list=Object.values(window.TOKEN_OBJECTS||{}).filter(t=>t?.options && !t.options.combatGroupToken && !t.isAoe?.())
    for(const id of ['actor','target']){
      const select=el(id),old=select.value
      const items=list.map((t,i)=>[String(t.options.id),name(t)+' · '+(i+1)])
      const signature=JSON.stringify(items)
      if(select.dataset.list===signature) continue
      select.dataset.list=signature
      select.replaceChildren(...items.map(([id,label])=>new Option(label,id)))
      if(items.some(([id])=>id===old)) select.value=old
      if(id==='target' && old!==select.value) targetChanged()
    }
    stats()
  }
  const allowed=()=>on('enabled') && on('allowGuests')
  function review(a,frame){
    if(!allowed() || !a || a.id===result?.id){
      if(pending || waiting){pending=waiting=null;fields();note('Guest request closed.')}
      return
    }
    if(pending?.id===a.id || waiting?.id===a.id) return
    populate()
    const actor=frame.publicTokens.get(a.actor),target=frame.publicTokens.get(a.target)
    if(!actor || !target) return
    pending=null
    waiting=a
    el('proposal').textContent=a.name+' requests '+a.kind+' · '+name(actor)+' → '+name(target)+'. Verify control and modifiers.'
    el('battle').closest('details').open=true
    fields()
  }
  el('review').onclick=guard(()=>{
    const a=waiting,f=refresh()
    const actor=f?.publicTokens.get(a.actor),target=f?.publicTokens.get(a.target)
    if(!actor || !target || !f.actors.has(a.actor) || a.until<=Date.now()) throw Error('Request expired or target hidden.')
    pending=a
    waiting=null
    el('actor').value=actor.options.id
    el('target').value=target.options.id
    for(const id of ['kind','amount','damageType','bonus','mode']) el(id).value=a[id]
    targetChanged()
    fields()
  })
  function finish(text){
    result={id:(pending||waiting).id,text}
    el('resolve').disabled=true
    pending=waiting=null
    fields()
    send()
  }
  function action(t){
    const con=value('con')===''?null:Number(value('con'))
    if(con!==null && (!Number.isInteger(con)||Math.abs(con)>50)) throw Error('Check the CON save bonus.')
    return {kind:value('kind'),amount:value('amount').trim().toLowerCase(),bonus:Number(value('bonus')),
      mode:value('mode'),ac:Number(value('ac')),damageType:value('damageType'),con,defense:value('defense')}
  }
  function run(t,a){
    if(a.defense==='auto') a={...a,defense:autoDefense(t,a.damageType)}
    return runicRules.resolve(state(t),a)
  }
  el('resolve').onclick=guard(()=>{
    if(waiting || result) return
    const t=selected(), actor=window.TOKEN_OBJECTS?.[value('actor')]
    if(!t || !actor) throw Error('Select an actor and target.')
    let prefix=''
    if(pending){
      const f=refresh()
      if(!allowed() || pending.until<=Date.now() || !f || f.publicTokens.get(pending.actor)!==actor ||
        f.publicTokens.get(pending.target)!==t || !f.actors.has(pending.actor)) throw Error('Request expired or tokens changed. Decline it.')
      prefix=f.labels.get(pending.actor)+' → '+f.labels.get(pending.target)+' · '
    }
    const a=action(t),mods=rule(a.kind)
    if(mods.blocked) throw Error(mods.reasons.join(' · '))
    a.mode=mods.mode
    a.critical=mods.critical
    const out=run(t,a)
    if(mods.reasons.length) note(mods.reasons.join(' · '))
    el('override').checked=false
    apply(t,out.state,(a.kind==='attack'?name(actor)+' · ':'')+out.text,pending?null:out.text)
    if(pending) finish(prefix+out.text)
  })
  el('reject').onclick=()=>{if(pending||waiting) finish((pending||waiting).name+' · request declined')}
  el('undo').onclick=guard(()=>{
    if(!undo || undo.scene!==scene() || undo.changes.some(({t,after})=>
      window.TOKEN_OBJECTS[t.options.id]!==t || JSON.stringify(state(t))!==after))
      throw Error('Token changed. Adjust it manually.')
    for(const {t,before} of undo.changes) commit(t,before)
    note('Undid last change to '+name(undo.changes[0].t))
    undo=null
    el('undo').disabled=true
    stats()
  })
  function change(id,fn){
    el(id).onclick=guard(()=>{
      const t=selected()
      if(!t) throw Error('Choose a token.')
      const s=state(t)
      apply(t,s,fn(s,t))
    })
  }
  el('check').onclick=guard(()=>{
    const mods=rule('check'),bonus=Number(value('checkBonus'))
    if(!acting() || !Number.isInteger(bonus) || Math.abs(bonus)>50) throw Error('Choose an actor and check bonus.')
    if(mods.blocked) throw Error(mods.reasons.join(' · '))
    const n=runicRules.d20(mods.mode)
    note([name(acting())+' check '+n+' → '+(n+bonus),...mods.reasons].join(' · '))
    el('override').checked=false
  })
  change('addCondition',s=>{
    const turns=Number(value('duration')),dc=Number(value('saveDC')),bonus=Number(value('saveBonus'))
    if(![turns,dc,bonus].every(Number.isInteger) || turns<0 || turns>100 || dc<0 || dc>100 || Math.abs(bonus)>50)
      throw Error('Check duration, save DC and bonus.')
    const c={name:value('condition'),turns,phase:value('timing'),dc,bonus}
    if(on('link')){
      if(!acting()?.hasCondition('Concentration(Reminder)')) throw Error('Start concentration on the actor first.')
      c.source=acting().options.id
    }
    s.conditions=[...(s.conditions||[]).filter(item=>item.name!==c.name),c]
    return c.name+' applied'
  })
  change('removeCondition',s=>{
    s.conditions=(s.conditions||[]).filter(c=>c.name!==value('condition'))
    return value('condition')+' cleared from this panel'
  })
  change('resetDeath',s=>{delete s.death;return 'Death saves reset'})
  change('concentration',s=>{
    s.concentrating=!s.concentrating
    delete s.pending
    return s.concentrating?'Concentrating':'Concentration ended'
  })
  change('save',(s,t)=>{
    const con=action(t).con
    if(con===null) throw Error('Enter a CON save bonus first.')
    const dc=s.pending.shift(),total=runicRules.die(20)+con
    s.concentrating=total>=dc
    if(!s.concentrating || !s.pending.length) delete s.pending
    return 'CON '+total+' vs '+dc+' · '+(s.concentrating?'held':'lost')
  })
  change('schedule',(s,t)=>{
    const a=action(t),turns=Number(value('turns'))
    if(!['heal','damage'].includes(a.kind) || !Number.isInteger(turns) || turns<1 || turns>100) throw Error('Choose damage or healing and 1–100 turns.')
    runicRules.resolve(s,a.defense==='auto'?{...a,defense:'normal'}:a,()=>1)
    s.effect={...a,phase:value('phase'),turns}
    return 'Effect scheduled'
  })
  change('cancel',s=>{delete s.effect;return 'Effect cleared'})
  window.addEventListener('runic-turn',({detail})=>{
    if(!on('enabled') || !window.DM) return
    if(on('conditionRules')){
      for(const t of Object.values(window.TOKEN_OBJECTS)) guard(()=>{
        if(!t.options.runicCombat?.conditions?.length) return
        const s=state(t)
        const keep=s.conditions.filter(c=>!c.source || window.TOKEN_OBJECTS[c.source]?.hasCondition('Concentration(Reminder)'))
        if(keep.length!==s.conditions.length){
          s.conditions=keep
          apply(t,s,'Concentration link ended')
        }
      })()
    }
    for(const phase of ['end','start']) guard(()=>{
      const t=window.TOKEN_OBJECTS?.[detail[phase]]
      if(!t) return
      if(on('conditionRules') && t.options.runicCombat?.conditions?.some(c=>c.phase===phase)){
        const s=state(t),{keep,log}=runicRules.expire(s.conditions,phase)
        s.conditions=keep
        apply(t,s,log.join(' · ') || 'Condition timer advanced')
      }
      const effect=t.options.runicCombat?.effect
      if(effect?.phase===phase){
        const out=run(t,effect)
        if(--out.state.effect.turns<=0) delete out.state.effect
        apply(t,out.state,out.text,out.text)
      }
      const d=state(t).death
      if(phase==='start' && t.baseHp===0 && !d?.dead && !d?.stable && (t.isPlayer() || t.options.player_owned)){
        note(name(t)+' · death save due')
        if(!pending){populate();el('target').value=t.options.id;targetChanged();el('kind').value='death';fields()}
        el('battle').closest('details').open=true
      }
    })()
  })
  el('pick').onclick=()=>{
    populate()
    const id=window.CURRENTLY_SELECTED_TOKENS?.[0]
    if(id!=null){el('target').value=id;targetChanged()}
  }
  el('target').onchange=targetChanged
  el('damageType').onchange=stats
  el('actor').onchange=()=>{resetRoll();stats()}
  for(const id of ['mode','range','fear','override']) el(id).onchange=stats
  el('kind').onchange=fields
  for(const id of ['enabled','allowGuests','shareRolls','conditionRules']){
    el(id).checked=localStorage.getItem(key+id)==='1'
    el(id).onchange=()=>{
      localStorage.setItem(key+id,on(id)?'1':'0')
      el('controls').hidden=!on('enabled')
      if(!allowed()){result=null;el('resolve').disabled=false;review(null)}
      populate()
      fields()
    }
  }
  el('controls').hidden=!on('enabled')
  setInterval(()=>{if(on('enabled') && el('battle').closest('details').open) populate()},1000)
  fields()
  return {allowed,review,conditions:()=>on('enabled') && on('conditionRules'),get result(){return result},sent:r=>{
    if(r===result){result=null;el('resolve').disabled=false}
  },stop:()=>{result=null;el('resolve').disabled=false;review(null)}}
}
