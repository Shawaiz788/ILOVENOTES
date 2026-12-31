/**
 * Local-first metadata & search database for "I Love Notes".
 *
 * Uses native `expo-sqlite` (with WAL mode & foreign keys) on iOS and Android,
 * plus an automatic `localStorage` fallback on Web so the UI can also be
 * previewed in a desktop browser without SharedArrayBuffer COOP/COEP errors.
 */

import type * as SQLite from 'expo-sqlite';
import {deleteBrowserPdf} from '../storage/browserPdf';
import {openLocalDatabase} from './openLocalDatabase';
import { Platform } from 'react-native';
import { createId } from '../models/id';
import {
  PAPER_SIZES,
  type CoverStyleId,
  type Folder,
  type Notebook,
  type PageMetadata,
  type PaperBackgroundId,
  type PaperSizeId,
  type PaperTemplateId,
} from '../models/types';
import {
  resolveManagedMediaUri,
  toPortableMediaPath,
} from '../storage/mediaPaths';
import {
  createEmptyPageContent,
  deletePageContentFile,
  duplicatePageContentFile,
  getPageFilePath,
  savePageContentAtomic,
} from '../storage/pageStorage';
import { buildWelcomeStrokes } from '../storage/seedTutorial';

const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const WEB_DB_KEY = 'iln_metadata_v1';

export interface CreateNotebookInput {
  title: string;
  coverId: CoverStyleId;
  folderId: string | null;
  paperSize: PaperSizeId;
  defaultTemplateId: PaperTemplateId;
  defaultPaperBackground: PaperBackgroundId;
}

export interface SearchHit {
  entityId: string;
  entityType: 'notebook' | 'page';
  notebookId: string;
  title: string;
  snippet: string;
  updatedAt: number;
}

export interface NotesDatabase {
  init(): Promise<void>;

  // Folders
  listFolders(includeDeleted?: boolean): Promise<Folder[]>;
  createFolder(name: string, color: string, parentId: string | null): Promise<Folder>;
  updateFolder(id: string, patch: Partial<Pick<Folder, 'name' | 'color' | 'parentId'>>): Promise<void>;
  softDeleteFolder(id: string): Promise<void>;
  restoreFolder(id: string): Promise<void>;
  permanentlyDeleteFolder(id: string): Promise<void>;

  // Notebooks
  listNotebooks(includeDeleted?: boolean): Promise<Notebook[]>;
  getNotebook(id: string): Promise<Notebook | null>;
  createNotebook(input: CreateNotebookInput): Promise<{ notebook: Notebook; firstPage: PageMetadata }>;
  updateNotebook(
    id: string,
    patch: Partial<
      Pick<
        Notebook,
        | 'title'
        | 'coverId'
        | 'folderId'
        | 'isFavorite'
        | 'tags'
        | 'defaultTemplateId'
        | 'defaultPaperBackground'
        | 'lastOpenedAt'
      >
    >,
  ): Promise<void>;
  duplicateNotebook(id: string): Promise<Notebook | null>;
  softDeleteNotebook(id: string): Promise<void>;
  restoreNotebook(id: string): Promise<void>;
  permanentlyDeleteNotebook(id: string): Promise<void>;
  purgeExpiredTrash(): Promise<number>;
  emptyTrash(): Promise<void>;

  // Pages
  listPages(notebookId: string): Promise<PageMetadata[]>;
  listFirstPages(): Promise<Record<string, PageMetadata>>;
  addPage(
    notebookId: string,
    options?: {
      afterIndex?: number;
      templateId?: PaperTemplateId;
      background?: PaperBackgroundId;
      paperSize?: PaperSizeId;
      width?: number;
      height?: number;
      pdfSourcePath?: string | null;
      pdfPageIndex?: number | null;
      pdfImagePath?: string | null;
    },
  ): Promise<PageMetadata>;
  duplicatePage(pageId: string): Promise<PageMetadata | null>;
  deletePage(pageId: string): Promise<void>;
  reorderPages(notebookId: string, orderedPageIds: string[]): Promise<void>;
  updatePageMeta(
    pageId: string,
    patch: Partial<
      Pick<
        PageMetadata,
        | 'templateId'
        | 'background'
        | 'rotation'
        | 'lineSpacing'
        | 'width' | 'height' | 'paperSize'
        | 'strokeCount'
        | 'pdfSourcePath'
        | 'pdfImagePath'
      >
    >,
    requireStorage?: boolean,
  ): Promise<void>;

  // Search
  search(query: string): Promise<SearchHit[]>;

  // Key-Value Settings (app_meta)
  getSetting(key: string): Promise<string | null>;
  setSetting(key: string, value: string): Promise<void>;
}

// ============================================================================
// Native SQLite implementation (iOS & Android)
// ============================================================================

interface FolderRow {
  id: string;
  name: string;
  parent_id: string | null;
  color: string;
  created_at: number;
  updated_at: number;
  deleted_at: number | null;
}

interface NotebookRow {
  id: string;
  title: string;
  cover_id: CoverStyleId;
  folder_id: string | null;
  paper_size: PaperSizeId;
  default_template_id: PaperTemplateId;
  default_paper_background: PaperBackgroundId;
  is_favorite: number;
  tags_json: string;
  lock_info_json: string | null;
  created_at: number;
  updated_at: number;
  last_opened_at: number | null;
  deleted_at: number | null;
  page_count?: number;
}

interface PageRow {
  id: string;
  notebook_id: string;
  page_index: number;
  template_id: PaperTemplateId;
  paper_size: PaperSizeId;
  width: number;
  height: number;
  background: PaperBackgroundId;
  rotation: 0 | 90 | 180 | 270;
  line_spacing: number;
  stroke_count: number;
  data_path: string;
  thumbnail_path: string | null;
  pdf_source_path?: string | null;
  pdf_page_index?: number | null;
  pdf_image_path?: string | null;
  updated_at: number;
}

