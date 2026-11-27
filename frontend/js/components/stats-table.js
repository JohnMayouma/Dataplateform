// Statistiques par colonne (nulls, min, max), calculées pendant l'extraction
import { esc } from "../utils/html.js";
import { formatNumber } from "../utils/format.js";

export function statsTable(stats, rowCount) {
  const lines = Object.entries(stats).map(([name, s]) => `
    <tr><td class="mono">${esc(name)}</td><td>${s.nulls}</td>
      <td class="mono">${esc(s.min == null ? "–" : s.min)}</td><td class="mono">${esc(s.max == null ? "–" : s.max)}</td></tr>`).join("");
  return `<table><tr><th colspan="4">Statistiques (${formatNumber(rowCount)} lignes)</th></tr>
    <tr><th>Colonne</th><th>Nulls</th><th>Min</th><th>Max</th></tr>${lines}</table>`;
}
