// WebNotesDatabase already uses localStorage. Avoid bundling the native SQLite worker/WASM.
export async function openLocalDatabase(_name: string): Promise<never> {
  throw Error('Use WebNotesDatabase in a browser.');
}
