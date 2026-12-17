// DM-only projection. Never capture the DM viewport or forward raw token options.
(() => {
  if (!new URLSearchParams(location.search).has('dm')) return;
  const host=document.createElement('div');
  const root=host.attachShadow({mode:'closed'});
  root.innerHTML=`<style>
  :host { position:fixed; bottom:12px; right:16px; z-index:2147483646; font:14px/1.4 system-ui; color:white }
  details { border:1px solid #638680; background:#162832; border-radius:8px; padding:8px 12px; max-width:300px; max-height:80vh; overflow:auto }
  summary,button { cursor:pointer } button,input { padding:5px; border-radius:4px; font:inherit; max-width:100%; box-sizing:border-box }
  button { color:#10272e; background:#c8e8dd; border:0; margin:4px 0 }
  p { margin:6px 0; overflow-wrap:anywhere } #feed { max-height:145px; overflow:auto }
  #preview img { display:block; width:100%; max-height:180px; object-fit:contain; background:#091117 }
  #preview { margin:8px 0; color:#c8e8dd }
  </style><details><summary>RunicTable · Guests</summary>
  <p>Manual fog is translucent for you and opaque for guests. Individual vision and darkness are excluded.</p>
  <button id="toggle">Start live table</button>
  <p id="status">Create a guest link in extension settings first.</p>
  <figure id="preview" hidden><figcaption>Guest map · before tokens</figcaption>
  <img alt="Last map and fog sent to guests"></figure>
  <label hidden>Choose the player map from disk<input type="file" accept="image/png,image/jpeg,image/webp"></label>
  <div id="request" hidden><p></p><button id="accept">Approve move</button> <button id="decline">Decline</button></div>
  <section id="battle"></section>
  <div id="feed"></div><form><input aria-label="Guest chat" placeholder="Message guests" maxlength="300" required> <button>Send</button></form></details>`;
  document.body.append(host);
  const $=selector=>root.querySelector(selector);
  for(const event of ['keydown','keyup','mousedown','pointerdown','wheel']) host.addEventListener(event,e=>e.stopPropagation());
  const post=data=>window.avttPrivate.fetch({action:'runictableLive'},{body:JSON.stringify(data)});
  const battle=runicCombatPanel(root,()=>{
    const scene=window.CURRENT_SCENE_DATA,fog=document.getElementById('fog_overlay');
    if(!running || scene?.id!==sceneId || !window.FOG_OF_WAR || !fog?.width || !fog.height) return;
    project(scene,fog);
    return frame;
  },(token,text)=>{
    if(!token) return tick();
    if(running && reports.length<20) reports.push({token,text});
  });
  const reports=[];
  const ids=new Map();
  let source,local,sceneId,mask,encoded,lastSent,move,ack,chat,frame,running=false,busy=false;
  function label(token) {
    const o=token.options;
    return (token.isPlayer?.() || o.revealname===true || o.alwaysshowname===true) && o.name
      ? String(o.name).slice(0,48) : 'Token '+ids.get(o.id).number;
  }
  function project(scene,fog) {
    const ratio=Math.min(1,1536/Math.max(fog.width,fog.height));
    const canvas=document.createElement('canvas');
    const w=canvas.width=Math.max(1,Math.round(fog.width*ratio));
    const h=canvas.height=Math.max(1,Math.round(fog.height*ratio));
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    // Amplify even alpha=1 to 8 before readback. Small changes to clear
    // pixels then fall below the threshold without losing soft fog edges.
    ctx.drawImage(fog,0,0,w,h);
    ctx.globalCompositeOperation='lighter';
    for(let pass=0;pass<3;pass++) ctx.drawImage(canvas,0,0);
    ctx.globalCompositeOperation='source-over';
    const pixels=ctx.getImageData(0,0,w,h);
    const covered=pixels.data;
    // The DM canvas has soft edges. Any fog at all becomes opaque for guests.
    const stamp=fog.renderedFog;
    const closed=!window.REVEALED?.length || !stamp || stamp.scene!==scene.id ||
      stamp.width!==fog.width || stamp.height!==fog.height;
    let changed=!mask || mask.length!==covered.length;
    for(let i=3;i<covered.length;i+=4) {
      covered[i]=closed || covered[i]>=4 ? 255 : 0;
      if(!changed && covered[i]!==mask[i]) changed=true;
    }
    if(changed || !encoded) {
      ctx.fillStyle='#34515b';
      ctx.fillRect(0,0,w,h);
      if (source) ctx.drawImage(source,0,0,w,h);
      const image=ctx.getImageData(0,0,w,h);
      for(let i=3;i<covered.length;i+=4) {
        if(covered[i]) {
          image.data[i-3]=9;
          image.data[i-2]=17;
          image.data[i-1]=23;
          image.data[i]=255;
        }
      }
      ctx.putImageData(image,0,0);
      encoded=canvas.toDataURL('image/webp',.82);
      mask=covered;
    }
    const width=fog.width*Number(scene.scale_factor || 1);
    const height=fog.height*Number(scene.scale_factor || 1);
    const clear=(x,y)=>x>=0 && x<1 && y>=0 && y<1 &&
      covered[4*(Math.floor(y*h)*w+Math.floor(x*w))+3]===0;
    const tokens=[],visible=new Map(),movable=new Map();
    const publicTokens=new Map(),labels=new Map(),actors=new Set();
    const combat=battle.allowed();
    for(const token of Object.values(window.TOKEN_OBJECTS || {})) {
      const o=token.options;
      if(!o || o.hidden || o.invisible || (battle.conditions() && o.runicCombat?.conditions?.some(c=>c.name==='Invisible')) || o.combatGroupToken || o.tokenStyleSelect==='roof' ||
        o.conditions?.some(c=>c?.name==='Invisible' || c==='Invisible')) continue;
      const size=Number(o.size);
      const x=(parseFloat(o.left)+size/2)/width, y=(parseFloat(o.top)+size/2)/height;
      if(!clear(x,y) || !(size>0)) continue;
      if(!ids.has(o.id)) ids.set(o.id,{id:crypto.randomUUID(),number:ids.size+1});
      const {id}=ids.get(o.id);
      if(!o.locked && (token.isPlayer?.() || o.player_owned===true)) movable.set(id,token);
      if(combat && !token.isAoe?.() && (token.isPlayer?.() || o.player_owned===true)) actors.add(id);
      publicTokens.set(id,token);
      labels.set(id,label(token));
      tokens.push({id,x,y,size:size/width,name:labels.get(id),movable:movable.has(id),actor:actors.has(id)});
      if(o.ct_show===true) visible.set(o.id,id);
    }
    const order=[];
    for(const row of document.querySelectorAll('#combat_area tr[data-target]')) {
      const id=visible.get(row.dataset.target);
      if(id) order.push({id,current:row.dataset.current==='1',initiative:String(row.querySelector('.init')?.value || '')});
    }
    frame={width,height,clear,movable,publicTokens,labels,actors};
    let report;
    while(reports.length && !chat) {
      const {token,text}=reports[0], id=ids.get(token.options.id)?.id;
      if(publicTokens.get(id)===token) {report=labels.get(id)+' · '+text;break}
      reports.shift();
    }
    return {combat,result:combat?battle.result:undefined,scene:scene.id,tokens,order,round:String(window.ROUND_NUMBER || 1),
      image:lastSent===encoded ? undefined : encoded,chat:chat||report,ack};
  }
  function display(data) {
    const feed=$('#feed');
    const lines=data.events.slice(-12).map(e=>(e.dm?'DM':e.name)+' · '+(e.roll?'d'+e.sides+' → '+e.roll:e.text));
    if(feed.textContent!==lines.join('\n')) {
      feed.style.whiteSpace='pre-wrap';
      feed.textContent=lines.join('\n');
      feed.scrollTop=feed.scrollHeight;
    }
    battle.review(data.action,frame);
    move=data.move;
    const token=frame.movable.get(move?.id);
    $('#request').hidden=!token;
    if(token) $('#request p').textContent=move.name+' requests moving '+label(token)+' to '+Math.round(move.x*100)+'%, '+Math.round(move.y*100)+'%.';
    $('summary').textContent=token?'RunicTable · Move requested':'RunicTable · Live';
  }
  function resetPreview() {
    lastSent=undefined;
    $('#preview').hidden=true;
    $('#preview img').removeAttribute('src');
  }
  function finish() {
    running=false;
    reports.length=0;
    battle.stop();
    resetPreview();
    move=chat=ack=undefined;
    $('#toggle').textContent='Start live table';
    $('#request').hidden=true;
    $('summary').textContent='RunicTable · Guests';
  }
  async function tick() {
    if(!running || busy) return;
    busy=true;
    try {
      const scene=window.CURRENT_SCENE_DATA, fog=document.getElementById('fog_overlay');
      if(!window.DM || !scene?.id || !fog?.width || !fog.height || !window.FOG_OF_WAR) throw Error('Open a loaded DM scene with fog enabled.');
      if(sceneId!==scene.id || local!==scene.player_map) {
        reports.length=0;
        battle.stop();
        resetPreview();
        sceneId=scene.id;
        local=scene.player_map;
        encoded=mask=source=undefined;
        ids.clear();
        $('label').hidden=true;
        $('input[type=file]').value='';
        const img=new Image();
        img.crossOrigin='anonymous';
        img.referrerPolicy='no-referrer';
        const current=sceneId;
        img.onload=()=>{ if(sceneId===current && $('label').hidden) {source=img;encoded=undefined;} };
        img.onerror=()=>{ if(sceneId===current) $('label').hidden=false; };
        if(/^https:\/\//.test(local) && String(scene.player_map_is_video)!=='1') img.src=local;
        else $('label').hidden=false;
        return;
      }
      const payload=project(scene,fog);
      const res=await post(payload);
      if(!running) return;
      if(res.status===428) {lastSent=undefined;return}
      if(res.status===409) throw Error('Switch the DM and players to the same scene, then restart sharing.');
      if(res.status===404) throw Error('Create an invitation in the extension first.');
      if(!res.ok) throw Error('Guest update failed (HTTP '+res.status+').');
      if(payload.image) {
        lastSent=payload.image;
        $('#preview img').src=lastSent;
        $('#preview').hidden=false;
      }
      if(payload.chat && chat!==payload.chat) reports.shift();
      if(chat===payload.chat) chat=undefined;
      if(ack===payload.ack) ack=undefined;
      battle.sent(payload.result);
      display(await res.json());
      $('#status').textContent=source?'Live · '+payload.tokens.length+' visible tokens':'Live fog and tokens. Waiting for a readable player image.';
    } catch(error) {
      finish();
      $('#status').textContent=error.message;
      post({stop:true}).catch(()=>{});
    } finally {busy=false}
  }
  $('input[type=file]').onchange=async e=>{
    const file=e.target.files[0], id=sceneId;
    if(!file) return;
    const bitmap=await createImageBitmap(file);
    if(id===sceneId){source=bitmap;encoded=undefined;}
  };
  $('form').onsubmit=e=>{
    e.preventDefault();
    if(!running || chat) return;
    chat=$('form input').value;
    $('form input').value='';
    tick();
  };
  $('#toggle').onclick=async()=>{
    if(running) {
      finish();
      $('#status').textContent='Sharing stopped.';
      await post({stop:true});
    } else {
      running=true;
      $('#toggle').textContent='Stop sharing';
      $('#status').textContent='Checking player scene…';
      tick();
    }
  };
  $('#decline').onclick=()=>{if(move) ack=move.request; $('#request').hidden=true; tick()};
  $('#accept').onclick=()=>{
    const token=frame?.movable.get(move?.id);
    if(!token || sceneId!==window.CURRENT_SCENE_DATA?.id || move.until<Date.now() ||
        !frame.clear(move.x,move.y) || token.options.hidden || token.options.locked) {
      $('#status').textContent='Destination covered or request expired.';
      return;
    }
    token.options.left=Math.round(move.x*frame.width-token.options.size/2)+'px';
    token.options.top=Math.round(move.y*frame.height-token.options.size/2)+'px';
    token.place(0);
    token.sync();
    $('#decline').click();
  };
  setInterval(tick,1200);
})();
