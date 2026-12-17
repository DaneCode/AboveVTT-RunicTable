// Only this isolated content script receives socket tickets. The key stays in the background.
const avttPrivateServer = (async () => {
  const runtime = (globalThis.browser || chrome).runtime;
  const send = data => runtime.sendMessage({...data, type: 'avtt-private'});
  const enabled = await send({action: 'enabled'});
  if (enabled === false) return false;
  if (enabled !== true) throw Error('Could not read AboveVTT server settings');

  window.addEventListener('message', async event => {
    if (event.origin !== location.origin ||
        event.data?.type !== 'avtt-private' || !event.ports.length) return;
    const [port] = event.ports;
    const {campaign, action, scene, body} = event.data;
    try {
      const result = await send({campaign, action, scene, body});
      if (action !== 'ticket' || !result.ticket) {
        port.postMessage(result);
        port.close();
        return;
      }
      const socket = new WebSocket(result.url, ['abovevtt', result.ticket]);
      socket.onopen = () => port.postMessage({open: true});
      socket.onmessage = e => port.postMessage({data: e.data});
      socket.onclose = () => {
        port.postMessage({closed: true});
        port.close();
      };
      port.onmessage = e => e.data === null ? socket.close() : socket.send(e.data);
    } catch (error) {
      port.postMessage({error: error.message});
      port.close();
    }
  });
  return true;
})();
