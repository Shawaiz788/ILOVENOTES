import { connect } from '../features/meet/transport';
import { rtc } from '../features/meet/rtc';
jest.mock('../features/meet/rtc', () => ({ rtc: jest.fn() }));

const original = globalThis.WebSocket;
afterEach(() => {
  globalThis.WebSocket = original;
  jest.clearAllMocks();
  jest.useRealTimers();
});
async function flush() {
  for (let i = 0; i < 15; i++) await Promise.resolve();
}

function setup(voice = true, guest = false, token = '') {
  const socket = { readyState: 1, send: jest.fn(), close: jest.fn() } as unknown as WebSocket;
  globalThis.WebSocket = jest.fn(() => socket) as unknown as typeof WebSocket;
  const track = { enabled: true, stop: jest.fn() };
  const transceiver = {
    receiver: { track: { kind: 'audio' } },
    sender: { replaceTrack: jest.fn() },
  };
  const channel = {
    readyState: 'connecting',
    label: 'page',
    send: jest.fn(),
    close: jest.fn(),
  } as unknown as RTCDataChannel;
  const pc = {
    addTransceiver: jest.fn(() => transceiver),
    getTransceivers: () => [transceiver],
    createAnswer: async () => ({ type: 'answer', sdp: 'local' }),
    createOffer: async () => ({ type: 'offer', sdp: 'local' }),
    setLocalDescription: jest.fn(),
    createDataChannel: jest.fn(() => channel),
    close: jest.fn(),
    setRemoteDescription: jest.fn(),
    addIceCandidate: jest.fn(),
  };
  const microphone = jest.fn(async () => ({ getAudioTracks: () => [track] }));
  (rtc as jest.Mock).mockReturnValue({
    create: () => pc,
    description: (d: unknown) => d,
    candidate: (c: unknown) => c,
    microphone,
    listen: () => ({ stop: jest.fn(), play: jest.fn() }),
  });
  const events = {
    network: jest.fn(),
    left: jest.fn(),
    ready: jest.fn(),
    open: jest.fn(),
    count: jest.fn(),
    message: jest.fn(),
    notice: jest.fn(),
    blocked: jest.fn(),
    end: jest.fn(),
  };
  const mode = voice ? 'class' : 'notes';
  const link = connect('wss://example.org/meet', { mode }, events);
  const push = (msg: unknown) => socket.onmessage!({ data: JSON.stringify(msg) } as MessageEvent);
  socket.onopen!({} as Event);
  push({
    type: 'ready',
    token,
    code: 'ABCDEFGH23',
    id: guest ? 'student' : 'teacher',
    host: 'teacher',
    mode,
    others: guest ? ['teacher'] : [],
  });
  if (!guest) push({ type: 'peer', id: 'student' });
  return { socket, pc, channel, link, events, track, transceiver, push, microphone };
}
test('class starts muted, queues early ICE and releases microphone and connections', async () => {
  const { pc, channel, link, events, track, transceiver, push, microphone } = setup();
  try {
    await flush();
    expect(pc.addTransceiver).toHaveBeenCalledWith('audio', { direction: 'sendrecv' });
    expect(microphone).not.toHaveBeenCalled();
    expect(transceiver.sender.replaceTrack).toHaveBeenCalledWith(null);
    push({ type: 'signal', from: 'student', kind: 'ice', value: { candidate: 'test' } });
    await flush();
    expect(pc.addIceCandidate).not.toHaveBeenCalled();
    push({
      type: 'signal',
      from: 'student',
      kind: 'answer',
      value: { type: 'answer', sdp: 'answer' },
    });
    await flush();
    expect(pc.addIceCandidate).toHaveBeenCalledTimes(1);
    channel.onopen!({} as Event);
    expect(events.open).toHaveBeenCalledWith('student');
    expect(await link.microphone(true)).toBe(true);
    expect(transceiver.sender.replaceTrack).toHaveBeenCalledWith(track);
    link.restrict(['teacher']);
    expect(track.enabled).toBe(false);
    expect(await link.microphone(true)).toBe(false);
    link.restrict([]);
    expect(track.enabled).toBe(false);
    expect(await link.microphone(true)).toBe(true);
    expect(await link.microphone(false)).toBe(false);
    expect(track.enabled).toBe(false);
  } finally {
    link.close();
  }
  expect(track.stop).toHaveBeenCalledTimes(2);
  expect(pc.close).toHaveBeenCalledTimes(1);
});
test('shared notes never request audio and deliver ordered frames', async () => {
  const { pc, channel, link, events, microphone } = setup(false);
  try {
    await flush();
    expect(pc.addTransceiver).not.toHaveBeenCalled();
    expect(await link.microphone(true)).toBe(false);
    expect(microphone).not.toHaveBeenCalled();
    channel.onopen!({} as Event);
    channel.onmessage!({ data: '+{"type":' } as MessageEvent);
    channel.onmessage!({ data: '."draw"}' } as MessageEvent);
    expect(events.message).toHaveBeenCalledWith('student', { type: 'draw' });
  } finally {
    link.close();
  }
});

