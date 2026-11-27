// Page "Extraire une table" : formulaire qui crée un job (POST /storage/jobs)
import { listColumns, listTables } from "../../services/sources.js";
import { createJob } from "../../services/jobs.js";
import { esc } from "../../utils/html.js";
import { formatNumber } from "../../utils/format.js";
import { describeFilter } from "../../utils/filters.js";
import { banner } from "../../components/feedback.js";
import { bindSelection, readSelection, selectionHtml } from "./data-selection.js";
import { getSettings } from "../../state/session.js";

const COMPRESSIONS = {
  parquet: [["snappy", "snappy (recommandé)"], ["none", "aucune"], ["gzip", "gzip"], ["zstd", "zstd"]],
  csv: [["none", "aucune"], ["gzip", "gzip"]],
};
const DATE_TYPES = ["date", "datetime", "datetime2", "smalldatetime"];
const WATERMARK_TYPES = ["int", "bigint", "date", "datetime", "datetime2"];   // types utilisables comme colonne de suivi

export async function mount(ctx) {
  const { sourceId, table } = ctx.params;
  ctx.setTitle("Source Explorer / Extraire " + table);
  const [columns, tables] = await Promise.all([listColumns(sourceId, table), listTables(sourceId).catch(() => [])]);
  const known = tables.find(t => t.name.toLowerCase() === table.toLowerCase());
  ctx.render(pageHtml(sourceId, table, columns));

  const form = ctx.$("#extract-form");
  bindSelection(ctx, { sourceId, table, columns, totalRows: known ? known.row_count : null });   // avant le résumé
  const refresh = () => updateForm(form);
  ctx.on("change", "#extract-form", refresh);
  ctx.on("input", "#extract-form", refresh);
  ctx.on("submit", "#extract-form", (el, event) => event.preventDefault());
  ctx.actions({ submit: () => submit(ctx, sourceId, table) });
  applyDefaults(form);
  refresh();
}

