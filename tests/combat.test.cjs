const test=require('node:test')
const assert=require('node:assert/strict')
const {resolve,defense}=require('../selfhost/combat')
const base={hp:18,max:20,temp:3}
const action={kind:'attack',amount:'1d8+2',mode:'normal',ac:14,bonus:4,damageType:'fire',defense:'normal'}
function run(a,rolls=[],s=base){
  return resolve(s,{...action,...a},()=>{assert.ok(rolls.length);return rolls.shift()})
}
test('hit, natural miss, advantage critical and disadvantage',()=>{
  assert.equal(run({},[10,6]).state.hp,13)
  assert.equal(run({bonus:40},[1]).state.hp,18)
  assert.equal(run({mode:'advantage',ac:40},[1,20,4,5]).state.hp,10)
  assert.equal(run({mode:'disadvantage'},[20,9]).state.hp,18)
  assert.deepEqual(base,{hp:18,max:20,temp:3})
})
test('typed damage, temporary HP, healing cap and conditional defenses',()=>{
  assert.equal(defense({damageAdjustments:[4]},'fire',{damageAdjustments:[{id:4,name:'Fire',type:2}]}),'immune')
  assert.equal(defense({damage_resistances:'cold, fire'},'fire'),'resist')
  assert.equal(defense({damage_resistances:'piercing from attacks'},'piercing'),'normal')
  assert.equal(run({kind:'damage',amount:'9',defense:'resist'}).state.hp,17)
  assert.equal(run({kind:'damage',amount:'9',defense:'immune'}).state.temp,3)
  assert.equal(run({kind:'damage',amount:'9',defense:'vulnerable'}).state.hp,3)
  assert.equal(run({kind:'heal',amount:'9'}).state.hp,20)
  assert.throws(()=>run({kind:'damage',amount:'9999d20'}))
})
test('concentration uses damage before temporary HP and prompts on missing bonus',()=>{
  const s={...base,concentrating:true,temp:40}
  assert.deepEqual(run({kind:'damage',amount:'28'},[],s).state.pending,[14])
  assert.equal(run({kind:'damage',amount:'28',con:2},[11],s).state.concentrating,false)
  assert.equal(run({kind:'damage',amount:'28',con:2},[12],s).state.concentrating,true)
})
test('dying, massive damage, stabilization, critical failures and recovery',()=>{
  const s=run({kind:'damage',amount:'21'}).state
  const save=(n,s)=>run({kind:'death'},[n],s).state
  assert.equal(save(20,s).hp,1)
  assert.equal(save(3,save(1,s)).death.dead,true)
  const stable=save(10,save(10,save(10,s)))
  assert.ok(stable.death.stable)
  assert.throws(()=>save(15,stable))
  assert.equal(run({amount:'1'},[20],stable).state.death.failure,2)
  assert.equal(run({kind:'damage',amount:'41'}).state.death.dead,true)
})
const {modifiers,expire,active,nearby}=require('../selfhost/combat')
const mods=(a,b,extra={})=>modifiers(new Set(a),new Set(b),{kind:'attack',near:true,...extra})
test('condition sources cancel, overrides and visibility are explicit',()=>{
  assert.equal(mods(['Blinded','Poisoned'],['Restrained']).mode,'normal')
  assert.equal(mods(['Prone'],[]).mode,'disadvantage')
  assert.equal(mods([],['Prone']).mode,'advantage')
  assert.equal(mods([],['Prone'],{near:false}).mode,'disadvantage')
  assert.ok(mods([],['Prone'],{near:null}).blocked)
  assert.equal(mods(['Frightened'],[]).mode,'normal')
  assert.equal(mods(['Frightened'],[],{fear:true,kind:'check'}).mode,'disadvantage')
  assert.equal(mods(['Poisoned'],[],{kind:'check'}).mode,'disadvantage')
  assert.equal(mods(['Invisible'],[]).mode,'advantage')
  assert.equal(mods([],['Invisible']).mode,'disadvantage')
  assert.equal(mods([],['Stunned']).mode,'advantage')
  for(const status of ['Stunned','Paralyzed','Unconscious','Incapacitated']){
    assert.ok(mods([status],[]).blocked)
    assert.ok(!mods([status],[],{override:true}).blocked)
    assert.ok(!mods([status],[],{kind:'death'}).blocked)
  }
  assert.deepEqual([...active({conditions:['Prone',{name:'Poisoned',duration:0}],custom_conditions:[{name:'Advantage'}],runicCombat:{conditions:[{name:'Restrained'}]}})],['Prone','Advantage','Restrained'])
})
test('only successful attacks against nearby helpless targets become critical',()=>{
  for(const status of ['Paralyzed','Unconscious']){
    const m=mods([],[status])
    assert.equal(run(m,[2,3]).state.hp,18)
    assert.equal(run(m,[11,4,6,6]).state.hp,7)
    assert.equal(mods([],[status],{near:false}).critical,false)
  }
  const t={left:'0px',top:'0px',size:50}
  const grid={hpps:50,fpsq:5,upsq:'ft'}
  assert.equal(nearby(t,{...t,left:50,top:50},grid),true)
  assert.equal(nearby(t,{...t,left:100},grid),false)
  assert.equal(nearby(t,t,{}),null)
})
test('managed conditions tick once at the selected phase, save or expire',()=>{
  const c={name:'Stunned',phase:'end',turns:2,bonus:3,dc:14}
  assert.deepEqual(expire([c],'start').keep,[c])
  assert.equal(expire([c],'end',()=>11).keep.length,0)
  const failed=expire([c],'end',()=>10)
  assert.equal(failed.keep[0].turns,1)
  assert.equal(expire(failed.keep,'end',()=>1).keep.length,0)
  assert.equal(c.turns,2)
})