test('answering guest detaches initial sender and ignores a late mic grant after restriction', async () => {
  const { link, transceiver, push, track, microphone } = setup(true, true);
  try {
    const initial = { enabled: true };
    Object.assign(transceiver.sender, { track: initial });
    push({
      type: 'signal',
      from: 'teacher',
      kind: 'offer',
      value: { type: 'offer', sdp: 'remote' },
    });
    await flush();
    expect(initial.enabled).toBe(false);
    expect(transceiver.sender.replaceTrack).toHaveBeenCalledWith(null);
    expect(microphone).not.toHaveBeenCalled();
    const request = link.microphone(true);
    link.restrict(['student']);
    link.restrict([]);
    expect(await request).toBe(false);
    expect(track.enabled).toBe(false);
    expect(track.stop).toHaveBeenCalledTimes(1);
  } finally {
    link.close();
  }
});
test('remote audio needs explicit unmute and duplicate departures stay quiet', async () => {
  const { link, pc, push, events, channel } = setup();
  try {
    await flush();
    const remote = { enabled: true, kind: 'audio' };
    (pc as unknown as RTCPeerConnection).ontrack!({ track: remote } as unknown as RTCTrackEvent);
    expect(remote.enabled).toBe(false);
    link.restrict([], ['student']);
    expect(remote.enabled).toBe(true);
    link.restrict(['student'], ['student']);
    expect(remote.enabled).toBe(false);
    channel.onclose!({} as Event);
    push({ type: 'left', id: 'student' });
    expect(events.left).toHaveBeenCalledTimes(1);
    expect(events.notice).not.toHaveBeenCalled();
  } finally {
    link.close();
  }
});

test('slow page delivery warns without dropping the room and clears after recovery', async () => {
  jest.useFakeTimers();
  const { channel, link, events, push } = setup(false, false, 'secret');
  try {
    await flush();
    Object.assign(channel, { readyState: 'open', bufferedAmount: 0 });
    channel.onopen!({} as Event);
    jest.advanceTimersByTime(7000);
    expect(events.network).toHaveBeenCalledWith(expect.stringContaining('Sharing'));
    expect(channel.send).toHaveBeenCalledWith('.{"type":"pulse"}');
    channel.onmessage!({ data: '.{"type":"echo"}' } as MessageEvent);
    push({ type: 'pong' });
    jest.advanceTimersByTime(6000);
    expect(events.network).toHaveBeenLastCalledWith('');
    expect(events.message).not.toHaveBeenCalled();
    expect(events.end).not.toHaveBeenCalled();
  } finally {
    link.close();
  }
});
test('guest gets a host-specific warning during transient peer disconnect', () => {
  const { pc, events, link } = setup(false, true);
  try {
    const peer = pc as unknown as RTCPeerConnection;
    Object.assign(peer, { connectionState: 'disconnected' });
    peer.onconnectionstatechange!({} as Event);
    expect(events.network).toHaveBeenCalledWith(expect.stringContaining('host'));
    Object.assign(peer, { connectionState: 'connected' });
    peer.onconnectionstatechange!({} as Event);
    expect(events.network).toHaveBeenLastCalledWith('');
    expect(events.end).not.toHaveBeenCalled();
  } finally {
    link.close();
  }
});
test('socket recovery keeps peers active, ignores stale events and retries queued reports', () => {
  jest.useFakeTimers();
  const { socket, events, link, pc } = setup(false, false, 'secret');
  try {
    const next = { send: jest.fn(), close: jest.fn(), readyState: 1 } as unknown as WebSocket;
    globalThis.WebSocket = jest.fn(() => next) as unknown as typeof WebSocket;
    socket.onclose!({} as CloseEvent);
    expect(events.network).toHaveBeenCalledWith(expect.stringContaining('Reconnecting'));
    link.moderate('report', 'student', 'Spam');
    jest.advanceTimersByTime(1300);
    socket.onerror!({} as Event);
    next.onopen!({} as Event);
    expect(next.send).toHaveBeenCalledWith(expect.stringContaining('"token":"secret"'));
    next.onmessage!({ data: '{"type":"resumed","participants":[]}' } as MessageEvent);
    expect(events.network).toHaveBeenLastCalledWith('');
    expect(next.send).toHaveBeenCalledWith(expect.stringContaining('"reason":"Spam"'));
    expect(pc.close).not.toHaveBeenCalled();
    expect(events.end).not.toHaveBeenCalled();
  } finally {
    link.close();
  }
  expect(jest.getTimerCount()).toBe(0);
});
test('silent server times out and releases audio after bounded retries', async () => {
  jest.useFakeTimers();
  const { events, link, track } = setup(true, false, 'secret');
  await flush();
  await link.microphone(true);
  jest.advanceTimersByTime(8000);
  expect(events.network).toHaveBeenCalledWith(expect.stringContaining('Weak'));
  jest.advanceTimersByTime(27000);
  expect(events.end).toHaveBeenCalledTimes(1);
  expect(track.stop).toHaveBeenCalled();
  expect(jest.getTimerCount()).toBe(0);
});