function pageHtml(sourceId, table, columns) {
  const partitionBoxes = columns.map(c => `
    <label class="check"><input type="checkbox" name="part" value="${esc(c.name)}" data-date="${DATE_TYPES.includes(c.type) ? 1 : 0}">
      ${esc(c.name)} <span class="muted">(${esc(c.type)})</span></label>`).join("");
  const watermarkOptions = columns.filter(c => WATERMARK_TYPES.includes(c.type))
    .map(c => `<option value="${esc(c.name)}">${esc(c.name)} (${esc(c.type)})</option>`).join("");

  return `
    <h1>Extraire la table ${esc(table)}</h1>
    <p class="subtitle">Source <b>${esc(sourceId)}</b>. Les données sont lues par lots, converties, déposées dans le stockage objet puis enregistrées dans le catalogue pour être interrogeables en SQL.</p>
    <div id="form-banner"></div>
    <div class="layout">
      <form class="card" id="extract-form">
        ${selectionHtml(columns)}

        <div class="section">
          <h3>Format de stockage</h3>
          <p class="hint">Parquet est un format en colonnes, compressé, adapté à l'analyse. CSV sert de point de comparaison.</p>
          <div class="row">
            <div><label>Format</label>
              <select name="format"><option value="parquet">Parquet</option><option value="csv">CSV</option></select></div>
            <div><label>Compression</label><select name="compression"></select></div>
          </div>
          <label>Type de table</label>
          <select name="table_format">
            <option value="hive">Table externe Hive (fichiers + catalogue)</option>
            <option value="iceberg">Table Apache Iceberg (bonus : snapshots, évolution de schéma)</option>
          </select>
        </div>

        <div class="section">
          <h3>Partitionnement</h3>
          <p class="hint">Un dossier est créé par valeur de la colonne choisie : Trino ne lit alors que les dossiers utiles à la requête. À éviter sur une colonne qui a trop de valeurs différentes. Seules les colonnes extraites peuvent être utilisées.</p>
          <div class="checks">${partitionBoxes}</div>
          <div id="granularity-box" hidden>
            <label>Granularité des dates</label>
            <select name="partition_granularity"><option value="day">Par jour</option><option value="month">Par mois</option></select>
          </div>
          <div id="partition-hint" class="muted mt-8"></div>
        </div>

        <div class="section">
          <h3>Extraction par lots</h3>
          <p class="hint">Chaque lot est lu, converti puis écrit : la table n'est jamais chargée entièrement en mémoire.</p>
          <label>Taille des lots (lignes)</label>
          <select name="batch_size">
            <option value="1000">1 000</option><option value="10000">10 000</option>
            <option value="50000" selected>50 000</option><option value="100000">100 000</option><option value="500000">500 000</option>
          </select>
        </div>

        <div class="section">
          <h3>Mode de chargement</h3>
          <label class="check"><input type="radio" name="mode" value="overwrite" checked> Remplacer : on repart de zéro</label>
          <label class="check"><input type="radio" name="mode" value="append"> Ajouter (incrémental) : seules les nouvelles lignes sont lues</label>
          <div id="incremental-box" hidden>
            ${watermarkOptions
              ? `<label>Colonne de suivi (watermark)</label><select name="incremental_column">${watermarkOptions}</select>
                 <div class="muted">La plus grande valeur extraite est mémorisée. Au prochain job, seules les lignes dont la valeur est plus grande sont lues. La colonne doit faire partie des colonnes extraites.</div>`
              : `<p class="err">Aucune colonne numérique ou date utilisable comme watermark.</p>`}
          </div>
        </div>

        <details class="section">
          <summary>Options avancées</summary>
          <label>Nom de la table dans le catalogue</label>
          <input type="text" name="target_table" value="${esc(table.toLowerCase())}">
          <div class="muted">Les fichiers sont rangés dans <span class="mono">&lt;source&gt;/&lt;table&gt;/</span></div>
        </details>

        <div class="actions">
          <a class="btn" href="#/explorer/${esc(sourceId)}">Annuler</a>
          <div class="right">
            <span class="err" id="submit-hint"></span>
            <button type="button" class="primary" id="btn-extract" data-action="submit">Lancer l'extraction</button>
          </div>
        </div>
      </form>

      <div class="card"><h3>Résumé</h3><div id="extract-summary"></div></div>
    </div>`;
}

// Valeurs par défaut réglées par l'administrateur (page Paramètres)
function applyDefaults(form) {
  const s = getSettings();
  if (s.default_table_format) form.elements.table_format.value = s.default_table_format;
  if (s.default_format) form.elements.format.value = s.default_format;
  if (s.default_batch_size) form.elements.batch_size.value = String(s.default_batch_size);
  updateForm(form);   // remplit la liste des compressions du format choisi
  if (s.default_compression) form.elements.compression.value = s.default_compression;
}

// Valeurs choisies dans le formulaire : l'API reçoit tout sauf les champs marqués "affichage"
function readParams(form) {
  const partitions = [...form.querySelectorAll("[name=part]:checked")];
  const mode = form.querySelector("[name=mode]:checked").value;
  const watermark = form.elements.incremental_column;
  const selection = readSelection(form);
  return {
    columns: selection.columns,
    filters: selection.filters,
    format: form.elements.format.value,
    compression: form.elements.compression.value,
    table_format: form.elements.table_format.value,
    partition_by: partitions.map(x => x.value),
    partition_granularity: form.elements.partition_granularity.value,
    batch_size: parseInt(form.elements.batch_size.value),
    mode,
    incremental_column: mode === "append" && watermark && watermark.value ? watermark.value : null,
    target_table: form.elements.target_table.value.trim() || null,
    // affichage uniquement (non envoyés à l'API)
    hasDatePartition: partitions.some(x => x.dataset.date === "1"),
    selectedNames: selection.selectedNames,
    totalColumns: selection.totalColumns,
  };
}

