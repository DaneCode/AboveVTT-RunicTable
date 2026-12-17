(() => {
  const extension = globalThis.browser || chrome;
  extension.storage.local.setAccessLevel?.({accessLevel: 'TRUSTED_CONTEXTS'});

  async function request({campaign, action, scene, body}, tabUrl) {
    const {server} = await extension.storage.local.get('server');
    // Never let page-supplied messages choose another campaign with an owner key.
    const tabCampaign = new URL(tabUrl).pathname.match(/^\/campaigns\/([1-9][0-9]{0,19})\/?$/)?.[1];
    if (!server) throw Error('Reconnect your private server in AboveVTT settings and reload this tab.');
    if (typeof campaign !== 'string' || (server.workspace && tabCampaign !== campaign)) {
      throw Error('Open the matching D&D Beyond campaign in its own tab and reload.');
    }
    if (!server.workspace && server.campaign !== campaign) {
      throw Error(`The saved key only covers campaign ${server.campaign}. Open AboveVTT settings, choose your owner key file, connect and reload this tab.`);
    }
    const {origin, key} = server;
    const live = action === 'runictableLive';
    const ticket = action === 'ticket';
    const params = new URLSearchParams({campaign, action});
    if (action === 'getScene') params.set('scene', scene);
    const url = origin + (live ? '/invites?op=live&campaign=' + encodeURIComponent(campaign) : ticket ? '/ticket?campaign=' + encodeURIComponent(campaign) : '/services?' + params);
    const method = live || ticket || action === 'migrate' ? 'POST' :
      action === 'setCampaignData' ? 'PUT' : 'GET';
    const headers = {Authorization: 'Bearer ' + key};
    if (!ticket && method !== 'GET') headers['Content-Type'] = 'application/json';
    const response = await fetch(url, {
      method, headers, body: ticket || method === 'GET' ? undefined : body,
      credentials: 'omit', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(25000)
    });
    if (ticket && response.ok) {
      const {ticket} = await response.json();
      if (!/^[\w-]{43}$/.test(ticket)) throw Error('Invalid server ticket');
      return {url: origin.replace(/^https:/, 'wss:') + '/prod', ticket};
    }
    if (response.status === 403 && action === 'getCampaignData') {
      return {status: 403, text: 'Access denied for campaign ' + campaign + '. Check your private server connection in AboveVTT settings.'};
    }
    return {status: response.status, text: await response.text()};
  }

  extension.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg?.type !== 'avtt-private') return;
    if (sender.frameId !== 0 || new URL(sender.url).origin !== 'https://www.dndbeyond.com') return;
    if (msg.action === 'enabled') {
      extension.storage.local.get('server').then(({server}) => reply(!!server));
    } else {
      request(msg, sender.url).then(reply, error => reply({error: error.message}));
    }
    return true;
  });
})();
