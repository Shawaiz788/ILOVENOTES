import { choosePrompt } from '../features/updates/policy';
const notice = { id: 'n1', title: 'Hello', body: 'Welcome' };
const update = { version: '1.10.0', required: false, appleId: '123456789' };
test('messages are once per ID and independent of app version', () => {
  const seen = new Set<string>();
  const once = choosePrompt({ notice }, 'web', '1.9.0', seen)!;
  expect(once.body).toBe('Welcome');
  seen.add(once.key);
  expect(choosePrompt({ notice }, 'android', '2.0.0', seen)).toBeNull();
  expect(choosePrompt({ notice: { ...notice, id: 'n2' } }, 'android', '2.0.0', seen)?.title).toBe(
    'Hello',
  );
});
test('required updates override dismissal and only open store URLs', () => {
  const seen = new Set<string>();
  const offer = choosePrompt({ update, notice }, 'ios', '1.9.0', seen)!;
  expect(offer.url).toBe('https://apps.apple.com/app/id123456789');
  seen.add(offer.key);
  expect(choosePrompt({ update, notice }, 'ios', '1.9.0', seen)?.title).toBe('Hello');
  const required = { ...update, required: true };
  expect(choosePrompt({ update: required }, 'android', '1.9.0', seen)?.url).toBe(
    'https://play.google.com/store/apps/details?id=com.ilovenotes.app',
  );
  expect(choosePrompt({ update: required }, 'android', '1.10.0', seen)).toBeNull();
  expect(choosePrompt({ update: required }, 'web', '1.0.0', seen)).toBeNull();
  expect(
    choosePrompt({ update: { ...required, appleId: 'https://example.com' } }, 'ios', '1.9.0', seen),
  ).toBeNull();
  expect(choosePrompt(null, 'ios', '1.9.0', seen)).toBeNull();
});