// Seules les colonnes extraites peuvent servir de partition ou de colonne de suivi
function applyColumnConstraints(form) {
  const chosen = new Set(readSelection(form).selectedNames);
  form.querySelectorAll("[name=part]").forEach(box => {
    box.disabled = !chosen.has(box.value);
    if (box.disabled) box.checked = false;
    box.closest("label").classList.toggle("disabled", box.disabled);
  });
  const watermark = form.elements.incremental_column;
  if (!watermark) return;
  [...watermark.options].forEach(o => { o.disabled = !chosen.has(o.value); });
  if (watermark.selectedOptions.length === 0 || watermark.selectedOptions[0].disabled) {
    const available = [...watermark.options].find(o => !o.disabled);
    watermark.value = available ? available.value : "";
  }
}

// Adapte le formulaire aux choix de l'utilisateur (compression possible, granularité, incrémental...)
function updateForm(form) {
  if (form.elements.table_format.value === "iceberg") form.elements.format.value = "parquet";   // Iceberg = Parquet uniquement

  const select = form.elements.compression;
  const previous = select.value;
  select.innerHTML = COMPRESSIONS[form.elements.format.value].map(([value, label]) => `<option value="${value}">${label}</option>`).join("");
  if ([...select.options].some(o => o.value === previous)) select.value = previous;

  applyColumnConstraints(form);
  const p = readParams(form);
  form.querySelector("#granularity-box").hidden = !p.hasDatePartition;
  form.querySelector("#incremental-box").hidden = p.mode !== "append";
  form.querySelector("#partition-hint").textContent = p.hasDatePartition && p.partition_granularity === "day"
    ? "Attention : un partitionnement par jour crée un fichier par jour (beaucoup de petits fichiers). Le mois est souvent plus adapté." : "";

  // le bouton est bloqué tant que la configuration est impossible
  let problem = "";
  if (p.selectedNames.length === 0) problem = "Cochez au moins une colonne.";
  else if (p.mode === "append" && !p.incremental_column) problem = "Choisissez une colonne de suivi parmi les colonnes extraites.";
  form.querySelector("#submit-hint").textContent = problem;
  form.querySelector("#btn-extract").disabled = problem !== "";

  document.getElementById("extract-summary").innerHTML = summaryHtml(p);
}

function summaryHtml(p) {
  const granularity = p.hasDatePartition ? (p.partition_granularity === "month" ? " (par mois)" : " (par jour)") : "";
  const catalog = p.table_format === "iceberg" ? "iceberg" : "hive";
  const filters = p.filters.length ? p.filters.map(f => esc(describeFilter(f))).join("<br>") : "aucun";
  const lines = [
    ["Colonnes", p.columns ? `${p.selectedNames.length} sur ${p.totalColumns}` : `toutes (${p.totalColumns})`],
    ["Filtres", filters],
    ["Format", (p.table_format === "iceberg" ? "Iceberg / " : "") + p.format.toUpperCase()],
    ["Compression", p.compression],
    ["Partitionnement", p.partition_by.length ? esc(p.partition_by.join(", ")) + granularity : "aucun"],
    ["Taille des lots", formatNumber(p.batch_size) + " lignes"],
    ["Mode", p.mode === "append" ? "ajout, suivi sur " + esc(p.incremental_column || "?") : "remplacement"],
    ["Table SQL", `${catalog}.&lt;source&gt;.${esc(p.target_table || "")}`],
  ];
  return `<table class="plain">${lines.map(([label, value]) => `<tr><td class="muted">${label}</td><td><b>${value}</b></td></tr>`).join("")}</table>`;
}

async function submit(ctx, sourceId, table) {
  const { hasDatePartition, selectedNames, totalColumns, ...params } = readParams(ctx.$("#extract-form"));
  const button = ctx.$("#btn-extract");
  button.disabled = true;
  try {
    const job = await createJob({ source_id: sourceId, table, ...params });
    location.hash = "#/jobs/" + job.id;
  } catch (e) {
    button.disabled = false;
    ctx.$("#form-banner").innerHTML = banner(e.message);
    window.scrollTo(0, 0);
  }
}
