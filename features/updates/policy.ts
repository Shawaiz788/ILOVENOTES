export type Prompt = { key: string; title: string; body: string; url?: string; required?: boolean };
export function choosePrompt(
  raw: unknown,
  platform: string,
  current: string,
  seen: Set<string>,
): Prompt | null {
  const { update, notice } = (raw ?? {}) as {
    update?: { version: string; required: boolean; appleId?: string };
    notice?: { id: string; title: string; body: string };
  };
  const number = (v: string) =>
    v
      .split('.')
      .map((part) => part.padStart(6, '0'))
      .join('');
  if (
    update &&
    typeof update.version === 'string' &&
    /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(update.version) &&
    typeof update.required === 'boolean' &&
    number(update.version) > number(current)
  ) {
    const url =
      platform === 'android'
        ? 'https://play.google.com/store/apps/details?id=com.ilovenotes.app'
        : platform === 'ios' &&
            typeof update.appleId === 'string' &&
            /^\d{6,15}$/.test(update.appleId)
          ? 'https://apps.apple.com/app/id' + update.appleId
          : undefined;
    const key = 'version:' + update.version;
    if (url && (update.required || !seen.has(key)))
      return {
        key,
        url,
        required: update.required,
        title: update.required ? 'Update required' : 'An update is available',
        body:
          'I Love Notes ' +
          update.version +
          ' is available. ' +
          (update.required
            ? 'Please update to continue.'
            : 'You can update now or later from the store.'),
      };
  }
  if (
    notice &&
    typeof notice.id === 'string' &&
    /^[\w-]{1,64}$/.test(notice.id) &&
    typeof notice.title === 'string' &&
    notice.title.trim() &&
    notice.title.length <= 80 &&
    typeof notice.body === 'string' &&
    notice.body.trim() &&
    notice.body.length <= 800
  ) {
    const key = 'message:' + notice.id;
    if (!seen.has(key)) return { key, title: notice.title, body: notice.body };
  }
  return null;
}
