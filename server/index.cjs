const http = require('node:http');
const { randomBytes, randomInt, createHash } = require('node:crypto');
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

// Keep contact details and explicit abuse out of names shown in room previews.
function allowedName(name) {
  const normalized = name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\p{Cf}]/gu, '');
  return !/(?:https?:|www\.|@|\b(?:fuck\w*|shit|bitch|cunt|nigg[ae]r?|faggot|porn|kys)\b|kill yourself)/iu.test(
    normalized,
  );
}

function createServer(
  SocketServer = Server,
  recordReport = (event) => console.info(JSON.stringify(event)),
) {
  const policy = require('./policy.cjs').policies();
  const banned = new Set((process.env.MEET_BANNED_IDS || '').split(',').map((v) => v.trim()));
  const roster = (room) =>
    Array.from(room.peers, ([id, peer]) => ({
      id,
      name: peer.displayName,
      ref: peer.ref,
    }));
  const incompatible = (room, ws) =>
    [...room.peers.values()].some((peer) => peer.blocks.has(ws.ref) || ws.blocks.has(peer.ref));
  const rooms = new Map();
  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/app/v1/')) return void policy.handle(req, res);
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
    if (ws.readyState !== 1 && ws.resumeToken && ws.pending.length < 40) {
      ws.pending.push(msg);
      return;
    }
    if (ws.bufferedAmount > 256 * 1024) return ws.terminate();
    if (ws.readyState === 1) ws.send(JSON.stringify(msg));
  };
  const reject = (ws, message) => {
    ws.resumeToken = undefined;
    if (ws.readyState !== 1) return ws.depart?.();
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
    let id = randomBytes(12).toString('hex');
    ws.pending = [];
    ws.alive = true;
    ws.on('pong', () => {
      ws.alive = true;
    });
    let room,
      budget = 100,
      since = Date.now();
    const deadline = setTimeout(() => ws.terminate(), 15000);
    let checking = false;
    ws.on('message', async (raw, binary) => {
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
        if (
          typeof m.install !== 'string' ||
          !/^[a-f0-9-]{36}$/.test(m.install) ||
          !Array.isArray(m.blocks) ||
          m.blocks.length > 400 ||
          !m.blocks.every((v) => typeof v === 'string' && /^[a-f0-9]{32}$/.test(v))
        ) {
          return reject(ws, 'Update I Love Notes to use Meet.');
        }
        if (checking) return reject(ws, 'Please wait for the meeting to open.');
        checking = true;
        const refresh = policy.ensureFresh();
        if (refresh) await refresh;
        if (ws.readyState !== 1) return;
        if (policy.denied(m)) return reject(ws, 'Update I Love Notes to use Meet.');
        ws.ref = createHash('sha256').update(m.install).digest('hex').slice(0, 32);
        if (banned.has(ws.ref)) return reject(ws, 'Meet access suspended.');
        ws.blocks = new Set(m.blocks);
        ws.reported = new Set();
        if (m.type === 'resume') {
          const found = rooms.get(m.code);
          const old = found?.peers.get(m.id);
          if (!old?.resumeToken || old.resumeToken !== m.token || old.ref !== ws.ref)
            return reject(ws, 'Could not restore this meeting. Please start or join again.');
          clearTimeout(deadline);
          clearTimeout(old.expire);
          room = found;
          id = m.id;
          ws.resumeToken = old.resumeToken;
          ws.reported = old.reported;
          ws.blocks = old.blocks;
          ws.displayName = old.displayName;
          room.peers.set(id, ws);
          old.resumeToken = undefined;
          if (old.readyState === 1) old.close();
          send(ws, { type: 'resumed', participants: roster(room) });
          for (const message of old.pending) send(ws, message);
          return;
        }
        // A preview is a single read. Never add this socket to the room or
        // expose peer IDs, SDP, audio or notebook content to the requester.
        if (m.type === 'preview' && typeof m.code === 'string') {
          clearTimeout(deadline);
          const found = rooms.get(m.code);
          if (found && !incompatible(found, ws)) {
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
        const name = displayName(m.name, m.type === 'create' ? 'Host' : 'Guest');
        if (!allowedName(name))
          return reject(ws, 'Choose another name without abuse or contact links.');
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
          if (found.peers.get(found.host)?.readyState !== 1)
            return reject(ws, 'The host is reconnecting. Try again in a moment.');
          if (incompatible(found, ws)) return reject(ws, 'This room is unavailable.');
          if (found.peers.size >= capacity(found.mode)) return reject(ws, 'This room is full.');
          room = found;
        } else return reject(ws, 'Invalid request.');
        clearTimeout(deadline);
        const { code, host, mode, peers } = room;
        const others = [...peers.keys()].filter((peer) => mode === 'class' || peer === host);
        ws.displayName = name;
        peers.set(id, ws);
        const participants = roster(room);
        if (m.reconnect === true) ws.resumeToken = randomBytes(24).toString('hex');
        send(ws, {
          type: 'ready',
          code,
          mode,
          host,
          id,
          others,
          participants,
          token: ws.resumeToken,
        });
        for (const [other, peer] of peers) {
          if (other !== id)
            send(peer, { type: others.includes(other) ? 'peer' : 'roster', id, participants });
        }
        return;
      }
      if (room.peers.get(id) !== ws) return;
      if (m.type === 'leave') {
        ws.resumeToken = undefined;
        ws.close(1000, 'Left');
        return;
      }
      if (m.type === 'ping') return send(ws, { type: 'pong' });
      const target = room.peers.get(m.to);
      if (target && target !== ws && m.type === 'report') {
        if (!['Harassment', 'Offensive content', 'Unsafe behavior', 'Spam'].includes(m.reason))
          return;
        if (!ws.reported.has(m.to)) {
          recordReport({
            event: 'meet-report',
            time: new Date().toISOString(),
            mode: room.mode,
            reporter: ws.ref,
            subject: target.ref,
            reason: m.reason,
          });
          ws.reported.add(m.to);
        }
        send(ws, { type: 'reported' });
        return;
      }
      if (target && target !== ws && m.type === 'block' && id === room.host) {
        ws.blocks.add(target.ref);
        reject(target, 'The host removed you from this meeting.');
        return;
      }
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
    ws.depart = () => {
      clearTimeout(ws.expire);
      if (room?.peers.get(id) !== ws || rooms.get(room.code) !== room) return;
      room.peers.delete(id);
      if (id === room.host) {
        rooms.delete(room.code);
        for (const peer of room.peers.values()) {
          clearTimeout(peer.expire);
          peer.resumeToken = undefined;
          send(peer, { type: 'ended' });
          peer.close(1000, 'Class ended');
        }
      } else {
        for (const peer of room.peers.values())
          send(peer, { type: 'left', id, participants: roster(room) });
      }
    };
    ws.on('close', () => {
      clearTimeout(deadline);
      if (!room || room.peers.get(id) !== ws) return;
      if (ws.resumeToken) {
        ws.expire = setTimeout(ws.depart, 22000);
        ws.expire.unref();
      } else ws.depart();
    });
  });
  return server;
}
if (require.main === module) {
  // A separate Git branch lets operators publish without restarting live rooms.
  if (!process.env.APP_POLICY_JSON && !process.env.APP_POLICY_URL) {
    process.env.APP_POLICY_URL =
      'https://raw.githubusercontent.com/Shawaiz788/ILOVENOTES/announcements/public/app-policy.json';
  }
  createServer().listen(Number(process.env.PORT || 10000), '0.0.0.0');
}
module.exports = { createServer };
