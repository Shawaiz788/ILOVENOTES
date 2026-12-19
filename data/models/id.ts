/**
 * Lightweight, zero-dependency collision-resistant ID generator
 * compatible with React Native Hermes, Web, and Node/Jest.
 */

let counter = 0;

export function createId(prefix = 'id'): string {
  counter = (counter + 1) % 0xffff;
  const now = Date.now().toString(36);
  const randA = Math.floor(Math.random() * 0xffffffff)
    .toString(36)
    .padStart(6, '0');
  const seq = counter.toString(36).padStart(3, '0');
  return `${prefix}_${now}_${randA}${seq}`;
}
