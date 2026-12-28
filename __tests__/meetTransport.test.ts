import { connect } from '../features/meet/transport';
import { rtc } from '../features/meet/rtc';
jest.mock('../features/meet/rtc', () => ({ rtc: jest.fn() }));

const original = globalThis.WebSocket;
afterEach(() => {
  globalThis.WebSocket = original;
  jest.clearAllMocks();
});
async function flush() {
  for (let i = 0; i < 15; i++) await Promise.resolve();
}

function setup(voice = true) {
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
  });
  const events = {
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
  push({ type: 'ready', id: 'teacher', host: 'teacher', mode, others: [] });
  push({ type: 'peer', id: 'student' });
  return { pc, channel, link, events, track, transceiver, push, microphone };
}
test('class starts muted, queues early ICE and releases microphone and connections', async () => {
  const { pc, channel, link, events, track, transceiver, push, microphone } = setup();
  try {
    await flush();
    expect(pc.addTransceiver).toHaveBeenCalledWith('audio', { direction: 'sendrecv' });
    expect(microphone).not.toHaveBeenCalled();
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
  expect(track.stop).toHaveBeenCalledTimes(1);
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
