// Oznámení, že se změnil uložený postup. Poslouchá ho účet (cloud.js), aby postup nahrál.
const ears = new Set(); let mute = 0;
export const onSaved = fn => { ears.add(fn); return () => ears.delete(fn); };
export const saved = () => { if (!mute) for (const fn of ears) fn(); };
export function quietly(fn) { mute++; try { return fn(); } finally { mute--; } }
