// Page détail d'une table du catalogue : colonnes, statistiques, aperçu, snapshots Iceberg et fichiers
import { getCatalogTable, deleteCatalogTable } from "../../services/storage.js";
import { esc } from "../../utils/html.js";
import { formatBytes, formatNumber } from "../../utils/format.js";
import { banner } from "../../components/feedback.js";
import { statsTable } from "../../components/stats-table.js";
import { confirmAction } from "../../components/modal.js";
import { toast } from "../../components/toast.js";
import { isAdmin } from "../../state/session.js";

const MAX_FILES_SHOWN = 20;
const BACK_LINK = `<p><a href="#/storage">← Storage</a></p>`;

export async function mount(ctx) {
  const { catalog, schema, table } = ctx.params;
  ctx.setTitle("Storage / " + table);
  ctx.render(`<p class="muted">Lecture de la table…</p>`);

  let detail;
  try {
    detail = await getCatalogTable(catalog, schema, table);
  } catch (e) {
    ctx.render(BACK_LINK + banner(e.message));
    return;
  }
  ctx.render(view(detail, catalog, table));

  ctx.actions({
    delete: () => confirmAction({
      title: "Supprimer la table", confirmLabel: "Supprimer la table",
      message: `La table <b>${esc(table)}</b> sera retirée du catalogue et <b>tous ses fichiers</b> seront effacés du stockage. Cette action est définitive.`,
      onConfirm: async () => {
        await deleteCatalogTable(catalog, schema, table);
        toast(`Table ${table} supprimée`);
        location.hash = "#/storage";
      },
    }),
  });
}

function view(d, catalog, table) {
  const columns = d.columns.map(c =>
    `<tr><td class="mono">${esc(c.name)}</td><td class="mono">${esc(c.type)}</td><td>${esc(c.extra || "")}</td></tr>`).join("");

  const sample = `<table><tr>${d.sample.columns.map(c => `<th>${esc(c)}</th>`).join("")}</tr>
    ${d.sample.rows.map(r => `<tr>${r.map(v => `<td class="mono">${esc(v == null ? "NULL" : v)}</td>`).join("")}</tr>`).join("")}</table>`;

  const snapshots = d.snapshots.length ? `
    <h3 class="mt-24">Snapshots Iceberg</h3>
    <table><tr><th>Snapshot</th><th>Date</th><th>Opération</th></tr>
      ${d.snapshots.map(s => `<tr><td class="mono">${esc(s[0])}</td><td>${esc(s[1])}</td><td>${esc(s[2])}</td></tr>`).join("")}</table>` : "";

  const files = d.files.slice(0, MAX_FILES_SHOWN).map(f =>
    `<tr><td class="mono">${esc(f.key)}</td><td>${formatBytes(f.size)}</td></tr>`).join("");
  const moreFiles = d.files_total > MAX_FILES_SHOWN
    ? `<tr><td colspan="2" class="muted">… ${d.files_total - MAX_FILES_SHOWN} autres fichiers</td></tr>` : "";

  return `
    ${BACK_LINK}
    <div class="head"><div><h1>${esc(table)}</h1><p class="subtitle mono">${esc(d.name)}</p></div>
      <div><button class="primary" data-sql="${esc("SELECT * FROM " + d.name + " LIMIT 100")}" data-catalog="${esc(catalog)}">Interroger en SQL</button>
      ${isAdmin() ? `<button class="danger" data-action="delete">Supprimer</button>` : ""}</div></div>
    <div class="cards">
      ${stat("Lignes", formatNumber(d.row_count))}
      ${stat("Fichiers", d.files_total)}
      ${stat("Taille sur le stockage", formatBytes(d.size_bytes))}
      ${stat("Partitions", d.partitions_total ? d.partitions_total : "–")}
    </div>
    <div class="grid2">
      <table><tr><th colspan="3">Colonnes</th></tr><tr><th>Nom</th><th>Type</th><th>Info</th></tr>${columns}</table>
      <div>${d.statistics ? statsTable(d.statistics, d.row_count) : ""}</div>
    </div>
    <h3 class="mt-24">Aperçu des données</h3><div class="scroll">${sample}</div>
    ${snapshots}
    <h3 class="mt-24">Fichiers dans le stockage</h3>
    <table><tr><th>Chemin</th><th>Taille</th></tr>${files}${moreFiles}</table>`;
}

const stat = (label, value) => `<div class="card stat"><div class="muted">${label}</div><div class="big">${value}</div></div>`;
