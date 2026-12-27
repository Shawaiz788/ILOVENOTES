import { redirectSystemPath } from '../app/+native-intent';
import { drainIncomingPdfs, useIncomingPdfs } from '../features/pdf/incomingPdfs';
import appConfig from '../app.config';

const url = 'file:///private/var/mobile/Documents/Inbox/Week%201%20%23A.PDF';
const deliver = (path: string, initial = false) => redirectSystemPath({ path, initial });

afterEach(() => useIncomingPdfs.setState([], true));

test('registers PDF documents without claiming the default handler', () => {
  const config = appConfig({ config: {} } as Parameters<typeof appConfig>[0]);
  expect(config.ios?.infoPlist?.CFBundleDocumentTypes).toEqual([{
    CFBundleTypeName: 'PDF Document', CFBundleTypeRole: 'Viewer',
    LSHandlerRank: 'Alternate', LSItemContentTypes: ['com.adobe.pdf'],
  }]);
});

test('first launch and subsequent delivery import the same URL only once while busy', async () => {
  expect(deliver(url, true)).toBe('/');
  expect(deliver(url)).toBe('/');
  const open = jest.fn(async () => { deliver(url); });
  const failed = jest.fn();
  await Promise.all([drainIncomingPdfs(open, failed), drainIncomingPdfs(open, failed)]);
  expect(open).toHaveBeenCalledTimes(1);
  expect(open).toHaveBeenCalledWith({ uri: url, name: 'Week 1 #A.PDF' });
  expect(failed).not.toHaveBeenCalled();
  expect(useIncomingPdfs.getState()).toHaveLength(0);
});

test('a failed import does not block the next document', async () => {
  deliver(url);
  deliver('file:///tmp/Second.pdf');
  const open = jest.fn().mockRejectedValueOnce(new Error('locked')).mockResolvedValueOnce(undefined);
  const failed = jest.fn();
  await drainIncomingPdfs(open, failed);
  expect(failed).toHaveBeenCalledWith('Week 1 #A.PDF');
  expect(open).toHaveBeenCalledTimes(2);
  expect(useIncomingPdfs.getState()).toHaveLength(0);
});

test('ignores unsupported files, invalid URLs and remote file hosts, preserving other links', () => {
  for (const path of ['file:///tmp/test.txt', 'file://host/share.pdf', 'file:///bad%GG.pdf',
    'file:///tmp/bad%2Fname.pdf', 'file:///tmp/test.jpg?name=book.pdf']) {
    expect(deliver(path)).toBe('/');
  }
  for (const path of ['ilovenotes://editor/abc', 'https://example.org/file.pdf', '/settings']) {
    expect(deliver(path)).toBe(path);
  }
  expect(useIncomingPdfs.getState()).toHaveLength(0);
});

test('choosing a destination only consumes the file shown in the folder picker', async () => {
  deliver(url);
  deliver('file:///tmp/Second.pdf');
  const open = jest.fn();
  await drainIncomingPdfs(open, jest.fn(), 1);
  expect(open).toHaveBeenCalledTimes(1);
  expect(useIncomingPdfs.getState().map(item => item.name)).toEqual(['Second.pdf']);
});
