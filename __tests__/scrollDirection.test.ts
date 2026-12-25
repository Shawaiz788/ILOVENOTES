import { useSettingsStore } from '../features/settings/settingsStore';
import { notesDb } from '../data/db/database';

jest.mock('../data/db/database', () => ({
  notesDb: { init: jest.fn(), getSetting: jest.fn() },
}));
jest.mock('../data/models/id', () => ({ createId: jest.fn() }));

describe('Saved scroll direction', () => {
  test.each([
    ['single', 'vertical'],
    ['vertical', 'vertical'],
    ['horizontal', 'horizontal'],
  ])('opens %s as %s without resetting other preferences', async (saved, expected) => {
    useSettingsStore.setState({ hydrated: false });
    jest.mocked(notesDb.getSetting).mockResolvedValueOnce(
      JSON.stringify({ defaultViewMode: saved, stabilizerLevel: 17 }),
    );
    await useSettingsStore.getState().hydrateSettings();
    expect(useSettingsStore.getState()).toMatchObject({
      defaultViewMode: expected,
      stabilizerLevel: 17,
    });
  });
});
