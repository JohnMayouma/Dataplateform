// Page Performance : comparaison des stratégies de stockage (Partie 5)
import { latestBenchmark, listScenarios, runBenchmark } from "../../services/benchmarks.js";
import { esc } from "../../utils/html.js";
import { formatBytes } from "../../utils/format.js";
import { banner, emptyState, pageHeader } from "../../components/feedback.js";
import { analysisHtml } from "./analysis.js";
import { confirmAction } from "../../components/modal.js";
import { isAdmin } from "../../state/session.js";

const MIN_RESULTS_FOR_ANALYSIS = 6;

export async function mount(ctx) {
  ctx.setTitle("Performance");
  ctx.actions({
    start: async () => {
      confirmAction({
        title: "Lancer le benchmark", confirmLabel: "Lancer", danger: false,
        message: "Le benchmark extrait la table Invoice 14 fois (une par stratégie) et interroge Trino. Il prend plusieurs minutes.",
        onConfirm: async () => { await runBenchmark(); await draw(ctx); },
      });
    },
  });
  await draw(ctx);
}

async function draw(ctx) {
  const data = await latestBenchmark();
  const scenarios = await listScenarios();
  const results = data.results;
  const completed = results.filter(r => r.status === "completed");

  const header = pageHeader({
    title: "Performance",
    subtitle: `Comparaison de ${scenarios.length} stratégies de stockage sur la table <b>Invoice</b> (1 000 000 de lignes) : taille, temps d'extraction, temps de chargement et temps de requêtes SQL.`,
    actions: isAdmin() ? `<button class="primary" data-action="start" ${data.running ? "disabled" : ""}>${data.running ? "Benchmark en cours…" : "▶ Lancer le benchmark"}</button>` : "",
  });
  const progress = data.running
    ? `<div class="result-box">Benchmark en cours : ${completed.length} / ${scenarios.length} scénarios terminés. Cette page s'actualise toute seule.</div>` : "";
  const body = results.length === 0
    ? emptyState({
        title: "Aucun résultat pour l'instant",
        text: "Le benchmark extrait la table Invoice avec chaque stratégie, mesure les temps et interroge Trino 3 fois par requête (on garde la médiane). Il dure plusieurs minutes.",
      })
    : resultsTable(results, completed);

  ctx.render(`${header}<div id="form-banner"></div>${progress}${body}
    ${completed.length >= MIN_RESULTS_FOR_ANALYSIS ? analysisHtml(completed) : ""}
    ${methodologyHtml()}`);

  if (data.running) ctx.poll(() => draw(ctx), 5000);
}

function resultsTable(results, completed) {
  const best = key => Math.min(...completed.map(r => r[key]).filter(v => v != null));
  const maxSize = Math.max(1, ...completed.map(r => r.size_bytes || 0));

  // cellule de mesure : la meilleure valeur de la colonne est mise en vert
  const cell = (r, key, format) => {
    if (r.status !== "completed") return `<td class="muted">${r.status === "running" ? "…" : "–"}</td>`;
    return `<td class="${r[key] === best(key) ? "best" : ""}">${format(r[key])}</td>`;
  };
  const sizeCell = r => r.status === "completed"
    ? `<td class="${r.size_bytes === best("size_bytes") ? "best" : ""}">${formatBytes(r.size_bytes)}<div class="bar"><div class="bar-fill" style="width:${Math.round(r.size_bytes * 100 / maxSize)}%"></div></div></td>`
    : `<td class="muted">${r.status === "running" ? "en cours…" : (r.error ? "erreur" : "–")}</td>`;

  let lastFamily = "";
  const rows = results.map(r => {
    let familyRow = "";
    if (r.family !== lastFamily) {
      lastFamily = r.family;
      familyRow = `<tr class="family"><td colspan="9">${esc(r.family)}</td></tr>`;
    }
    return familyRow + `<tr title="${esc(r.error || "")}">
      <td><b>${esc(r.description)}</b><div class="muted mono">${esc(r.scenario)}</div></td>
      ${sizeCell(r)}
      <td>${r.files != null ? r.files : "–"}</td>
      ${cell(r, "extract_seconds", v => v.toFixed(1) + " s")}
      ${cell(r, "load_seconds", v => v.toFixed(1) + " s")}
      ${cell(r, "q1_ms", v => Math.round(v) + " ms")}
      ${cell(r, "q2_ms", v => Math.round(v) + " ms")}
      ${cell(r, "q3_ms", v => Math.round(v) + " ms")}
    </tr>`;
  }).join("");

  return `
    <div class="scroll"><table class="perf">
      <tr><th>Scénario</th><th>Taille sur le stockage</th><th>Fichiers</th><th>Extraction</th><th>Chargement</th>
          <th>Requête 1<div class="muted">count(*)</div></th><th>Requête 2<div class="muted">agrégation par statut</div></th><th>Requête 3<div class="muted">filtre sur 1 mois</div></th></tr>
      ${rows}</table></div>
    <div class="footer"><span>En vert : la meilleure valeur de chaque colonne. Médiane de 3 exécutions pour les requêtes.</span><span>Lancé le ${esc(results[0].created_at.replace("T", " "))}</span></div>`;
}

function methodologyHtml() {
  return `<div class="card mt-24"><h3>Comment les mesures sont faites</h3>
    <ul class="notes">
      <li><b>Taille</b> : somme des fichiers dans le stockage objet (pour Iceberg, métadonnées incluses).</li>
      <li><b>Extraction</b> : lecture par lots dans SQL Server, conversion et écriture des fichiers locaux.</li>
      <li><b>Chargement</b> : envoi des fichiers dans le stockage + enregistrement de la table dans le catalogue (et, pour Iceberg, la copie vers la table Iceberg).</li>
      <li><b>Requêtes</b> : exécutées par Trino. Pour le CSV, toutes les colonnes sont du texte, donc les requêtes utilisent un CAST.</li>
    </ul></div>`;
}
