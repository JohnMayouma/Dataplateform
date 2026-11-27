// Historique des dernières requêtes, conservé dans le navigateur (localStorage)
const KEY = "sqlHistory";
const MAX_ENTRIES = 8;

export function loadHistory() {
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (e) { return []; }
}

export function addToHistory(entry) {
  try {
    const others = loadHistory().filter(h => h.sql !== entry.sql);
    localStorage.setItem(KEY, JSON.stringify([entry, ...others].slice(0, MAX_ENTRIES)));
  } catch (e) { /* localStorage indisponible : l'historique est facultatif */ }
}
