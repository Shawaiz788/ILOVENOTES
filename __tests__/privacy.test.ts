/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sections, supportEmail } from '../features/settings/privacy.json';

test('the public privacy page matches the policy available offline', () => {
  const page = readFileSync(join(__dirname, '../public/privacy.html'), 'utf8');
  expect(page).toContain('mailto:' + supportEmail);
  for (const section of sections) {
    for (const text of section) expect(page).toContain(text);
  }
});
