const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once, EventEmitter } = require('node:events');
const { createServer } = require('./index.cjs');
async function setup(t, report) {
  let hub;
  class Hub extends EventEmitter {
    constructor() {
      super();
      hub = this;
      this.clients = new Set();
    }
  }
  const live = process.env.NETWORK_TEST === '1';
  const server = live
    ? createServer(undefined, report).listen(0, '127.0.0.1')
    : createServer(Hub, report);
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
    send({ install: crypto.randomUUID(), blocks: [], ...request });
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
  assert.equal((await a.read()).type, 'roster');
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
    assert.equal((await host.read()).id, guest.ready.id);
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

test('Meet enforces reports, host removal, block lists and filtered names', async (t) => {
  const reports = [];
  const connect = await setup(t, (event) => reports.push(event));
  const host = await connect({ type: 'create', mode: 'notes' });
  const install = crypto.randomUUID();
  const join = { type: 'join', code: host.ready.code, install };
  assert.equal((await connect({ ...join, name: 'www.example.com' })).ready.type, 'error');
  const guest = await connect(join);
  const { participants } = await host.read();
  assert.equal(participants.length, 2);
  const blocks = [participants[0].ref];
  assert.equal((await connect({ ...join, blocks })).ready.type, 'error');
  assert.equal((await connect({ ...join, type: 'preview', blocks })).ready.type, 'unavailable');
  guest.send({ type: 'block', to: host.ready.id });
  guest.send({ type: 'report', to: host.ready.id, reason: 'Harassment' });
  assert.equal((await guest.read()).type, 'reported');
  assert.equal(reports.length, 1);
  assert.equal(reports[0].subject, participants[0].ref);
  assert.equal(reports[0].reporter, participants[1].ref);
  assert.equal(JSON.stringify(reports).includes(join.code), false);
  host.send({ type: 'block', to: guest.ready.id });
  assert.equal((await guest.read()).type, 'error');
  assert.equal((await host.read()).type, 'left');
  assert.equal((await connect({ ...join, name: 'New name' })).ready.type, 'error');
});

test('a service suspension applies to hosting, joining and room previews', async (t) => {
  const install = crypto.randomUUID();
  const ref = require('node:crypto')
    .createHash('sha256')
    .update(install)
    .digest('hex')
    .slice(0, 32);
  const previous = process.env.MEET_BANNED_IDS;
  process.env.MEET_BANNED_IDS = ref;
  t.after(() => {
    if (previous === undefined) delete process.env.MEET_BANNED_IDS;
    else process.env.MEET_BANNED_IDS = previous;
  });
  const connect = await setup(t);
  const { code } = (await connect({ type: 'create', mode: 'notes' })).ready;
  for (const type of ['create', 'join', 'preview']) {
    const client = await connect({ type, code, mode: 'class', install });
    assert.equal(client.ready.message, 'Meet access suspended.');
  }
});

test(
  'a returning host keeps the room and blocked clients cannot resume',
  { timeout: 6000 },
  async (t) => {
    const connect = await setup(t);
    const install = crypto.randomUUID();
    const host = await connect({ type: 'create', mode: 'notes', install, reconnect: true });
    const { id, token, code } = host.ready;
    const resume = { type: 'resume', install, id, code, token };
    const guestInstall = crypto.randomUUID();
    const guest = await connect({ type: 'join', code, reconnect: true, install: guestInstall });
    assert.equal((await host.read()).type, 'peer');
    assert.equal((await connect({ ...resume, token: 'bad' })).ready.type, 'error');
    assert.equal((await connect({ ...resume, install: crypto.randomUUID() })).ready.type, 'error');
    host.ws.close();
    const restored = await connect(resume);
    assert.equal(restored.ready.type, 'resumed');
    assert.equal(restored.ready.participants.length, 2);
    restored.send({ type: 'ping' });
    assert.equal((await restored.read()).type, 'pong');
    guest.ws.close();
    restored.send({ type: 'block', to: guest.ready.id });
    assert.equal((await restored.read()).type, 'left');
    assert.equal(
      (
        await connect({
          type: 'resume',
          code,
          id: guest.ready.id,
          token: guest.ready.token,
          install: guestInstall,
        })
      ).ready.type,
      'error',
    );
    const other = await connect({ type: 'join', code });
    restored.send({ type: 'leave' });
    assert.equal((await other.read()).type, 'ended');
  },
);

test('version rules cover previews, joining and hosting', async (t) => {
  const previous = process.env.APP_POLICY_JSON;
  t.after(() => {
    if (previous === undefined) delete process.env.APP_POLICY_JSON;
    else process.env.APP_POLICY_JSON = previous;
  });
  process.env.APP_POLICY_JSON = JSON.stringify({
    android: { latest: '1.10.0', minimum: '1.2.0', blocked: ['1.9.0'] },
  });
  const connect = await setup(t);
  const req = { type: 'create', mode: 'notes', platform: 'android' };
  const current = await connect({ ...req, version: '1.10.0' });
  assert.equal(current.ready.type, 'ready');
  for (const version of [undefined, '1.9.0', '1.1.9'])
    for (const type of ['preview', 'join', 'create']) {
      assert.match(
        (await connect({ ...req, version, type, code: current.ready.code })).ready.message,
        /Update/,
      );
    }
  assert.equal((await connect({ ...req, version: '1.2.0' })).ready.type, 'ready');
  assert.equal((await connect({ ...req, platform: 'ios', version: '1.1.0' })).ready.type, 'ready');
});

test('invalid releases cannot lock out current versions', () => {
  const { decision, validate } = require('./policy.cjs');
  assert.throws(() => validate({ android: { latest: '1.0.0', minimum: '2.0.0' } }));
  assert.throws(() => validate({ ios: { latest: '1.0.0' } }));
  assert.throws(() => validate({ android: { latest: '1.0.0', blocked: ['1.0.0'] } }));
  const config = validate({ ios: { latest: '1.10.0', appleId: '123456789', minimum: '1.0.0' } });
  assert.equal(decision(config, 'ios', '1.9.0').update.required, false);
  assert.equal(decision(config, 'ios', '0.9.0').update.required, true);
  assert.equal(decision(config, 'ios', '2.0.0').update, undefined);
});

test('HTTP and Meet share one refreshed policy and tolerate a bad website response', async (t) => {
  const previous = process.env.APP_POLICY_URL;
  process.env.APP_POLICY_URL = 'https://example.org/app-policy.json';
  t.after(() => {
    if (previous === undefined) delete process.env.APP_POLICY_URL;
    else process.env.APP_POLICY_URL = previous;
  });
  const policy = require('./policy.cjs').policies();
  const notice = { id: 'start', title: 'News', body: 'Hello' };
  let body = JSON.stringify({ android: { latest: '1.2.3', minimum: '1.2.3', notice } });
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response(body));
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const res = {
    writeHead(code, headers) {
      assert.equal(code, 200);
      assert.equal(headers['Cache-Control'], 'no-store');
    },
    end(value) {
      assert.deepEqual(JSON.parse(value), { notice, update: { version: '1.2.3', required: true } });
    },
  };
  const check = () => policy.handle({ method: 'GET', url: '/app/v1/android/0.1.0' }, res);
  await Promise.all([check(), check()]);
  assert.equal(fetchMock.mock.callCount(), 1);
  assert.equal(policy.denied({ platform: 'android', version: '0.1.0' }), true);
  now += 61000;
  body = '<html>offline</html>';
  t.mock.method(console, 'warn', () => {});
  await check();
  assert.equal(fetchMock.mock.callCount(), 2);
});
