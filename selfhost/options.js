const extension = globalThis.browser || chrome;
const form = document.querySelector('form');
const statusLine = document.querySelector('[role=status]');

const launch = document.querySelector('#launch');
function display(server) {
  launch.hidden = !server;
  if (server) launch.querySelector('a').href = server.workspace
    ? 'https://www.dndbeyond.com/my-campaigns'
    : 'https://www.dndbeyond.com/campaigns/' + server.campaign;
  document.querySelector('#current').textContent = server
    ? server.workspace
      ? 'Connected to ' + server.origin + ' • ' + server.workspace + ' • Access expires ' + new Date(server.expires).toLocaleDateString()
      : 'Single-campaign key for ' + server.campaign + '. Enter an owner key to use multiple campaigns.'
    : 'Using the default AboveVTT server.';
  form.elements.origin.value = server?.origin || 'https://above.runictable.com';
  form.elements.key.value = '';
  form.elements.keyFile.value = '';
  form.elements.key.placeholder = 'Paste an owner key or use the file picker';
}

extension.storage.local.get('server').then(({server}) => display(server));

async function save(server) {
  if (server) await extension.storage.local.set({server});
  else await extension.storage.local.remove('server');
  display(server);
  statusLine.textContent = 'Saved. Reload all open D&D Beyond tabs.';
}

async function checkServer({origin, key}) {
  let response;
  try {
    response = await fetch(origin + '/session', {
      headers: {Authorization: 'Bearer ' + key},
      redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(12000)
    });
  } catch {
    throw Error('Cannot reach the private server. Check the HTTPS address, tunnel and browser permissions.');
  }
  if (response.status === 401) throw Error('The key was rejected. Check whether it expired or was revoked.');
  if (response.status === 403) throw Error('Server access denied. Check the allowed extension origin.');
  if (response.status === 404) throw Error('The server needs the standalone update with /session support.');
  if (response.status === 429) throw Error('Too many requests. Wait a minute and retry.');
  if (!response.ok) throw Error('Server returned HTTP ' + response.status + '.');
  const result = await response.json().catch(() => null);
  if (result?.role === 'player') throw Error('This key lacks DM access.');
  if (result?.role === 'owner' && result.workspace && result.expires > Date.now()) {
    return {workspace: result.workspace, expires: result.expires};
  }
  if (result?.role === 'dm' && /^[0-9]+$/.test(result.campaign)) return {campaign: result.campaign};
  throw Error('Unexpected server response. Check the address and key.');
}

form.oninput = ({target}) => {
  if (target === form.elements.keyFile && target.files.length) form.elements.key.value = '';
  if (target === form.elements.key && target.value) form.elements.keyFile.value = '';
  launch.hidden = true;
  statusLine.textContent = '';
};

form.onsubmit = async event => {
  event.preventDefault();
  launch.hidden = true;
  const file = form.elements.keyFile.files[0];
  const controls = Array.from(form.elements);
  controls.forEach(control => control.disabled = true);
  try {
    const url = new URL(form.elements.origin.value);
    if (url.protocol !== 'https:' || url.href !== url.origin + '/') {
      throw Error('Enter an HTTPS origin without a path, login or query.');
    }
    const pasted = form.elements.key.value.trim();
    if (file && pasted) throw Error('Choose a file or paste a key, not both.');
    if (file && file.size > 128) throw Error('Choose a file containing just the server key.');
    if (!file && !pasted) throw Error('Select a server key file or paste the key.');
    const granted = await extension.permissions.request({origins: ['https://' + url.hostname + '/*']});
    if (!granted) throw Error('Server access was declined.');
    const key = file ? (await file.text()).trim() : pasted;
    if (!/^[\w-]{43}$/.test(key)) throw Error('Use the 43-character key, not the key ID.');
    const server = {origin: url.origin, key};
    statusLine.textContent = 'Checking server access…';
    const scope = await checkServer(server);
    if (scope.campaign && !confirm(
      'This is a single-campaign DM key for ' + scope.campaign + '. It cannot open other campaigns. ' +
      'Choose Cancel to keep your settings and select your owner key file instead. ' +
      'Use this limited key and replace the current connection?'
    )) {
      form.elements.key.value = '';
      form.elements.keyFile.value = '';
      statusLine.textContent = 'Single-campaign key ignored. Select your owner key file to connect all campaigns.';
      return;
    }
    await save({...server, ...scope});
    statusLine.textContent = scope.workspace
      ? 'Owner key saved. Reload open D&D Beyond tabs.'
      : 'This key only opens campaign ' + scope.campaign + '. Choose your owner key file for other campaigns.';
  } catch (error) {
    statusLine.textContent = error.message + ' No changes saved.';
  } finally {
    controls.forEach(control => control.disabled = false);
  }
};
