// Run with Node 22+. Exercise the real extension scripts with in-memory browser APIs.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const run = (file, context) => vm.runInContext(fs.readFileSync(__dirname + '/' + file, 'utf8'), context, {filename:file});

test('private campaign HTTP, socket reconnect and default routing', async () => {
  const origin = 'https://www.dndbeyond.com';
  const server = {origin:'https://example.test', key:'x'.repeat(43), campaign:'123'};
  const calls = [], sockets = [];
  let listener, receive, tabCampaign = '123';
  const runtime = {
    onMessage:{addListener(fn) { listener = fn; }},
    sendMessage(msg) {
      return new Promise(resolve => listener(msg, {frameId:0, url:origin + '/campaigns/' + tabCampaign}, resolve));
    }
  };
  const background = vm.createContext({
    chrome:{runtime, storage:{local:{get:async () => ({server})}}},
    URL, URLSearchParams, AbortSignal,
    fetch: async (url, options) => {
      calls.push({url, options});
      if (url.endsWith('/ticket?campaign=123')) return Response.json({ticket:String(calls.length).padStart(43,'0')});
      return Response.json({});
    }
  });
  run('requests.js', background);
  const window = {
    location:{origin, search:''}, gameId:'123', CAMPAIGN_SECRET:'upstream-only',
    addEventListener(type, fn) { receive = fn; },
    postMessage(data, target, ports) {
      assert.equal(target, origin);
      receive({data, origin, ports, source:window});
    }
  };
  window.top = window;
  const isolated = vm.createContext({
    window, location:window.location, chrome:{runtime},
    WebSocket: class {
      constructor(url, protocols) {
        sockets.push({url, protocols});
        queueMicrotask(() => this.onopen());
      }
      send(data) { this.onmessage({data}); }
      close() { this.onclose(); }
    }
  });
  run('bridge.js', isolated);
  assert.equal(await vm.runInContext('avttPrivateServer', isolated), true);
  const page = vm.createContext({
    window, location:window.location, MessageChannel, MessageEvent, Event, Response,
    setTimeout, clearTimeout, URLSearchParams, console, noisy_log() {},
    normalize_scene_urls:async scenes => scenes, localStorage:{setItem() {}},
    AVTT_ENVIRONMENT:{baseUrl:'https://upstream.test'}, $:{param:()=>''}
  });
  run('client.js', page);
  run('../AboveApi.js', page);
  const api = vm.runInContext('AboveApi', page);
  await api.getScene('abc');
  await api.setCampaignData({test:true});
  await api.migrateScenes('123', [{id:'abc'}]);
  assert.equal(calls[0].url, server.origin + '/services?campaign=123&action=getScene&scene=abc');
  assert.deepEqual(calls.map(c => c.options.method), ['GET','PUT','POST']);
  assert.equal(JSON.parse(calls[1].options.body).test, true);
  window.gameId = '456';
  await assert.rejects(api.getScene('abc'), /only covers campaign 123/);
  delete server.campaign;
  server.workspace = 'home';
  await assert.rejects(api.getScene('abc'), /matching D&D Beyond/);
  assert.equal(calls.length, 3);
  tabCampaign = '456';
  await api.getScene('abc');
  assert.match(calls.at(-1).url, /campaign=456/);
  window.gameId = tabCampaign = '123';
  for (let i = 0; i < 2; i++) {
    const socket = window.avttPrivate.connect();
    await new Promise(resolve => socket.onopen = resolve);
    socket.send('ping');
    const event = await new Promise(resolve => socket.onmessage = resolve);
    assert.equal(event.data, 'ping');
    socket.close();
    await new Promise(resolve => socket.onclose = resolve);
    assert.equal(sockets[i].url, 'wss://example.test/prod');
    assert.equal(sockets[i].protocols[0], 'abovevtt');
  }
  assert.notEqual(sockets[0].protocols[1], sockets[1].protocols[1]);
  for (const {url, options} of calls) {
    assert.equal(options.headers.Authorization, 'Bearer ' + server.key);
    assert.equal(options.redirect, 'error');
    assert.ok(!url.includes(server.key) && !url.includes(window.CAMPAIGN_SECRET));
  }
  delete window.avttPrivate;
  window.fetch = async url => {
    assert.equal(url, 'https://upstream.test/services?action=getCampaignData&campaign=upstream-only');
    return Response.json({});
  };
  await api.getCampaignData();
});

test('settings read key scope from the server without a user-entered campaign number', async () => {
  const elements = {origin:{}, key:{}, keyFile:{files:[]}};
  const form = {elements};
  const status = {}, link = {}, launch = {querySelector:()=>link};
  const nodes = {form, '#launch':launch, '#current':{}, '[role=status]':status, '#reset':{}};
  let saved, session, acceptLimited = false;
  const context = vm.createContext({
    URL, URLSearchParams, AbortSignal, confirm:()=>acceptLimited,
    chrome:{permissions:{request:async()=>true}, storage:{local:{
      get:async()=>({}), set:async ({server})=>{saved=server;}
    }}},
    document:{querySelector:name=>nodes[name]},
    fetch:async url=>{
      assert.equal(url,'https://above.runictable.com/session');
      return Response.json(session);
    }
  });
  run('options.js', context);
  await new Promise(resolve=>setImmediate(resolve));
  elements.key.value = 'x'.repeat(43);
  const submit = () => form.onsubmit({preventDefault(){}});
  session = {role:'player'};
  await submit();
  assert.match(status.textContent, /lacks DM access/);
  assert.equal(saved, undefined);
  session = {role:'dm',campaign:'123'};
  await submit();
  assert.equal(saved,undefined);
  assert.match(status.textContent,/ignored/);
  acceptLimited = true;
  elements.key.value = 'x'.repeat(43);
  await submit();
  assert.equal(saved.campaign, '123');
  session = {role:'owner',workspace:'home',expires:Date.now()+60000};
  elements.keyFile.files = [{size:44, text:async ()=>'y'.repeat(43)+'\n'}];
  await submit();
  elements.keyFile.files = [];
  assert.equal(saved.key,'y'.repeat(43));
  assert.equal(saved.workspace,'home');
  assert.equal(saved.campaign,undefined);
  assert.equal(launch.hidden,false);
  assert.equal(link.href,'https://www.dndbeyond.com/my-campaigns');
  acceptLimited = false;
  session = {role:'dm',campaign:'1234567'};
  elements.key.value = 'x'.repeat(43);
  await submit();
  assert.equal(saved.workspace,'home');
  assert.equal(elements.key.value,'');
  await submit();
  assert.match(status.textContent,/Select a server key/);
});
