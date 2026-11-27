// Section "Données à extraire" du formulaire : choix des colonnes, filtres sur les lignes et aperçu
import { previewSelection } from "../../services/sources.js";
import { banner } from "../../components/feedback.js";
import { OPERATOR_LABELS, columnKind, needsValue, operatorsFor } from "../../utils/filters.js";
import { esc } from "../../utils/html.js";
import { formatNumber } from "../../utils/format.js";

export function selectionHtml(columns) {
  const boxes = columns.map(c => `
    <label class="check"><input type="checkbox" name="col" value="${esc(c.name)}" checked>
      ${esc(c.name)} <span class="muted">(${esc(c.type)})</span></label>`).join("");
  return `
    <div class="section" id="selection-section">
      <h3>Données à extraire</h3>
      <p class="hint">Choisissez les colonnes et limitez les lignes avec des filtres (ils doivent tous être vrais). Le filtrage est fait par SQL Server : seules les lignes utiles sont lues.</p>
      <label>Colonnes <button type="button" class="link" data-action="columns-all">Tout cocher</button>
        <button type="button" class="link" data-action="columns-none">Tout décocher</button></label>
      <div class="checks">${boxes}</div>
      <label>Filtres sur les lignes</label>
      <div id="filters-list"></div>
      <button type="button" data-action="add-filter">+ Ajouter un filtre</button>
      <p class="mt-10"><button type="button" data-action="preview">Voir combien de lignes seront extraites</button></p>
      <div id="preview-box"></div>
    </div>`;
}

function filterRowHtml(columns) {
  const options = columns.map(c => `<option value="${esc(c.name)}">${esc(c.name)}</option>`).join("");
  return `
    <div class="filter-row">
      <select name="f-column">${options}</select>
      <select name="f-operator"></select>
      <input name="f-value" type="text">
      <button type="button" data-action="remove-filter" title="Supprimer ce filtre">×</button>
    </div>`;
}

// Colonnes cochées et filtres saisis, au format de l'API (columns = null quand tout est coché)
export function readSelection(form) {
  const boxes = [...form.querySelectorAll("[name=col]")];
  const chosen = boxes.filter(b => b.checked).map(b => b.value);
  const filters = [...form.querySelectorAll(".filter-row")].map(row => {
    const operator = row.querySelector("[name=f-operator]").value;
    return {
      column: row.querySelector("[name=f-column]").value,
      operator,
      value: needsValue(operator) ? row.querySelector("[name=f-value]").value.trim() : null,
    };
  });
  return { columns: chosen.length === boxes.length ? null : chosen, selectedNames: chosen, totalColumns: boxes.length, filters };
}

// Adapte une ligne de filtre à la colonne choisie : opérateurs possibles et type du champ de saisie
function adaptRow(row, byName) {
  const kind = columnKind(byName[row.querySelector("[name=f-column]").value].type);
  const operator = row.querySelector("[name=f-operator]");
  const previous = operator.value;
  const allowed = operatorsFor(kind);
  operator.innerHTML = allowed.map(o => `<option value="${o}">${esc(OPERATOR_LABELS[o])}</option>`).join("");
  if (allowed.includes(previous)) operator.value = previous;

  const value = row.querySelector("[name=f-value]");
  value.type = { number: "number", date: "date" }[kind] || "text";
  value.placeholder = kind === "datetime" ? "2026-01-01 12:00:00" : kind === "other" ? "" : "valeur";
  if (kind === "number") value.step = "any";
  value.hidden = !needsValue(operator.value);
}

function previewHtml(result, totalRows) {
  const total = totalRows != null ? ` sur ${formatNumber(totalRows)}` : "";
  const head = result.columns.map(c => `<th>${esc(c)}</th>`).join("");
  const rows = result.rows.map(r => `<tr>${r.map(v => `<td class="mono">${v == null ? "NULL" : esc(v)}</td>`).join("")}</tr>`).join("");
  return `<div class="result-box ok"><b>${formatNumber(result.row_count)}</b> ligne(s) seront extraites${total}.</div>
    ${result.rows.length ? `<div class="scroll"><table><tr>${head}</tr>${rows}</table></div>` : ""}`;
}

// Branche les actions de la section. À appeler avant les écouteurs du formulaire : les lignes de filtre
// doivent être adaptées avant que le résumé ne soit recalculé.
export function bindSelection(ctx, { sourceId, table, columns, totalRows }) {
  const byName = Object.fromEntries(columns.map(c => [c.name, c]));
  const form = ctx.$("#extract-form");
  const notify = () => form.dispatchEvent(new Event("change", { bubbles: true }));

  ctx.actions({
    "columns-all": () => { ctx.$$("[name=col]").forEach(b => { b.checked = true; }); notify(); },
    "columns-none": () => { ctx.$$("[name=col]").forEach(b => { b.checked = false; }); notify(); },
    "add-filter": () => {
      const list = ctx.$("#filters-list");
      list.insertAdjacentHTML("beforeend", filterRowHtml(columns));
      adaptRow(list.lastElementChild, byName);
      notify();
    },
    "remove-filter": el => { el.closest(".filter-row").remove(); notify(); },
    preview: async () => {
      const box = ctx.$("#preview-box");
      const selection = readSelection(form);
      if (selection.selectedNames.length === 0) { box.innerHTML = banner("Cochez au moins une colonne."); return; }
      box.innerHTML = `<p class="muted">Calcul en cours…</p>`;
      try {
        const result = await previewSelection(sourceId, table, { columns: selection.columns, filters: selection.filters, limit: 5 });
        box.innerHTML = previewHtml(result, totalRows);
      } catch (e) {
        box.innerHTML = banner(e.message);
      }
    },
  });

  ctx.on("change", ".filter-row select", select => adaptRow(select.closest(".filter-row"), byName));

  // l'aperçu n'est plus valable dès que la sélection change
  const clearPreview = () => { ctx.$("#preview-box").innerHTML = ""; };
  ctx.on("change", "#selection-section", clearPreview);
  ctx.on("input", "#selection-section", clearPreview);
}
