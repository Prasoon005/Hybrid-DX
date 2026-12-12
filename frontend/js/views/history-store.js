// This browser session's recent results per module (used by Compare).
const key = (id) => `hdx-history-${id}`;

export function historyFor(id) {
  try { return JSON.parse(sessionStorage.getItem(key(id)) || '[]'); } catch { return []; }
}

export function addHistory(id, item) {
  const list = [item, ...historyFor(id)].slice(0, 8);
  try { sessionStorage.setItem(key(id), JSON.stringify(list)); }
  catch { try { sessionStorage.setItem(key(id), JSON.stringify(list.slice(0, 3))); } catch { /* storage full */ } }
  return list;
}
