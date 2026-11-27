// Console SQL : envoie une requête à Trino (via l'API) et affiche le résultat
import { runQuery } from "../../services/storage.js";
import { takeDraft } from "../../state/sql-draft.js";
import { esc } from "../../utils/html.js";
import { SQL_EXAMPLES, DEFAULT_EXAMPLE } from "./examples.js";
import { addToHistory, loadHistory } from "./history.js";

export function mount(ctx) {
  ctx.setTitle("SQL (Trino)");
  const history = loadHistory();
  const draft = takeDraft();   // requête envoyée par une autre page (« Interroger en SQL »)

  ctx.render(pageHtml(history));
  const editor = ctx.$("#sql-text");
  const catalog = ctx.$("#sql-catalog");
  editor.value = draft ? draft.sql : SQL_EXAMPLES[DEFAULT_EXAMPLE][1];
  catalog.value = draft ? draft.catalog : "hive";

  const load = (sql, name) => { editor.value = sql; catalog.value = name; };
  ctx.actions({
    run: () => execute(ctx),
    example: el => load(SQL_EXAMPLES[el.dataset.index][1], "hive"),
    history: el => load(history[el.dataset.index].sql, history[el.dataset.index].catalog),
  });
  ctx.on("keydown", "#sql-text", (el, event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) execute(ctx);
  });

  if (draft) execute(ctx);
}

function pageHtml(history) {
  const examples = SQL_EXAMPLES.map((e, i) => `<button data-action="example" data-index="${i}">${esc(e[0])}</button>`).join(" ");
  const past = history.map((h, i) =>
    `<div class="hist" data-action="history" data-index="${i}">${esc(h.sql.replace(/\s+/g, " ").slice(0, 120))}</div>`).join("");

  return `
    <h1>Console SQL</h1>
    <p class="subtitle">Interrogez les données du stockage avec <b>Trino</b>. Les tables sont lues directement dans les fichiers Parquet / CSV grâce au catalogue Hive. Lecture seule.</p>
    <div class="card">
      <div class="row"><div class="catalog-field"><label>Catalogue</label>
        <select id="sql-catalog"><option value="hive">hive (Parquet / CSV)</option><option value="iceberg">iceberg</option></select></div>
        <div><label>Exemples</label><div class="examples">${examples}</div></div></div>
      <label>Requête <span class="muted">(Ctrl + Entrée pour exécuter)</span></label>
      <textarea id="sql-text" rows="7" spellcheck="false"></textarea>
      <div class="actions mt-10"><span class="muted" id="sql-info"></span>
        <button class="primary" id="btn-run" data-action="run">▶ Exécuter</button></div>
    </div>
    <div id="sql-result" class="mt-20"></div>
    ${history.length ? `<h3 class="mt-24">Historique</h3>${past}` : ""}`;
}

async function execute(ctx) {
  const sql = ctx.$("#sql-text").value.trim();
  const catalog = ctx.$("#sql-catalog").value;
  if (!sql) return;

  const button = ctx.$("#btn-run");
  const info = ctx.$("#sql-info");
  const output = ctx.$("#sql-result");
  button.disabled = true;
  info.textContent = "Exécution…";
  try {
    const r = await runQuery(sql, catalog);
    info.textContent = `${r.row_count} ligne(s) en ${r.elapsed_ms} ms${r.truncated ? ` (affichage limité à ${r.max_rows})` : ""}`;
    output.innerHTML = resultTable(r);
    addToHistory({ sql, catalog });
  } catch (e) {
    info.textContent = "";
    output.innerHTML = `<div class="banner"><b>Erreur</b><br><span class="mono">${esc(e.message)}</span></div>`;
  }
  button.disabled = false;
}

function resultTable(r) {
  const head = r.columns.map(c => `<th>${esc(c)}</th>`).join("");
  const rows = r.rows.map(row =>
    `<tr>${row.map(v => `<td class="mono">${v == null ? '<span class="muted">NULL</span>' : esc(v)}</td>`).join("")}</tr>`).join("");
  return `<div class="scroll"><table><tr>${head}</tr>${rows}</table></div>`;
}
