/**
 * Local-first cloud sync abstraction for "I Love Notes".
 * Phase 1 uses LocalOnlySyncProvider. Phase 4 plugs in Google Drive (Android),
 * iCloud Drive / CloudKit (iOS), or custom backend (Supabase/Firebase) with
 * page-level Last-Write-Wins + conflict copy preservation.
 */

export type SyncProviderId = 'local' | 'icloud' | 'google_drive' | 'custom';

export interface SyncStatus {
  provider: SyncProviderId;
  state: 'idle' | 'syncing' | 'error' | 'offline';
  lastSyncedAt: number | null;
  pendingChanges: number;
  errorMessage?: string;
}

export interface SyncProvider {
  readonly id: SyncProviderId;
  getStatus(): SyncStatus;
  pushPage(notebookId: string, pageId: string, serializedPayload: string, updatedAt: number): Promise<void>;
  pullAll(): Promise<{ updatedPages: number; conflictsCreated: number }>;
}

export class LocalOnlySyncProvider implements SyncProvider {
  readonly id = 'local' as const;

  getStatus(): SyncStatus {
    return {
      provider: 'local',
      state: 'idle',
      lastSyncedAt: null,
      pendingChanges: 0,
    };
  }

  async pushPage(): Promise<void> {
    // Local-only in Phase 1; persisted safely via SQLite + atomic page storage.
  }

  async pullAll(): Promise<{ updatedPages: number; conflictsCreated: number }> {
    return { updatedPages: 0, conflictsCreated: 0 };
  }
}

export const syncProvider: SyncProvider = new LocalOnlySyncProvider();
