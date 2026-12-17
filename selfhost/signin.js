const runtime = extension.runtime
const campaignField = document.querySelector('#campaign')
const feedback = document.querySelector('#feedback')
const share = document.querySelector('#share')
const link = document.querySelector('#link')
let activeServer
function clearInvite() {
  share.hidden=true
  link.value=''
  document.querySelector('#visit').removeAttribute('href')
  feedback.textContent=''
}
function updatePanel(server) {
  activeServer=server
  clearInvite()
  document.querySelector('#guests').hidden=!server
  document.querySelector('#reset').hidden=!server
  campaignField.readOnly=!!server?.campaign
  campaignField.value=server?.campaign || ''
  if (server?.workspace) extension.storage.session.get('runicCampaign').then(({runicCampaign})=>{
    if (activeServer===server && !campaignField.value) campaignField.value=runicCampaign || ''
  })
}
extension.storage.local.get('server').then(({server})=>updatePanel(server))
extension.storage.onChanged.addListener((changes,area)=>{
  if (area==='local' && changes.server) updatePanel(changes.server.newValue)
  if (area==='session' && changes.runicCampaign?.newValue && activeServer?.workspace) {
    clearInvite()
    campaignField.value=changes.runicCampaign.newValue
  }
})
campaignField.oninput=clearInvite

async function api(origin,path,headers={},method='POST') {
  const response=await fetch(origin+path,{method,headers,redirect:'error',cache:'no-store',
    credentials:'omit',signal:AbortSignal.timeout(15000)})
  const data=await response.json().catch(()=>({}))
  if(response.ok) return data
  if (response.status===403 && data.subject) throw Error('This account is blocked on this server. Account ID '+data.subject)
  const messages={401:'Session expired. Sign in again.',403:'Access denied. Check the extension origin and campaign.',
    404:'No active player link. Create one first.',422:'Select a player scene with a public HTTPS image first.',
    429:'Too many requests. Try again shortly.',503:'This provider is not configured on the server yet. Use a server key or contact the administrator.'}
  throw Error(messages[response.status] || 'Server returned HTTP '+response.status)
}
async function signIn(provider) {
  const url=new URL(form.elements.origin.value)
  if(url.protocol!=='https:' || url.href!==url.origin+'/') throw Error('Enter an HTTPS origin without a path or login.')
  const allowed=await extension.permissions.request({origins:['https://'+url.hostname+'/*']})
  if(!allowed) throw Error('Server permission declined.')
  const verifier=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))
  const challenge=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
  const start=await api(url.origin,'/auth/'+provider+'/start?'+new URLSearchParams({extension:runtime.id,challenge}),{},'GET')
  const auth=new URL(start.url)
  const expected=provider==='google'?'https://accounts.google.com':'https://discord.com'
  if(auth.origin!==expected || auth.searchParams.get('redirect_uri')!==url.origin+'/auth/'+provider+'/callback') throw Error('Invalid provider redirect.')
  const callback=new URL(await extension.identity.launchWebAuthFlow({interactive:true,url:auth.href}))
  if(callback.origin+callback.pathname!==extension.identity.getRedirectURL('runictable')) throw Error('Unexpected sign-in destination.')
  const code=new URLSearchParams(callback.hash.slice(1)).get('code')
  if(!code) throw Error('Sign-in cancelled or declined by the provider.')
  const session=await api(url.origin,'/auth/finish',{'X-RunicTable-Code':code,Authorization:'Bearer '+verifier})
  if(!session.workspace || !/^[\w-]{43}$/.test(session.key) || !(session.expires>Date.now())) throw Error('Invalid session.')
  await save({origin:url.origin,provider,key:session.key,workspace:session.workspace,expires:session.expires})
}
for(const button of document.querySelectorAll('[data-login]')) button.onclick=async()=>{
  const controls=document.querySelectorAll('button, input')
  controls.forEach(control=>control.disabled=true)
  statusLine.textContent='Connecting…'
  try { await signIn(button.dataset.login) }
  catch(error) { statusLine.textContent=error.message }
  finally { controls.forEach(control=>control.disabled=false) }
}
document.querySelector('#reset').onclick=async()=>{
  let offline=false
  if(activeServer?.provider) {
    try { await api(activeServer.origin,'/logout',{Authorization:'Bearer '+activeServer.key}) }
    catch { offline=true }
  }
  await save(null)
  if(offline) statusLine.textContent='Disconnected locally. The remote session could not be revoked.'
}
for(const button of document.querySelectorAll('[data-op]')) button.onclick=async()=>{
  const campaign=campaignField.value.trim(), op=button.dataset.op
  if(!/^[1-9][0-9]{0,19}$/.test(campaign)) { feedback.textContent='Enter your D&D Beyond campaign number.';return }
  if(op==='publish' && !confirm('Reveal the entire player image, including areas covered by fog, to every guest?')) return
  if(op==='create' && !confirm('Replace any existing link for this campaign? Connected guests will need the new link.')) return
  const server=activeServer
  try {
    const result=await api(server.origin,'/invites?'+new URLSearchParams({op,campaign}),{Authorization:'Bearer '+server.key})
    if(activeServer!==server || campaignField.value.trim()!==campaign) return
    if(op==='create') {
      if(!result.link?.startsWith(server.origin+'/play#')) throw Error('Invalid invitation address.')
      link.value=result.link
      document.querySelector('#visit').href=result.link
      share.hidden=false
    }
    if(op==='revoke') clearInvite()
    feedback.textContent={create:'Link created. Save it before closing this page.',revoke:'Guest access revoked.',publish:'Player image published.',hide:'Map hidden.'}[op]
  } catch(error) { feedback.textContent=error.message }
}
document.querySelector('#copy').onclick=async()=>{
  try { await navigator.clipboard.writeText(link.value); feedback.textContent='Link copied.' }
  catch { link.select(); feedback.textContent='Press Ctrl+C to copy the selected link.' }
}