function mapFolder(row: FolderRow): Folder {
  return {
    id: row.id,
    name: row.name,
    parentId: row.parent_id,
    color: row.color,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

function mapNotebook(row: NotebookRow): Notebook {
  return {
    id: row.id,
    title: row.title,
    coverId: row.cover_id,
    folderId: row.folder_id,
    paperSize: row.paper_size,
    defaultTemplateId: row.default_template_id,
    defaultPaperBackground: row.default_paper_background,
    isFavorite: row.is_favorite === 1,
    tags: safeParseJson<string[]>(row.tags_json, []),
    lockInfo: row.lock_info_json ? safeParseJson(row.lock_info_json, null) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastOpenedAt: row.last_opened_at,
    deletedAt: row.deleted_at,
    pageCount: row.page_count,
  };
}

function mapPage(row: PageRow): PageMetadata {
  return {
    id: row.id,
    notebookId: row.notebook_id,
    pageIndex: row.page_index,
    templateId: row.template_id,
    paperSize: row.paper_size,
    width: row.width,
    height: row.height,
    background: row.background,
    rotation: row.rotation,
    lineSpacing: row.line_spacing,
    strokeCount: row.stroke_count,
    dataPath: row.data_path,
    thumbnailPath: row.thumbnail_path,
    pdfSourcePath: resolveManagedMediaUri(row.pdf_source_path),
    pdfPageIndex: row.pdf_page_index ?? null,
    pdfImagePath: resolveManagedMediaUri(row.pdf_image_path),
    updatedAt: row.updated_at,
  };
}

function safeParseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

class NativeSQLiteNotesDatabase implements NotesDatabase {
  private db: SQLite.SQLiteDatabase | null = null;
  private initPromise: Promise<void> | null = null;

  private async ensureDb(): Promise<SQLite.SQLiteDatabase> {
    if (this.db) return this.db;
    await this.init();
    return this.db!;
  }

  async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const db = await openLocalDatabase('ilovenotes.db');
      this.db = db;

      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;

        CREATE TABLE IF NOT EXISTS app_meta (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS folders (
          id TEXT PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          parent_id TEXT,
          color TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          deleted_at INTEGER
        );

        CREATE TABLE IF NOT EXISTS notebooks (
          id TEXT PRIMARY KEY NOT NULL,
          title TEXT NOT NULL,
          cover_id TEXT NOT NULL,
          folder_id TEXT,
          paper_size TEXT NOT NULL,
          default_template_id TEXT NOT NULL,
          default_paper_background TEXT NOT NULL,
          is_favorite INTEGER NOT NULL DEFAULT 0,
          tags_json TEXT NOT NULL DEFAULT '[]',
          lock_info_json TEXT,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          last_opened_at INTEGER,
          deleted_at INTEGER
        );

        CREATE TABLE IF NOT EXISTS pages (
          id TEXT PRIMARY KEY NOT NULL,
          notebook_id TEXT NOT NULL,
          page_index INTEGER NOT NULL,
          template_id TEXT NOT NULL,
          paper_size TEXT NOT NULL,
          width REAL NOT NULL,
          height REAL NOT NULL,
          background TEXT NOT NULL,
          rotation INTEGER NOT NULL DEFAULT 0,
          line_spacing REAL NOT NULL DEFAULT 28,
          stroke_count INTEGER NOT NULL DEFAULT 0,
          data_path TEXT NOT NULL,
          thumbnail_path TEXT,
          pdf_source_path TEXT,
          pdf_page_index INTEGER,
          pdf_image_path TEXT,
          updated_at INTEGER NOT NULL,
          FOREIGN KEY (notebook_id) REFERENCES notebooks(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_pages_notebook ON pages(notebook_id, page_index);
        CREATE INDEX IF NOT EXISTS idx_notebooks_folder ON notebooks(folder_id, deleted_at);

        CREATE TABLE IF NOT EXISTS search_index (
          entity_id TEXT PRIMARY KEY NOT NULL,
          entity_type TEXT NOT NULL,
          notebook_id TEXT NOT NULL,
          title TEXT NOT NULL,
          body TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
      `);

      // Idempotent migration for existing databases created prior to PDF import support
      const cols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(pages)');
      const colNames = new Set(cols.map((c) => c.name));
      if (!colNames.has('pdf_source_path')) {
        await db.execAsync('ALTER TABLE pages ADD COLUMN pdf_source_path TEXT');
      }
      if (!colNames.has('pdf_page_index')) {
        await db.execAsync('ALTER TABLE pages ADD COLUMN pdf_page_index INTEGER');
      }
      if (!colNames.has('pdf_image_path')) {
        await db.execAsync('ALTER TABLE pages ADD COLUMN pdf_image_path TEXT');
      }

      // Idempotent self-healing migration: convert legacy absolute sandbox URIs
      // (`file:///.../Documents/ilovenotes/...`) into portable relative paths so
      // iOS container UUID changes never break PDFs or cached page images.
      await this.normalizeLegacyManagedPdfPaths(db);

      await this.purgeExpiredTrash();
      await this.seedWelcomeDataIfFirstLaunch();
    })();

    return this.initPromise;
  }

  private async normalizeLegacyManagedPdfPaths(db: SQLite.SQLiteDatabase): Promise<void> {
    try {
      const rows = await db.getAllAsync<{
        id: string;
        pdf_source_path: string | null;
        pdf_image_path: string | null;
      }>(
        `SELECT id, pdf_source_path, pdf_image_path
         FROM pages
         WHERE pdf_source_path IS NOT NULL OR pdf_image_path IS NOT NULL`,
      );

      for (const row of rows) {
        const nextSource = toPortableMediaPath(row.pdf_source_path);
        const nextImage = toPortableMediaPath(row.pdf_image_path);
        if (nextSource !== row.pdf_source_path || nextImage !== row.pdf_image_path) {
          await db.runAsync(
            'UPDATE pages SET pdf_source_path = ?, pdf_image_path = ? WHERE id = ?',
            nextSource,
            nextImage,
            row.id,
          );
        }
      }
    } catch {
      // Never block DB startup; mapPage also dynamically heals paths on every read
    }
  }

  private async seedWelcomeDataIfFirstLaunch(): Promise<void> {
    const db = this.db!;
    const seeded = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM app_meta WHERE key = ?',
      'welcome_seeded_v1',
    );
    if (seeded) return;

    const folder = await this.createFolder('Getting Started', '#E2556E', null);
    const { firstPage } = await this.createNotebook({
      title: 'Welcome to I Love Notes',
      coverId: 'rose_quartz',
      folderId: folder.id,
      paperSize: 'a4',
      defaultTemplateId: 'lined',
      defaultPaperBackground: 'cream',
    });

    const welcomeStrokes = buildWelcomeStrokes();
    await savePageContentAtomic({
      version: 1,
      pageId: firstPage.id,
      strokes: welcomeStrokes,
      objects: [],
      updatedAt: Date.now(),
    });
    await this.updatePageMeta(firstPage.id, { strokeCount: welcomeStrokes.length });

    await db.runAsync(
      'INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)',
      'welcome_seeded_v1',
      String(Date.now()),
    );
  }

  async listFolders(includeDeleted = false): Promise<Folder[]> {
    const db = await this.ensureDb();
    const sql = includeDeleted
      ? 'SELECT * FROM folders ORDER BY name ASC'
      : 'SELECT * FROM folders WHERE deleted_at IS NULL ORDER BY name ASC';
    const rows = await db.getAllAsync<FolderRow>(sql);
    return rows.map(mapFolder);
  }

  async createFolder(name: string, color: string, parentId: string | null): Promise<Folder> {
    const db = await this.ensureDb();
    const now = Date.now();
    const folder: Folder = {
      id: createId('fld'),
      name: name.trim() || 'Untitled Folder',
      parentId,
      color,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };

    await db.runAsync(
      `INSERT INTO folders (id, name, parent_id, color, created_at, updated_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL)`,
      folder.id,
      folder.name,
      folder.parentId,
      folder.color,
      folder.createdAt,
      folder.updatedAt,
    );
    return folder;
  }

  async updateFolder(
    id: string,
    patch: Partial<Pick<Folder, 'name' | 'color' | 'parentId'>>,
  ): Promise<void> {
    const db = await this.ensureDb();
    const now = Date.now();
    const sets: string[] = ['updated_at = ?'];
    const args: (string | number | null)[] = [now];

    if (patch.name !== undefined) {
      sets.push('name = ?');
      args.push(patch.name.trim() || 'Untitled Folder');
    }
    if (patch.color !== undefined) {
      sets.push('color = ?');
      args.push(patch.color);
    }
    if (patch.parentId !== undefined) {
      sets.push('parent_id = ?');
      args.push(patch.parentId);
    }
    args.push(id);
    await db.runAsync(`UPDATE folders SET ${sets.join(', ')} WHERE id = ?`, ...args);
  }

  async softDeleteFolder(id: string): Promise<void> {
    const db = await this.ensureDb();
    const now = Date.now();
    await db.runAsync('UPDATE folders SET deleted_at = ?, updated_at = ? WHERE id = ?', now, now, id);
    await db.runAsync(
      'UPDATE notebooks SET deleted_at = ?, updated_at = ? WHERE folder_id = ? AND deleted_at IS NULL',
      now,
      now,
      id,
    );
  }

  async restoreFolder(id: string): Promise<void> {
    const db = await this.ensureDb();
    const now = Date.now();
    await db.runAsync('UPDATE folders SET deleted_at = NULL, updated_at = ? WHERE id = ?', now, id);
    await db.runAsync(
      'UPDATE notebooks SET deleted_at = NULL, updated_at = ? WHERE folder_id = ?',
      now,
      id,
    );
  }

  async permanentlyDeleteFolder(id: string): Promise<void> {
    const db = await this.ensureDb();
    const notebooks = await db.getAllAsync<{ id: string }>(
      'SELECT id FROM notebooks WHERE folder_id = ?',
      id,
    );
    for (const nb of notebooks) {
      await this.permanentlyDeleteNotebook(nb.id);
    }
    await db.runAsync('UPDATE folders SET parent_id = NULL WHERE parent_id = ?', id);
    await db.runAsync('DELETE FROM folders WHERE id = ?', id);
  }

  async listNotebooks(includeDeleted = false): Promise<Notebook[]> {
    const db = await this.ensureDb();
    const whereClause = includeDeleted ? '' : 'WHERE n.deleted_at IS NULL';
    const rows = await db.getAllAsync<NotebookRow>(`
      SELECT n.*, (SELECT COUNT(*) FROM pages p WHERE p.notebook_id = n.id) AS page_count
      FROM notebooks n
      ${whereClause}
      ORDER BY n.updated_at DESC
    `);
    return rows.map(mapNotebook);
  }

  async getNotebook(id: string): Promise<Notebook | null> {
    const db = await this.ensureDb();
    const row = await db.getFirstAsync<NotebookRow>(
      `SELECT n.*, (SELECT COUNT(*) FROM pages p WHERE p.notebook_id = n.id) AS page_count
       FROM notebooks n WHERE n.id = ?`,
      id,
    );
    return row ? mapNotebook(row) : null;
  }

  async createNotebook(
    input: CreateNotebookInput,
  ): Promise<{ notebook: Notebook; firstPage: PageMetadata }> {
    const db = await this.ensureDb();
    const now = Date.now();
    const nbId = createId('nb');
    const title = input.title.trim() || 'Untitled Notebook';

    await db.runAsync(
      `INSERT INTO notebooks (
        id, title, cover_id, folder_id, paper_size, default_template_id,
        default_paper_background, is_favorite, tags_json, lock_info_json,
        created_at, updated_at, last_opened_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, '[]', NULL, ?, ?, ?, NULL)`,
      nbId,
      title,
      input.coverId,
      input.folderId,
      input.paperSize,
      input.defaultTemplateId,
      input.defaultPaperBackground,
      now,
      now,
      now,
    );

    await db.runAsync(
      `INSERT OR REPLACE INTO search_index (entity_id, entity_type, notebook_id, title, body, updated_at)
       VALUES (?, 'notebook', ?, ?, '', ?)`,
      nbId,
      nbId,
      title,
      now,
    );

    const firstPage = await this.addPage(nbId, {
      templateId: input.defaultTemplateId,
      background: input.defaultPaperBackground,
      paperSize: input.paperSize,
    });

    const notebook: Notebook = {
      id: nbId,
      title,
      coverId: input.coverId,
      folderId: input.folderId,
      paperSize: input.paperSize,
      defaultTemplateId: input.defaultTemplateId,
      defaultPaperBackground: input.defaultPaperBackground,
      isFavorite: false,
      tags: [],
      lockInfo: null,
      createdAt: now,
      updatedAt: now,
      lastOpenedAt: now,
      deletedAt: null,
      pageCount: 1,
    };

    return { notebook, firstPage };
  }

  async updateNotebook(
    id: string,
    patch: Partial<
      Pick<
        Notebook,
        | 'title'
        | 'coverId'
        | 'folderId'
        | 'isFavorite'
        | 'tags'
        | 'defaultTemplateId'
        | 'defaultPaperBackground'
        | 'lastOpenedAt'
      >
    >,
  ): Promise<void> {
    const db = await this.ensureDb();
    const now = Date.now();
    const sets: string[] = ['updated_at = ?'];
    const args: (string | number | null)[] = [now];

    if (patch.title !== undefined) {
      const nextTitle = patch.title.trim() || 'Untitled Notebook';
      sets.push('title = ?');
      args.push(nextTitle);
      await db.runAsync(
        'UPDATE search_index SET title = ?, updated_at = ? WHERE entity_id = ?',
        nextTitle,
        now,
        id,
      );
    }
    if (patch.coverId !== undefined) {
      sets.push('cover_id = ?');
      args.push(patch.coverId);
    }
    if (patch.folderId !== undefined) {
      sets.push('folder_id = ?');
      args.push(patch.folderId);
    }
    if (patch.isFavorite !== undefined) {
      sets.push('is_favorite = ?');
      args.push(patch.isFavorite ? 1 : 0);
    }
    if (patch.tags !== undefined) {
      sets.push('tags_json = ?');
      args.push(JSON.stringify(patch.tags));
    }
    if (patch.defaultTemplateId !== undefined) {
      sets.push('default_template_id = ?');
      args.push(patch.defaultTemplateId);
    }
    if (patch.defaultPaperBackground !== undefined) {
      sets.push('default_paper_background = ?');
      args.push(patch.defaultPaperBackground);
    }
    if (patch.lastOpenedAt !== undefined) {
      sets.push('last_opened_at = ?');
      args.push(patch.lastOpenedAt);
    }

    args.push(id);
    await db.runAsync(`UPDATE notebooks SET ${sets.join(', ')} WHERE id = ?`, ...args);
  }

  async duplicateNotebook(id: string): Promise<Notebook | null> {
    const db = await this.ensureDb();
    const source = await this.getNotebook(id);
    if (!source) return null;

    const now = Date.now();
    const newId = createId('nb');
    const copyTitle = `${source.title} (Copy)`;

    await db.runAsync(
      `INSERT INTO notebooks (
        id, title, cover_id, folder_id, paper_size, default_template_id,
        default_paper_background, is_favorite, tags_json, lock_info_json,
        created_at, updated_at, last_opened_at, deleted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, NULL, NULL)`,
      newId,
      copyTitle,
      source.coverId,
      source.folderId,
      source.paperSize,
      source.defaultTemplateId,
      source.defaultPaperBackground,
      source.isFavorite ? 1 : 0,
      JSON.stringify(source.tags),
      now,
      now,
    );

    const pages = await this.listPages(id);
    for (const p of pages) {
      const newPageId = createId('pg');
      const dataPath = await duplicatePageContentFile(p.id, newPageId);
      await db.runAsync(
        `INSERT INTO pages (
          id, notebook_id, page_index, template_id, paper_size, width, height,
          background, rotation, line_spacing, stroke_count, data_path, thumbnail_path,
          pdf_source_path, pdf_page_index, pdf_image_path, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`,
        newPageId,
        newId,
        p.pageIndex,
        p.templateId,
        p.paperSize,
        p.width,
        p.height,
        p.background,
        p.rotation,
        p.lineSpacing,
        p.strokeCount,
        dataPath,
        toPortableMediaPath(p.pdfSourcePath),
        p.pdfPageIndex ?? null,
        toPortableMediaPath(p.pdfImagePath),
        now,
      );
    }

    await db.runAsync(
      `INSERT OR REPLACE INTO search_index (entity_id, entity_type, notebook_id, title, body, updated_at)
       VALUES (?, 'notebook', ?, ?, '', ?)`,
      newId,
      newId,
      copyTitle,
      now,
    );

    return this.getNotebook(newId);
  }

  async softDeleteNotebook(id: string): Promise<void> {
    const db = await this.ensureDb();
    const now = Date.now();
    await db.runAsync(
      'UPDATE notebooks SET deleted_at = ?, updated_at = ? WHERE id = ?',
      now,
      now,
      id,
    );
  }

  async restoreNotebook(id: string): Promise<void> {
    const db = await this.ensureDb();
    const now = Date.now();
    await db.runAsync(
      'UPDATE notebooks SET deleted_at = NULL, updated_at = ? WHERE id = ?',
      now,
      id,
    );
  }

  async permanentlyDeleteNotebook(id: string): Promise<void> {
    const db = await this.ensureDb();
    const pages = await this.listPages(id);
    for (const p of pages) {
      await deletePageContentFile(p.id);
    }
    await db.runAsync('DELETE FROM search_index WHERE notebook_id = ?', id);
    await db.runAsync('DELETE FROM notebooks WHERE id = ?', id);
  }

  async purgeExpiredTrash(): Promise<number> {
    const db = await this.ensureDb();
    const cutoff = Date.now() - TRASH_RETENTION_MS;
    const expiredNotebooks = await db.getAllAsync<{ id: string }>(
      'SELECT id FROM notebooks WHERE deleted_at IS NOT NULL AND deleted_at < ?',
      cutoff,
    );
    for (const nb of expiredNotebooks) {
      await this.permanentlyDeleteNotebook(nb.id);
    }
    const expiredFolders = await db.getAllAsync<{ id: string }>(
      'SELECT id FROM folders WHERE deleted_at IS NOT NULL AND deleted_at < ?',
      cutoff,
    );
    for (const f of expiredFolders) {
      await this.permanentlyDeleteFolder(f.id);
    }
    return expiredNotebooks.length + expiredFolders.length;
  }

  async emptyTrash(): Promise<void> {
    const db = await this.ensureDb();
    const trashedNotebooks = await db.getAllAsync<{ id: string }>(
      'SELECT id FROM notebooks WHERE deleted_at IS NOT NULL',
    );
    for (const nb of trashedNotebooks) {
      await this.permanentlyDeleteNotebook(nb.id);
    }
    const trashedFolders = await db.getAllAsync<{ id: string }>(
      'SELECT id FROM folders WHERE deleted_at IS NOT NULL',
    );
    for (const f of trashedFolders) {
      await this.permanentlyDeleteFolder(f.id);
    }
  }

  async listPages(notebookId: string): Promise<PageMetadata[]> {
    const db = await this.ensureDb();
    const rows = await db.getAllAsync<PageRow>(
      'SELECT * FROM pages WHERE notebook_id = ? ORDER BY page_index ASC',
      notebookId,
    );
    return rows.map(mapPage);
  }

  async listFirstPages(): Promise<Record<string, PageMetadata>> {
    const db = await this.ensureDb();
    const rows = await db.getAllAsync<PageRow>(`
      SELECT p.* FROM pages p
      WHERE p.page_index = (
        SELECT MIN(p2.page_index) FROM pages p2 WHERE p2.notebook_id = p.notebook_id
      )
    `);
    const result: Record<string, PageMetadata> = {};
    for (const row of rows) {
      if (!result[row.notebook_id]) {
        result[row.notebook_id] = mapPage(row);
      }
    }
    return result;
  }

  async addPage(
    notebookId: string,
    options?: {
      afterIndex?: number;
      templateId?: PaperTemplateId;
      background?: PaperBackgroundId;
      paperSize?: PaperSizeId;
      width?: number;
      height?: number;
      pdfSourcePath?: string | null;
      pdfPageIndex?: number | null;
      pdfImagePath?: string | null;
    },
  ): Promise<PageMetadata> {
    const db = await this.ensureDb();
    const existing = await this.listPages(notebookId);
    const nb = await this.getNotebook(notebookId);
    const now = Date.now();

    const paperSize = options?.paperSize ?? nb?.paperSize ?? 'a4';
    const sizeSpec = PAPER_SIZES[paperSize];
    const templateId = options?.templateId ?? nb?.defaultTemplateId ?? 'lined';
    const background = options?.background ?? nb?.defaultPaperBackground ?? 'cream';

    const insertIndex =
      options?.afterIndex !== undefined
        ? Math.min(Math.max(options.afterIndex + 1, 0), existing.length)
        : existing.length;

    if (insertIndex < existing.length) {
      await db.runAsync(
        'UPDATE pages SET page_index = page_index + 1 WHERE notebook_id = ? AND page_index >= ?',
        notebookId,
        insertIndex,
      );
    }

    const pageId = createId('pg');
    const dataPath = await savePageContentAtomic(createEmptyPageContent(pageId));
    const storedPdfSourcePath = toPortableMediaPath(options?.pdfSourcePath);
    const storedPdfImagePath = toPortableMediaPath(options?.pdfImagePath);

    const page: PageMetadata = {
      id: pageId,
      notebookId,
      pageIndex: insertIndex,
      templateId,
      paperSize,
      width: options?.width ?? sizeSpec.width,
      height: options?.height ?? sizeSpec.height,
      background,
      rotation: 0,
      lineSpacing: 28,
      strokeCount: 0,
      dataPath,
      thumbnailPath: null,
      pdfSourcePath: resolveManagedMediaUri(storedPdfSourcePath),
      pdfPageIndex: options?.pdfPageIndex ?? null,
      pdfImagePath: resolveManagedMediaUri(storedPdfImagePath),
      updatedAt: now,
    };

    await db.runAsync(
      `INSERT INTO pages (
        id, notebook_id, page_index, template_id, paper_size, width, height,
        background, rotation, line_spacing, stroke_count, data_path, thumbnail_path,
        pdf_source_path, pdf_page_index, pdf_image_path, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 28, 0, ?, NULL, ?, ?, ?, ?)`,
      page.id,
      page.notebookId,
      page.pageIndex,
      page.templateId,
      page.paperSize,
      page.width,
      page.height,
      page.background,
      page.dataPath,
      storedPdfSourcePath,
      page.pdfPageIndex ?? null,
      storedPdfImagePath,
      page.updatedAt,
    );

    await db.runAsync('UPDATE notebooks SET updated_at = ? WHERE id = ?', now, notebookId);
    return page;
  }

  async duplicatePage(pageId: string): Promise<PageMetadata | null> {
    const db = await this.ensureDb();
    const row = await db.getFirstAsync<PageRow>('SELECT * FROM pages WHERE id = ?', pageId);
    if (!row) return null;

    const source = mapPage(row);
    const now = Date.now();
    const newIndex = source.pageIndex + 1;

    await db.runAsync(
      'UPDATE pages SET page_index = page_index + 1 WHERE notebook_id = ? AND page_index >= ?',
      source.notebookId,
      newIndex,
    );

    const newPageId = createId('pg');
    const dataPath = await duplicatePageContentFile(source.id, newPageId);

    const copy: PageMetadata = {
      ...source,
      id: newPageId,
      pageIndex: newIndex,
      dataPath,
      thumbnailPath: null,
      updatedAt: now,
    };

    await db.runAsync(
      `INSERT INTO pages (
        id, notebook_id, page_index, template_id, paper_size, width, height,
        background, rotation, line_spacing, stroke_count, data_path, thumbnail_path,
        pdf_source_path, pdf_page_index, pdf_image_path, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)`,
      copy.id,
      copy.notebookId,
      copy.pageIndex,
      copy.templateId,
      copy.paperSize,
      copy.width,
      copy.height,
      copy.background,
      copy.rotation,
      copy.lineSpacing,
      copy.strokeCount,
      copy.dataPath,
      toPortableMediaPath(copy.pdfSourcePath),
      copy.pdfPageIndex ?? null,
      toPortableMediaPath(copy.pdfImagePath),
      copy.updatedAt,
    );

    await db.runAsync('UPDATE notebooks SET updated_at = ? WHERE id = ?', now, source.notebookId);
    return copy;
  }

  async deletePage(pageId: string): Promise<void> {
    const db = await this.ensureDb();
    const row = await db.getFirstAsync<PageRow>('SELECT * FROM pages WHERE id = ?', pageId);
    if (!row) return;

    await db.runAsync('DELETE FROM pages WHERE id = ?', pageId);
    await deletePageContentFile(pageId);

    // Compact page indices cleanly
    const remaining = await this.listPages(row.notebook_id);
    for (let i = 0; i < remaining.length; i++) {
      await db.runAsync('UPDATE pages SET page_index = ? WHERE id = ?', i, remaining[i]!.id);
    }

    // Ensure a notebook always keeps at least 1 page
    if (remaining.length === 0) {
      await this.addPage(row.notebook_id);
    }

    await db.runAsync('UPDATE notebooks SET updated_at = ? WHERE id = ?', Date.now(), row.notebook_id);
  }

  async reorderPages(notebookId: string, orderedPageIds: string[]): Promise<void> {
    const db = await this.ensureDb();
    const now = Date.now();
    for (let i = 0; i < orderedPageIds.length; i++) {
      await db.runAsync(
        'UPDATE pages SET page_index = ?, updated_at = ? WHERE id = ? AND notebook_id = ?',
        i,
        now,
        orderedPageIds[i]!,
        notebookId,
      );
    }
    await db.runAsync('UPDATE notebooks SET updated_at = ? WHERE id = ?', now, notebookId);
  }

  async updatePageMeta(
    pageId: string,
    patch: Partial<
      Pick<
        PageMetadata,
        | 'templateId'
        | 'background'
        | 'rotation'
        | 'lineSpacing'
        | 'width' | 'height' | 'paperSize'
        | 'strokeCount'
        | 'pdfSourcePath'
        | 'pdfImagePath'
      >
    >,
    _requireStorage?: boolean,
  ): Promise<void> {
    const db = await this.ensureDb();
    const now = Date.now();
    const sets: string[] = ['updated_at = ?'];
    const args: (string | number | null)[] = [now];

    if (patch.width !== undefined) { sets.push('width = ?'); args.push(patch.width); }
    if (patch.height !== undefined) { sets.push('height = ?'); args.push(patch.height); }
    if (patch.paperSize !== undefined) { sets.push('paper_size = ?'); args.push(patch.paperSize); }
    if (patch.templateId !== undefined) {
      sets.push('template_id = ?');
      args.push(patch.templateId);
    }
    if (patch.background !== undefined) {
      sets.push('background = ?');
      args.push(patch.background);
    }
    if (patch.rotation !== undefined) {
      sets.push('rotation = ?');
      args.push(patch.rotation);
    }
    if (patch.lineSpacing !== undefined) {
      sets.push('line_spacing = ?');
      args.push(patch.lineSpacing);
    }
    if (patch.strokeCount !== undefined) {
      sets.push('stroke_count = ?');
      args.push(patch.strokeCount);
    }
    if (patch.pdfSourcePath !== undefined) {
      sets.push('pdf_source_path = ?');
      args.push(toPortableMediaPath(patch.pdfSourcePath));
    }
    if (patch.pdfImagePath !== undefined) {
      sets.push('pdf_image_path = ?');
      args.push(toPortableMediaPath(patch.pdfImagePath));
    }

    args.push(pageId);
    await db.runAsync(`UPDATE pages SET ${sets.join(', ')} WHERE id = ?`, ...args);

    const row = await db.getFirstAsync<{ notebook_id: string }>(
      'SELECT notebook_id FROM pages WHERE id = ?',
      pageId,
    );
    if (row) {
      await db.runAsync('UPDATE notebooks SET updated_at = ? WHERE id = ?', now, row.notebook_id);
    }
  }

  async search(query: string): Promise<SearchHit[]> {
    const db = await this.ensureDb();
    const trimmed = query.trim();
    if (!trimmed) return [];
    const like = `%${trimmed}%`;
    const rows = await db.getAllAsync<{
      entity_id: string;
      entity_type: 'notebook' | 'page';
      notebook_id: string;
      title: string;
      body: string;
      updated_at: number;
    }>(
      `SELECT s.entity_id, s.entity_type, s.notebook_id, s.title, s.body, s.updated_at
       FROM search_index s
       INNER JOIN notebooks n ON n.id = s.notebook_id AND n.deleted_at IS NULL
       WHERE s.title LIKE ? OR s.body LIKE ?
       ORDER BY s.updated_at DESC
       LIMIT 50`,
      like,
      like,
    );

    return rows.map((r) => ({
      entityId: r.entity_id,
      entityType: r.entity_type,
      notebookId: r.notebook_id,
      title: r.title,
      snippet: r.body ? r.body.slice(0, 120) : 'Notebook title match',
      updatedAt: r.updated_at,
    }));
  }

  async getSetting(key: string): Promise<string | null> {
    const db = await this.ensureDb();
    const row = await db.getFirstAsync<{ value: string }>(
      'SELECT value FROM app_meta WHERE key = ?',
      key,
    );
    return row?.value ?? null;
  }

  async setSetting(key: string, value: string): Promise<void> {
    const db = await this.ensureDb();
    await db.runAsync(
      'INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)',
      key,
      value,
    );
  }
}

// ============================================================================
// Web fallback (localStorage / in-memory) so browser preview works effortlessly
// ============================================================================

interface WebDbSnapshot {
  seeded: boolean;
  folders: Folder[];
  notebooks: Notebook[];
  pages: PageMetadata[];
}

class WebNotesDatabase implements NotesDatabase {
  private state: WebDbSnapshot = {
    seeded: false,
    folders: [],
    notebooks: [],
    pages: [],
  };
  private initialized = false;

  private load(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(WEB_DB_KEY);
        if (raw) {
          this.state = JSON.parse(raw) as WebDbSnapshot;
        }
      }
    } catch {
      // Ignore storage access failures
    }
  }

  private persist(requireStorage=false): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(WEB_DB_KEY, JSON.stringify(this.state));
      } else if (requireStorage) throw Error('Storage unavailable');
    } catch {
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('notes:storage-error'));
      if(requireStorage) throw Error('Unable to save notebook');
    }
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    this.load();
    await this.purgeExpiredTrash();

    if (!this.state.seeded) {
      const folder = await this.createFolder('Getting Started', '#E2556E', null);
      const { firstPage } = await this.createNotebook({
        title: 'Welcome to I Love Notes',
        coverId: 'rose_quartz',
        folderId: folder.id,
        paperSize: 'a4',
        defaultTemplateId: 'lined',
        defaultPaperBackground: 'cream',
      });
      const strokes = buildWelcomeStrokes();
      await savePageContentAtomic({
        version: 1,
        pageId: firstPage.id,
        strokes,
        objects: [],
        updatedAt: Date.now(),
      });
      await this.updatePageMeta(firstPage.id, { strokeCount: strokes.length });
      this.state.seeded = true;
      this.persist();
    }
  }

  async listFolders(includeDeleted = false): Promise<Folder[]> {
    return this.state.folders
      .filter((f) => includeDeleted || f.deletedAt === null)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async createFolder(name: string, color: string, parentId: string | null): Promise<Folder> {
    const now = Date.now();
    const folder: Folder = {
      id: createId('fld'),
      name: name.trim() || 'Untitled Folder',
      parentId,
      color,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
    this.state.folders.push(folder);
    this.persist();
    return folder;
  }

  async updateFolder(
    id: string,
    patch: Partial<Pick<Folder, 'name' | 'color' | 'parentId'>>,
  ): Promise<void> {
    const target = this.state.folders.find((f) => f.id === id);
    if (!target) return;
    if (patch.name !== undefined) target.name = patch.name.trim() || 'Untitled Folder';
    if (patch.color !== undefined) target.color = patch.color;
    if (patch.parentId !== undefined) target.parentId = patch.parentId;
    target.updatedAt = Date.now();
    this.persist();
  }

  async softDeleteFolder(id: string): Promise<void> {
    const now = Date.now();
    const target = this.state.folders.find((f) => f.id === id);
    if (target) {
      target.deletedAt = now;
      target.updatedAt = now;
    }
    for (const nb of this.state.notebooks) {
      if (nb.folderId === id && nb.deletedAt === null) {
        nb.deletedAt = now;
        nb.updatedAt = now;
      }
    }
    this.persist();
  }

  async restoreFolder(id: string): Promise<void> {
    const now = Date.now();
    const target = this.state.folders.find((f) => f.id === id);
    if (target) {
      target.deletedAt = null;
      target.updatedAt = now;
    }
    for (const nb of this.state.notebooks) {
      if (nb.folderId === id) {
        nb.deletedAt = null;
        nb.updatedAt = now;
      }
    }
    this.persist();
  }

  async permanentlyDeleteFolder(id: string): Promise<void> {
    const nbs = this.state.notebooks.filter((n) => n.folderId === id);
    for (const nb of nbs) {
      await this.permanentlyDeleteNotebook(nb.id);
    }
    this.state.folders = this.state.folders.filter((f) => f.id !== id);
    this.persist();
  }

  async listNotebooks(includeDeleted = false): Promise<Notebook[]> {
    return this.state.notebooks
      .filter((n) => includeDeleted || n.deletedAt === null)
      .map((n) => ({
        ...n,
        pageCount: this.state.pages.filter((p) => p.notebookId === n.id).length,
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async getNotebook(id: string): Promise<Notebook | null> {
    const nb = this.state.notebooks.find((n) => n.id === id);
    if (!nb) return null;
    return {
      ...nb,
      pageCount: this.state.pages.filter((p) => p.notebookId === nb.id).length,
    };
  }

  async createNotebook(
    input: CreateNotebookInput,
  ): Promise<{ notebook: Notebook; firstPage: PageMetadata }> {
    const now = Date.now();
    const notebook: Notebook = {
      id: createId('nb'),
      title: input.title.trim() || 'Untitled Notebook',
      coverId: input.coverId,
      folderId: input.folderId,
      paperSize: input.paperSize,
      defaultTemplateId: input.defaultTemplateId,
      defaultPaperBackground: input.defaultPaperBackground,
      isFavorite: false,
      tags: [],
      lockInfo: null,
      createdAt: now,
      updatedAt: now,
      lastOpenedAt: now,
      deletedAt: null,
      pageCount: 1,
    };
    this.state.notebooks.push(notebook);
    const firstPage = await this.addPage(notebook.id, {
      templateId: input.defaultTemplateId,
      background: input.defaultPaperBackground,
      paperSize: input.paperSize,
    });
    this.persist();
    return { notebook, firstPage };
  }

  async updateNotebook(
    id: string,
    patch: Partial<
      Pick<
        Notebook,
        | 'title'
        | 'coverId'
        | 'folderId'
        | 'isFavorite'
        | 'tags'
        | 'defaultTemplateId'
        | 'defaultPaperBackground'
        | 'lastOpenedAt'
      >
    >,
  ): Promise<void> {
    const nb = this.state.notebooks.find((n) => n.id === id);
    if (!nb) return;
    Object.assign(nb, patch, { updatedAt: Date.now() });
    this.persist();
  }

  async duplicateNotebook(id: string): Promise<Notebook | null> {
    const src = await this.getNotebook(id);
    if (!src) return null;
    const now = Date.now();
    const copy: Notebook = {
      ...src,
      id: createId('nb'),
      title: `${src.title} (Copy)`,
      createdAt: now,
      updatedAt: now,
      lastOpenedAt: null,
    };
    this.state.notebooks.push(copy);
    const srcPages = await this.listPages(id);
    for (const p of srcPages) {
      const newPageId = createId('pg');
      const dataPath = await duplicatePageContentFile(p.id, newPageId);
      this.state.pages.push({
        ...p,
        id: newPageId,
        notebookId: copy.id,
        dataPath,
        updatedAt: now,
      });
    }
    this.persist();
    return this.getNotebook(copy.id);
  }

  async softDeleteNotebook(id: string): Promise<void> {
    const nb = this.state.notebooks.find((n) => n.id === id);
    if (!nb) return;
    nb.deletedAt = Date.now();
    nb.updatedAt = nb.deletedAt;
    this.persist();
  }

  async restoreNotebook(id: string): Promise<void> {
    const nb = this.state.notebooks.find((n) => n.id === id);
    if (!nb) return;
    nb.deletedAt = null;
    nb.updatedAt = Date.now();
    this.persist();
  }

  async permanentlyDeleteNotebook(id: string): Promise<void> {
    const pages = this.state.pages.filter((p) => p.notebookId === id);
    for (const p of pages) {
      await deletePageContentFile(p.id);
    }
    this.state.pages = this.state.pages.filter((p) => p.notebookId !== id);
    this.state.notebooks = this.state.notebooks.filter((n) => n.id !== id);
    this.persist();
    for(const source of new Set(pages.map(p=>p.pdfSourcePath))){
      if(source&&!this.state.pages.some(p=>p.pdfSourcePath===source))await deleteBrowserPdf(source);
    }
  }

  async purgeExpiredTrash(): Promise<number> {
    const cutoff = Date.now() - TRASH_RETENTION_MS;
    const expired = this.state.notebooks.filter(
      (n) => n.deletedAt !== null && n.deletedAt < cutoff,
    );
    for (const n of expired) {
      await this.permanentlyDeleteNotebook(n.id);
    }
    return expired.length;
  }

  async emptyTrash(): Promise<void> {
    const trashed = this.state.notebooks.filter((n) => n.deletedAt !== null);
    for (const n of trashed) {
      await this.permanentlyDeleteNotebook(n.id);
    }
    this.state.folders = this.state.folders.filter((f) => f.deletedAt === null);
    this.persist();
  }

  async listPages(notebookId: string): Promise<PageMetadata[]> {
    return this.state.pages
      .filter((p) => p.notebookId === notebookId)
      .sort((a, b) => a.pageIndex - b.pageIndex);
  }

  async listFirstPages(): Promise<Record<string, PageMetadata>> {
    const result: Record<string, PageMetadata> = {};
    for (const page of this.state.pages) {
      const existing = result[page.notebookId];
      if (!existing || page.pageIndex < existing.pageIndex) {
        result[page.notebookId] = page;
      }
    }
    return result;
  }

  async addPage(
    notebookId: string,
    options?: {
      afterIndex?: number;
      templateId?: PaperTemplateId;
      background?: PaperBackgroundId;
      paperSize?: PaperSizeId;
      width?: number;
      height?: number;
      pdfSourcePath?: string | null;
      pdfPageIndex?: number | null;
      pdfImagePath?: string | null;
    },
  ): Promise<PageMetadata> {
    const existing = await this.listPages(notebookId);
    const nb = this.state.notebooks.find((n) => n.id === notebookId);
    const paperSize = options?.paperSize ?? nb?.paperSize ?? 'a4';
    const spec = PAPER_SIZES[paperSize];
    const insertIndex =
      options?.afterIndex !== undefined
        ? Math.min(Math.max(options.afterIndex + 1, 0), existing.length)
        : existing.length;

    for (const p of this.state.pages) {
      if (p.notebookId === notebookId && p.pageIndex >= insertIndex) {
        p.pageIndex += 1;
      }
    }

    const pageId = createId('pg');
    const dataPath = await savePageContentAtomic(createEmptyPageContent(pageId));
    const page: PageMetadata = {
      id: pageId,
      notebookId,
      pageIndex: insertIndex,
      templateId: options?.templateId ?? nb?.defaultTemplateId ?? 'lined',
      paperSize,
      width: options?.width ?? spec.width,
      height: options?.height ?? spec.height,
      background: options?.background ?? nb?.defaultPaperBackground ?? 'cream',
      rotation: 0,
      lineSpacing: 28,
      strokeCount: 0,
      dataPath: dataPath || getPageFilePath(pageId),
      thumbnailPath: null,
      pdfSourcePath: options?.pdfSourcePath ?? null,
      pdfPageIndex: options?.pdfPageIndex ?? null,
      pdfImagePath: options?.pdfImagePath ?? null,
      updatedAt: Date.now(),
    };
    this.state.pages.push(page);
    if (nb) nb.updatedAt = Date.now();
    this.persist();
    return page;
  }

  async duplicatePage(pageId: string): Promise<PageMetadata | null> {
    const src = this.state.pages.find((p) => p.id === pageId);
    if (!src) return null;
    const newIndex = src.pageIndex + 1;
    for (const p of this.state.pages) {
      if (p.notebookId === src.notebookId && p.pageIndex >= newIndex) {
        p.pageIndex += 1;
      }
    }
    const newId = createId('pg');
    const dataPath = await duplicatePageContentFile(src.id, newId);
    const copy: PageMetadata = {
      ...src,
      id: newId,
      pageIndex: newIndex,
      dataPath,
      updatedAt: Date.now(),
    };
    this.state.pages.push(copy);
    this.persist();
    return copy;
  }

  async deletePage(pageId: string): Promise<void> {
    const target = this.state.pages.find((p) => p.id === pageId);
    if (!target) return;
    await deletePageContentFile(pageId);
    this.state.pages = this.state.pages.filter((p) => p.id !== pageId);
    if(target.pdfSourcePath&&!this.state.pages.some(p=>p.pdfSourcePath===target.pdfSourcePath))await deleteBrowserPdf(target.pdfSourcePath);
    const remaining = await this.listPages(target.notebookId);
    remaining.forEach((p, idx) => {
      p.pageIndex = idx;
    });
    if (remaining.length === 0) {
      await this.addPage(target.notebookId);
    }
    this.persist();
  }

  async reorderPages(notebookId: string, orderedPageIds: string[]): Promise<void> {
    orderedPageIds.forEach((pid, idx) => {
      const p = this.state.pages.find((x) => x.id === pid && x.notebookId === notebookId);
      if (p) p.pageIndex = idx;
    });
    this.persist();
  }

  async updatePageMeta(
    pageId: string,
    patch: Partial<
      Pick<
        PageMetadata,
        | 'templateId'
        | 'background'
        | 'rotation'
        | 'lineSpacing'
        | 'width' | 'height' | 'paperSize'
        | 'strokeCount'
        | 'pdfSourcePath'
        | 'pdfImagePath'
      >
    >,
    requireStorage?: boolean,
  ): Promise<void> {
    const target = this.state.pages.find((p) => p.id === pageId);
    if (!target) return;
    Object.assign(target, patch, { updatedAt: Date.now() });
    this.persist(requireStorage);
  }

  async search(query: string): Promise<SearchHit[]> {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return this.state.notebooks
      .filter((n) => n.deletedAt === null && n.title.toLowerCase().includes(q))
      .map((n) => ({
        entityId: n.id,
        entityType: 'notebook',
        notebookId: n.id,
        title: n.title,
        snippet: 'Notebook title match',
        updatedAt: n.updatedAt,
      }));
  }

  async getSetting(key: string): Promise<string | null> {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        return window.localStorage.getItem(`iln_meta_${key}`);
      }
    } catch {
      // Ignore
    }
    return null;
  }

  async setSetting(key: string, value: string): Promise<void> {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(`iln_meta_${key}`, value);
      }
    } catch {
      // Ignore
    }
  }
}

export const notesDb: NotesDatabase =
  Platform.OS === 'web' ? new WebNotesDatabase() : new NativeSQLiteNotesDatabase();
