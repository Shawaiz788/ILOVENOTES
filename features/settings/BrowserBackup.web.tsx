import React, { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTheme } from '../../ui/theme/ThemeProvider';
import { notesDb, WEB_DB_KEY } from '../../data/db/database';
import { browserPageSnapshot } from '../../data/storage/pageStorage';
import { browserPdfBytes, deleteBrowserPdf, saveBrowserPdf } from '../../data/storage/browserPdf';
import { parseArchive, restoreArchive, type Archive } from '../../data/storage/libraryBackup';
import { useEditorStore } from '../editor/editorStore';
import { useMeet } from '../meet/session';

async function download() {
  await useEditorStore.getState().flushSaveNow();
  const notebooks = await notesDb.listNotebooks();
  if (!notebooks.length) throw Error('There are no notebooks to back up.');
  const pages = (await Promise.all(notebooks.map((b) => notesDb.listPages(b.id)))).flat();
  const archive: Archive = {
    format: 'ilovenotes-library-1',
    folders: await notesDb.listFolders(),
    notebooks,
    pages: pages.map((p) => ({ ...p, pdfImagePath: null, thumbnailPath: null })),
    ink: pages.map((p) => browserPageSnapshot(p.id)),
    pdfs: [],
  };
  const keys = new Set(pages.map((p) => p.pdfSourcePath));
  for (const key of keys) {
    if (!key) continue;
    const blob = new Blob([await browserPdfBytes(key)], { type: 'application/pdf' });
    const uri = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
    archive.pdfs.push([key, uri]);
  }
  const text = JSON.stringify(archive);
  parseArchive(text);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' }));
  link.download = 'I-Love-Notes-' + new Date().toISOString().slice(0, 10) + '.ilnbackup';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  return notebooks.length;
}

export function BrowserBackup() {
  const { palette: p } = useTheme();
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const meeting = useMeet((s) => !!s.room || s.pending);
  const [offline, setOffline] = useState<'idle' | 'saving' | 'ready' | 'failed'>('idle');
  React.useEffect(() => {
    if ('serviceWorker' in navigator)
      void navigator.serviceWorker
        .getRegistration('/')
        .then((reg) => {
          if (reg?.active && new URL(reg.active.scriptURL).pathname === '/sw.js')
            setOffline('ready');
        })
        .catch(() => {});
  }, []);
  async function enableOffline() {
    setOffline('saving');
    try {
      const registration = await navigator.serviceWorker.register('/sw.js', {
        updateViaCache: 'none',
      });
      const worker = registration.installing ?? registration.waiting ?? registration.active;
      if (!worker) throw Error();
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => {
          worker.removeEventListener('statechange', check);
          reject();
        }, 60000);
        function check() {
          if (worker?.state !== 'activated' && worker?.state !== 'redundant') return;
          clearTimeout(timeout);
          worker.removeEventListener('statechange', check);
          if (worker.state === 'activated') resolve();
          else reject();
        }
        worker.addEventListener('statechange', check);
        check();
      });
      setOffline('ready');
    } catch {
      setOffline('failed');
    }
  }
  async function run(file?: File) {
    setBusy(true);
    setStatus(file ? 'Checking backup…' : 'Preparing backup…');
    try {
      if (file) {
        const doc = parseArchive(await file.text());
        if (
          !window.confirm(
            'Restore ' +
              doc.notebooks.length +
              ' notebook(s) as new copies? Your existing notebooks will stay in place. The library will reopen.',
          )
        ) {
          setStatus('Restore cancelled.');
          return;
        }
        await restoreArchive(doc, localStorage, WEB_DB_KEY, saveBrowserPdf, deleteBrowserPdf);
        window.location.replace('/');
      } else {
        const count = await download();
        setStatus(
          'Download started for ' + count + ' notebook(s). Keep the file somewhere private.',
        );
      }
    } catch {
      setStatus(
        file
          ? 'Restore failed. Check the file and available browser storage.'
          : 'Backup failed. Check for missing pages or PDFs and export important notebooks as PDFs.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <View
      style={{
        gap: 12,
        marginBottom: 24,
        backgroundColor: p.bgSurface,
        borderRadius: 18,
        padding: 18,
      }}
    >
      <Text
        accessibilityRole="header"
        style={{ color: p.textPrimary, fontSize: 19, fontWeight: '700' }}
      >
        Browser backup
      </Text>
      <Text style={{ color: p.textSecondary, lineHeight: 21 }}>
        Your notebooks live in this browser on this device. Clearing site data or losing browser
        storage deletes them. There is no cloud sync.
      </Text>
      <Text style={{ color: p.textSecondary, lineHeight: 21 }}>
        Download your editable notebooks, folders and imported PDFs. Trash and settings are
        excluded. Backups are unencrypted. Restore only files you trust and close other tabs of this
        app first.
      </Text>
      <input
        ref={input}
        hidden
        type="file"
        accept=".ilnbackup"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void run(file);
        }}
      />
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void run()}
          style={{ backgroundColor: p.accent, borderRadius: 14, padding: 14 }}
        >
          <Text style={{ color: p.textOnAccent, fontWeight: '600' }}>Download backup</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={busy || meeting}
          onPress={() => input.current?.click()}
          style={{ backgroundColor: p.bgSubtle, borderRadius: 14, padding: 14 }}
        >
          <Text style={{ color: p.textPrimary, fontWeight: '600' }}>Restore backup</Text>
        </Pressable>
      </View>
      {meeting && <Text style={{ color: p.textSecondary }}>Leave Meet before restoring.</Text>}
      {!!status && (
        <Text accessibilityLiveRegion="polite" style={{ color: p.textPrimary }}>
          {status}
        </Text>
      )}
      <Text
        accessibilityRole="header"
        style={{ color: p.textPrimary, fontSize: 18, fontWeight: '700' }}
      >
        Offline access
      </Text>
      <Text style={{ color: p.textSecondary, lineHeight: 21 }}>
        Save the app and PDF viewer in this browser so you can reopen your library without internet.
        Meet still needs a connection.
      </Text>
      {offline === 'ready' ? (
        <Text accessibilityLiveRegion="polite" style={{ color: p.success }}>
          Ready for offline use
        </Text>
      ) : (
        <Pressable
          accessibilityRole="button"
          disabled={offline === 'saving'}
          onPress={() => void enableOffline()}
          style={{ backgroundColor: p.bgSubtle, borderRadius: 14, padding: 14 }}
        >
          <Text style={{ color: p.textPrimary, fontWeight: '600' }}>
            {offline === 'saving' ? 'Saving app…' : 'Enable offline access'}
          </Text>
        </Pressable>
      )}
      {offline === 'failed' && (
        <Text accessibilityLiveRegion="polite" style={{ color: p.danger }}>
          Offline access could not be enabled. Check your connection and browser storage.
        </Text>
      )}
    </View>
  );
}
