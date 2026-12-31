import { rtc } from './rtc';
import { frameReader, writeQueue } from './frames';

export type Mode = 'class' | 'notes';
export type Safety = { install: string; blocks: string[]; platform?: string; version?: string };
export type Participant = { id: string; name: string; ref: string };
export type Start = { mode: Mode } | { code: string };
export type Ready = { id: string; host: string; code: string; mode: Mode; others: string[] };
type Events = {
  network?: (message: string) => void;
  ready: (info: Ready) => void;
  roster?: (participants: Participant[]) => void;
  reported?: () => void;
  left?: (id: string) => void;
  open: (peer: string) => void;
  count: (count: number) => void;
  message: (peer: string, value: unknown) => void;
  blocked: () => void;
  end: (text: string) => void;
};

export function connect(
  url: string,
  start: Start & { name?: string } & Partial<Safety>,
  events: Events,
) {
  const api = rtc();
  let ws = new WebSocket(url);
  let room: Ready | undefined;
  let closed = false;
  let mic: MediaStreamTrack | undefined;
  let capture: MediaStream | undefined;
  let generation = 0;
  let speakers = new Set<string>();
  let denied = new Set<string>();
  const peers = new Map<string, ReturnType<typeof createPeer>>();
  let token = '',
    warning = '',
    lastReply = Date.now(),
    retrySince = 0,
    nextPing = 0;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let attemptTimer: ReturnType<typeof setTimeout> | undefined;
  const deferred: string[] = [];
  function transmit(message: object) {
    if (closed) return;
    const data = JSON.stringify(message);
    if (!retrySince && ws.readyState === 1) {
      try {
        ws.send(data);
        return;
      } catch {
        /* retry below */
      }
    }
    if (deferred.length >= 50) return end('Room connection lost. Please reconnect.');
    deferred.push(data);
    reconnect(ws);
  }
  function health() {
    if (closed || !room) return;
    const lag = Date.now() - lastReply;
    const slow = [...peers.values()].some((p) => p.slow());
    const text = retrySince
      ? 'Connection lost. Reconnecting to Meet…'
      : token && lag > 7500
        ? 'Weak connection. Meet is waiting for the server.'
        : slow
          ? room.host === room.id
            ? 'A participant’s connection is slow. Sharing may lag.'
            : 'Connection to the host is weak. Changes may be delayed.'
          : '';
    if (warning !== text) {
      warning = text;
      events.network?.(text);
    }
  }
  const heartbeat = setInterval(() => {
    if (!room || closed) return;
    const now = Date.now();
    if (retrySince && now - retrySince >= 20000)
      return end('Connection lost. Check your internet and start or join again.');
    if (token && !retrySince && now - lastReply > 13000) reconnect(ws);
    if (now >= nextPing) {
      nextPing = now + 4000;
      if (!retrySince) transmit({ type: 'ping' });
      for (const peer of peers.values()) peer.probe();
    }
    health();
  }, 1000);
  const timeout = setTimeout(() => end('Server did not respond. Try again in a minute.'), 95000);
  function release(stream: MediaStream) {
    for (const track of stream.getAudioTracks()) {
      track.enabled = false;
      track.stop();
    }
    (stream as MediaStream & { release?: () => void }).release?.();
  }
  function mute() {
    generation++;
    if (mic) mic.enabled = false;
    mic = undefined;
    if (capture) release(capture);
    capture = undefined;
    for (const peer of peers.values()) void peer.setMic(null).catch(() => {});
  }
  function close() {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    clearTimeout(retryTimer);
    clearTimeout(attemptTimer);
    if (room && ws.readyState === 1 && !retrySince) {
      try {
        ws.send('{"type":"leave"}');
      } catch {
        /* Socket already gone. */
      }
    }
    clearTimeout(timeout);
    mute();
    for (const peer of peers.values()) peer.stop();
    peers.clear();
    ws.close();
  }
  function end(text: string) {
    if (closed) return;
    close();
    events.end(text);
  }
  function count() {
    events.count([...peers.values()].filter((p) => p.connected()).length);
  }
  function remove(id: string) {
    const peer = peers.get(id);
    if (!peer) return;
    peers.delete(id);
    speakers.delete(id);
    peer.stop();
    events.left?.(id);
    count();
    health();
  }
  function createPeer(id: string, initiator: boolean) {
    const info = room!;
    const hostLink = info.host === info.id || id === info.host;
    const pc = api.create({
      iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }],
    });
    let channel: RTCDataChannel | undefined, writer: ReturnType<typeof writeQueue> | undefined;
    let remote: MediaStreamTrack | undefined;
    let audio: ReturnType<typeof api.listen> | undefined;
    let stopped = false,
      opened = false;
    let disconnected = 0,
      probeAt = 0,
      slowUntil = 0;
    const started = Date.now();
    let chain = Promise.resolve();
    const deadline = setTimeout(() => failed(), 35000);
    const early: RTCIceCandidateInit[] = [];
    const signal = (kind: string, value: unknown) => {
      if (!stopped) transmit({ type: 'signal', to: id, kind, value });
    };
    function failed() {
      if (stopped || closed) return;
      if (id === info.host)
        end('Could not reach the host directly. Try joining again on a different network.');
      else remove(id);
    }
    function enqueue(run: () => Promise<void>) {
      chain = chain.then(() => (stopped ? undefined : run())).catch(failed);
    }
    function bind(dc: RTCDataChannel) {
      if (channel || !hostLink || dc.label !== 'page') {
        dc.close();
        return;
      }
      channel = dc;
      const read = frameReader(
        (value) => {
          const msg = value as { type?: string };
          if (msg?.type === 'pulse') {
            writer?.send('{"type":"echo"}');
          } else if (msg?.type === 'echo') {
            if (probeAt && Date.now() - probeAt > 1800) slowUntil = Date.now() + 5000;
            probeAt = 0;
          } else events.message(id, value);
        },
        info.host === info.id ? 1024 * 1024 : undefined,
      );
      dc.onmessage = (e) => {
        if (!stopped)
          try {
            read(e.data);
          } catch {
            failed();
          }
      };
      dc.onclose = failed;
      dc.onerror = failed;
      const open = () => {
        if (stopped || opened) return;
        clearTimeout(deadline);
        writer = writeQueue(dc, failed);
        opened = true;
        count();
        events.open(id);
      };
      dc.onopen = open;
      if (dc.readyState === 'open') open();
    }
    pc.onicecandidate = (e) => {
      if (e.candidate) signal('ice', e.candidate.toJSON());
    };
    pc.onconnectionstatechange = () => {
      if (stopped || closed) return;
      if (pc.connectionState === 'failed') return failed();
      if (pc.connectionState === 'disconnected') disconnected = Date.now();
      if (pc.connectionState === 'connected') disconnected = 0;
      health();
      if (pc.connectionState === 'connected' && !hostLink) {
        clearTimeout(deadline);
        opened = true;
        count();
      }
    };
    pc.ondatachannel = (e) => bind(e.channel);
    pc.ontrack = (e) => {
      if (info.mode === 'class' && e.track.kind === 'audio') {
        audio?.stop();
        remote = e.track;
        remote.enabled = speakers.has(id) && !denied.has(id);
        audio = api.listen(e.track, events.blocked);
      }
    };
    // Serialize sender updates so an older async attachment cannot win a mute.
    let audioChange = Promise.resolve();
    const setMic = (track: MediaStreamTrack | null) => {
      audioChange = audioChange
        .catch(() => {})
        .then(async () => {
          if (stopped) return;
          const sender = pc
            .getTransceivers()
            .find((t) => t.receiver.track?.kind === 'audio')?.sender;
          if (!sender) return;
          if (sender.track && sender.track !== mic) sender.track.enabled = false;
          await sender.replaceTrack(track === mic ? track : null);
        });
      return audioChange;
    };
    if (initiator)
      enqueue(async () => {
        if (hostLink) bind(pc.createDataChannel('page', { ordered: true }));
        if (info.mode === 'class') {
          pc.addTransceiver('audio', { direction: 'sendrecv' });
          await setMic(mic ?? null);
        }
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        signal('offer', { type: 'offer', sdp: offer.sdp });
      });
    return {
      allow(value: boolean) {
        if (remote) remote.enabled = value;
      },
      connected: () => opened,
      slow() {
        const now = Date.now();
        return (
          !!disconnected ||
          now < slowUntil ||
          (!!probeAt && now - probeAt > 5500) ||
          (!opened && now - started > 9000)
        );
      },
      probe() {
        const now = Date.now();
        if (disconnected && now - disconnected > 25000) return failed();
        if (!writer || probeAt || !token) return;
        probeAt = now;
        writer.send('{"type":"pulse"}');
      },
      send: (value: string, disposable: boolean) => writer?.send(value, disposable),
      setMic,
      play: () => audio?.play(),
      stop() {
        stopped = true;
        clearTimeout(deadline);
        writer?.stop();
        audio?.stop();
        channel?.close();
        pc.close();
      },
      receive(kind: string, value: RTCIceCandidateInit & RTCSessionDescriptionInit) {
        enqueue(async () => {
          if (kind === 'ice') {
            if (pc.remoteDescription) await pc.addIceCandidate(api.candidate(value));
            else early.push(value);
            return;
          }
          if (
            kind !== (initiator ? 'answer' : 'offer') ||
            value.type !== kind ||
            pc.remoteDescription
          )
            throw Error('Unexpected offer');
          await pc.setRemoteDescription(api.description(value));
          for (const c of early) await pc.addIceCandidate(api.candidate(c));
          early.length = 0;
          if (kind === 'offer') {
            if (info.mode === 'class') {
              const t = pc.getTransceivers().find((t) => t.receiver.track?.kind === 'audio');
              if (t) {
                t.direction = 'sendrecv';
                await setMic(mic ?? null);
              }
            }
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            signal('answer', { type: 'answer', sdp: answer.sdp });
          }
        });
      },
    };
  }
  function reconnect(socket: WebSocket) {
    if (closed || socket !== ws || retryTimer) return;
    if (!room || !token)
      return end('Could not connect to Meet. Check your internet or try again shortly.');
    clearTimeout(attemptTimer);
    if (!retrySince) retrySince = Date.now();
    health();
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      if (closed) return;
      try {
        ws = new WebSocket(url);
        attach(ws);
        attemptTimer = setTimeout(() => reconnect(ws), 4500);
      } catch {
        reconnect(ws);
      }
    }, 1200);
    socket.close();
  }
  function attach(socket: WebSocket) {
    socket.onopen = () => {
      if (closed || socket !== ws || retryTimer) {
        socket.close();
        return;
      }
      try {
        socket.send(
          JSON.stringify(
            room
              ? { ...start, type: 'resume', code: room.code, id: room.id, token }
              : { ...start, type: 'code' in start ? 'join' : 'create', reconnect: true },
          ),
        );
      } catch {
        reconnect(socket);
      }
    };
    socket.onmessage = (e) => {
      if (closed || socket !== ws || retryTimer) return;
      try {
        const m = JSON.parse(e.data);
        if (m.type === 'pong') {
          lastReply = Date.now();
          health();
          return;
        }
        if (m.type === 'resumed' && room && retrySince) {
          clearTimeout(attemptTimer);
          lastReply = Date.now();
          retrySince = 0;
          events.roster?.(m.participants);
          while (deferred.length) socket.send(deferred.shift()!);
          health();
          return;
        }
        if (m.type === 'error') return end(m.message);
        if (m.type === 'ended') return end('The host ended this session.');
        if (m.type === 'reported') events.reported?.();
        if (m.type === 'ready' && start.install && !Array.isArray(m.participants))
          return end('Meet is being updated. Please try again later.');
        if (['ready', 'peer', 'roster', 'left'].includes(m.type) && Array.isArray(m.participants))
          events.roster?.(m.participants);
        if (m.type === 'ready' && !room) {
          clearTimeout(timeout);
          token = typeof m.token === 'string' ? m.token : '';
          lastReply = Date.now();
          const info: Ready = {
            id: m.id,
            host: m.host,
            mode: m.mode,
            code: m.code,
            others: m.others,
          };
          room = info;
          events.ready(info);
          for (const id of info.others) peers.set(id, createPeer(id, false));
        } else if (room) {
          if (m.type === 'peer') peers.set(m.id, createPeer(m.id, true));
          if (m.type === 'signal') peers.get(m.from)?.receive(m.kind, m.value);
          if (m.type === 'left') remove(m.id);
        }
      } catch {
        end('Unable to set up this connection. Please rejoin.');
      }
    };
    socket.onclose = socket.onerror = () => reconnect(socket);
  }
  attach(ws);
  return {
    close,
    moderate(type: 'report' | 'block', to: string, reason?: string) {
      if (!room || closed) return;
      transmit({ type, to, reason });
      if (type === 'block') remove(to);
    },
    restrict(ids: string[], active: string[] = []) {
      speakers = new Set(active);
      denied = new Set(ids);
      for (const [id, peer] of peers) peer.allow(speakers.has(id) && !denied.has(id));
      if (room && denied.has(room.id)) mute();
    },
    send(value: unknown, to?: string, disposable = false) {
      const data = JSON.stringify(value);
      for (const [id, p] of peers) if (!to || id === to) p.send(data, disposable);
    },
    play: () => Promise.all([...peers.values()].map((p) => p.play())),
    async microphone(enabled: boolean) {
      if (closed || room?.mode !== 'class' || denied.has(room.id)) return false;
      if (!enabled) {
        mute();
        return false;
      }
      if (mic?.enabled) return true;
      const token = ++generation;
      const stream = await api.microphone();
      const track = stream.getAudioTracks()[0];
      if (!track) {
        release(stream);
        throw Error('Microphone unavailable');
      }
      track.enabled = false;
      if (closed || token !== generation || denied.has(room.id)) {
        release(stream);
        return false;
      }
      capture = stream;
      mic = track;
      try {
        await Promise.all([...peers.values()].map((p) => p.setMic(track)));
      } catch (error) {
        if (token === generation) mute();
        throw error;
      }
      if (closed || token !== generation || denied.has(room.id)) return false;
      track.enabled = true;
      return true;
    },
  };
}
