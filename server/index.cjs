const http = require('node:http');
const { randomBytes, randomInt } = require('node:crypto');
const { Server } = require('ws');

function roomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 10 }, () => alphabet[randomInt(alphabet.length)]).join('');
}

function capacity(mode) {
  return mode === 'class' ? 6 : 12;
}

function displayName(value, fallback) {
  if (typeof value !== 'string') return fallback;
  return (
    value
      .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ')
      .trim()
      .slice(0, 40) || fallback
  );
}

function createServer(SocketServer = Server) {
  const rooms = new Map();
  const server = http.createServer((req, res) => {
    res.writeHead(req.url === '/health' ? 200 : 404);
    res.end(req.url === '/health' ? 'ok' : 'Not found');
  });
  const sockets = new SocketServer({
    server,
    path: '/meet',
    maxPayload: 32768,
    perMessageDeflate: false,
  });
  const send = (ws, msg) => {
    if (ws.bufferedAmount > 256 * 1024) return ws.terminate();
    if (ws.readyState === 1) ws.send(JSON.stringify(msg));
  };
  const reject = (ws, message) => {
    send(ws, { type: 'error', message });
    ws.close(1008, message);
  };
  const pulse = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!ws.alive) ws.terminate();
      else {
        ws.alive = false;
        ws.ping();
      }
    }
  }, 25000);
  pulse.unref();
  server.on('close', () => clearInterval(pulse));
  sockets.on('connection', (ws) => {
    ws.on('error', () => ws.terminate());
    if (sockets.clients.size > 500) return reject(ws, 'Service busy. Try again later.');
    const id = randomBytes(12).toString('hex');
    ws.alive = true;
    ws.on('pong', () => {
      ws.alive = true;
    });
    let room,
      budget = 100,
      since = Date.now();
    const deadline = setTimeout(() => ws.terminate(), 15000);
    ws.on('message', (raw, binary) => {
      if (ws.readyState !== 1) return;
      if (Date.now() - since > 10000) {
        since = Date.now();
        budget = 100;
      }
      if (--budget < 0 || binary) return reject(ws, 'Invalid traffic.');
      let m;
      try {
        m = JSON.parse(raw.toString());
      } catch {}
      if (!m || typeof m !== 'object') return reject(ws, 'Invalid message.');
      if (!room) {
        // A preview is a single read. Never add this socket to the room or
        // expose peer IDs, SDP, audio or notebook content to the requester.
        if (m.type === 'preview' && typeof m.code === 'string') {
          clearTimeout(deadline);
          const found = rooms.get(m.code);
          if (found) {
            send(ws, {
              type: 'preview',
              mode: found.mode,
              limit: capacity(found.mode),
              participants: Array.from(found.peers, ([peer, socket]) => ({
                name: socket.displayName,
                host: peer === found.host,
              })),
            });
          } else send(ws, { type: 'unavailable' });
          ws.close(1000, 'Preview complete');
          return;
        }
        if (m.type === 'create' && ['class', 'notes'].includes(m.mode)) {
          let code;
          do {
            code = roomCode();
          } while (rooms.has(code));
          room = { code, mode: m.mode, host: id, peers: new Map() };
          rooms.set(code, room);
        } else if (m.type === 'join' && typeof m.code === 'string') {
          const found = rooms.get(m.code);
          if (!found) return reject(ws, 'Room not found. Check the code with your host.');
          if (found.peers.size >= capacity(found.mode)) return reject(ws, 'This room is full.');
          room = found;
        } else return reject(ws, 'Invalid request.');
        clearTimeout(deadline);
        const { code, host, mode, peers } = room;
        const others = [...peers.keys()].filter((peer) => mode === 'class' || peer === host);
        ws.displayName = displayName(m.name, id === host ? 'Host' : 'Guest');
        peers.set(id, ws);
        send(ws, { type: 'ready', code, mode, host, id, others });
        for (const other of others) send(peers.get(other), { type: 'peer', id });
        return;
      }
      if (m.type === 'ping') return;
      const target = room.peers.get(m.to);
      if (
        !target ||
        target === ws ||
        (room.mode === 'notes' && id !== room.host && m.to !== room.host)
      )
        return;
      if (
        m.type === 'signal' &&
        ['offer', 'answer', 'ice'].includes(m.kind) &&
        typeof m.value === 'object' &&
        m.value
      ) {
        send(target, { type: 'signal', from: id, kind: m.kind, value: m.value });
      }
    });
    ws.on('close', () => {
      clearTimeout(deadline);
      if (!room) return;
      room.peers.delete(id);
      if (id === room.host) {
        rooms.delete(room.code);
        for (const peer of room.peers.values()) {
          send(peer, { type: 'ended' });
          peer.close(1000, 'Class ended');
        }
      } else {
        for (const peer of room.peers.values()) send(peer, { type: 'left', id });
      }
    });
  });
  return server;
}
if (require.main === module) createServer().listen(Number(process.env.PORT || 10000), '0.0.0.0');
module.exports = { createServer };
