// Keep each reliable, ordered WebRTC message under 16 KiB even in UTF-8.
// A page can include a rendered PDF page, so pace writes on slow links.
const MAX = 12 * 1024 * 1024;
export function frameReader(receive: (data: unknown) => void, limit = MAX) {
  let pending = '';
  return (part: string) => {
    if (
      typeof part !== 'string' ||
      !/^[+.]/.test(part) ||
      part.length > 4097 ||
      pending.length + part.length - 1 > limit
    )
      throw Error('Invalid frame');
    pending += part.slice(1);
    if (part[0] === '.') {
      const message = pending;
      pending = '';
      receive(JSON.parse(message));
    }
  };
}

export function writeQueue(channel: RTCDataChannel, fail: () => void) {
  const queue: string[] = [];
  let size = 0,
    offset = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const pump = () => {
    timer = undefined;
    if (channel.readyState !== 'open') return;
    try {
      let allowance = 32;
      while (queue.length) {
        if (channel.bufferedAmount > 256 * 1024 || !allowance--) {
          timer = setTimeout(pump, 24);
          return;
        }
        const msg = queue[0]!;
        let end = Math.min(offset + 4096, msg.length);
        if (end < msg.length && /[\uD800-\uDBFF]/.test(msg[end - 1]!)) end--;
        channel.send((end === msg.length ? '.' : '+') + msg.slice(offset, end));
        offset = end;
        if (offset === msg.length) {
          size -= msg.length;
          queue.shift();
          offset = 0;
        }
      }
    } catch {
      fail();
    }
  };
  return {
    send(msg: string, disposable = false) {
      if (disposable && (queue.length || channel.bufferedAmount > 65536)) return;
      if (msg.length > MAX || size + msg.length > MAX * 2) {
        fail();
        return;
      }
      size += msg.length;
      queue.push(msg);
      if (!timer) pump();
    },
    stop() {
      clearTimeout(timer);
      queue.length = 0;
    },
  };
}
