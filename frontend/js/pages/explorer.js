// Page "Source Explorer" : tables d'une source, puis colonnes de la table choisie
import { listSources, listTables, listColumns } from "../services/sources.js";
import { esc } from "../utils/html.js";
import { formatNumber } from "../utils/format.js";
import { banner } from "../components/feedback.js";

export async function mount(ctx) {
  ctx.setTitle("Source Explorer");
  const sources = await listSources();
  if (sources.length === 0) { location.hash = "#/sources"; return; }
  const sourceId = ctx.params.sourceId || sources[0].id;

  const options = sources.map(s =>
    `<option value="${esc(s.id)}" ${s.id === sourceId ? "selected" : ""}>${esc(s.name)} (${esc(s.database)})</option>`).join("");
  ctx.render(`
    <h1>Source Explorer</h1>
    <p class="subtitle">Parcourez les tables d'une source et leurs colonnes.</p>
    <div class="toolbar"><select id="source-select" class="select-wide">${options}</select></div>
    <div class="grid2">
      <div id="tables-box"><p class="muted">Chargement des tables…</p></div>
      <div id="columns-box"></div>
    </div>`);

  ctx.on("change", "#source-select", select => { location.hash = "#/explorer/" + select.value; });
  ctx.actions({ "show-columns": el => showColumns(ctx, sourceId, el.dataset.table) });

  try {
    ctx.$("#tables-box").innerHTML = tablesHtml(await listTables(sourceId));
  } catch (e) {
    ctx.$("#tables-box").innerHTML = banner(e.message);
  }
}

function tablesHtml(tables) {
  const rows = tables.map(t => `
    <tr class="clickable" data-action="show-columns" data-table="${esc(t.name)}">
      <td><b>${esc(t.name)}</b></td><td>${esc(t.schema)}</td><td>${formatNumber(t.row_count)}</td>
    </tr>`).join("");
  return `<table><tr><th>Table</th><th>Schéma</th><th>Lignes</th></tr>${rows}</table>`;
}

async function showColumns(ctx, sourceId, table) {
  ctx.$$("tr.selected").forEach(r => r.classList.remove("selected"));
  ctx.$$("tr[data-table]").filter(r => r.dataset.table === table).forEach(r => r.classList.add("selected"));
  const box = ctx.$("#columns-box");
  try {
    const columns = await listColumns(sourceId, table);
    const rows = columns.map(c => `
      <tr><td class="mono">${esc(c.name)}</td>
        <td class="mono">${esc(c.type)}${c.max_length ? "(" + c.max_length + ")" : ""}</td>
        <td>${c.nullable === "YES" ? "oui" : "non"}</td></tr>`).join("");
    box.innerHTML = `
      <table><tr><th colspan="3">Colonnes de ${esc(table)}</th></tr>
        <tr><th>Nom</th><th>Type</th><th>Nullable</th></tr>${rows}</table>
      <p><a class="btn primary" href="#/extract/${esc(sourceId)}/${esc(table)}">Extraire cette table →</a></p>`;
  } catch (e) {
    box.innerHTML = banner(e.message);
  }
}
