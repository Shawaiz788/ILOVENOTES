const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once, EventEmitter } = require('node:events');
const { createServer } = require('./index.cjs');
async function setup(t) {
  let hub;
  class Hub extends EventEmitter {
    constructor() {
      super();
      hub = this;
      this.clients = new Set();
    }
  }
  const live = process.env.NETWORK_TEST === '1';
  const server = live ? createServer().listen(0, '127.0.0.1') : createServer(Hub);
  if (live) await once(server, 'listening');
  const clients = [];
  t.after(() => {
    for (const ws of clients) ws.close();
    server.close();
  });
  return async (request) => {
    const ws = live
      ? new WebSocket('ws://127.0.0.1:' + server.address().port + '/meet')
      : new EventEmitter();
    if (!live) {
      const socket = new EventEmitter();
      socket.readyState = 1;
      socket.send = (data) => ws.onmessage({ data });
      ws.send = (data) => socket.emit('message', data, false);
      ws.close = socket.close = () => {
        if (socket.readyState === 1) {
          socket.readyState = 3;
          socket.emit('close');
        }
      };
      hub.emit('connection', socket);
    }
    clients.push(ws);
    const inbox = [],
      waiters = [];
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (waiters.length) waiters.shift()(m);
      else inbox.push(m);
    };
    const read = () =>
      inbox.length
        ? Promise.resolve(inbox.shift())
        : new Promise((resolve) => waiters.push(resolve));
    const send = (m) => ws.send(JSON.stringify(m));
    if (live)
      await Promise.race([
        once(ws, 'open'),
        once(ws, 'error').then(() => {
          throw Error('Network unavailable');
        }),
      ]);
    send(request);
    return { ws, send, read, ready: await read() };
  };
}
test(
  'class signaling assigns identities, routes offers and ends with host',
  { timeout: 5000 },
  async (t) => {
    const connect = await setup(t);
    const host = await connect({ type: 'create', mode: 'class' });
    const join = { type: 'join', code: host.ready.code };
    const student = await connect(join);
    assert.deepEqual(student.ready.others, [host.ready.id]);
    assert.equal((await host.read()).id, student.ready.id);
    student.send({
      type: 'signal',
      kind: 'offer',
      value: { sdp: 'test' },
      from: 'spoof',
      to: host.ready.id,
    });
    assert.equal((await host.read()).from, student.ready.id);
    const other = await connect(join);
    assert.equal(other.ready.others.length, 2);
    await student.read();
    host.ws.close();
    assert.equal((await student.read()).type, 'ended');
    assert.equal((await connect(join)).ready.type, 'error');
  },
);
test('shared notes isolate guests and rooms', { timeout: 5000 }, async (t) => {
  const connect = await setup(t);
  const host = await connect({ type: 'create', mode: 'notes' });
  const join = { type: 'join', code: host.ready.code };
  const a = await connect(join),
    b = await connect(join);
  assert.deepEqual(b.ready.others, [host.ready.id]);
  const outsider = await connect({ type: 'create', mode: 'notes' });
  const signal = { type: 'signal', kind: 'offer', value: { sdp: 'test' }, to: a.ready.id };
  outsider.send(signal);
  b.send(signal);
  host.send(signal);
  assert.equal((await a.read()).from, host.ready.id);
  assert.equal((await connect({ type: 'join', code: 'wrong' })).ready.type, 'error');
});

test(
  'preview lists names without joining, exposing peer IDs or occupying a seat',
  { timeout: 5000 },
  async (t) => {
    const connect = await setup(t);
    const host = await connect({ type: 'create', mode: 'class', name: '  Sara ' });
    const code = host.ready.code;
    const preview = async () => (await connect({ type: 'preview', code })).ready;
    assert.deepEqual(await preview(), {
      type: 'preview',
      mode: 'class',
      limit: 6,
      participants: [{ name: 'Sara', host: true }],
    });
    const guest = await connect({ type: 'join', code, name: 'Ali' });
    assert.deepEqual(guest.ready.others, [host.ready.id]);
    assert.deepEqual(await host.read(), { type: 'peer', id: guest.ready.id });
    assert.deepEqual((await preview()).participants, [
      { name: 'Sara', host: true },
      { name: 'Ali', host: false },
    ]);
    guest.ws.close();
    assert.equal((await host.read()).type, 'left');
    assert.equal((await preview()).participants.length, 1);
    for (let i = 0; i < 5; i++)
      assert.equal((await connect({ type: 'join', code })).ready.type, 'ready');
    assert.equal((await preview()).participants.length, 6);
    assert.equal((await connect({ type: 'join', code })).ready.type, 'error');
    assert.deepEqual((await connect({ type: 'preview', code: 'XXXXXXXXXX' })).ready, {
      type: 'unavailable',
    });
  },
);
test('shared notes preview handles unnamed and long names', { timeout: 5000 }, async (t) => {
  const connect = await setup(t);
  const { code } = (await connect({ type: 'create', mode: 'notes' })).ready;
  await connect({ type: 'join', code, name: 'A'.repeat(100) });
  const roster = (await connect({ type: 'preview', code })).ready;
  assert.equal(roster.limit, 12);
  assert.deepEqual(roster.participants, [
    { name: 'Host', host: true },
    { name: 'A'.repeat(40), host: false },
  ]);
});
