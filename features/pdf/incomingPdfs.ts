import { create } from 'zustand';

interface IncomingPdf {
  uri: string;
  name: string;
}

// A cold launch can deliver the URL before the library is mounted.
export const useIncomingPdfs = create<IncomingPdf[]>(() => []);

export function enqueuePdf(uri: string): void {
  if (!/^file:\/\/(?:localhost)?\//i.test(uri)) return;
  let name: string;
  try {
    name = decodeURIComponent(uri.split(/[?#]/, 1)[0]!.split('/').pop() ?? '');
  } catch {
    return;
  }
  if (!/^[^/\\\x00]+\.pdf$/i.test(name)) return;
  const queue = useIncomingPdfs.getState();
  if (!queue.some(item => item.uri === uri)) {
    useIncomingPdfs.setState([...queue, { uri, name }], true);
  }
}

// Keep an item queued until its copy completes so repeated delivery of the
// same URL while importing cannot create a second notebook.
let busy = false;
export async function drainIncomingPdfs(
  open: (pdf: IncomingPdf) => Promise<void>,
  failed: (name: string) => void,
  limit = Infinity,
): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    while (useIncomingPdfs.getState().length && limit-- > 0) {
      const pdf = useIncomingPdfs.getState()[0]!;
      try {
        await open(pdf);
      } catch {
        failed(pdf.name);
      } finally {
        useIncomingPdfs.setState(useIncomingPdfs.getState().slice(1), true);
      }
    }
  } finally {
    busy = false;
  }
}
