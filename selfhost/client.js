// The page loader also injects scripts into same-origin character frames.
(() => {
  function openPort(request) {
    const {port1, port2} = new MessageChannel();
    window.top.postMessage({...request, type: 'avtt-private', campaign: String(window.gameId)},
      location.origin, [port2]);
    return port1;
  }

  window.avttPrivate = {
    fetch(request, config) {
      return new Promise((resolve, reject) => {
        const port = openPort({...request, body: config?.body});
        const timeout = setTimeout(() => {
          port.close();
          reject(Error('Private server timed out'));
        }, 30000);
        port.onmessage = ({data}) => {
          clearTimeout(timeout);
          port.close();
          if (data.error) reject(Error(data.error));
          else resolve(new Response(data.text || null, {status: data.status}));
        };
      });
    },

    connect() {
      const port = openPort({action: 'ticket'});
      const socket = {
        OPEN: 1, readyState: 0,
        send(data) { port.postMessage(data); },
        close() {
          if (socket.readyState >= 2) return;
          socket.readyState = 2;
          port.postMessage(null);
        }
      };
      function finish() {
        clearTimeout(timeout);
        port.close();
        socket.readyState = 3;
        socket.onclose?.();
      }
      const timeout = setTimeout(() => { socket.onerror?.(new Event('error')); socket.close(); finish(); }, 35000);
      port.onmessage = ({data}) => {
        if (data.closed || data.status || data.error) {
          if (data.status || data.error) console.error('AboveVTT ticket failed', data.status || data.error);
          // Let MessageBroker handle reconnects with its existing backoff.
          if (socket.readyState === 0) socket.onerror?.(new Event('error'));
          finish();
        } else if (data.open && socket.readyState === 0) {
          clearTimeout(timeout);
          socket.readyState = socket.OPEN;
          socket.onopen?.();
        } else if (socket.readyState === socket.OPEN) {
          socket.onmessage?.(new MessageEvent('message', {data: data.data}));
        }
      };
      return socket;
    }
  };
})();
