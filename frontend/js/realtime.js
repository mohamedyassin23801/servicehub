/**
 * WebSocket client for live notifications (wss:// – encrypted, same origin).
 * The browser attaches the HttpOnly session cookie to the handshake, so the
 * server knows who we are without exposing any token to JavaScript.
 *
 * Each notification shows a toast and is re-dispatched as a DOM event
 * ("sh:notification") so the current page can refresh its data.
 */
let socket = null;
let retry = 0;

export function connectRealtime() {
  if (socket) return;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  socket = new WebSocket(`${proto}://${location.host}/ws`);

  socket.addEventListener('open', () => {
    retry = 0;
    document.getElementById('live-dot')?.classList.add('on');
  });

  socket.addEventListener('message', async (msg) => {
    let data;
    try {
      data = JSON.parse(msg.data);
    } catch {
      return;
    }
    if (data.type === 'notification') {
      const { toast } = await import('./ui.js');
      toast(data.event.message, 'info');
      window.dispatchEvent(new CustomEvent('sh:notification', { detail: data.event }));
    }
  });

  socket.addEventListener('close', (event) => {
    document.getElementById('live-dot')?.classList.remove('on');
    socket = null;
    if (event.code === 1008 || retry > 6) return; // policy violation or too many retries
    const delay = Math.min(30000, 1000 * 2 ** retry++); // exponential back-off
    setTimeout(connectRealtime, delay);
  });
}
