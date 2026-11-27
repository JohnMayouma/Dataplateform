// Page "Storage" : tables enregistrées dans le catalogue (Hive / Iceberg)
import { listCatalogTables } from "../../services/storage.js";
import { esc } from "../../utils/html.js";
import { formatBytes, formatDate, formatNumber } from "../../utils/format.js";
import { banner, emptyState, pageHeader } from "../../components/feedback.js";

const SUBTITLE = `Tables enregistrées dans le catalogue de données (Hive Metastore). Les fichiers sont dans le stockage objet, le bucket <span class="mono">datalake</span>.`;

export async function mount(ctx) {
  ctx.setTitle("Storage");
  ctx.render(`<h1>Storage</h1><p class="muted">Chargement du catalogue…</p>`);

  let tables;
  try {
    tables = await listCatalogTables();
  } catch (e) {
    ctx.render(`<h1>Storage</h1>${banner(e.message)}`);
    return;
  }

  const header = pageHeader({ title: "Storage", subtitle: SUBTITLE, actions: `<a class="btn primary" href="#/sql">Ouvrir la console SQL</a>` });
  const body = tables.length === 0
    ? emptyState({
        title: "Aucune table dans le catalogue",
        text: "Lancez une extraction : la table sera créée automatiquement et interrogeable avec Trino.",
        action: `<a class="btn primary" href="#/explorer">Extraire une table</a>`,
      })
    : `<table>
        <tr><th>Table</th><th>Format</th><th>Partitions</th><th>Lignes</th><th>Fichiers</th><th>Taille</th><th>Dernière mise à jour</th></tr>
        ${tables.map(row).join("")}</table>
       <div class="footer"><span>${tables.length} table(s)</span><span>Cliquez sur une table pour le détail</span></div>`;
  ctx.render(header + body);
}

function row(t) {
  return `
    <tr class="clickable" data-href="#/storage/${esc(t.catalog)}/${esc(t.schema)}/${esc(t.table)}">
      <td><b>${esc(t.table)}</b><div class="muted mono">${esc(t.full_name)}</div></td>
      <td>${esc(t.format)}<div class="muted">${esc(t.compression || "")}</div></td>
      <td>${t.partition_by.length ? esc(t.partition_by.join(", ")) : "–"}</td>
      <td>${formatNumber(t.rows)}</td>
      <td>${t.files}</td>
      <td>${formatBytes(t.size_bytes)}</td>
      <td>${t.updated_at ? formatDate(t.updated_at) : "–"}</td>
    </tr>`;
}
